import { t } from '../../i18n';
import { deleteNodeInText, moveSubtreeInText, setNodeCheckboxInText, writeNodeInText } from '../../domain/mindmap-file';
import { encodeNodeContent } from '../../domain/outline-format';
import { type Card, type Definition, type Properties } from './model';
import { encodeArgumentCard } from './outline-syntax';
import { finishWorkshop, readWorkshop } from './codec';

function cardAt(cards: Card[], placement: string): Card {
  const card = cards.find(card => card.properties.placement === placement);
  if (!card) throw new Error(t('Unknown placement: ', 'Unbekanntes Kartenvorkommen: ') + `${placement}`);
  return card;
}

/** Structural arrangement only. Logical changes require a separate explicit action. */
export function moveCard(source: string, placement: string, target: string, asChild: boolean, before = false, position: 'first' | 'last' = 'last'): string {
  const doc = readWorkshop(source);
  return finishWorkshop(moveSubtreeInText(doc.workingSource, cardAt(doc.cards, placement).node,
    cardAt(doc.cards, target).node, asChild, position, before ? 'before' : 'after'), doc);
}

export function changePlacement(source: string, placement: string, changes: Pick<Properties, 'draft' | 'position' | 'offset'>): string {
  const doc = readWorkshop(source);
  const card = cardAt(doc.cards, placement);
  const location = 'position' in changes || 'offset' in changes ? { position: undefined, offset: undefined } : {};
  return finishWorkshop(writeNodeInText(doc.workingSource, card.node, encodeArgumentCard(card.markdown, { ...card.properties, ...location, ...changes })), doc);
}

export function assignDrafts(source: string, entities: Iterable<string>): string {
  const doc = readWorkshop(source);
  let next = source;
  for (const entity of new Set(entities)) {
    const card = doc.definitions.get(entity);
    if (card?.properties.draft) next = changePlacement(next, card.properties.placement, { draft: false, position: undefined });
  }
  return next;
}

export function editEntity(source: string, entity: string, markdown: string): string {
  const doc = readWorkshop(source);
  const card = doc.definitions.get(entity);
  if (!card) throw new Error(t("Missing definition.", "Fehlende Definition."));
  return finishWorkshop(writeNodeInText(doc.workingSource, card.node, encodeArgumentCard(markdown, card.properties)), doc);
}

export function reviseDefinition(source: string, entity: string, changes: Partial<Definition>): string {
  const doc = readWorkshop(source);
  const card = doc.definitions.get(entity);
  if (!card) throw new Error(t("Missing definition.", "Fehlende Definition."));
  const properties = { ...card.properties, definition: { ...card.properties.definition!, ...changes } };
  return finishWorkshop(writeNodeInText(doc.workingSource, card.node, encodeArgumentCard(card.markdown, properties)), doc);
}

export function reviewEntity(source: string, entity: string, checked: boolean): string {
  const doc = readWorkshop(source);
  const card = doc.definitions.get(entity);
  if (!card) throw new Error(t("Missing definition.", "Fehlende Definition."));
  return finishWorkshop(setNodeCheckboxInText(doc.workingSource, card.node, checked ? 'checked' : 'unchecked'), doc);
}

/** Append durably before any argumentative assignment is made. */
export function appendCard(source: string, markdown: string, properties: Properties): string {
  const doc = readWorkshop(source);
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const content = encodeNodeContent(encodeArgumentCard(markdown, properties), 'none', '').join(newline);
  const separator = doc.workingSource.endsWith(newline) ? '' : newline;
  return finishWorkshop(doc.workingSource + separator + content + newline, doc);
}

export function reuseEntity(source: string, entity: string, placement: string): string {
  if (!readWorkshop(source).definitions.has(entity)) throw new Error(t("Missing definition.", "Fehlende Definition."));
  return appendCard(source, `↪ ${entity}`, { placement, entity });
}

/** Small proof: independent copy of a single statement, not a subtree/template copier. */
export function copyStatement(source: string, entity: string, newEntity: string, placement: string): string {
  const doc = readWorkshop(source);
  const original = doc.definitions.get(entity);
  if (!original || original.properties.definition?.kind !== 'statement') throw new Error(t("Only statement copies are implemented in this probe.", "In dieser Vorschau können nur Aussagen kopiert werden."));
  if (doc.definitions.has(newEntity) || newEntity === entity) throw new Error(t("A copy needs a fresh entity identity.", "Eine Kopie braucht eine eigene Kennung."));
  // Unknown data may contain references. Preserve on editing/moving, but do not
  // invent a remapping when copying. Refuse rather than silently corrupt it.
  const p = original.properties;
  const d = p.definition!;
  if (Object.keys(p).some(key => !['placement', 'entity', 'definition', 'draft', 'position'].includes(key)) ||
    Object.keys(d).some(key => !['kind', 'label', 'role', 'assessment'].includes(key))) {
    throw new Error(t("Copy with relations or unknown extension data requires an explicit remapping policy.", "Kopien mit Beziehungen oder unbekannten Erweiterungsdaten benötigen eine explizite Neuzuordnung."));
  }
  const definition = { ...d, assessment: d.assessment ? { ...d.assessment } : undefined };
  return appendCard(source, original.markdown, { placement, entity: newEntity, definition, draft: true });
}

/** Removing a leaf leaves its attached texts visible under missing references. */
export function removeLeaf(source: string, placement: string): string {
  const doc = readWorkshop(source);
  const card = cardAt(doc.cards, placement);
  if (card.node.children.length) throw new Error(t("Move the children before removing this card.", "Verschiebe die Unterkarten vor dem Entfernen dieser Karte."));
  return finishWorkshop(deleteNodeInText(doc.workingSource, card.node), doc);
}
