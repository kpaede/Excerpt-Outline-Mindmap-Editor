import { t, localizedLabels } from '../../i18n';
import { acceptsBranch } from './grouping';
import { readWorkshop } from './codec';
import type { WorkshopDocument, Feedback } from './model';
import { removeLeaf, reviseDefinition } from './operations';
import type { projectWorkshop } from './projection';

export type CommentEntry = Feedback & { legacy?: string };

/** Older standalone comment definitions remain addressable in Markdown. */
export function collectComments(doc: WorkshopDocument, graph: ReturnType<typeof projectWorkshop>) {
  const threads = new Map<string, CommentEntry[]>();
  const hidden = new Set<string>();
  for (const [id, card] of doc.definitions) {
    const comments = card.properties.definition?.comments;
    if (comments) threads.set(id, [...comments]);
  }
  for (const edge of graph.edges) {
    if (edge.kind !== 'annotation') continue;
    const comment = doc.definitions.get(edge.source);
    if (comment?.properties.definition?.kind !== 'comment' || doc.definitions.get(edge.target)?.properties.definition?.kind === 'comment') continue;
    const list = threads.get(edge.target) ?? [];
    list.push({ text: comment.markdown, legacy: edge.source });
    threads.set(edge.target, list);
    hidden.add(edge.source);
  }
  if (hidden.size) {
    graph.cards = graph.cards.filter(c => !hidden.has(c.entity));
    graph.edges = graph.edges.filter(e => !hidden.has(e.source) && !hidden.has(e.target));
  }
  return threads;
}

// Leading indentation and Markdown hard breaks are meaningful inside comments.
export function commentMarkdown(value: string) {
  return value.trim() ? value.replace(/\r\n?/g, '\n').replace(/\s+$/, '') : '';
}

export function addComment(source: string, entity: string, entry: Feedback): string {
  const text = commentMarkdown(entry.text);
  if (!text && !entry.id) return source;
  const doc = readWorkshop(source);
  const target = doc.definitions.get(entity);
  const d = target?.properties.definition;
  if (!target || !d || !acceptsBranch(doc, target, 'comment')) throw new Error(t("Select a single card.", "Wähle eine einzelne Karte."));
  return reviseDefinition(source, entity, { comments: [...d.comments ?? [], { ...entry, text }] });
}

export function deleteComment(source: string, entity: string, index: number, entry: CommentEntry): string {
  const doc = readWorkshop(source);
  if (entry.legacy) {
    const old = doc.definitions.get(entry.legacy);
    if (!old || old.node.children.length || old.properties.definition?.links?.length !== 1 ||
        old.properties.definition.links[0].target !== entity || doc.cards.some(c => c !== old &&
          (c.properties.entity === entry.legacy || c.properties.definition?.links?.some(l => l.target === entry.legacy)))) {
      throw new Error(t("The comment has other references. Edit it in Markdown.", "Der Kommentar hat weitere Bezüge. Bearbeite ihn im Markdown."));
    }
    return removeLeaf(source, old.properties.placement);
  }
  const comments = doc.definitions.get(entity)?.properties.definition?.comments;
  if (comments?.[index]?.text !== entry.text || comments[index]?.id !== entry.id) throw new Error(t("The comment has changed.", "Der Kommentar hat sich geändert."));
  return reviseDefinition(source, entity, { comments: comments.filter((_, i) => i !== index) });
}

export const priority = [undefined, 'positive', 'needs-work', 'problem'] as const;
export const priorityLabels = localizedLabels(() => ([t("Gray · Neutral note", "Grau · Neutrale Notiz"), t("Green · Positive", "Grün · Positiv"), t("Orange · Needs elaboration", "Orange · Ausarbeitung"), t("Red · Fundamental problem", "Rot · Grundsätzliches Problem")]));
export function openPriority(entries: Feedback[]) {
  return entries.reduce((rank, e) => e.done ? rank : Math.max(rank, priority.indexOf(e.verdict)), 0);
}

export function updateComment(source: string, entity: string, index: number, entry: Feedback, changes: Partial<Feedback>) {
  const comments = readWorkshop(source).definitions.get(entity)?.properties.definition?.comments;
  if (!comments || comments[index]?.text !== entry.text || comments[index]?.id !== entry.id) throw new Error(t("The comment has changed.", "Der Kommentar hat sich geändert."));
  return reviseDefinition(source, entity, { comments: comments.map((value,i) => i === index ? { ...value, ...changes } : value) });
}

export function writeDraft(source: string, entity: string, entry: Feedback, previous?: Feedback, originalIndex?:number): string {
  const clean = { ...entry, text:commentMarkdown(entry.text) };
  if (!previous) return addComment(source,entity,clean);
  const items = readWorkshop(source).definitions.get(entity)?.properties.definition?.comments ?? [];
  const index = previous.id ? items.findIndex(item => item.id === previous.id) : originalIndex ?? -1;
  if (!items[index] || items[index].verdict !== previous.verdict || items[index].done !== previous.done) {
    throw new Error(t("The comment has changed.", "Der Kommentar hat sich geändert."));
  }
  return updateComment(source,entity,index,previous,clean);
}
