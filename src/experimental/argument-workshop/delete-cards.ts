import { t } from '../../i18n';
import { relationshipIndex } from './relationship-index';
import { Modal, type App } from 'obsidian';
import { deleteMultipleNodesKeepChildrenInText } from '../../domain/mindmap-file';
import { encodeNodeContent } from '../../domain/outline-format';
import { readWorkshop, finishWorkshop } from './codec';
import { encodeArgumentCard } from './outline-syntax';
import { withoutMembers } from './frame-members';
import { treeKinds } from './grouping';
import { acceptsRelation } from './attachment-rules';
import { connections } from './landscape';
import type { WorkshopSnapshot } from './controller';
import type { Definition, WorkshopDocument } from './model';
import type { Relation } from './vocabulary';

/** Follow outline and membership only. A reference never owns its destination. */
export function deletionScope(snapshot: WorkshopSnapshot, selection: ReadonlySet<string>) {
  const {document,frames} = snapshot;
  const byLine = new Map(document.cards.map(c=>[c.node.line,c.properties.placement]));
  const cards = new Map(document.cards.map(c=>[c.properties.placement,c]));
  const pending = [...selection];
  const branch = new Set<string>();
  while (pending.length) {
    const key = pending.pop()!;
    const card = cards.get(key);
    if (!card || branch.has(key) || document.definitions.get(card.properties.entity)?.properties.definition?.kind === 'essay') continue;
    branch.add(key);
    for (const child of card.node.children) pending.push(byLine.get(child.line)!);
    for (const member of frames.members.get(key) ?? []) pending.push(member);
  }
  return branch;
}

function cleanDefinitions(doc:WorkshopDocument, placements:ReadonlySet<string>, edge?:string) {
  const retained = new Set(doc.cards.filter(card=>!placements.has(card.properties.placement)).map(c=>c.properties.entity));
  const removed = (id:string)=>doc.definitions.has(id) && !retained.has(id);
  const defs = new Map<string,Definition>();
  const parents = treeKinds(doc).parents;
  const promoted = new Map<string,string>();
  for (const [id,card] of doc.definitions) {
    if (!retained.has(id)) continue;
    const d = {...card.properties.definition!};
    defs.set(id,d);
    let parent = parents.get(card.node.line);
    if (parent && removed(parent.properties.entity)) {
      while (parent && removed(parent.properties.entity)) parent = parents.get(parent.node.line);
      if (parent && parent.properties.entity !== id && parent.properties.definition?.structure !== 'visual')
        promoted.set(id,parent.properties.entity);
    }
    if (d.structure && placements.size) Object.assign(d,withoutMembers(d,placements));
    if (d.kind === 'inference') {
      d.premises = d.premises!.filter(p=>!removed(p));
      if (!d.premises.length || removed(d.conclusion!)) {
        // Keep the text and comments when a legacy inference has lost its endpoints.
        d.kind = 'argument';
        delete d.premises;
        delete d.conclusion;
        delete d.stance;
      }
    }
  }
  const {primary} = relationshipIndex(doc);
  const redirect = (from:string,to:string,edgeId:string) => {
    if (!removed(to)) return to;
    if (primary.get(from)!==edgeId) return;
    const card = doc.definitions.get(from);
    return card && parents.get(card.node.line)?.properties.entity === to ? promoted.get(from) : undefined;
  };
  const lost = new Set<string>(edge ? [edge] : []);
  const lines = new Map<string,Relation[]>();
  for (const r of connections(doc)) {
    if (r.id === edge) continue;
    // A parent may have drawn the only line towards its child. In that case
    // the surviving ancestor takes its place at the source end, too.
    const surviving = new Set<string>();
    for (const id of [r.source,...r.participants]) {
      if (!removed(id)) surviving.add(id);
      else if (!r.onRelation) {
        const next = redirect(r.target,id,r.id);
        if (next) surviving.add(next);
      }
    }
    const sources = [...surviving];
    // A joint claim can only follow a promotion shared by all remaining participants.
    const target = r.onRelation ? r.target : redirect(sources[0],r.target,r.id);
    if (!sources.length || !target || (!r.onRelation && sources.some(id=>id===target || redirect(id,r.target,r.id)!==target))) {
      lost.add(r.id);
      continue;
    }
    const [host,...participants] = sources;
    const list = lines.get(host) ?? [];
    const {source: _source,...relation} = r;
    list.push({...relation,target,participants,process:r.process && removed(r.process) ? undefined : r.process});
    lines.set(host,list);
  }
  // Also remove references to a removed relation, including chains of critiques.
  const dependents = new Map<string,string[]>();
  for (const list of lines.values()) for (const r of list) {
    if (r.onRelation) dependents.set(r.target,[...dependents.get(r.target) ?? [],r.id]);
  }
  for (const key of lost) for (const id of dependents.get(key) ?? []) lost.add(id);
  for (const [id,d] of defs) {
    if (d.relations || lines.has(id)) d.relations = lines.get(id)?.filter(r=>!lost.has(r.id));
    if (d.inferences) d.inferences = d.inferences.filter(key=>!removed(key) && defs.get(key)?.kind==='inference');
    if (d.links) d.links = d.links.reduce<NonNullable<Definition['links']>>((result,link)=>{
      if (link.id===edge) return result;
      if (!removed(link.target)) return [...result,link];
      if (link.kind!=='support' && link.kind!=='attack') return result;
      const target = redirect(id,link.target,link.id);
      const parent = target && defs.get(target);
      if (!target || !parent || !acceptsRelation(d.kind,link.kind,parent.kind) ||
          d.links?.some(other=>other.target===target && other.kind===link.kind)) return result;
      return [...result,{...link,target,explicitId:true}];
    },[]);
  }
  return defs;
}

