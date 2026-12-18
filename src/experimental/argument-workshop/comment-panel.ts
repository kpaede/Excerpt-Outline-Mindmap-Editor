import { t } from '../../i18n';
import { panelField, type PanelContext } from './panel-markdown';
import { documentIdGenerator } from './card-ids';
import { Component, type TFile } from 'obsidian';
import { commentMarkdown, writeDraft, deleteComment, priority, priorityLabels, updateComment } from './comments';
import type { WorkshopSnapshot } from './controller';
import { iconButton, cardTitle } from './map-render';
import { acceptsBranch } from './grouping';
import type { Feedback } from './model';

type Draft = Feedback & { marker?:boolean; stored?: Feedback; index?:number; dirty?: boolean; finish?: boolean };
const retained = new WeakMap<TFile, Map<string,Draft>>();
type Save = (update: (source: string) => string, snapshot: WorkshopSnapshot, placement: string) => Promise<void>;
function colours(host: HTMLElement, entry: Feedback, update: (value: Feedback['verdict']) => void) {
  const row = host.createDiv({ cls: 'eome-priorities' });
  const button = row.createEl('button',{type:'button'});
  const options = row.createDiv({cls:'eome-priority-options'});
  function close() {
    options.hidden = true;
    options.empty();
    button.setAttribute('aria-expanded','false');
    button.dataset.verdict = entry.verdict ?? '';
    button.title = priorityLabels[priority.indexOf(entry.verdict)] + t(" · Change color", " · Farbe ändern");
    button.setAttribute('aria-label',button.title);
  }
  close();
  button.onmousedown = e => e.preventDefault();
  button.onclick = () => {
    if (!options.hidden) { close(); return; }
    options.hidden = false;
    button.setAttribute('aria-expanded','true');
    priority.forEach((value,i) => {
      if (value===entry.verdict) return;
      const label = priorityLabels[i];
      const pick = options.createEl('button',{type:'button',attr:{title:label,'aria-label':label}});
      pick.dataset.verdict = value ?? '';
      pick.onmousedown = e => e.preventDefault();
      pick.onclick = () => {
        if (options.contains(options.ownerDocument.activeElement)) button.focus();
        update(value);
        close();
      };
    });
  };
}

/** The review list stays in document order. Only the composer follows selection. */
export class CommentPanel extends Component {
  private drafts = new Map<string,Draft>();
  private cancel?: () => void;
  private writing?: Promise<boolean>;
  private snapshot?: WorkshopSnapshot;
  private refresh?: () => void;
  private composer?: HTMLElement;
  private context?: PanelContext;
  private field?: ReturnType<typeof panelField>;
  private list?: HTMLDetailsElement;
  private expanded = true;
  private pending = false;
  constructor(private save: Save, private reveal: (placement: string, comment?:string) => void,
    private current?: () => WorkshopSnapshot | undefined, private file?: TFile, refresh?: () => void) {
    super();
    this.refresh = refresh;
    if (file) {
      this.drafts = retained.get(file) ?? this.drafts;
      retained.delete(file);
    }
  }

  onunload() {
    this.cancelTimer();
    if (this.file && this.dirty) retained.set(this.file,this.drafts);
  }

  get dirty() { return Array.from(this.drafts.values()).some(d => d.dirty); }

  private cancelTimer() {
    this.cancel?.();
    this.cancel = undefined;
  }

  private status(entity: string, message: string) {
    if (this.composer?.dataset.entity === entity) this.composer.querySelector<HTMLElement>('.eome-arg-status')?.setText(message);
  }

  private async drain() {
    for (const [entity,draft] of this.drafts) {
      while (draft.dirty) {
        const snapshot = this.current?.() ?? this.snapshot;
        const card = snapshot?.document.definitions.get(entity);
        if (!snapshot || !card) { this.status(entity,t("The card is missing.", "Die Karte fehlt.")); return false; }
        const previous = draft.stored;
        const entry: Feedback = { id: previous?.id ?? documentIdGenerator(snapshot.document)('comment-' + entity,'comment'),
          text:commentMarkdown(draft.text),verdict:draft.verdict,...(previous?.done ? {done:true} : {}) };
        const before = draft.text;
        try {
          this.status(entity,t("Saving…", "Speichern …"));
          if (entry.text || previous || draft.marker) await this.save(s => writeDraft(s,entity,entry,previous,draft.index),snapshot,card.properties.placement);
        } catch (e) {
          this.status(entity,e instanceof Error ? e.message : t("Save failed.", "Speichern fehlgeschlagen."));
          return false;
        }
        draft.stored = entry.text || previous || draft.marker ? entry : undefined;
        draft.dirty = draft.text !== before || draft.verdict !== entry.verdict;
        this.status(entity,draft.stored ? t("Saved", "Gespeichert") : '');
      }
      if (draft.finish) {
        this.drafts.delete(entity);
        if (!this.refresh && this.snapshot && this.composer?.dataset.entity === entity) {
          this.select(this.snapshot,this.snapshot.document.definitions.get(entity)?.properties.placement);
        }
      }
    }
    return true;
  }

