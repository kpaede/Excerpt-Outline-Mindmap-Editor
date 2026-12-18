import { t } from '../../i18n';
import type { Card, Kind, WorkshopDocument } from './model';

/** A category affects Markdown placement only. Follow the folder chain to
 * find the claim that a reason in the folder actually addresses. */
function indexTrees(doc: WorkshopDocument) {
  const premises = new Set<string>();
  const parents = new Map<number, Card>();
  for (const card of doc.cards) {
    for (const child of card.node.children) parents.set(child.line, card);
    for (const id of card.properties.definition?.premises ?? []) premises.add(id);
  }
  return { premises, parents };
}
const trees = new WeakMap<WorkshopDocument, ReturnType<typeof indexTrees>>();
export function treeKinds(doc: WorkshopDocument) {
  let index = trees.get(doc);
  if (!index) { index = indexTrees(doc); trees.set(doc, index); }
  return index;
}

export function categoryOwner(doc: WorkshopDocument, card?: Card): Card | undefined {
  const { parents } = treeKinds(doc);
  while (card?.properties.definition?.kind === 'category' && !card.properties.definition.structure) card = parents.get(card.node.line);
  return card;
}

export function parentClaim(doc: WorkshopDocument, card: Card) {
  return categoryOwner(doc, treeKinds(doc).parents.get(card.node.line));
}

export function acceptsBranch(_doc: WorkshopDocument, parent: Card, kind: Kind): boolean {
  const d = parent.properties.definition;
  if (!d) return false;
  if (kind === 'comment') return d.kind !== 'essay';
  if (kind === 'note') return ['statement', 'category', 'source', 'argument'].includes(d.kind);
  if (kind === 'category') return ['statement', 'argument', 'category'].includes(d.kind);
  if (d.kind === 'category') return kind === 'statement' || kind === 'argument' || kind === 'inference';
  return true;
}

export const groupingHint = () => t('Drop the folder under a thesis, statement or another folder.', 'Lege den Ordner unter einer These, einer Aussage oder einem anderen Ordner ab.');