export function deleteCards(source: string, placements: ReadonlySet<string>, edge?:string): string {
  if (!placements.size && !edge) return source;
  const doc = readWorkshop(source);
  const selected = doc.cards.filter(card => placements.has(card.properties.placement));
  if (selected.length !== placements.size) throw new Error(t("The selection has changed.", "Die Auswahl hat sich geändert."));
  const cleaned = cleanDefinitions(doc,placements,edge);
  const result = deleteMultipleNodesKeepChildrenInText(doc.workingSource, selected.map(card => card.node));
  const remaining = readWorkshop(result);
  const newline = result.includes('\r\n') ? '\r\n' : '\n';
  const lines = result.split(newline);
  // Promote the first surviving occurrence when deleting a reused definition.
  const promoted = new Set<string>();
  const replacements = remaining.cards.filter(({properties:p})=>{
    if (remaining.definitions.has(p.entity)) return !!p.definition;
    if (promoted.has(p.entity) || !doc.definitions.has(p.entity)) return false;
    promoted.add(p.entity);
    return true;
  });
  for (const {properties:p,node} of replacements.reverse()) {
    const original = doc.definitions.get(p.entity)!;
    const definition = cleaned.get(p.entity)!;
    const text = encodeArgumentCard(original.markdown,{...original.properties,placement:p.placement,definition});
    if (p.definition && text===encodeArgumentCard(original.markdown,original.properties)) continue;
    lines.splice(node.line,node.ownEnd!-node.line,...encodeNodeContent(text,original.node.checkbox,node.indent));
  }
  return finishWorkshop(lines.join(newline),doc);
}

export class ConfirmCardDeletion extends Modal {
  constructor(app:App, private count:number, private extra:number, private hasFrames:boolean, private onlyComplex:boolean, private confirm:(full:boolean)=>void, private closed:()=>void) { super(app); }
  onOpen():void {
    this.setTitle(this.onlyComplex ? t("Remove complex", "Komplex entfernen") : this.count===1 ? t("Delete card", "Karte löschen") : this.count+t(" cards to delete", " Karten löschen"));
    const buttons = this.contentEl.createDiv({cls:'modal-button-container'});
    const cancel = buttons.createEl('button',{text:t("Cancel", "Abbrechen")});
    cancel.onclick = ()=>this.close();
    const choose = (full:boolean)=>{ this.close(); this.confirm(full); };
    buttons.createEl('button',{text:this.onlyComplex ? t("Remove complex only", "Nur Komplex entfernen") : this.count===1 ? t("This card only", "Nur diese Karte") : t("Selected cards only", "Nur markierte Karten")}).onclick = ()=>choose(false);
    buttons.createEl('button',{text:(this.hasFrames ? t("Include members and children", "Mit Mitgliedern und Unterkarten") : t("Include children", "Mit Unterkarten"))+' (+'+this.extra+')',cls:'mod-warning'})
      .onclick = ()=>choose(true);
    cancel.focus();
  }
  onClose():void { this.contentEl.empty(); this.closed(); }
}
