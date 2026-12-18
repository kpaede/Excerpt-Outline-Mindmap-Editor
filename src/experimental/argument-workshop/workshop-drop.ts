import { combine, jointReason, type JointAction } from './joint-actions';
import { acceptsBranch, categoryOwner, groupingHint, parentClaim, treeKinds } from './grouping';
import { jointMembers } from './joint-layout';
import { documentIdGenerator } from './card-ids';
import { addPremise, premiseTarget } from './premise-target';
import type { WorkshopSnapshot } from './controller';
import type { Point } from './map-layout';
import type { Card, LinkKind } from './model';
import { assignDrafts, changePlacement, moveCard, reviseDefinition } from './operations';
import { quickCards, quickTarget, type QuickCard } from './quick-add';
import { acceptsRelation, canGroup, dragRelation, targetHints } from './attachment-rules';

export type DragSubject = { type: 'palette'; item: QuickCard } | { type: 'card'; placement: string; selected?: ReadonlySet<string> };
export type DropZone = 'before' | 'center' | 'after';
type Position = { position?: 'first' | 'last' };
type MovePlan = Position & { type: 'move'; source: string; target: string; zone: DropZone };
type BranchMove = { branch?: Position & { source: string; target: string } };
type PremisePlan = BranchMove & { type: 'premise'; statement: string; inference: string };
type JointPlan = { type: 'joint'; statement: string; partner: string };
type RelationPlan = BranchMove & { type: 'relation'; entity: string; relation: LinkKind; target: string; replace?: string };
type ConclusionPlan = BranchMove & { type: 'conclusion'; inference: string; target: string };
type StepPlan = { type: 'step'; inference: string; argument: string };
type FolderPlan = { type: 'folder'; placements: string[]; target: string };
export type WorkshopDrop = FolderPlan | { type: 'combine'; action: JointAction } | MovePlan | PremisePlan | JointPlan | RelationPlan | StepPlan | ConclusionPlan |
  { type: 'park'; placement: string; position: Point } |
  { type: 'create'; item: QuickCard; target?: string; position?: Point };
export interface DropPreview { label: string; plan?: WorkshopDrop }

const labels: Record<LinkKind, string> = {
  support: 'Als Grund', attack: 'Einwand', undercut: 'Schlusskritik', evidence: 'Als Beleg',
  annotation: 'Kommentar', assesses: 'Prüfpunkt', 'essay-for': 'Essayabsatz',
};

function findCard(snapshot: WorkshopSnapshot, placement?: string): Card | undefined {
  return snapshot.document.cards.find(card => card.properties.placement === placement);
}

function folderDrop(snapshot: WorkshopSnapshot, ids: ReadonlySet<string>, folder: Card): DropPreview {
  const doc = snapshot.document;
  const owner = categoryOwner(doc, folder);
  const items = doc.cards.filter(c => ids.has(c.properties.placement));
  if (!items.length || items.length !== ids.size) return { label: 'Karte fehlt' };
  const { parents, premises } = treeKinds(doc);
  for (const [i, card] of items.entries()) {
    const { entity, definition: d } = card.properties;
    if (!d || d.role === 'thesis' || premises.has(entity) || !['statement', 'argument', 'inference'].includes(d.kind)) {
      return { label: 'Ziehe eine Aussage oder einen ganzen Zweig in die Kategorie.' };
    }
    if ((folder.node.line >= card.node.line && folder.node.line <= card.node.endLine) ||
        (i > 0 && items[i - 1].node.endLine >= card.node.line)) return { label: 'Wähle nur die obersten Karten der Zweige.' };
    if (parents.get(card.node.line) === folder) return { label: 'Bereits in dieser Kategorie.' };
    const targets = d.conclusion ? [d.conclusion] : (d.links ?? []).map(l => l.target);
    if (targets.some(id => id !== owner?.properties.entity)) return { label: 'Wähle eine Kategorie unter derselben Zielkarte.' };
  }
  return { label: 'In „' + (folder.markdown.split('\n')[0] || 'Kategorie') + '“ einsortieren',
    plan: { type: 'folder', target: folder.properties.placement, placements: items.map(c => c.properties.placement) } };
}

