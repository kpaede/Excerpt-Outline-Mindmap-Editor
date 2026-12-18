import { t } from '../../i18n';
import { documentIdGenerator } from './card-ids';
import { readWorkshop } from './codec';
import type { WorkshopSnapshot } from './controller';
import type { Card, Definition } from './model';
import { appendCard, editEntity, removeLeaf } from './operations';
import { outlineRows, type OutlineRow } from './outline-rows';

export function strengthRank(value?: string): number {
  switch (value?.trim().toLowerCase()) {
    case 'stark': case 'strong': return 0;
    case 'schwach': case 'weak': return 2;
    case 'keine': case 'nil': return 3;
    default: return 1;
  }
}

export interface EssayField {
  row: OutlineRow;
  part?: Definition['essayPart'];
  paragraph?: Card;
  key: string;
}
export interface EssaySection { title: string; rank?: number; fields: EssayField[] }

export function essayPlan(snapshot: WorkshopSnapshot) {
  const { document } = snapshot;
  const paragraphs = [...document.definitions.values()].filter(c => c.properties.definition?.kind === 'essay');
  const attached = new Map<string, Card[]>();
  const unplaced = new Set(paragraphs);
  for (const p of paragraphs) {
    const link = p.properties.definition?.links?.find(l => l.kind === 'essay-for' && document.definitions.has(l.target));
    if (!link || p.properties.draft) continue;
    const list = attached.get(link.target) ?? [];
    list.push(p);
    attached.set(link.target, list);
  }
  const sections: EssaySection[] = [];
  function add(section: EssaySection, row: OutlineRow, part?: Definition['essayPart']) {
    const id = row.card.entity;
    const texts = (attached.get(id) ?? []).filter(p => {
      const explicit = p.properties.definition?.essayPart;
      return explicit === part || (!explicit && part === 'introduction');
    });
    // An implicit co-premise frame organises the premises and has no text of its own.
    if (!texts.length && !part && row.card.definition?.kind === 'inference' &&
        !row.card.markdown && !row.card.definition.label && (row.card.definition.premises?.length ?? 0) > 1) return;
    for (const p of texts) unplaced.delete(p);
    const key = id + ':' + (part ?? 'body');
    if (!texts.length) section.fields.push({ row, part, key });
    texts.forEach((paragraph, i) => section.fields.push({ row, part, paragraph, key: i ? key + ':' + paragraph.properties.entity : key }));
  }
  const trees: OutlineRow[][] = [];
  let tree: OutlineRow[] | undefined;
  // A folder adds indentation to the outline, never another argumentative level.
  const folders: number[] = [];
  for (const entry of outlineRows(snapshot)) {
    while (folders.length && folders[folders.length - 1] >= entry.depth) folders.pop();
    if (entry.card.definition?.kind === 'category') { folders.push(entry.depth); continue; }
    const row = { ...entry, depth: entry.depth - folders.length };
    const { card } = row;
    const kind = card.definition?.kind;
    if (row.depth === 0) tree = undefined;
    if (card.draft || !kind || !['statement', 'argument', 'inference', 'source'].includes(kind) ||
        document.definitions.get(card.entity)?.properties.placement !== card.placement) continue;
    if (!row.depth && kind !== 'source') {
      tree = [];
      trees.push(tree);
    }
    tree?.push(row);
  }
  for (const [claim, ...children] of trees) {
    const intro: EssaySection = { title: t("Introduction", "Einleitung"), fields: [] };
    sections.push(intro);
    add(intro, claim, 'introduction');
    const branches: { rank: number; attack: boolean; rows: OutlineRow[] }[] = [];
    for (const row of children) {
      if (row.depth === 1) {
        if (row.card.definition?.kind === 'source') { add(intro, row); continue; }
        branches.push({ rank: strengthRank(row.card.definition?.assessment?.strength),
          attack: row.relation === 'attack' || row.relation === 'undercut', rows: [] });
      }
      branches[branches.length - 1]?.rows.push(row);
    }
    branches.sort((a, b) => a.rank - b.rank || Number(a.attack) - Number(b.attack));
    branches.forEach(({ rank, rows }, i) => {
      const section: EssaySection = { title: (i + 1) + ' · ' + rows[0].role, rank, fields: [] };
      sections.push(section);
      const first = rows[0].card.definition;
      if (first?.kind === 'inference' && (first.premises?.length ?? 0) > 1) {
        const direct = rows.filter(row => row.depth === 2 && row.relation === 'premise');
        const sources = rows.filter(row => row.depth === 3 && row.relation === 'evidence');
        const top = new Set([rows[0], ...direct, ...sources]);
        for (const row of top) add(section, row);
        for (const row of rows) if (!top.has(row)) add(section, row);
      } else for (const row of rows) add(section, row);
    });
    const closing: EssaySection = { title: t("Conclusion", "Schluss"), fields: [] };
    sections.push(closing);
    add(closing, claim, 'conclusion');
  }
  const fields: EssayField[] = [];
  for (const section of sections) fields.push(...section.fields);
  return { sections, fields, unplaced: [...unplaced] };
}

export function essayMarkdown(snapshot: WorkshopSnapshot): string {
  return essayPlan(snapshot).fields.map(field => field.paragraph?.markdown ?? '')
    .filter(text => text.trim()).join('\n\n');
}

export function writeParagraph(source: string, field: EssayField, text: string): string {
  const doc = readWorkshop(source);
  const target = field.row.card.entity;
  const previous = field.paragraph;
  if (!doc.definitions.has(target)) throw new Error(t("The associated card is missing.", "Die zugehörige Karte fehlt."));
  if (previous) {
    const id = previous.properties.entity;
    const current = doc.definitions.get(id);
    if (!current || current.properties.definition?.kind !== 'essay' || current.markdown !== previous.markdown ||
        !current.properties.definition.links?.some(link => link.kind === 'essay-for' && link.target === target)) {
      throw new Error(t("The paragraph has changed since you opened it.", "Der Absatz wurde zwischenzeitlich geändert."));
    }
    if (!text.trim() && !current.node.children.length && current.properties.definition.links.length === 1 &&
        !current.properties.definition.comments?.length && !current.properties.outlineExtensions && !current.properties.definition.label) {
      return removeLeaf(source, current.properties.placement);
    }
    return editEntity(source, id, text);
  }
  if (!text.trim()) return source;
  const id = documentIdGenerator(doc)('essay-' + (field.part ?? 'body') + '-' + target, 'essay');
  return appendCard(source, text, { entity: id, placement: id, definition: {
    kind: 'essay', label: '', essayPart: field.part, links: [{ kind: 'essay-for', target, id: id + '-text' }],
  } });
}
