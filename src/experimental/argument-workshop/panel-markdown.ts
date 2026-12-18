import { Component, type App, type TFile } from 'obsidian';
import { createEmbeddableMarkdownEditor, type EmbeddableMarkdownEditor } from '../../editor/embeddable-markdown-editor';
import { renderWorkshopMarkdown } from './map-render';

export interface PanelContext { app: App; file: TFile; owner: Component }
interface Options {
  text: string;
  placeholder: string;
  label: string;
  activate?(): void;
  change(text: string): void;
  finish(): void;
}

function plainField(parent: HTMLElement, options: Options) {
  const input = parent.createEl('textarea', { attr: { 'aria-label': options.label } });
  input.placeholder = options.placeholder;
  input.value = options.text;
  input.oninput = () => options.change(input.value);
  input.onblur = () => options.finish();
  input.onkeydown = event => {
    if (event.isComposing || !(event.ctrlKey || event.metaKey) || event.key !== 'Enter') return;
    event.preventDefault();
    event.stopPropagation();
    options.finish();
  };
  return input;
}

/** Keep only the focused paragraph in CodeMirror. Dispose previews with their field. */
export function panelField(parent: HTMLElement, context: PanelContext | undefined, options: Options) {
  if (!context) {
    const el = plainField(parent, options);
    return { el, focus: () => el.focus(), dispose: () => { el.onblur = null; } };
  }
  const { app, file, owner } = context;
  const life = owner.addChild(new Component());
  const el = parent.createDiv({ cls: 'eome-panel-field', attr: {
    role: 'textbox', 'aria-label': options.label, 'aria-multiline': 'true',
  } });
  let value = options.text;
  let preview: Component | undefined;
  let editor: EmbeddableMarkdownEditor | undefined;
  let fallback: HTMLTextAreaElement | undefined;
  let disposed = false;
  function show() {
    el.empty();
    el.tabIndex = 0;
    el.style.removeProperty('height');
    if (!value) el.createSpan({ cls: 'eome-panel-placeholder', text: options.placeholder });
    else {
      preview = life.addChild(new Component());
      renderWorkshopMarkdown(app, file, preview, el.createDiv({ cls: 'markdown-rendered' }), value);
    }
  }
  function release() {
    if (fallback) fallback.onblur = null;
    fallback = undefined;
    const active = editor;
    editor = undefined;
    active?.destroy();
  }
  function finish() {
    // CodeMirror cannot destroy its own view in an update callback.
    queueMicrotask(() => {
      if (disposed || (!editor && !fallback) || el.contains(el.ownerDocument.activeElement)) return;
      release();
      show();
      options.finish();
    });
  }
  function change(text: string) {
    value = text;
    options.change(value);
  }
  function start() {
    if (disposed || editor || fallback) return;
    options.activate?.();
    if (preview) life.removeChild(preview);
    preview = undefined;
    el.empty();
    el.tabIndex = -1;
    try {
      editor = createEmbeddableMarkdownEditor(app, el, {
        file, value, placeholder: options.placeholder,
        cursorLocation: { anchor: value.length, head: value.length },
        onChange: update => {
          if (update.docChanged) change(update.state.doc.toString());
          if (update.docChanged || update.geometryChanged) {
            const height = Math.ceil(update.view.contentHeight) + 18 + 'px';
            if (el.style.height !== height) el.setCssStyles({ height });
          }
        },
        onEnter: (active, mod) => {
          if (!mod || active.activeCM.composing) return false;
          active.activeCM.contentDOM.blur();
          return true;
        },
        onEscape: active => active.activeCM.contentDOM.blur(),
        onBlur: finish,
      });
      editor.activeCM.contentDOM.setAttribute('aria-label', options.label);
      editor.activate();
      editor.activeCM.focus();
    } catch {
      release();
      el.empty();
      fallback = plainField(el, { ...options, text: value, change, finish });
      fallback.onkeydown = event => {
        if (!event.isComposing && (event.key === 'Escape' || (event.key === 'Enter' && (event.ctrlKey || event.metaKey)))) {
          event.preventDefault();
          fallback?.blur();
        }
      };
      fallback.focus();
    }
  }
  show();
  el.onfocus = start;
  el.onkeydown = event => {
    if ((event.ctrlKey || event.metaKey) && event.key === 's' && !event.isComposing) {
      event.preventDefault();
      event.stopPropagation();
      (editor?.activeCM.contentDOM ?? fallback)?.blur();
    }
  };
  el.onclick = event => {
    if (!editor && !fallback && !(event.target as Element).closest('a,button,input')) start();
  };
  life.register(() => {
    disposed = true;
    el.onfocus = el.onclick = el.onkeydown = null;
    release();
  });
  return { el, focus: () => { if (editor) editor.activeCM.focus(); else if (fallback) fallback.focus(); else start(); },
    dispose: () => { if (!disposed) owner.removeChild(life); } };
}
