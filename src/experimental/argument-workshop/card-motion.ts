import { t } from '../../i18n';
import { acceptsContent, attach } from './landscape';
import { relationshipIndex } from './relationship-index';
import { gloss, type ToolChoice } from './vocabulary';
import type { DropIntent } from '../../view/overlay-dnd';
import type { WorkshopSnapshot } from './controller';
import { readWorkshop } from './codec';
import { frameMembers, withoutMembers } from './frame-members';
import { reparentRelations } from './parent-relations';
import { changePlacement, moveCard, reviseDefinition } from './operations';
import type { Card } from './model';

export interface Branch {
  roots: string[];
  included: Set<string>;
}

export interface BranchDrop {
  type: 'branch';
  branch: Branch;
  placement: string;
  target: string;
  intent: DropIntent;
  into?: string;
  frameOnly: boolean;
  tool?:ToolChoice;
  restoreOnly?:boolean;
}

const id = (card:Card) => card.properties.placement;

/** Membership and indentation are independent. Walk both, moving each Markdown subtree only once. */
export function branchOf(snapshot:WorkshopSnapshot, selection:Iterable<string>): Branch {
  const {document,frames} = snapshot;
  const cards = new Map(document.cards.map(c=>[id(c),c]));
  const lines = new Map(document.cards.map(c=>[c.node.line,id(c)]));
  const included = new Set<string>();
  const selected = new Set(selection);
  const pending = [...selected];
  while (pending.length) {
    const key = pending.pop()!;
    const card = cards.get(key);
    if (!card || included.has(key)) continue;
    included.add(key);
    for (const child of card.node.children) {
      const placement = lines.get(child.line);
      if (placement) pending.push(placement);
    }
    for (const member of frames.members.get(key) ?? []) pending.push(member);
  }
  // A frame entirely inside a moved subtree travels with its contents.
  // Selecting a member itself instead crosses the frame boundary.
  for (const {id:frame} of frames.order) {
    const members = frames.members.get(frame)!;
    if (members.length && members.every(key=>included.has(key) && !selected.has(key))) included.add(frame);
  }
  const roots:string[] = [];
  let end = -1;
  for (const card of document.cards) {
    if (!included.has(id(card)) || card.node.line <= end) continue;
    roots.push(id(card));
    end = card.node.endLine;
  }
  return {roots,included};
}

export function planBranch(snapshot:WorkshopSnapshot, branch:Branch, placement:string, target:string, intent:DropIntent, tool:ToolChoice=snapshot.settings.keyboard) {
  const {frames} = snapshot;
  const frameOnly = frames.members.has(target);
  const into = frameOnly ? target : frames.owners.get(target);
  if (!branch.roots.length || branch.included.has(target) || (into && branch.included.has(into))) {
    return {label:t("Target is inside this branch", "Ziel liegt im eigenen Zweig")};
  }
  if (frameOnly && [...branch.included].every(key=>frames.ancestors(key).has(target))) return {label:t("Already a member", "Bereits Mitglied")};
  const card = snapshot.document.cards.find(c=>id(c)===placement);
  const targetCard = snapshot.document.cards.find(c=>id(c)===target);
  const child = card?.properties.entity;
  const restoreOnly = !!(intent.kind==='child' && !frameOnly && branch.roots.length===1 && child &&
    tool.predicate && acceptsContent(card) && acceptsContent(targetCard) &&
    snapshot.bindings.parent.get(child)===targetCard?.properties.entity && !snapshot.bindings.primary.has(child));
  const action = restoreOnly ? t("Add relation · ", "Beziehung ergänzen · ")+gloss(tool.predicate!) : frameOnly ? t("Add to group", "In Gruppe aufnehmen") : intent.kind === 'sibling'
    ? intent.siblingInsertPosition === 'before' ? t("Place before", "Davor einordnen") : t("Place after", "Dahinter einordnen")
    : intent.childInsertPosition === 'first' ? t("As first child", "Als erste Unterkarte") : t("As last child", "Als letzte Unterkarte");
  const plan:BranchDrop = {type:'branch',branch,placement,target,intent,into,frameOnly,tool,restoreOnly};
  const count = branch.included.size;
  return {label:action + (count > 1 ? ' · ' + count + t(" cards", " Karten") : ''),plan};
}

