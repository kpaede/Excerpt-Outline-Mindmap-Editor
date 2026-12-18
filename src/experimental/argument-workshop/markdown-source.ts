import { t } from '../../i18n';
import { encodeNodeContent, frontmatterEnd, outlineVersion } from '../../domain/outline-format';
import { previewMigration } from '../../domain/outline-migration';
import { flattenOutline, isOutlineCompatible, parseOutline, type CheckboxState } from '../../utils/outline';
import { parseNoteProperties } from '../../integration/note-view-preference';
import { WORKSHOP_FORMAT } from '../../constants';
import { generatedWords } from './card-language';
import { uniqueCardId } from './card-ids';
import { encodeArgumentCard, isCardHeading } from './outline-syntax';

/** Generate an editable v2 projection in memory. Never change the preferred view. */
export function projectMarkdown(source: string): string {
  if (/\r(?!\n)/.test(source) || (source.includes('\r\n') && /(^|[^\r])\n/.test(source))) {
    throw new Error(t("Mixed line endings. The file remains unchanged.", "Uneinheitliche Zeilenumbrüche. Die Datei bleibt unverändert."));
  }
  const lines = source.split(/\r?\n/);
  const end = frontmatterEnd(lines);
  const properties = parseNoteProperties(source);
  if (properties?.['eome-outline-format'] === WORKSHOP_FORMAT) return source;
  const version = outlineVersion(source);
  const implicit = version === 1 && properties?.['eome-view'] === 'workshop';
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const header = end ? lines.slice(0, end) : ['---', '---'];
  if (version === 1 && !implicit) header.splice(1, 0, 'eome-outline-format: 2');
  const body = lines.slice(end);
  const proposed = [...header, ...body].join(newline);
  if (!body.some(line => line.trim())) return proposed;

  // Reserve references too, so a new statement cannot capture a missing target.
  const reserved = new Set((source.match(/(?:\[|<|\^)[a-z][a-z0-9-]*/gi) ?? []).map(ref => ref.slice(1)));
  const nextId = uniqueCardId(reserved);
  const fallback = generatedWords(source)('Aussage').toLowerCase();
  const statement = (text: string, checkbox: CheckboxState, indent: string) => {
    const id = nextId(text, fallback);
    const card = encodeArgumentCard(text, { entity: id, placement: id, definition: { kind: 'statement', label: '' } });
    return encodeNodeContent(card, checkbox, indent).join(newline);
  };

  // Prefer EOME's existing hierarchy. For a manually typed argument outline,
  // recognise two-space continuation lines even without a format property.
  const typed = body.some(line => /^\t*- /.test(line) && isCardHeading(line.replace(/^\t*- (?:\[[ xX]\] )?/, '')));
  const migrated = version === 2 ? source : isOutlineCompatible(source) ? previewMigration(source).after
    : typed ? ['---', 'eome-outline-format: 2', '---', ...body].join(newline) : undefined;
  if (migrated) {
    const nodes = flattenOutline(parseOutline(migrated));
    if (nodes.length) {
      const input = migrated.split(/\r?\n/);
      const output = [...header];
      let cursor = frontmatterEnd(input);
      for (const node of nodes) {
        // Preserve authored syntax verbatim, including unknown/invalid references.
        // The strict parser reports malformed cards instead of reinterpreting them.
        if (isCardHeading(node.text)) continue;
        while (cursor < node.line) output.push(input[cursor++]);
        output.push(statement(node.text, node.checkbox, node.indent));
        cursor = node.ownEnd!;
      }
      while (cursor < input.length) output.push(input[cursor++]);
      return output.join(newline);
    }
  }
  // Ambiguous Markdown stays together, including fences and inner lists.
  return [...header, statement(body.join('\n'), 'none', ''), ''].join(newline);
}
