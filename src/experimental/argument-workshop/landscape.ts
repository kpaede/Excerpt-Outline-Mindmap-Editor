import { knownTerm } from './terms';
import { t } from '../../i18n';
import { sameLine } from './line-style';
import { cardSubtypes } from './card-subtypes';
import { assignMember, frameMembers, withoutMembers } from './frame-members';
import type { Card, WorkshopDocument } from './model';
import { readWorkshop } from './codec';
import { documentIdGenerator } from './card-ids';
import { appendCard, moveCard, reviseDefinition } from './operations';
import { contentOf, creationDefinition, type ContentType, type Relation, type Structure, type ToolChoice } from './vocabulary';

export type Destination = { kind: 'free' } |
  { kind: 'card' | 'relation' | 'join' | 'member'; id: string };
export interface LandscapeCard {
  tool: ToolChoice;
  destination: Destination;
  position?: {placement:string; intent:import('../../view/overlay-dnd').DropIntent};
}
export type Connection = Relation & { source: string };

export function connections(doc: WorkshopDocument): Connection[] {
  const result: Connection[] = [];
  for (const [source, card] of doc.definitions) {
    for (const r of card.properties.definition?.relations ?? []) result.push({ ...r, source });
  }
  return result;
}

export function changeContent(source:string, entity:string, content:ContentType, subtype?:string) {
  const doc = readWorkshop(source);
  const d = doc.definitions.get(entity)?.properties.definition;
  if (!d || !contentOf(d)) throw new Error(t("Select a content card.", "Wähle eine Inhaltskarte."));
  if (content==='argument') subtype=undefined;
  if (content===contentOf(d) && subtype===d.subtype) return source;
  const next = creationDefinition(content,subtype);
  if (next.kind!==d.kind && (d.inferences?.length || d.assessment?.acceptance ||
    doc.cards.some(c=>c.properties.definition?.premises?.includes(entity) || c.properties.definition?.conclusion===entity))) {
    throw new Error(t("This card is part of a reconstructed inference or has an assessment. Remove the association first.", "Diese Karte ist Teil eines rekonstruierten Schlusses oder bewertet. Löse zuerst die Zuordnung."));
  }
  return reviseDefinition(source,entity,{kind:next.kind,content:next.content,subtype,
    classifications:d.classifications?.filter(key=>knownTerm(cardSubtypes[content],key)),
    role:next.kind==='statement' ? d.role : undefined,inferences:next.kind==='argument' ? d.inferences : undefined});
}

export function acceptsContent(card?: Card) {
  const d = card?.properties.definition;
  return !!d && (!!contentOf(d) || (!!d.structure && d.structure !== 'visual') || d.kind === 'inference');
}

export function reviseRelation(source: string, id: string, change: (r: Relation) => Relation | undefined) {
  const doc = readWorkshop(source);
  const links = connections(doc);
  const found = links.find(r => r.id === id);
  if (!found) throw new Error(t("This relation is missing.", "Diese Beziehung fehlt."));
  const d = doc.definitions.get(found.source)!.properties.definition!;
  const relations: Relation[] = [];
  for (const r of d.relations!) {
    if (r.id !== id) { relations.push(r); continue; }
    const next = change(r);
    if (next) relations.push(next);
    else if (links.some(link => link.onRelation && link.target === id)) {
      throw new Error(t("Remove references to this relation first.", "Löse zuerst die Bezüge auf diese Beziehung."));
    }
  }
  return reviseDefinition(source, found.source, { relations });
}

export function attach(source: string, from: string, choice: ToolChoice, dest: Destination): string {
  const doc = readWorkshop(source);
  const card = doc.definitions.get(from);
  if (!card || dest.kind === 'free') return source;
  const target = doc.definitions.get(dest.id);
  if (dest.kind === 'member') {
    return assignMember(source,card.properties.placement,dest.id);
  }
  if (!acceptsContent(card)) throw new Error(t("This card can only be grouped.", "Diese Karte kann nur gruppiert werden."));
  if (dest.kind === 'join') {
    const link = connections(doc).find(r => r.id === dest.id);
    if (!link || link.source === from || link.participants.includes(from) || link.target === from) throw new Error(t("This card already participates.", "Diese Karte ist bereits beteiligt."));
    return reviseRelation(source, link.id, r => ({ ...r, participants: [...r.participants, from] }));
  }
  if (!choice.predicate) throw new Error(t("Select a relation.", "Wähle eine Beziehung."));
  if (dest.kind === 'card' && (!acceptsContent(target) || dest.id === from)) throw new Error(t("Select another content card.", "Wähle eine andere inhaltliche Karte."));
  if (dest.kind === 'relation' && !connections(doc).some(r => r.id === dest.id)) throw new Error(t("The target relation is missing.", "Die Zielrelation fehlt."));
  const d = card.properties.definition!;
  const relation: Relation = { ...choice.predicate, id: documentIdGenerator(doc)('r-' + from + '-' + dest.id, 'relation'),
    participants: [], target: dest.id, onRelation: dest.kind === 'relation' };
  return reviseDefinition(source, from, { relations: [...d.relations ?? [], relation] });
}

function inContainer(source: string, card: Card) {
  return readWorkshop(source).cards.some(c => c.properties.definition?.structure &&
    c.node.line < card.node.line && c.node.endLine >= card.node.line);
}

