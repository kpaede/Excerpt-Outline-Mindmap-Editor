import { t } from '../../i18n';
import { readWorkshop } from './codec';
import { assertedCore } from './projection';

/** Deliberately narrow common syntax sample, NOT an importer or lossless export. */
export function exportArgdownSample(source: string): { text: string; omissions: string[] } {
  const doc = readWorkshop(source);
  const core = assertedCore(doc);
  core.statements = core.statements.filter(statement => !doc.definitions.get(statement.id)?.properties.draft);
  if (core.relations.some(relation => relation.kind === 'undercut')) throw new Error(t("Undercut meaning differs between 2.x and RFC; choose a profile before exporting.", "Schlusskritik hat in 2.x und im RFC unterschiedliche Bedeutungen. Wähle vor dem Export ein Profil."));
  const statements = new Map(core.statements.map(statement => [statement.id, statement.text]));
  for (const text of statements.values()) {
    // The sample intentionally avoids inventing an encoding for block Markdown,
    // tags, data, mentions, comments, escaped text or arbitrary inline syntax.
    if (!/^[\p{L}\p{N} ,.!?;:–—()]+$/u.test(text)) throw new Error(t("Statement content exceeds the plain inline subset; source retained.", "Die Aussage überschreitet den unterstützten Inline-Umfang. Das Original bleibt erhalten."));
  }
  const blocks = core.statements.map(statement => `[${statement.id}]: ${statement.text}`);
  for (const argument of core.arguments) {
    if (argument.inferences.length > 1) throw new Error(t("Multi-step export is outside this sample.", "Der Export mehrerer Schritte ist in dieser Vorschau nicht verfügbar."));
    if (!argument.inferences.length) { blocks.push(`<${argument.id}>`); continue; }
    const inference = core.inferences.find(inference => inference.id === argument.inferences[0]);
    if (!inference || inference.premises.some(id => !statements.has(id)) || !statements.has(inference.conclusion)) throw new Error(t("Incomplete reconstruction.", "Unvollständige Rekonstruktion."));
    if (inference.premises.includes(inference.conclusion)) throw new Error(t("Circular reconstruction outside sample.", "Zirkuläre Rekonstruktionen werden in dieser Vorschau nicht unterstützt."));
    blocks.push([`<${argument.id}>`, '',
      ...inference.premises.map((premise, i) => `(${i + 1}) [${premise}]`),
      '----', `(${inference.premises.length + 1}) [${inference.conclusion}]`].join('\n'));
  }
  if (core.inferences.some(inference => core.arguments.filter(argument => argument.inferences.includes(inference.id)).length !== 1)) {
    throw new Error(t("Shared or standalone inference export is outside this sample.", "Gemeinsame oder eigenständige Schlüsse werden in dieser Vorschau nicht exportiert."));
  }
  const node = (id: string) => statements.has(id) ? `[${id}]` : `<${id}>`;
  for (const relation of core.relations) {
    const nodeIds = new Set([...core.statements, ...core.arguments].map(node => node.id));
    if (!nodeIds.has(relation.source) || !nodeIds.has(relation.target)) throw new Error(t("Missing or omitted relation endpoint.", "Ein Endpunkt der Beziehung fehlt oder wurde ausgelassen."));
    blocks.push(`${node(relation.source)}\n  ${relation.kind === 'support' ? '+>' : '->'} ${node(relation.target)}`);
  }
  return { text: blocks.join('\n\n') + '\n', omissions: [
    ...([...doc.definitions.values()].some(c => c.properties.definition?.relations?.length)
      ? [t("Conceptual relations, linked premises and processes", "Beziehungen der Denklandschaft, gemeinsame Schienen und Prozesse")] : []),
    t("Markdown for sources, comments, criteria, essay paragraphs and drafts, including their links", "Markdown für Quellen, Kommentare, Kriterien, Essay und freie Entwürfe samt Zuordnungen"),
    t("Assessments, review status, roles, free positions and card placements", "Bewertungen, Prüferledigung, Rollen, freie Positionen und Kartenplatzierungen"),
    t("Display names, argument and inference descriptions, and extension data", "Anzeigenamen, Argumentbeschreibungen, Inferenzbeschreibungen und Erweiterungsdaten"),
    t("Stable inference and relation identifiers (not encoded in this syntax preview)", "Dauerhafte Inferenz- und Beziehungskennungen (in dieser Syntaxprobe nicht kodiert)"),
  ] };
}
