import { t } from '../../i18n';
import { relationshipIndex } from './relationship-index';
import { frameMembers } from './frame-members';
import { connections } from './landscape';
import type { App, TFile } from 'obsidian';
import { CommandHistory } from '../../history/command-history';
import { commitDocument, DocumentConflictError, readDocument } from '../../storage/document-writer';
import { projectMarkdown } from './markdown-source';
import { readWorkshop } from './codec';
import { collectComments } from './comments';
import { projectWorkshop } from './projection';
import { changeWorkshopSettings, workshopSettings } from './workshop-layout-preference';

export function workshopSnapshot(source: string) {
  const document = readWorkshop(projectMarkdown(source));
  const graph = projectWorkshop(document, true);
  const threads = collectComments(document, graph);
  const frames = frameMembers(document);
  const relations = connections(document);
  const ids = new Set(relations.map(r => r.id));
  for (const r of relations) {
    const missing = r.participants.filter(p => !document.definitions.has(p));
    if (!(r.onRelation ? ids.has(r.target) : document.definitions.has(r.target))) missing.push(r.target);
    if (r.process && !document.definitions.has(r.process)) missing.push(r.process);
    for (const id of missing) graph.diagnostics.push({ entity: r.source, message: t("Missing reference · ", "Fehlender Bezug · ") + id });
  }
  return { source, document, frames, threads, graph, relations, bindings:relationshipIndex(document), settings: workshopSettings(document.source) };
}
export type WorkshopSnapshot = ReturnType<typeof workshopSnapshot>;

export function needsOutlinePreview(snapshot: WorkshopSnapshot): boolean {
  return !!snapshot.source.trim() && snapshot.source !== snapshot.document.source;
}

export class WorkshopController {
  snapshot?: WorkshopSnapshot;
  busy = false;
  private readonly history: CommandHistory;

  constructor(private readonly app: App, readonly file: TFile,
    private readonly confirm?: (before: string, after: string) => Promise<boolean>) {
    this.history = new CommandHistory(app);
  }

  async refresh(): Promise<boolean> {
    if (this.busy) return false;
    const observed = this.snapshot;
    const source = await this.app.vault.read(this.file);
    if (this.snapshot !== observed) return false;
    return this.load(source);
  }

  load(source: string): boolean {
    if (this.busy || source === this.snapshot?.source) return false;
    this.snapshot = workshopSnapshot(source);
    this.history.clear();
    return true;
  }

  updateSettings(changes: Parameters<typeof changeWorkshopSettings>[1]): Promise<boolean> {
    const zoom = changes !== 'reset' && Object.keys(changes).length===1 ? changes.zoomFactor : undefined;
    return this.commit(source => changeWorkshopSettings(source, changes), this.snapshot, true,zoom);
  }

  mutate(transform: (source: string) => string, expected?: WorkshopSnapshot): Promise<boolean> {
    return this.commit(transform, expected, false);
  }

  private async commit(transform: (source: string) => string, expected: WorkshopSnapshot | undefined, settings: boolean, zoom?:number): Promise<boolean> {
    if (this.busy || !this.snapshot || (expected && expected !== this.snapshot)) throw new DocumentConflictError();
    const current = this.snapshot;
    const { source: before, document } = current;
    this.busy = true;
    try {
      if (await readDocument(this.app, this.file) !== before) throw new DocumentConflictError();
      const input = settings ? before : document.source;
      const after = transform(input);
      if (input === after) return false;
      const next = workshopSnapshot(after);
      if (!settings && next.document.source !== after) throw new Error(t("The result is not a complete argument outline.", "Das Ergebnis ist keine vollständige Argumentations-Outline."));
      if (!settings && needsOutlinePreview(current) && !(await this.confirm?.(before, after))) {
        throw new Error(t("The file remains unchanged.", "Die Datei bleibt unverändert."));
      }
      await commitDocument(this.app, this.file, before, after);
      this.snapshot = next;
      if (zoom) this.history.retainSavedZoom(zoom,(source,zoomFactor)=>changeWorkshopSettings(source,{zoomFactor}));
      else this.history.executeCommand({
        type: 'edit-node', timestamp: Date.now(), beforeState: before, afterState: after,
        nodeInfo: { line: 0, text: this.file.basename, indent: '', marker: '-' },
      });
      return true;
    } finally { this.busy = false; }
  }

  canUndo(): boolean { return this.history.canUndo(); }
  canRedo(): boolean { return this.history.canRedo(); }

  async restore(redo: boolean): Promise<boolean> {
    if (this.busy) return false;
    this.busy = true;
    try {
      const source = redo ? await this.history.redo(this.file) : await this.history.undo(this.file);
      if (source === null) return false;
      this.snapshot = workshopSnapshot(source);
      return true;
    } finally { this.busy = false; }
  }
}
