import { relationLines } from './relation-syntax';
import type { Card, Kind, LinkKind, WorkshopDocument } from './model';
import { linkKindsFor, targets } from './attachment-rules';
import { sourceLabel } from './source-types';
import { readWorkshop } from './codec';

export interface ProjectedEdge {
  id: string;
  source: string;
  target: string;
  kind: LinkKind | 'premise' | 'conclusion' | 'reconstruction';
  label: string;
  /** Never inferred from EOME parent/child direction. */
  layer: 'inferential' | 'dialectical' | 'work';
}
export const relationLabels = {
  support: 'Grund', attack: 'Einwand', undercut: 'Schlusskritik',
  evidence: 'belegt', annotation: 'kommentiert', assesses: 'prüft', 'essay-for': 'formuliert aus',
  premise: 'gemeinsame Prämisse', conclusion: 'folgert',
};

export function projectWorkshop(source: string | WorkshopDocument, editable = false) {
  const doc = typeof source === 'string' ? readWorkshop(source) : source;
  const edges: ProjectedEdge[] = [];
  const diagnostics: { entity: string; message: string; link?: string }[] = [];
  const issue = (entity: string, message: string, link?: string) => {
    diagnostics.push({ entity, message: '[' + entity + '] · ' + message, link });
  };
  const checkTarget = (from: string, target: string, expected?: Kind[], link?: string): Card | undefined => {
    const card = doc.definitions.get(target);
    if (!card) issue(from, 'Fehlender Bezug [' + target + ']', link);
    else if (expected && !expected.includes(card.properties.definition!.kind)) {
      if (!editable) throw new Error(`Invalid target kind: ${from} → ${target}`);
      issue(from, 'Unpassendes Ziel [' + target + ']', link);
      return;
    }
    return card;
  };
  for (const [entity, card] of doc.definitions) {
    const d = card.properties.definition!;
    if (d.kind === 'inference') {
      for (const premise of d.premises!) {
        if (checkTarget(entity, premise, ['statement'])) edges.push({ id: `${entity}:premise:${premise}`,
          source: premise, target: entity, kind: 'premise', label: d.premises!.length > 1 ? relationLabels.premise : 'Prämisse', layer: 'inferential' });
      }
      if (checkTarget(entity, d.conclusion!, ['statement'])) edges.push({ id: `${entity}:conclusion`,
        source: entity, target: d.conclusion!, kind: 'conclusion',
        label: d.stance === 'reply' ? 'Erwiderung' : d.stance ? relationLabels[d.stance] : relationLabels.conclusion,
        layer: 'inferential' });
    }
    for (const inference of d.inferences ?? []) {
      if (checkTarget(entity, inference, ['inference'])) edges.push({ id: `${entity}:step:${inference}`,
        source: inference, target: entity, kind: 'reconstruction', label: 'Schritt im Argument', layer: 'inferential' });
    }
    const allowed = linkKindsFor(d.kind);
    const seen = new Set<string>();
    if (!card.properties.draft && !d.links?.length && (['source', 'note', 'comment', 'criterion', 'essay'].includes(d.kind) ||
        d.role === 'objection' || d.role === 'reply')) issue(entity, 'Noch kein Ziel zugeordnet');
    for (const link of d.links ?? []) {
      const dialectical = ['support', 'attack', 'undercut'].includes(link.kind);
      const key = link.kind + ':' + link.target;
      if (!allowed.includes(link.kind) || entity === link.target || seen.has(key)) {
        const problem = seen.has(key) ? 'Doppelter Bezug' : entity === link.target ? 'Selbstbezug' : 'Unpassende Beziehung';
        if (!editable) throw new Error(problem);
        issue(entity, problem + ' [' + link.target + ']', link.id);
        continue;
      }
      seen.add(key);
      if (checkTarget(entity, link.target, targets[link.kind], link.id)) {
        edges.push({ id: link.id, source: entity, target: link.target, kind: link.kind,
          label: link.caption || (d.role === 'reply' && link.kind === 'attack' ? 'Erwiderung' : relationLabels[link.kind]), layer: dialectical ? 'dialectical' : 'work' });
      }
    }
  }
  for (const card of doc.cards) {
    if (!card.properties.definition) checkTarget(card.properties.entity, card.properties.entity);
  }
  const cards = doc.cards.map(card => {
    const definition = doc.definitions.get(card.properties.entity);
    return { placement: card.properties.placement, entity: card.properties.entity,
      markdown: definition?.markdown ?? card.markdown,
      definition: definition?.properties.definition,
      reviewed: definition?.node.checkbox === 'checked', draft: card.properties.draft ?? false,
      offset: card.properties.offset, position: card.properties.position };
  });
  const orphanTexts = [...doc.definitions.values()].filter(card =>
    ['essay', 'note', 'comment', 'criterion'].includes(card.properties.definition!.kind) &&
    (!card.properties.definition!.links?.length || card.properties.definition!.links.some(link => !doc.definitions.has(link.target))) && !card.properties.definition!.essayPart)
    .map(card => card.properties.entity);
  return { cards, edges, diagnostics, orphanTexts };
}

