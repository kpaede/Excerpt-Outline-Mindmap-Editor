import { t } from '../../i18n';
import { sourceNames } from './source-types';
import { parseOutline, flattenOutline } from '../../utils/outline';
import { encodeNodeContent, frontmatterEnd, outlineVersion } from '../../domain/outline-format';
import { WORKSHOP_FORMAT } from '../../constants';
import { isWorkshopNote, parseNoteProperties } from '../../integration/note-view-preference';
import type { Card, WorkshopDocument } from './model';
import { decodeArgumentCard, encodeArgumentCard } from './outline-syntax';

export const WORKSHOP_MARKER = `eome-outline-format: ${WORKSHOP_FORMAT}`;
const formatProperty = /^(?:eome-outline-format|["']eome-outline-format["'])\s*:/;
const formatField = /^((?:eome-outline-format|"eome-outline-format"|'eome-outline-format')\s*:\s*)(["']?)([\w-]+)\2(\s*(?:#.*)?)$/;

export function blankWorkshop(): string {
  return '---\neome-view: workshop\neome-outline-format: 2\n---\n';
}

function findMarker(lines: string[], expected: string) {
  const end = frontmatterEnd(lines);
  const indexes: number[] = [];
  for (let i = 1; i < end - 1; i++) if (formatProperty.test(lines[i])) indexes.push(i);
  if (indexes.length !== 1) return undefined;
  const index = indexes[0];
  const match = formatField.exec(lines[index]);
  return match?.[3] === expected ? { index, match } : undefined;
}

function changeFormat(source: string, from: string, to: string): string {
  if (source.includes('\r\n') && /(^|[^\r])\n/.test(source)) throw new Error(t("Mixed line endings; source retained.", "Uneinheitliche Zeilenumbrüche. Das Original bleibt erhalten."));
  const lines = source.split(/\r?\n/);
  const marker = findMarker(lines, from);
  if (!marker) throw new Error(t("Expected a workshop note with an unambiguous format declaration.", "Erwartet eine Werkstattnotiz mit eindeutiger Formatangabe."));
  const [, prefix, quote, , suffix] = marker.match;
  lines[marker.index] = prefix + quote + to + quote + suffix;
  return lines.join(source.includes('\r\n') ? '\r\n' : '\n');
}

export function readWorkshop(source: string): WorkshopDocument {
  if (/\r\n/.test(source) && /(^|[^\r])\n/.test(source)) throw new Error(t("Mixed line endings; source retained.", "Uneinheitliche Zeilenumbrüche. Das Original bleibt erhalten."));
  const lines = source.split(/\r?\n/);
  const end = frontmatterEnd(lines);
  const hasFormatProperty = lines.slice(1, end - 1).some(line => formatProperty.test(line));
  const implicitFormat = end > 0 && !hasFormatProperty && isWorkshopNote(parseNoteProperties(source));
  const workingSource = implicitFormat
    ? [lines[0], 'eome-outline-format: 2', ...lines.slice(1)].join(source.includes('\r\n') ? '\r\n' : '\n')
    : findMarker(lines, WORKSHOP_FORMAT) ? changeFormat(source, WORKSHOP_FORMAT, '2') : source;
  if (outlineVersion(workingSource) !== 2) throw new Error(t("Missing EOME format declaration.", "Fehlende EOME-Formatangabe."));
  const roots = parseOutline(workingSource);
  const cards: Card[] = [];
  const definitions = new Map<string, Card>();
  const placements = new Set<string>();
  const relationIds = new Set<string>();
  for (const node of flattenOutline(roots)) {
    let decoded: ReturnType<typeof decodeArgumentCard>;
    try { decoded = decodeArgumentCard(node.text); }
    catch (error) {
      const line = node.line + 1 - Number(implicitFormat);
      throw new Error(t('Line ', 'Zeile ') + `${line} · ${error instanceof Error ? error.message : t("Invalid card.", "Ungültige Karte.")}`);
    }
    const { markdown, properties } = decoded;
    if (placements.has(properties.placement)) throw new Error(t('Duplicate card placement: ', 'Doppeltes Kartenvorkommen: ') + `${properties.placement}`);
    placements.add(properties.placement);
    if (!properties.definition && node.checkbox !== 'none') throw new Error(t("Review status belongs to the card definition.", "Der Prüfstatus gehört zur Definition der Karte."));
    const card = { node, markdown, properties };
    cards.push(card);
    if (properties.definition) {
      if (definitions.has(properties.entity)) throw new Error(t('Duplicate card definition: ', 'Doppelte Kartendefinition: ') + `${properties.entity}`);
      definitions.set(properties.entity, card);
      for (const comment of properties.definition.comments ?? []) {
        if (!comment.id) continue;
        if (relationIds.has(comment.id)) throw new Error(t("Duplicate ID · ", "Doppelte Kennung · ") + comment.id);
        relationIds.add(comment.id);
      }
      for (const link of [...properties.definition.links ?? [], ...properties.definition.relations ?? []]) {
        if (relationIds.has(link.id)) throw new Error(t('Duplicate relation ID: ', 'Doppelte Beziehungskennung: ') + `${link.id}`);
        relationIds.add(link.id);
      }
    }
  }
  if ([...relationIds].some(id => definitions.has(id))) throw new Error(t("A relation ID matches a card ID.", "Eine Beziehungskennung entspricht einer Kartenkennung."));
  return { source, workingSource, implicitFormat, roots, cards, definitions };
}

/** Restore the workshop marker before committing or storing a history snapshot. */
export function finishWorkshop(workingSource: string, document: WorkshopDocument): string {
  // The format line was inserted only for EOME's parser; do not write it to notes that opt in via eome-view alone.
  const source = document.implicitFormat
    ? workingSource.replace(/^(---\r?\n)eome-outline-format: 2\r?\n/, '$1')
    : !findMarker(document.source.split(/\r?\n/), WORKSHOP_FORMAT) ? workingSource
    : changeFormat(workingSource, '2', WORKSHOP_FORMAT);
  readWorkshop(source);
  return source;
}

/** Standardise only the editable node lines. Keep headings, frontmatter,
 * fences, blank lines, line endings and the EOME hierarchy byte-for-byte. */
export function standardOutline(doc: WorkshopDocument): string {
  const newline = doc.workingSource.includes('\r\n') ? '\r\n' : '\n';
  const lines = doc.workingSource.split(newline);
  const output: string[] = [];
  let cursor = 0;
  let changed = false;
  for (const { node, properties, markdown } of doc.cards) {
    const d = properties.definition;
    // The old palette repeated the source type as a title. Show this
    // simplification only in the explicit review, never on a text edit.
    const redundant = d?.kind === 'source' && d.sourceType && sourceNames.get(d.label) === d.sourceType;
    const text = encodeArgumentCard(markdown, redundant ? { ...properties, definition: { ...d, label: '' } } : properties);
    if (text === node.text) continue;
    changed = true;
    while (cursor < node.line) output.push(lines[cursor++]);
    for (const line of encodeNodeContent(text, node.checkbox, node.indent)) output.push(line);
    cursor = node.ownEnd!;
  }
  if (!changed) return doc.source;
  while (cursor < lines.length) output.push(lines[cursor++]);
  return finishWorkshop(output.join(newline), doc);
}