export function planWorkshopDrop(snapshot: WorkshopSnapshot, dragged: DragSubject, placement: string | undefined,
  zone: DropZone, point?: Point, explicitPremise = false, position?: 'first' | 'last'): DropPreview {
  const target = findCard(snapshot, placement);
  if (dragged.type === 'palette') {
    const { item } = dragged;
    if (item === quickCards.thesis) return { label: 'Die These ist der Ausgangspunkt der Karte.' };
    const match = target && quickTarget(snapshot.document, item, placement);
    if (match?.premise && 'reason' in match.premise) {
      return { label: 'Prämisse ergänzen', plan: { type: 'create', item, target: placement } };
    }
    if (match) {
      if (match.target.properties.entity !== target.properties.entity) {
        const name = match.target.markdown.split('\n')[0] || match.target.properties.entity;
        return { label: item.label + ' zu „' + name + '“ in dieser Kategorie', plan: { type: 'create', item, target: placement } };
      }
      if (item.kind === 'comment') return { label: item.label + ' schreiben', plan: { type: 'create', item, target: placement } };
      return { label: item.link || item === quickCards.premise ? item.label + ' hier hinzufügen' : item.label + ' hier einordnen',
        plan: { type: 'create', item, target: placement } };
    }
    if (item.kind === 'comment') return { label: target && !snapshot.document.definitions.has(target.properties.entity)
      ? 'Die verknüpfte Karte fehlt. Prüfe den Verweis in Check.' : 'Ziehe den Kommentar auf eine einzelne Karte.' };
    if (item === quickCards.category || item === quickCards.statement) {
      if (!target && point) return { label: item.label + ' anlegen', plan: { type: 'create', item } };
      return { label: item === quickCards.category ? groupingHint : 'Auf die freie Fläche oder in eine Kategorie ziehen.' };
    }
    if (item === quickCards.premise) return { label: 'Ziehe die Prämisse auf einen Schluss, eine Prämisse oder einen einzelnen Grund.' };
    if (!target && point && item !== quickCards.critique) {
      return { label: item.label + ' parken', plan: { type: 'create', item, position: point } };
    }
    return { label: item.link ? targetHints[item.link] : 'Auf die freie Fläche ziehen' };
  }

  if (target?.properties.definition?.kind === 'category' && zone === 'center') {
    if (dragged.selected?.size) return folderDrop(snapshot, dragged.selected, target);
    const kind = findCard(snapshot, dragged.placement)?.properties.definition?.kind;
    if (kind && ['statement', 'argument', 'inference'].includes(kind)) return folderDrop(snapshot, new Set([dragged.placement]), target);
  }
  if (dragged.selected && dragged.selected.size > 1) {
    const action = target && (dragged.selected.has(target.properties.placement)
      ? combine(snapshot, dragged.selected) : jointReason(snapshot, dragged.selected, target));
    return action ? { label: action.label, plan: { type: 'combine', action } }
      : { label: 'Nur freie Aussagen lassen sich gemeinsam auf ein Ziel ziehen.' };
  }
  const source = findCard(snapshot, dragged.placement);
  if (!source) return { label: 'Karte fehlt' };
  const entity = source.properties.entity;
  const canonical = snapshot.document.definitions.get(entity);
  const definition = canonical?.properties.definition;
  if (definition?.role === 'thesis') return { label: 'Die These ist der Ausgangspunkt der Karte.' };
  if (!target) {
    const detached = !source.node.children.length && !definition?.links?.length && !definition?.inferences?.length &&
      !snapshot.graph.edges.some(edge => edge.source === entity || edge.target === entity);
    const canPark = definition && definition.kind !== 'inference' && definition.kind !== 'category' &&
      canonical === source && (source.properties.draft || detached);
    return canPark && point
      ? { label: source.properties.draft ? 'Entwurf hier ablegen' : 'Als Entwurf parken',
        plan: { type: 'park', placement: dragged.placement, position: point } }
      : { label: 'Zielkarte wählen' };
  }
  if (target === source) return { label: 'Andere Zielkarte wählen' };
  if (target.node.line > source.node.line && target.node.line <= source.node.endLine) return { label: 'Die Zielkarte gehört zum eigenen Zweig' };
  const branch = { source: dragged.placement, target: target.properties.placement, position };
  if (zone !== 'center' && !explicitPremise) {
    const parent = snapshot.document.cards.find(card => card.node.children.includes(target.node));
    if (definition && parent && !acceptsBranch(snapshot.document, parent, definition.kind)) return { label: groupingHint };
    if (source.properties.draft || target.properties.draft) return { label: 'Ziehe den Entwurf auf eine Zielkarte.' };
    const siblings = parent?.node.children ?? snapshot.document.roots;
    if (!siblings.includes(source.node)) return { label: 'Nur auf derselben Ebene sortieren.' };
    return { label: zone === 'before' ? 'Davor einordnen' : 'Dahinter einordnen', plan: { type: 'move', ...branch, zone } };
  }
  const to = target.properties.entity;
  const destination = snapshot.document.definitions.get(to)?.properties.definition;
  if (!definition || !destination) return { label: 'Die Kartendefinition fehlt.' };
  if (entity === to) return { label: 'Die Karten verweisen auf dieselbe Aussage.' };
  const dest = snapshot.document.definitions.get(to)!;
  if (!acceptsBranch(snapshot.document, dest, definition.kind)) {
    return { label: definition.kind === 'category' || destination.kind === 'category' ? groupingHint : 'Hier ist diese Zuordnung nicht möglich.' };
  }
  const draft = source === canonical && source.properties.draft;
  const neutral = definition.kind === 'statement' && !definition.links?.length && !definition.role &&
    !treeKinds(snapshot.document).premises.has(entity);
  const parent = treeKinds(snapshot.document).parents.get(source.node.line);
  const inFolder = parent?.properties.definition?.kind === 'category';
  if (inFolder && parentClaim(snapshot.document, source) === dest &&
      (definition.conclusion === to || definition.links?.some(l => l.target === to))) {
    return { label: 'Aus der Kategorie nehmen', plan: { type: 'move', ...branch, zone: 'center' } };
  }
  if (definition.kind === 'category' && categoryOwner(snapshot.document, dest) !== parentClaim(snapshot.document, source)) {
    const members = snapshot.document.cards.filter(c => c.node.line > source.node.line && c.node.line <= source.node.endLine);
    const prev = parentClaim(snapshot.document, source);
    if (prev && members.some(c => c.properties.definition?.conclusion === prev.properties.entity ||
        c.properties.definition?.links?.some(l => l.target === prev.properties.entity))) {
      return { label: 'Die Karten in dieser Kategorie beziehen sich noch auf das bisherige Ziel.' };
    }
  }
  if (explicitPremise || destination.kind === 'inference') {
    const action = combine(snapshot, new Set([dragged.placement, target.properties.placement]));
    if (action) return { label: action.label, plan: { type: 'combine', action } };
  }
  if (destination.kind === 'inference' && definition.kind === 'statement') {
    const alreadyUsed = destination.premises?.includes(entity) || destination.conclusion === entity;
    if (!alreadyUsed && (!neutral || canonical !== source)) return { label: 'Diese Karte hat bereits eine andere Beziehung.' };
    return alreadyUsed ? { label: 'Aussage gehört bereits zu diesem Schluss' }
      : { label: 'Als gemeinsame Prämisse hinzufügen', plan: { type: 'premise', statement: entity, inference: to, branch } };
  }
  if (explicitPremise) {
    const match = premiseTarget(snapshot.document, target);
    if (match && neutral && canonical === source) {
      const conclusion = 'step' in match ? match.step.properties.definition!.conclusion : match.conclusion.properties.entity;
      const owner = 'step' in match ? match.step : match.reason;
      if (entity !== conclusion && !(owner.node.line > source.node.line && owner.node.line <= source.node.endLine)) {
        return { label: 'Als Prämisse ergänzen', plan: { type: 'joint', statement: entity, partner: to } };
      }
    }
    return { label: 'Ziehe eine freie Aussage auf einen Grund, Einwand oder Schluss.' };
  }
  if (definition.kind === 'inference' && destination.kind === 'statement') {
    if (definition.conclusion === to || definition.premises?.includes(to)) return { label: 'Die Aussage gehört bereits zum Schluss.' };
    const nested = parentClaim(snapshot.document, source)?.properties.entity === definition.conclusion;
    return { label: 'Gemeinsamen Schluss umhängen', plan: {
      type: 'conclusion', inference: entity, target: to, branch: nested ? branch : undefined,
    } };
  }
  if (definition.kind === 'inference' && destination.kind === 'argument') {
    if (destination.inferences?.includes(entity)) return { label: 'Der Schluss gehört bereits zum Argument.' };
    return { label: 'Als Schritt im Argument verwenden', plan: { type: 'step', inference: entity, argument: to } };
  }
  if (canGroup(definition.kind, destination.kind) && (destination.kind === 'category' || definition.kind === 'category')) {
    return { label: 'Gruppieren · Bezüge beibehalten', plan: { type: 'move', ...branch, zone: 'center' } };
  }
  if (definition.kind === 'statement' && snapshot.graph.edges.some(edge =>
    edge.source === entity && edge.kind === 'premise' &&
    snapshot.document.definitions.get(edge.target)?.properties.definition?.premises?.includes(to))) {
    return { label: 'In der Outline vor oder hinter der anderen Prämisse ablegen.' };
  }
  if (definition.kind === 'statement' && treeKinds(snapshot.document).premises.has(entity) && !definition.links?.length) {
    return { label: 'Ziehe den gemeinsamen Rahmen, um das Ziel zu ändern.' };
  }
  if (position && !draft && neutral && canGroup(definition.kind, destination.kind)) {
    return { label: 'Als Unterkarte einordnen', plan: { type: 'move', ...branch, zone: 'center' } };
  }
  const relation = dragRelation(definition);
  if (!relation) return { label: 'Öffne per Rechtsklick die Beziehungen der Karte.' };
  if (!acceptsRelation(definition.kind, relation, destination.kind)) return { label: targetHints[relation] };
  const existing = definition.links?.filter(link => link.kind === relation) ?? [];
  if (existing.some(link => link.target === to)) return { label: 'Dieser Bezug besteht bereits' };
  const replace = existing.length === 1 ? existing[0].id : undefined;
  const nested = replace && parentClaim(snapshot.document, source)?.properties.entity === existing[0].target;
  const move = canonical === source && (draft || nested || !existing.length) ? branch : undefined;
  const label = (definition.kind === 'note' ? 'Notiz' : definition.role === 'reply' ? 'Erwiderung' : labels[relation]) + (replace ? ' umhängen' : ' zuordnen');
  return { label: move && source.node.children.length ? label + ' · mit Unterkarten' : label,
    plan: { type: 'relation', entity, relation, target: to, replace, branch: move } };
}

