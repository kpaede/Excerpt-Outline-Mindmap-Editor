import { parentClaim } from './grouping';
import type { WorkshopSnapshot } from './controller';
import type { MapCard } from './map-layout';
import { reviseDefinition } from './operations';
import { quickCards, type QuickCard } from './quick-add';
import { changeStance, stanceOf, type Stance } from './relation-edit';

const types = new Map<QuickCard, Stance>([
  [quickCards.reason, 'support'], [quickCards.objection, 'attack'],
  [quickCards.reply, 'reply'], [quickCards.critique, 'undercut'],
]);

/** The palette and the target picker must address the same specific edge. */
export function selectionContext(snapshot: WorkshopSnapshot, card: MapCard, selectedEdge?: string) {
  const { graph, document } = snapshot;
  const current = document.definitions.get(card.entity);
  const definition = current?.properties.definition;
  if (!current || !definition) return;
  const clicked = graph.edges.find(edge => edge.id === selectedEdge && edge.source === card.entity);
  const member = graph.edges.filter(edge => edge.source === card.entity && edge.kind === 'premise');
  const step = clicked?.kind === 'premise' ? clicked.target : member.length === 1 && !definition.links?.length ? member[0].target : undefined;
  const subject = step && document.definitions.get(step) || current;
  const d = subject.properties.definition!;
  const entity = subject.properties.entity;
  const links = d.links ?? [];
  const link = links.find(link => link.id === selectedEdge) ?? links[0];
  const parent = parentClaim(document, current);
  const structural = !link && !step && definition.kind === 'statement' && !definition.role && !card.draft &&
    ['statement', 'argument'].includes(parent?.properties.definition?.kind ?? '') ? parent?.properties.entity : undefined;
  const target = link?.target ?? d.conclusion ?? structural;
  const targetKind = target && document.definitions.get(target)?.properties.definition?.kind;
  const stance = stanceOf(d, link);
  const editable = clicked?.kind !== 'reconstruction' && (d.kind === 'source' ||
    (!!targetKind && ['statement', 'argument', 'inference'].includes(d.kind) && d.role !== 'thesis'));
  const selected = (item: QuickCard) => {
    if (item.kind === 'source') return d.kind === 'source' && (d.sourceType || 'source') === (item.sourceType ?? 'source');
    if (item === quickCards.premise) return !!step;
    if (types.has(item)) return stance === types.get(item);
    if (item === quickCards.draft) return card.draft;
    if (item === quickCards.statement) return d.kind === 'statement' && !d.role && !step && !stance && !card.draft;
    return item.kind === d.kind && item.kind !== 'statement';
  };
  const change = (item: QuickCard) => {
    if (!editable) return;
    if (d.kind === 'source') {
      if (item.kind === 'source') return (source: string) => reviseDefinition(source, entity, { sourceType: item.sourceType });
      return;
    }
    const choice = types.get(item);
    if (!choice || (choice === 'undercut' && targetKind !== 'argument') ||
        (choice === 'reply' && (d.kind === 'argument' || links.length > 1))) return;
    return (source: string) => changeStance(source, entity, choice, link?.id, structural);
  };
  return { clicked, subject, d, entity, links, link, step, target, targetKind, editable, selected, change };
}
