import type { Card, WorkshopDocument } from './model';
import { appendCard, moveCard, reviseDefinition } from './operations';
import { generatedWords } from './card-language';

type PremiseTarget = { step: Card } | { reason: Card; conclusion: Card };

/** A single support can be made joint by explicitly adding a co-premise.
 * Shared premises and named relations require an explicit choice of step. */
export function premiseTarget(doc: WorkshopDocument, card: Card): PremiseTarget | undefined {
  const d = card.properties.definition;
  if (d?.kind === 'inference') return { step: card };
  if (d?.kind !== 'statement' || d.role === 'thesis') return;
  const steps = doc.cards.filter(other => other.properties.definition?.premises?.includes(card.properties.entity));
  if (steps.length) return steps.length === 1 && !d.links?.length ? { step: steps[0] } : undefined;
  const link = d.links?.[0];
  if (d.links?.length !== 1 || !link || !['support', 'attack'].includes(link.kind) || link.explicitId || link.target === card.properties.entity) return;
  const conclusion = doc.definitions.get(link.target);
  if (conclusion?.properties.definition?.kind !== 'statement') return;
  return { reason: card, conclusion };
}

export function addPremise(source: string, match: PremiseTarget, id: string, nextId: (label: string, fallback: string) => string): string {
  if ('step' in match) {
    const { entity, definition, placement } = match.step.properties;
    const updated = reviseDefinition(source, entity, { premises: [...definition!.premises!, id] });
    return moveCard(updated, id, placement, true);
  }
  const { reason, conclusion } = match;
  const step = nextId(generatedWords(source)('Schluss'), 'step');
  const d = reason.properties.definition!;
  const stance = d.links![0].kind === 'support' ? 'support' : d.role === 'reply' ? 'reply' : 'attack';
  // Acceptance belongs to the individual premise, strength to the shared inference.
  const { strength, ...assessment } = d.assessment ?? {};
  let next = reviseDefinition(source, reason.properties.entity, { links: [], role: undefined, assessment });
  next = appendCard(next, '', { entity: step, placement: step, definition: {
    kind: 'inference', label: '', stance, assessment: strength ? { strength } : undefined, premises: [reason.properties.entity, id], conclusion: conclusion.properties.entity,
  } });
  next = moveCard(next, step, reason.properties.placement, false, true);
  next = moveCard(next, reason.properties.placement, step, true);
  return moveCard(next, id, step, true);
}