export function applyWorkshopDrop(source: string, snapshot: WorkshopSnapshot,
  plan: Exclude<WorkshopDrop, { type: 'create' }>, newLinkId: () => string): string {
  const place = (text: string, { branch }: BranchMove) => branch ? moveCard(text, branch.source, branch.target, true, false, branch.position) : text;
  switch (plan.type) {
    case 'folder': {
      const ids = plan.placements.map(id => findCard(snapshot, id)!.properties.entity);
      let result = assignDrafts(source, ids);
      for (const id of plan.placements) result = moveCard(result, id, plan.target, true);
      return result;
    }
    case 'combine': return plan.action.apply(source);
    case 'joint': {
      const partner = snapshot.document.definitions.get(plan.partner);
      const match = partner && premiseTarget(snapshot.document, partner);
      if (!match) throw new Error('Das Ziel der Prämisse fehlt.');
      const assigned = assignDrafts(source, [plan.statement]);
      return addPremise(assigned, match, plan.statement, documentIdGenerator(snapshot.document));
    }
    case 'move': {
      const moved = moveCard(source, plan.source, plan.target, plan.zone === 'center', plan.zone === 'before', plan.position);
      const card = findCard(snapshot, plan.source);
      // The order of the inference controls both the joint frame and the P1/P2 buttons.
      if (plan.zone !== 'center' && card?.properties.definition) {
        const sibling = findCard(snapshot, plan.target);
        const parent = sibling?.properties.definition && snapshot.document.cards.find(c =>
          c.node.children.includes(card.node) && c.node.children.includes(sibling.node));
        const ids = parent && jointMembers(snapshot, parent) && parent.properties.definition?.premises;
        if (parent && ids && sibling && ids.includes(card.properties.entity) && ids.includes(sibling.properties.entity)) {
          const premises = ids.filter(id => id !== card.properties.entity);
          premises.splice(premises.indexOf(sibling.properties.entity) + Number(plan.zone === 'after'), 0, card.properties.entity);
          return reviseDefinition(moved, parent.properties.entity, { premises });
        }
      }
      return plan.zone === 'center' && card?.properties.draft ? assignDrafts(moved, [card.properties.entity]) : moved;
    }
    case 'park':
      return changePlacement(source, plan.placement, { draft: true, position: plan.position });
    case 'conclusion': {
      const d = snapshot.document.definitions.get(plan.inference)?.properties.definition;
      if (d?.kind !== 'inference' || d.premises?.includes(plan.target) ||
          snapshot.document.definitions.get(plan.target)?.properties.definition?.kind !== 'statement') {
        throw new Error('Wähle eine andere Aussage als Ziel.');
      }
      const changed = reviseDefinition(source, plan.inference, { conclusion: plan.target });
      return place(assignDrafts(changed, [plan.target]), plan);
    }
    case 'step': {
      const argument = snapshot.document.definitions.get(plan.argument)?.properties.definition;
      if (argument?.kind !== 'argument') throw new Error('Zielargument fehlt.');
      const changed = reviseDefinition(source, plan.argument, { inferences: [...argument.inferences ?? [], plan.inference] });
      return assignDrafts(changed, [plan.argument]);
    }
    case 'premise': {
      const definition = snapshot.document.definitions.get(plan.inference)?.properties.definition;
      if (definition?.kind !== 'inference') throw new Error('Zielschluss fehlt.');
      const changed = reviseDefinition(source, plan.inference, { premises: [...new Set([...definition.premises!, plan.statement])] });
      return place(assignDrafts(changed, [plan.statement]), plan);
    }
    case 'relation': {
      return place(applyLink(source,snapshot,plan,newLinkId),plan);
    }
  }
}