export function insertContent(source: string, request: LandscapeCard, id: string): string {
  const { tool, destination } = request;
  let next = appendCard(source, '', { placement: id, entity: id, definition: creationDefinition(tool.content, tool.subtype) });
  if (tool.predicate || destination.kind !== 'card') next = attach(next,id,tool,destination);
  // One primary target sets the initial reading order, independent of direction.
  if (destination.kind === 'card') {
    const doc = readWorkshop(next);
    const target = request.position
      ? doc.cards.find(c=>c.properties.placement===request.position!.placement && c.properties.entity===destination.id)
      : doc.definitions.get(destination.id);
    if (!target) throw new Error(t("Target card missing.", "Zielkarte fehlt."));
    if (!target.properties.definition?.structure) {
      const owner = frameMembers(doc).owners.get(target.properties.placement);
      const intent = request.position?.intent;
      next = moveCard(next, id, target.properties.placement, true, false, intent?.kind==='child' ? intent.childInsertPosition : 'last');
      if (owner) next = assignMember(next,id,doc.cards.find(c=>c.properties.placement===owner)!.properties.entity);
    } else if (!tool.predicate) next = assignMember(next,id,destination.id);
  }
  if (destination.kind === 'join') {
    const doc = readWorkshop(next);
    const r = connections(doc).find(r => r.id === destination.id)!;
    const first = doc.definitions.get(r.source)!;
    if (!inContainer(next,first)) next = moveCard(next,id,first.properties.placement,false);
  }
  return next;
}

export function makeStructure(source: string, placements: ReadonlySet<string>, type: Structure, id: string) {
  const doc = readWorkshop(source);
  const selected = doc.cards.filter(c => placements.has(c.properties.placement));
  const frames = frameMembers(doc);
  const roots = selected.map(c=>c.properties.placement).filter(id =>
    !Array.from(frames.ancestors(id)).some(group=>placements.has(group)));
  if (!roots.length || selected.length !== placements.size) throw new Error(t("Select cards.", "Wähle die Karten aus."));
  const parent = frames.owners.get(roots[0]);
  if (roots.some(key=>frames.owners.get(key)!==parent)) throw new Error(t("Select cards at the same group level.", "Wähle Karten derselben Gruppenebene."));
  let next = source;
  if (parent) {
    const frame = doc.cards.find(c=>c.properties.placement===parent)!;
    const members = frame.properties.definition?.members;
    if (!members || !roots.every(key=>members.includes(key))) throw new Error(t("The children already belong to the frame.", "Die Unterkarten gehören bereits zum Rahmen."));
    next = reviseDefinition(next,frame.properties.entity,{...withoutMembers(frame.properties.definition!,placements),members:[...members.filter(key=>!placements.has(key)),id]});
  }
  return appendCard(next, '', { placement:id,entity:id,definition:{kind:'category',structure:type,label:'',members:roots} });
}

export function splitRelation(source: string, id: string) {
  const doc = readWorkshop(source);
  const r = connections(doc).find(entry => entry.id === id);
  if (!r || r.process || connections(doc).some(link => link.onRelation && link.target === id)) throw new Error(t("Other items refer to this connection.", "Dieser Zusammenhang hat eigene Bezüge."));
  let next = reviseRelation(source, id, relation => ({ ...relation, participants: [] }));
  for (const member of r.participants) next = attach(next, member, { content: 'statement', predicate: {
    family: r.family, subtype: r.subtype, sketch: r.sketch, pattern:r.pattern, weight:r.weight, direction: r.direction,
  } }, { kind: r.onRelation ? 'relation' : 'card', id: r.target });
  return next;
}

/** Only combine unambiguous parallel meanings. Never erase a referenced edge. */
export function jointSelection(links: Connection[], selected: Set<string>) {
  if (selected.size < 2) return;
  const incoming = new Set(links.filter(r => r.onRelation).map(r => r.target));
  const candidates = links.filter(r => selected.has(r.source));
  if (new Set(candidates.map(r => r.source)).size !== selected.size || candidates.length !== selected.size) return;
  const [first, ...others] = candidates;
  if (candidates.some(r => r.family !== first.family || r.subtype !== first.subtype || r.direction !== first.direction ||
    r.target !== first.target || r.onRelation !== first.onRelation || !sameLine(r,first) || r.participants.length ||
    r.caption || r.explanation || r.process || incoming.has(r.id))) return;
  return (source: string) => {
    for (const other of others) source = reviseRelation(source, other.id, () => undefined);
    return reviseRelation(source, first.id, old => ({ ...old, participants: others.map(r => r.source) }));
  };
}

export function leaveRelation(source: string, id: string, member: string): string {
  const doc = readWorkshop(source);
  const link = connections(doc).find(r => r.id === id);
  if (!link || !link.participants.length) throw new Error(t("No shared relation.", "Keine gemeinsame Beziehung."));
  if (member !== link.source) {
    return reviseRelation(source,id,r => ({ ...r, participants:r.participants.filter(p => p !== member) }));
  }
  // The first participant hosts the line in Markdown. Transfer the unchanged
  // ID to the next participant so references to the rail remain valid.
  const [next,...participants] = link.participants;
  const previous = doc.definitions.get(member)!.properties.definition!.relations!;
  const transfer = previous.find(r => r.id === id)!;
  const destination = doc.definitions.get(next)?.properties.definition;
  if (!destination) throw new Error(t("The next participant is missing.", "Der nächste Teilnehmer fehlt."));
  const removed = reviseDefinition(source,member,{ relations:previous.filter(r => r.id !== id) });
  return reviseDefinition(removed,next,{ relations:[...destination.relations ?? [],{ ...transfer,participants }] });
}