/** RFC-shaped asserted subset, not a complete RFC validator or a 2.x model. */
export function assertedCore(doc: WorkshopDocument) {
  const statements: { id: string; text: string }[] = [];
  const arguments_: { id: string; inferences: string[] }[] = [];
  const inferences: { id: string; premises: string[]; conclusion: string }[] = [];
  const relations: { id: string; kind: LinkKind; source: string; target: string }[] = [];
  // Validate endpoint sorts before claiming an inferential/dialectical mapping.
  projectWorkshop(doc);
  for (const [id, card] of doc.definitions) {
    const d = card.properties.definition!;
    if (d.kind === 'statement') statements.push({ id, text: card.markdown });
    if (d.kind === 'argument') arguments_.push({ id, inferences: [...d.inferences ?? []] });
    if (d.stance === 'attack' || d.stance === 'reply') throw new Error('Gemeinsame Einwände und Erwiderungen lassen sich nicht als bejahender Schluss exportieren.');
    if (d.kind === 'inference') inferences.push({ id, premises: [...d.premises!], conclusion: d.conclusion! });
    for (const link of d.links ?? []) {
      if (['support', 'attack', 'undercut'].includes(link.kind)) relations.push({ id: link.id, kind: link.kind, source: id, target: link.target });
    }
  }
  return { statements, arguments: arguments_, inferences, relations };
}

/** Readable probe export; a future SVG/Embed adapter must use the same edges. */
export function exportReadableMarkdown(source: string): string {
  const projection = projectWorkshop(source);
  const cards = projection.cards.map(card => [
    `### ${card.entity} · ${card.definition?.kind ?? 'fehlend'}`,
    card.markdown,
    ...(card.reviewed ? ['Prüfung: erledigt'] : []),
    ...[card.definition?.context, card.definition?.citation].filter(Boolean),
    ...(card.definition?.relations ?? []).map(r => relationLines(r).join('\n')),
    ...Object.entries(card.definition?.assessment ?? {}).map(([facet, value]) => {
      const label = { acceptance: 'Akzeptanz', strength: 'Schlussstärke', reliability: 'Zuverlässigkeit' }[facet] ?? facet;
      return `${label}: ${value}`;
    }),
    ...(card.definition?.comments ?? []).map(comment => 'Kommentar' + (comment.done ? ' ✓' : '') + (comment.verdict ? ' (' + comment.verdict + ')' : '') + ': ' + comment.text),
    ...(card.definition?.role ? [`Rolle: ${card.definition.role}`] : []),
    ...(card.definition?.sourceType ? [`Quellenart: ${sourceLabel(card.definition.sourceType)}`] : []),
    ...(card.draft ? ['Freier Entwurf'] : []),
  ].join('\n\n'));
  const relations = projection.edges.map(edge => `- ${edge.source} → ${edge.target}: ${edge.label}`);
  return [...cards, '### Beziehungen', ...relations,
    ...projection.diagnostics.map(item => `Hinweis (${item.entity}): ${item.message}`)].join('\n\n');
}