  async flush(finish = true): Promise<boolean> {
    this.cancelTimer();
    if (finish) for (const d of this.drafts.values()) if (d.stored || d.dirty) d.finish = true;
    if (this.writing) {
      if (!(await this.writing)) return false;
      if (this.dirty || Array.from(this.drafts.values()).some(d=>d.finish)) return this.flush(finish);
      if (finish) this.refresh?.();
      return true;
    }
    const rebuild = Array.from(this.drafts.values()).some(d => d.finish);
    if (!this.dirty && !rebuild) return true;
    this.writing = this.drain();
    const ok = await this.writing;
    this.writing = undefined;
    if (ok && (rebuild || finish) && !this.dirty) this.refresh?.();
    return ok;
  }

  render(panel: HTMLElement, snapshot: WorkshopSnapshot, placement?: string,
    render = (el:HTMLElement,value:string)=>el.setText(value), context?: PanelContext): void {
    this.context = context;
    this.snapshot = snapshot;
    const host = panel.createDiv({ cls: 'eome-arg-comments' });
    if (context) {
      const current = () => host.querySelector<HTMLButtonElement>('.eome-priorities > button[aria-expanded=true]');
      const dismiss = (event:Event) => {
        const active = current();
        if (active && !active.parentElement?.contains(event.target as Node)) active.click();
      };
      context.owner.registerDomEvent(host.ownerDocument,'pointerdown',dismiss,true);
      context.owner.registerDomEvent(host.ownerDocument,'focusin',dismiss);
      context.owner.registerDomEvent(host.ownerDocument,'keydown',event=>{
        if (event.key!=='Escape') return;
        const active = current();
        if (!active) return;
        event.preventDefault();
        event.stopPropagation();
        if (active.parentElement?.contains(event.target as Node)) active.focus();
        active.click();
      },true);
    }
    this.composer = host.createDiv({ cls: 'eome-arg-compose' });
    const list = this.list = host.createEl('details');
    list.open = this.expanded;
    list.ontoggle = () => { if (this.list === list) this.expanded = list.open; };
    const total = [...snapshot.threads.values()].reduce((sum, entries) => sum + entries.length, 0);
    list.hidden = !total;
    list.createEl('summary', { text: t("Comments", "Kommentare") });
    for (const [entity, entries] of snapshot.threads) {
      const target = snapshot.document.definitions.get(entity);
      if (!target || !entries.length) continue;
      const at = target.properties.placement;
      const thread = list.createDiv({ cls: 'eome-arg-thread' });
      thread.dataset.entity = entity;
      entries.forEach((entry, i) => {
        const row = thread.createDiv({ cls: 'eome-arg-comment' });
        row.dataset.verdict = entry.verdict ?? '';
        row.dataset.placement = at;
        row.dataset.comment = entry.id ?? entry.legacy ?? String(i);
        const text = row.createEl('button', { cls: 'eome-arg-comment-text' });
        if (entry.text) render(text,entry.text);
        else text.setText(priorityLabels[priority.indexOf(entry.verdict)].split(' · ')[1]);
        text.title = priorityLabels[priority.indexOf(entry.verdict)];
        text.onclick = event => {
          if ((event.target as Element).closest('a,input,button:not(.eome-arg-comment-text)')) return;
          this.reveal(at,row.dataset.comment);
        };
        const error = row.createDiv({ cls: 'eome-arg-status', attr: { role: 'alert' } });
        if (!entry.legacy) {
          text.ondblclick = event => {
            if ((event.target as Element).closest('a')) return;
            void this.flush().then(ok=>{
              if (!ok || !this.composer?.isConnected) return;
              const latest = this.current?.() ?? snapshot;
              const item = latest.threads.get(entity)?.[i];
              if (item?.text !== entry.text || item.id !== entry.id) return;
              this.drafts.set(entity,{...item,stored:item,index:i});
              this.select(latest,at);
              this.open(latest,at);
            });
          };
          row.dataset.done = String(!!entry.done);
          const revise = (changes: Partial<Feedback>) => void this.commit(
            source => updateComment(source, entity, i, entry, changes), snapshot, at, error);
          iconButton(row, entry.done ? t("Reopen", "Wieder öffnen") : t("Resolve", "Erledigt"), entry.done ? 'undo' : 'check', () => revise({ done: !entry.done }));
          colours(row, entry, verdict => revise({ verdict }));
        }
        iconButton(row, t("Remove comment", "Kommentar entfernen"), 'trash-2', () => void this.commit(
          source => deleteComment(source, entity, i, entry), snapshot, at, error));
      });
    }
    this.select(snapshot, placement);
  }

