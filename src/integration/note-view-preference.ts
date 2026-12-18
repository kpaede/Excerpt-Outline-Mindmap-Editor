import { parseYaml, type App, type TFile } from 'obsidian';
import { VIEW_TYPE_ARGUMENT_WORKSHOP, VIEW_TYPE_MINDMAP, WORKSHOP_FORMAT } from '../constants';
import { frontmatterEnd } from '../domain/outline-format';

export type PreferredView = typeof VIEW_TYPE_MINDMAP | typeof VIEW_TYPE_ARGUMENT_WORKSHOP | 'markdown';

const viewKey = 'eome-view';
const formatKey = 'eome-outline-format';
const oldKey = 'excerpt-outline-mindmap';
const own = (properties: object, key: string) => Object.prototype.hasOwnProperty.call(properties, key);

export function isWorkshopNote(properties: Record<string, unknown> | undefined): boolean {
  return properties?.[formatKey] === WORKSHOP_FORMAT ||
    (properties?.[viewKey] === 'workshop' && (!own(properties, formatKey) || String(properties[formatKey]) === '2'));
}

export function preferredView(properties: Record<string, unknown> | undefined): PreferredView {
  const mode = properties?.[viewKey];
  if (mode === 'markdown') return 'markdown';
  if (isWorkshopNote(properties)) return mode === 'mindmap' ? 'markdown' : VIEW_TYPE_ARGUMENT_WORKSHOP;
  if (mode === 'workshop') return 'markdown';
  if (mode === 'mindmap' || (properties && own(properties, oldKey))) return VIEW_TYPE_MINDMAP;
  return 'markdown';
}

export async function readViewProperties(app: App, file: TFile): Promise<Record<string, unknown> | undefined> {
  const cached: Record<string, unknown> | undefined = app.metadataCache.getFileCache(file)?.frontmatter;
  if (cached && [viewKey, formatKey, oldKey].some(key => own(cached, key))) return cached;
  return parseNoteProperties(await app.vault.cachedRead(file)) ?? cached;
}

export function parseNoteProperties(source: string): Record<string, unknown> | undefined {
  const lines = source.split(/\r?\n/);
  if (lines[0] !== '---') return undefined;
  try {
    const yaml: unknown = parseYaml(lines.slice(1, frontmatterEnd(lines) - 1).join('\n'));
    if (yaml && typeof yaml === 'object' && !Array.isArray(yaml)) return yaml as Record<string, unknown>;
  } catch { /* Leave an invalid frontmatter document in Markdown. */ }
  return undefined;
}
