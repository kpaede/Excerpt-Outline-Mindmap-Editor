import { term } from './terms';
import { t, localizedLabels } from '../../i18n';
import { cardSubtypes } from './card-subtypes';
import {contentOf} from './vocabulary';
import type { ContentType } from './vocabulary';
import { linkKindsFor, targets } from './attachment-rules';
import { sourceNames, sourceTypes } from './source-types';
import { acceptsBranch } from './grouping';
import { applyLink } from './workshop-drop';
import { Modal, Setting, type App, type TFile } from 'obsidian';
import { createEmbeddableMarkdownEditor, type EmbeddableMarkdownEditor } from '../../editor/embeddable-markdown-editor';
import { reviseDefinition } from './operations';
import { kindLabels } from './map-render';
import { relationLabels } from './projection';
import type { Card, Definition, Kind } from './model';
import type { WorkshopSnapshot } from './controller';

type Transform = (source: string) => string;
export interface DialogTarget {
  app: App;
  file: TFile;
  snapshot: WorkshopSnapshot;
  save(transform: Transform, select?: string | (() => string)): Promise<void>;
}
type Options = [string, string][];
const roleOptions: Options = localizedLabels(() => ([['', t("Statement", "Aussage")], ['thesis', t("Thesis", "These")], ['objection', t("Objection", "Einwand")], ['reply', t("Reply", "Erwiderung")]]));
const assessmentLabels = localizedLabels(() => ({ acceptance: t("Acceptance of statement", "Aussagenakzeptanz"), strength: t("Inferential strength", "Schlussstärke"), reliability: t("Source reliability", "Quellenzuverlässigkeit") }));

export function durableId(prefix: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return `${prefix}-${Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('')}`;
}

export function markdownInput(app: App, file: TFile, host: HTMLElement, value: string, change: (value: string) => void, focus = false): () => void {
  let editor: EmbeddableMarkdownEditor | undefined;
  try {
    editor = createEmbeddableMarkdownEditor(app, host, { file, value, onChange: update => {
      if (update.docChanged) change(update.state.doc.toString());
    } });
    if (focus) editor.activeCM.focus();
  } catch {
    editor?.destroy();
    editor = undefined;
    host.empty();
    const textarea = host.createEl('textarea', { attr: { 'aria-label': 'Markdown' } });
    textarea.value = value;
    textarea.oninput = () => change(textarea.value);
    if (focus) textarea.focus();
  }
  return () => editor?.destroy();
}

export class WorkshopDialog extends Modal {
  private readonly status: HTMLElement;
  private readonly fields: HTMLElement;
  constructor(private readonly target: DialogTarget, title: string) {
    super(target.app);
    this.setTitle(title);
    this.modalEl.addClass('eome-arg-dialog');
    this.fields = this.contentEl.createDiv();
    this.status = this.contentEl.createDiv({ cls: 'eome-arg-status', attr: { role: 'status' } });
  }
  text(label: string, initial: string): () => string {
    let value = initial;
    new Setting(this.fields).setName(label).addText(control => control.setValue(initial).onChange(next => { value = next; }));
    return () => value;
  }
  choice(label: string, options: Options, current = ''): () => string {
    let value = current || options[0]?.[0] || '';
    new Setting(this.fields).setName(label).addDropdown(control => {
      for (const [id, name] of options) control.addOption(id, name);
      control.setValue(value).onChange(next => { value = next; });
    });
    return () => value;
  }
  classification(type: ContentType, definition: Definition): () => Pick<Definition, 'subtype' | 'classifications'> {
    const extra = this.fields.createEl('details');
    extra.createEl('summary',{ text:t("Additional classifications", "Weitere Klassifikationen") });
    const checkboxes = cardSubtypes[type].filter(value=>value!==term(definition.subtype??'','de')).map(value => {
      const row = extra.createEl('label',{cls:'eome-classification'});
      const stored = definition.classifications?.find(name=>term(name,'de')===value);
      const check = row.createEl('input',{type:'checkbox',value:stored ?? term(value)});
      check.checked = !!stored;
      row.appendText(term(value));
      return check;
    });
    return () => ({classifications:checkboxes.filter(check => check.checked).map(check => check.value)});
  }
  multiple(label: string, options: Options, current: string[]): () => string[] {
    const field = this.fields.createEl('fieldset', { cls: 'eome-arg-multiple' });
    field.createEl('legend', { text: label });
    const selected = new Set(current);
    for (const [id, name] of options) {
      const el = field.createEl('label');
      const check = el.createEl('input', { type: 'checkbox' });
      check.checked = selected.has(id);
      check.onchange = () => { if (check.checked) selected.add(id); else selected.delete(id); };
      el.appendText(name);
    }
    return () => [...selected];
  }
  action(label: string, transform: Transform, placement?: string | (() => string)): HTMLButtonElement {
    const button = this.contentEl.createEl('button', { text: label, cls: 'mod-cta' });
    button.onclick = () => {
      if (this.contentEl.querySelector('button[aria-busy=true]')) return;
      button.setAttribute('aria-busy', 'true');
      button.disabled = true;
      this.status.textContent = '';
      void this.target.save(transform, placement).then(() => this.close()).catch((error: unknown) => {
        this.status.textContent = error instanceof Error ? error.message : t("Save failed.", "Speichern fehlgeschlagen.");
        button.disabled = false;
        button.removeAttribute('aria-busy');
      });
    };
    return button;
  }
  onClose(): void { this.contentEl.empty(); }
}