export function applyLink(source:string,snapshot:WorkshopSnapshot,plan:RelationPlan,newLinkId:()=>string) {
  const definition = snapshot.document.definitions.get(plan.entity)?.properties.definition;
  const destination = snapshot.document.definitions.get(plan.target)?.properties.definition;
  if (!definition || !destination || plan.entity === plan.target || !acceptsRelation(definition.kind, plan.relation, destination.kind)) {
    throw new Error(targetHints[plan.relation]);
  }
  if (!acceptsBranch(snapshot.document, snapshot.document.definitions.get(plan.target)!, definition.kind)) throw new Error(groupingHint);
  const links = [...definition.links ?? []];
  if (links.some(link => link.kind === plan.relation && link.target === plan.target)) throw new Error('Dieser Bezug besteht bereits.');
  const index = links.findIndex(link => link.id === plan.replace && link.kind === plan.relation);
  if (plan.replace && index === -1) throw new Error('Der bisherige Bezug fehlt.');
  if (index !== -1) links[index] = { ...links[index], target: plan.target };
  else links.push({ id: newLinkId(), kind: plan.relation, target: plan.target });
  const changed = reviseDefinition(source, plan.entity, { links });
  const assigned = ['attack', 'support', 'undercut'].includes(plan.relation) ? [plan.entity, plan.target] : [plan.entity];
  return assignDrafts(changed,assigned);
}