  private async commit(update: (source: string) => string, snapshot: WorkshopSnapshot, placement: string, error: HTMLElement) {
    if (this.pending) return;
    this.pending = true;
    try {
      if (!await this.flush()) return;
      await this.save(update,this.current?.() ?? snapshot,placement);
      this.refresh?.();
    } catch (e) {
      error.setText(e instanceof Error ? e.message : t("Save failed.", "Speichern fehlgeschlagen."));
    } finally { this.pending = false; }
  }

  select(snapshot: WorkshopSnapshot, placement?: string): void {
    const host = this.composer;
    if (!host) return;
    const previous = host.dataset.entity;
    const card = snapshot.graph.cards.find(c => c.placement === placement);
    const targetEntity = card?.entity;
    if (previous && previous !== targetEntity && this.drafts.has(previous)) void this.flush();
    this.field?.dispose();
    this.field = undefined;
    host.empty();
    if (host.parentElement) host.parentElement.hidden = !!this.list?.hidden && !targetEntity;
    delete host.dataset.entity;
    const target = card && snapshot.document.definitions.get(card.entity);
    if (!placement || !card || !target || !acceptsBranch(snapshot.document, target, 'comment')) return;
    const { entity } = card;
    host.dataset.entity = entity;
    const draft: Draft = this.drafts.get(entity) ?? { text: '' };
    const label = cardTitle(card);
    const changed = (text:string) => {
      draft.text = text;
      draft.dirty = true;
      draft.finish = false;
      this.drafts.set(entity,draft);
      this.cancelTimer();
      this.status(entity,'');
      const win = host.win;
      const timer = win.setTimeout(() => { void this.flush(false); },550);
      this.cancel = () => win.clearTimeout(timer);
    };
    this.field = panelField(host,this.context,{
      label:t("Comment on ", "Kommentar zu ") + label, placeholder:t("Write a comment…", "Kommentar schreiben …"), text:draft.text,
      activate:()=>this.reveal(placement,draft.stored?.id ?? (draft.index===undefined ? undefined : String(draft.index))),
      change:changed,
      finish:()=>{ if (this.drafts.get(entity) === draft && (draft.dirty || draft.stored)) void this.flush(); },
    });
    const input = this.field.el;
    input.dataset.verdict = draft.verdict ?? '';
    input.setAttribute('aria-description', priorityLabels[priority.indexOf(draft.verdict)]);
    colours(host, draft, verdict => {
      draft.verdict = verdict;
      input.dataset.verdict = verdict ?? '';
      input.setAttribute('aria-description', priorityLabels[priority.indexOf(verdict)]);
      draft.marker = true;
      changed(draft.text);
      this.field?.focus();
    });
    host.createDiv({ cls: 'eome-arg-status', attr: { role: 'status' } });
  }

  open(snapshot: WorkshopSnapshot, placement: string, colour?: Pick<Feedback, 'verdict'>): void {
    const card = snapshot.graph.cards.find(c => c.placement === placement);
    if (!card || !this.composer) return;
    if (!colour && this.composer.dataset.entity!==card.entity) this.select(snapshot,placement);
    if (colour) {
      const draft = this.drafts.get(card.entity) ?? { text:'' };
      draft.verdict = colour.verdict;
      draft.marker = true;
      draft.dirty = true;
      draft.finish = false;
      this.drafts.set(card.entity,draft);
      this.select(snapshot, placement);
      this.cancelTimer();
      const win=this.composer.win;
      const timer=win.setTimeout(()=>void this.flush(false),550);
      this.cancel=()=>win.clearTimeout(timer);
    }
    if (this.list) this.list.open = true;
    const panel = this.composer.closest('.eome-arg-panel');
    if (panel) panel.scrollTop = 0;
    this.field?.focus();
  }
}