function choices(snapshot: WorkshopSnapshot, kinds?: Kind[]): Options {
  return [...snapshot.document.definitions].filter(([, card]) => !kinds || kinds.includes(card.properties.definition!.kind))
    .map(([id, card]) => [id, card.properties.definition!.label || card.markdown.split('\n')[0] || id]);
}

function properties(dialog: WorkshopDialog, snapshot: WorkshopSnapshot, definition: Definition): () => Definition {
  const { kind } = definition;
  const content=contentOf(definition);
  const classification=content && content!=='argument' && dialog.classification(content,definition);
  const label = dialog.text(t("Title (optional)", "Titel (optional)"), definition.label);
  const summary = dialog.text(t("Summary", "Kurzfassung"), definition.summary ?? '');
  const context = dialog.text(t("Context", "Kontext"), definition.context ?? '');
  const citation = dialog.text(t("Source / quotation", "Quelle / Zitat"), definition.citation ?? '');
  const width = dialog.text(t("Width in pixels (leave blank for default)", "Breite in Pixeln (leer für Standard)"), String(definition.width ?? ''));
  const role = definition.role ? dialog.choice(t("Role", "Rolle"), roleOptions, definition.role) : undefined;
  const currentType = sourceNames.get(definition.sourceType ?? '') ?? (definition.sourceType || 'source');
  const options: Options = sourceTypes.map(([code,label])=>[code,label]);
  if (!options.some(([code]) => code === currentType)) options.push([currentType, currentType]);
  const sourceType = kind === 'source' ? dialog.choice(t("Source type", "Quellenart"), options, currentType) : undefined;
  const inferences = kind === 'argument' && definition.inferences?.length ? dialog.multiple(t("Inferences", "Schlüsse"), choices(snapshot, ['inference']), definition.inferences ?? []) : undefined;
  const facet = kind === 'statement' ? 'acceptance' : kind === 'inference' ? 'strength' : kind === 'source' ? 'reliability' : undefined;
  const branch = kind === 'argument' || (kind === 'statement' && definition.links?.some(l => ['attack', 'support', 'undercut'].includes(l.kind)));
  const strength = branch ? dialog.text(assessmentLabels.strength, definition.assessment?.strength ?? '') : undefined;
  const assessment = facet ? dialog.text(assessmentLabels[facet], definition.assessment?.[facet] ?? '') : undefined;
  return () => {
    if (width().trim() && (!Number.isInteger(+width()) || +width() < 100 || +width() > 1600)) {
      throw new Error(t("Width must be between 100 and 1600 pixels.", "Die Breite muss zwischen 100 und 1600 Pixeln liegen."));
    }
    const result = { ...definition, label: label().trim(), summary: summary().trim() || undefined,
      context: context().trim() || undefined, citation: citation().trim() || undefined, width: width().trim() ? Number(width()) : undefined };
    if (classification) Object.assign(result,classification());
    if (role) result.role = (role() || undefined) as Definition['role'];
    if (sourceType) result.sourceType = sourceType() === 'source' ? undefined : sourceType();
    if (inferences) result.inferences = inferences();
    const rating = { ...definition.assessment };
    if (assessment && facet) rating[facet] = assessment().trim() || undefined;
    if (strength) rating.strength = strength().trim() || undefined;
    result.assessment = Object.values(rating).some(Boolean) ? rating : undefined;
    return result;
  };
}

export function openCardDialog(target: DialogTarget, card: Card): void {
  const definition = card.properties.definition!;
  const dialog = new WorkshopDialog(target, `${kindLabels[definition.kind]} bearbeiten`);
  const readProperties = properties(dialog, target.snapshot, definition);
  dialog.action(t("Save", "Speichern"), source => {
    const next = readProperties();
    return reviseDefinition(source, card.properties.entity, next);
  }, card.properties.placement);
  dialog.open();
}

export function openLinkDialog(target: DialogTarget, card: Card): void {
  const d = card.properties.definition!;
  const types = linkKindsFor(d.kind);
  const dialog = new WorkshopDialog(target, t("Edit relations", "Beziehungen bearbeiten"));
  const available: Options = [['', t("Select a relation and target", "Beziehung und Ziel auswählen")]];
  for (const kind of types) {
    for (const [id, label] of choices(target.snapshot, targets[kind])) {
      if (!acceptsBranch(target.snapshot.document, target.snapshot.document.definitions.get(id)!, d.kind)) continue;
      if (id === card.properties.entity || d.links?.some(link => link.kind === kind && link.target === id)) continue;
      available.push([kind + ':' + id, relationLabels[kind] + ' → ' + label + ' [' + id + ']']);
    }
  }
  if (available.length > 1) {
    const pick = dialog.choice(t("New reference", "Neuer Bezug"), available);
    dialog.action(t("Add relation", "Beziehung hinzufügen"), source => {
      const [type, to] = pick().split(':');
      const relation = types.find(kind => kind === type);
      if (!relation || !to) throw new Error(t("Select a reference.", "Wähle einen Bezug."));
      return applyLink(source, target.snapshot, {
        type: 'relation', entity: card.properties.entity, relation, target: to,
      }, () => durableId('bezug'));
    });
  } else dialog.contentEl.createEl('p', { text: t("No other suitable targets.", "Keine weiteren passenden Ziele.") });
  if (d.links?.length) {
    const existing = dialog.choice(t("Existing reference", "Vorhandener Bezug"), d.links.map(link => [link.id,
      `${relationLabels[link.kind]} → ${target.snapshot.document.definitions.get(link.target)?.properties.definition?.label || link.target}`]));
    dialog.action(t("Remove relation", "Beziehung entfernen"), source => reviseDefinition(source, card.properties.entity, { links: d.links?.filter(link => link.id !== existing()) }));
  }
  dialog.open();
}
