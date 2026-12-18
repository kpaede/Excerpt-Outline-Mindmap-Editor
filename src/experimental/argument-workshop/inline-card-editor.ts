import { t } from '../../i18n';
import type { App, TFile } from 'obsidian';
import { createEmbeddableMarkdownEditor, type EmbeddableMarkdownEditor } from '../../editor/embeddable-markdown-editor';
import { useSingleLineEditor } from '../../editor/editing-mode';
import { cursorIsInMarkdownList } from '../../editor/list-context';
import { finishCard, type CardEdit } from './card-edit';
import type { WorkshopController } from './controller';
import { iconButton } from './map-render';

interface Hooks {
  close(focusMap: boolean, saved: boolean): void;
  error(error: unknown): void;
  change(text: string): void;
}

interface RetainedText { entity: string; text: string }
const retained = new WeakMap<TFile, RetainedText[]>();

/** Keep a copyable draft on a write conflict, even if the tab is closed. */
export function showRetainedText(file: TFile, host: HTMLElement): void {
  const drafts = retained.get(file);
  if (!drafts?.length) return;
  const details = host.createEl('details', { cls: 'eome-arg-retained' });
  details.open = true;
  details.createEl('summary', { text: t("Unsaved card text", "Ungespeicherte Kartentexte") });
  for (const draft of drafts) {
    const row = details.createDiv();
    row.createEl('strong', { text: draft.entity });
    row.createEl('textarea', { attr: { readonly: '', 'aria-label': draft.entity } }).value = draft.text;
    row.createEl('button', { text: t("Discard draft", "Entwurf verwerfen") }).onclick = () => {
      drafts.splice(drafts.indexOf(draft), 1);
      row.remove();
      if (!drafts.length) details.remove();
    };
  }
}

export class InlineCardEditor {
  private editor?: EmbeddableMarkdownEditor;
  private fallback?: HTMLTextAreaElement;
  private readonly host: HTMLElement;
  private readonly tools: HTMLElement;
  private timer?: number;
  private pending?: Promise<boolean>;
  private closed = false;

  constructor(app: App, private readonly controller: WorkshopController, readonly edit: CardEdit,
    private readonly box: HTMLElement, private readonly hooks: Hooks) {
    const value = edit.display.document.definitions.get(edit.entity)!.markdown;
    const classic = (text: string) => useSingleLineEditor(edit.display.settings.general.nodeEditingMode, text);
    box.addClass('is-argument-editing');
    this.host = box.createDiv({ cls: 'eome-arg-inline-input' });
    this.tools = box.createDiv({ cls: 'eome-arg-edit-tools' });
    const cancel = iconButton(this.tools, t("Cancel (Esc)", "Abbrechen (Esc)"), 'x', () => void this.finish(false, true));
    const accept = iconButton(this.tools, t("Save (Enter)", "Speichern (Enter)"), 'check', () => void this.finish(true, true));
    for (const button of [cancel, accept]) button.onmousedown = event => event.preventDefault();
    try {
      this.editor = createEmbeddableMarkdownEditor(app, this.host, {
        file: controller.file, value, placeholder: t("Enter text…", "Text eingeben …"),
        cursorLocation: { anchor: value.length, head: value.length },
        onChange: update => {
          if (update.docChanged) hooks.change(update.state.doc.toString());
          if (!update.docChanged && !update.geometryChanged) return;
          const height = Math.min(360, Math.max(50, Math.ceil(update.view.contentHeight) + 12)) + 'px';
          if (this.host.style.height!==height) this.host.setCssStyles({height});
        },
        onEnter: (editor, mod, shift) => {
          if (editor.activeCM.composing) return false;
          if (classic(editor.activeCM.state.doc.toString())) {
            void this.finish(true, true);
            return true;
          }
          if (!mod && shift) {
            editor.activeCM.dispatch(editor.activeCM.state.replaceSelection('\n'));
            return true;
          }
          if (!mod && cursorIsInMarkdownList(editor.activeCM.state) !== false) return false;
          void this.finish(true, true);
          return true;
        },
        onEscape: () => void this.finish(false, true),
        onBlur: () => this.blur(),
      });
      this.editor.activate();
      this.editor.activeCM.focus();
    } catch {
      this.editor?.destroy();
      this.editor = undefined;
      this.host.empty();
      const input = this.host.createEl('textarea', { attr: { 'aria-label': t("Card text", "Kartentext") } });
      this.fallback = input;
      input.value = value;
      input.onblur = () => this.blur();
      input.oninput = () => hooks.change(input.value);
      input.onkeydown = event => {
        if (event.isComposing || (event.key !== 'Escape' && (event.key !== 'Enter' || (event.shiftKey && !classic(input.value))))) return;
        event.preventDefault();
        void this.finish(event.key === 'Enter', true);
      };
      input.focus();
    }
  }

  private blur(): void {
    if (this.closed || this.pending) return;
    this.clearTimer();
    // Allow the clicked control to run before a redraw would remove it.
    this.timer = this.host.win.setTimeout(() => {
      if (!this.closed && !this.box.contains(this.host.ownerDocument.activeElement)) void this.finish();
    }, 140);
  }

  private clearTimer(): void {
    if (this.timer !== undefined) this.host.win.clearTimeout(this.timer);
    this.timer = undefined;
  }

  focus(): void {
    this.editor?.activeCM.focus();
    this.fallback?.focus();
  }

  get text(): string { return this.editor?.value ?? this.fallback?.value ?? ''; }

  finish(save = true, focusMap = false): Promise<boolean> {
    if (this.closed) return Promise.resolve(true);
    if (this.pending) return this.pending;
    this.clearTimer();
    this.pending = Promise.resolve().then(async () => {
      const text = this.text;
      try {
        this.editor?.setReadOnly(true);
        if (this.fallback) this.fallback.readOnly = true;
        await finishCard(this.controller, this.edit, text, save);
      } catch (error) {
        this.pending = undefined;
        this.editor?.setReadOnly(false);
        if (this.fallback) this.fallback.readOnly = false;
        this.hooks.error(error);
        this.focus();
        return false;
      }
      this.dispose();
      this.hooks.close(focusMap, save);
      return true;
    });
    return this.pending;
  }

  retain(): void {
    const drafts = retained.get(this.controller.file) ?? [];
    const text = this.text;
    if (text) drafts.push({ entity: this.edit.entity, text });
    retained.set(this.controller.file, drafts);
    this.dispose();
  }

  private dispose(): void {
    this.closed = true;
    this.clearTimer();
    this.editor?.destroy();
    this.host.remove();
    this.tools.remove();
    this.box.removeClass('is-argument-editing');
  }
}
