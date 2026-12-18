import { t, localizedLabels } from '../../i18n';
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
export const relationLabels = localizedLabels(() => ({
  support: t("Reason", "Grund"), attack: t("Objection", "Einwand"), undercut: t("Undercutting objection", "Schlusskritik"),
  evidence: t("supports with evidence", "belegt"), annotation: t("comments on", "kommentiert"), assesses: t("assesses", "prüft"), 'essay-for': t("elaborates", "formuliert aus"),
  premise: t("linked premise", "gemeinsame Prämisse"), conclusion: t("infers", "folgert"),
}));

export function projectWorkshop(source: string | WorkshopDocument, editable = false) {
  const doc = typeof source === 'string' ? readWorkshop(source) : source;
  const edges: ProjectedEdge[] = [];
  const diagnostics: { entity: string; message: string; link?: string }[] = [];
  const issue = (entity: string, message: string, link?: string) => {
    diagnostics.push({ entity, message: '[' + entity + '] · ' + message, link });
  };
  const checkTarget = (from: string, target: string, expected?: Kind[], link?: string): Card | undefined => {
    const card = doc.definitions.get(target);
    if (!card) issue(from, t("Missing reference [", "Fehlender Bezug [") + target + ']', link);
    else if (expected && !expected.includes(card.properties.definition!.kind)) {
      if (!editable) throw new Error(t('Invalid target kind: ', 'Unzulässiger Zieltyp: ') + `${from} → ${target}`);
      issue(from, t("Incompatible target [", "Unpassendes Ziel [") + target + ']', link);
      return;
    }
    return card;
  };
  for (const [entity, card] of doc.definitions) {
    const d = card.properties.definition!;
    if (d.kind === 'inference') {
      for (const premise of d.premises!) {
        if (checkTarget(entity, premise, ['statement'])) edges.push({ id: `${entity}:premise:${premise}`,
          source: premise, target: entity, kind: 'premise', label: d.premises!.length > 1 ? relationLabels.premise : t("Premise", "Prämisse"), layer: 'inferential' });
      }
      if (checkTarget(entity, d.conclusion!, ['statement'])) edges.push({ id: `${entity}:conclusion`,
        source: entity, target: d.conclusion!, kind: 'conclusion',
        label: d.stance === 'reply' ? t("Reply", "Erwiderung") : d.stance ? relationLabels[d.stance] : relationLabels.conclusion,
        layer: 'inferential' });
    }
    for (const inference of d.inferences ?? []) {
      if (checkTarget(entity, inference, ['inference'])) edges.push({ id: `${entity}:step:${inference}`,
        source: inference, target: entity, kind: 'reconstruction', label: t("Step in argument", "Schritt im Argument"), layer: 'inferential' });
    }
    const allowed = linkKindsFor(d.kind);
    const seen = new Set<string>();
    if (!card.properties.draft && !d.links?.length && (['source', 'note', 'comment', 'criterion', 'essay'].includes(d.kind) ||
        d.role === 'objection' || d.role === 'reply')) issue(entity, t("No target assigned yet", "Noch kein Ziel zugeordnet"));
    for (const link of d.links ?? []) {
      const dialectical = ['support', 'attack', 'undercut'].includes(link.kind);
      const key = link.kind + ':' + link.target;
      if (!allowed.includes(link.kind) || entity === link.target || seen.has(key)) {
        const problem = seen.has(key) ? t("Duplicate reference", "Doppelter Bezug") : entity === link.target ? t("Self-reference", "Selbstbezug") : t("Incompatible relation", "Unpassende Beziehung");
        if (!editable) throw new Error(problem);
        issue(entity, problem + ' [' + link.target + ']', link.id);
        continue;
      }
      seen.add(key);
      if (checkTarget(entity, link.target, targets[link.kind], link.id)) {
        edges.push({ id: link.id, source: entity, target: link.target, kind: link.kind,
          label: link.caption || (d.role === 'reply' && link.kind === 'attack' ? t("Reply", "Erwiderung") : relationLabels[link.kind]), layer: dialectical ? 'dialectical' : 'work' });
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
    if (d.stance === 'attack' || d.stance === 'reply') throw new Error(t("Joint objections and replies cannot be exported as an affirmative inference.", "Gemeinsame Einwände und Erwiderungen lassen sich nicht als bejahender Schluss exportieren."));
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
    `### ${card.entity} · ${card.definition?.kind ?? t("missing", "fehlend")}`,
    card.markdown,
    ...(card.reviewed ? [t("Review: complete", "Prüfung: erledigt")] : []),
    ...[card.definition?.context, card.definition?.citation].filter(Boolean),
    ...(card.definition?.relations ?? []).map(r => relationLines(r).join('\n')),
    ...Object.entries(card.definition?.assessment ?? {}).map(([facet, value]) => {
      const label = { acceptance: t("Acceptance", "Akzeptanz"), strength: t("Inferential strength", "Schlussstärke"), reliability: t("Reliability", "Zuverlässigkeit") }[facet] ?? facet;
      return `${label}: ${value}`;
    }),
    ...(card.definition?.comments ?? []).map(comment => t("Comment", "Kommentar") + (comment.done ? ' ✓' : '') + (comment.verdict ? ' (' + comment.verdict + ')' : '') + ': ' + comment.text),
    ...(card.definition?.role ? [t('Role: ', 'Rolle: ') + `${card.definition.role}`] : []),
    ...(card.definition?.sourceType ? [t('Source type: ', 'Quellenart: ') + `${sourceLabel(card.definition.sourceType)}`] : []),
    ...(card.draft ? [t("Draft", "Freier Entwurf")] : []),
  ].join('\n\n'));
  const relations = projection.edges.map(edge => `- ${edge.source} → ${edge.target}: ${edge.label}`);
  return [...cards, t("### Relations", "### Beziehungen"), ...relations,
    ...projection.diagnostics.map(item => t('Issue (', 'Hinweis (') + `${item.entity}): ${item.message}`)].join('\n\n');
}
