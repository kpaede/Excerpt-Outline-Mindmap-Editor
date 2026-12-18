import { t } from '../../i18n';
import { documentIdGenerator } from './card-ids';
import { generatedWords } from './card-language';
import type { WorkshopSnapshot } from './controller';
import { deleteCards } from './delete-cards';
import { parentClaim, treeKinds } from './grouping';
import { jointMembers } from './joint-layout';
import type { Card, Definition } from './model';
import { appendCard, assignDrafts, moveCard, reviseDefinition } from './operations';
import { premiseTarget } from './premise-target';
import { stanceOf } from './relation-edit';

type JointStance = NonNullable<Definition['stance']>;
export interface JointAction {
  label: string;
  select: string;
  apply: (source: string) => string;
}

function contains(a: Card, b: Card) {
  return a.node.line <= b.node.line && a.node.endLine >= b.node.line;
}

/** Never silently replace a different target, an explicitly named link or a separate rating. */
export function combine(snapshot: WorkshopSnapshot, placements: ReadonlySet<string>): JointAction | undefined {
  const { document: doc } = snapshot;
  const cards = doc.cards.filter(c => placements.has(c.properties.placement));
  if (cards.length < 2 || cards.length !== placements.size) return;
  let stance: JointStance | undefined;
  let conclusion: Card | undefined;
  let existing: Card | undefined;
  let container: Card | undefined;
  const parts: Card[] = [];
  for (const card of cards) {
    const { definition: d, draft } = card.properties;
    if (!d || draft) return;
    const match = premiseTarget(doc, card);
    if (!match) return;
    const group = 'step' in match ? match.step : undefined;
    if (group && (existing || group !== card || !jointMembers(snapshot, group))) return;
    const target = 'step' in match ? doc.definitions.get(d.conclusion!) : match.conclusion;
    const role = stanceOf(d, d.links?.[0]);
    if (!target || !role || role === 'undercut' || (stance && role !== stance) ||
        (conclusion && target !== conclusion) || (!group && d.assessment?.strength)) return;
    const parent = treeKinds(doc).parents.get(card.node.line);
    if (!parent || parentClaim(doc, card) !== target || (container && container !== parent)) return;
    container = parent;
    if (group) existing = group;
    else parts.push(card);
    stance = role;
    conclusion = target;
  }
  if (!stance || !conclusion || !parts.length) return;
  const step = existing?.properties.entity ?? documentIdGenerator(doc)(generatedWords(doc.source)('Schluss'), 'step');
  const select = existing?.properties.placement ?? step;
  const premises = [...existing?.properties.definition?.premises ?? [], ...parts.map(c => c.properties.entity)];
  const definition: Definition = { kind: 'inference', label: '', stance, conclusion: conclusion.properties.entity, premises };
  return {
    label: existing ? t("Add as premise", "Als Prämisse ergänzen") : t("Link as premises", "Als Prämissen verbinden"), select,
    apply(source) {
      let next = source;
      if (existing) next = reviseDefinition(next, step, { premises });
      else {
        next = appendCard(next, '', { placement: step, entity: step, definition });
        next = moveCard(next, step, parts[0].properties.placement, false, true);
      }
      for (const { properties: p } of parts) {
        next = reviseDefinition(next, p.entity, { links: [], role: undefined });
        next = moveCard(next, p.placement, select, true);
      }
      return next;
    },
  };
}

/** Dropping several unassigned statements together gives them one explicit target. */
export function jointReason(snapshot: WorkshopSnapshot, placements: ReadonlySet<string>, target: Card): JointAction | undefined {
  const { document: doc } = snapshot;
  if (target.properties.definition?.kind !== 'statement') return;
  const cards = doc.cards.filter(c => placements.has(c.properties.placement));
  if (cards.length < 2 || cards.length !== placements.size || cards.some((card, i) => {
    const { definition: d, entity } = card.properties;
    return d?.kind !== 'statement' || d.role || d.links?.length || d.assessment?.strength ||
      treeKinds(doc).premises.has(entity) ||
      contains(card, target) || (i > 0 && contains(cards[i - 1], card));
  })) return;
  const step = documentIdGenerator(doc)(generatedWords(doc.source)('Schluss'), 'step');
  const premises = cards.map(c => c.properties.entity);
  const conclusion = target.properties.entity;
  return { label: t("Add as a joint reason", "Als gemeinsamen Grund anfügen"), select: step, apply(source) {
    let next = assignDrafts(source, [...premises, conclusion]);
    next = appendCard(next, '', { entity: step, placement: step, definition: {
      kind: 'inference', label: '', stance: 'support', premises, conclusion,
    } });
    next = moveCard(next, step, target.properties.placement, true);
    for (const card of cards) next = moveCard(next, card.properties.placement, step, true);
    return next;
  } };
}

/** Split only when removing the wrapper would lose no data or references. */
export function separate(snapshot: WorkshopSnapshot, placement: string): JointAction | undefined {
  const { document: doc } = snapshot;
  const card = doc.cards.find(c => c.properties.placement === placement);
  const d = card?.properties.definition;
  if (!card || card.markdown || !d?.stance || d.label || !jointMembers(snapshot, card) || card.node.checkbox !== 'none') return;
  const { entity } = card.properties;
  const members = d.premises!.map(id => doc.definitions.get(id)!);
  if (parentClaim(doc, card)?.properties.entity !== d.conclusion ||
      card.node.children.length !== members.length || !members.every(c => !c.properties.definition?.role && card.node.children.includes(c.node)) ||
      Object.keys(d).some(k => !['kind', 'label', 'stance', 'premises', 'conclusion'].includes(k)) ||
      Object.keys(card.properties).some(k => !['entity', 'placement', 'definition'].includes(k)) ||
      doc.cards.some(c => c !== card && c.properties.entity === entity) ||
      snapshot.graph.edges.some(e => (e.target === entity && e.kind !== 'premise') || (e.source === entity && e.kind !== 'conclusion'))) return;
  const stance = d.stance;
  const kind = stance === 'support' ? 'support' : 'attack';
  const role = stance === 'reply' ? 'reply' : stance === 'attack' ? 'objection' : undefined;
  return { label: t("Separate premises", "Prämissen trennen"), select: members[0].properties.placement, apply(source) {
    let next = deleteCards(source, new Set([placement]));
    for (const member of members) {
      const id = member.properties.entity;
      next = reviseDefinition(next, id, { role, links: [{ kind, target: d.conclusion!, id: 'r-' + id + '-' + kind + '-' + d.conclusion }] });
    }
    return next;
  } };
}