export function applyBranch(source:string,snapshot:WorkshopSnapshot,drop:BranchDrop) {
  const {branch,target,intent,into,frameOnly} = drop;
  if (!planBranch(snapshot,branch,drop.placement,target,intent).plan) throw new Error(t("Invalid target.", "Unzulässiges Ziel."));
  if (drop.restoreOnly && drop.tool?.predicate) return connectMissing(source,[drop.placement],drop.tool);
  const members = snapshot.document.cards.map(id).filter(key=>branch.included.has(key)).filter(key=>{
    const owner = snapshot.frames.owners.get(key);
    return !owner || !branch.included.has(owner);
  });
  let next = source;
  if (!frameOnly) {
    const before = intent.kind === 'sibling' && intent.siblingInsertPosition === 'before';
    const first = intent.kind === 'child' && intent.childInsertPosition === 'first';
    const order = before || (intent.kind === 'child' && !first) ? branch.roots : [...branch.roots].reverse();
    for (const root of order) next = moveCard(next,root,target,intent.kind === 'child',before,first ? 'first':'last');
    next = reparentRelations(next,snapshot.document,branch.roots);
    if (drop.tool?.predicate) {
      const moved = branch.roots.filter(key=>{
        const entry=snapshot.document.cards.find(c=>id(c)===key);
        if (!entry?.properties.definition || entry.properties.definition.structure) return false;
        const oldParent = snapshot.bindings.parent.get(entry.properties.entity);
        const dest = snapshot.document.cards.find(c=>id(c)===target)!.properties.entity;
        return intent.kind==='child' || oldParent!==snapshot.bindings.parent.get(dest);
      });
      next = connectMissing(next,moved,drop.tool);
    }
  }
  for (const card of snapshot.document.cards) {
    if (!branch.included.has(id(card))) continue;
    const {position,offset} = card.properties;
    if (position || offset) next = changePlacement(next,id(card),{position:undefined});
  }
  const detached = new Map<string,Set<string>>();
  for (const key of members) {
    const old = snapshot.frames.owners.get(key);
    if (!old || old === into) continue;
    const removed = detached.get(old) ?? new Set<string>();
    removed.add(key);
    detached.set(old,removed);
  }
  for (const [owner,removed] of detached) {
    const group = readWorkshop(next).cards.find(c=>id(c)===owner)!;
    for (const child of [...group.node.children].reverse()) {
      const card = readWorkshop(next).cards.find(c=>c.node.line===child.line);
      if (card && removed.has(id(card))) next = moveCard(next,id(card),owner,false);
    }
    next = reviseDefinition(next,group.properties.entity,withoutMembers(group.properties.definition!,removed));
  }
  if (into) {
    const doc = readWorkshop(next);
    const group = doc.cards.find(c=>id(c)===into)!;
    const d = group.properties.definition!;
    const implicit = new Set(doc.cards.filter(c=>group.node.children.includes(c.node)).map(id));
    const list = [...new Set([...d.members ?? [], ...members.filter(key=>!implicit.has(key))])];
    next = reviseDefinition(next,group.properties.entity,{members:list,collapsed:undefined});
  }
  frameMembers(readWorkshop(next));
  return next;
}

export function connectMissing(source:string,roots:readonly string[],tool:ToolChoice) {
  if (!tool.predicate || !roots.length) return source;
  const doc=readWorkshop(source);
  const {primary,parent}=relationshipIndex(doc);
  for (const card of doc.cards) {
    const {entity,placement,definition}=card.properties;
    if (!definition || !roots.includes(placement) || primary.has(entity) || !acceptsContent(card)) continue;
    const target=parent.get(entity);
    if (!target || !acceptsContent(doc.definitions.get(target))) continue;
    source=attach(source,entity,tool,{kind:'card',id:target});
  }
  return source;
}
