import { t } from '../../i18n';
import { Component, Notice, type TFile } from 'obsidian';
import type { WorkshopController, WorkshopSnapshot } from './controller';
import { essayMarkdown, essayPlan, writeParagraph, type EssayField } from './essay-plan';
import { removeLeaf } from './operations';
import { panelField, type PanelContext } from './panel-markdown';
import { iconButton, renderWorkshopMarkdown, renderEssayCard } from './map-render';

interface Draft { field: EssayField; text: string }
const pending = new WeakMap<TFile, Map<string, Draft>>();

export class EssayEditor extends Component {
  private drafts: Map<string, Draft>;
  private saving?: Promise<boolean>;
  private status?: HTMLElement;
  private inputs = new Map<string, HTMLElement>();
  private fields = new Map<string, HTMLElement>();
  private discard?: HTMLButtonElement;
  constructor(private controller: WorkshopController, private changed: () => void,
    private mapCard:(placement:string)=>HTMLElement|undefined,
    private reveal: (placement: string) => void, private exportText: () => void,
    private remove: (transform: (source: string) => string) => void) {
    super();
    this.drafts = pending.get(controller.file) ?? new Map<string, Draft>();
    pending.delete(controller.file);
  }

  onunload(): void {
    // Live panes never edit one another's unsaved paragraphs.
    if (this.dirty) pending.set(this.controller.file, this.drafts);
    this.inputs.clear();
    this.fields.clear();
  }

  get dirty() { return this.drafts.size > 0; }

  focus(placement: string, fallback?: string, search = false): void {
    const field = this.inputs.get(placement) ?? (fallback ? this.inputs.get(fallback) : undefined);
    if (!field) return;
    if (search) field.scrollIntoView({ block: 'nearest' });
    else field.focus();
  }

  render(host: HTMLElement, snapshot: WorkshopSnapshot, context: PanelContext): void {
    const {app,file,owner} = context;
    const resources = owner.addChild(new Component());
    this.inputs.clear();
    this.fields.clear();
    this.status = undefined;
    this.discard = undefined;
    const { sections, unplaced } = essayPlan(snapshot);
    const copy = async (text: string) => {
      try { await host.win.navigator.clipboard.writeText(text); new Notice(t("Text copied.", "Text kopiert.")); }
      catch { new Notice(t("Copy failed.", "Kopieren fehlgeschlagen.")); }
    };
    if (sections.length) {
      const tools = host.createDiv({ cls: 'eome-arg-inline-actions' });
      tools.addClass('eome-essay-actions');
      const copyButton = tools.createEl('button',{text:t("Copy essay", "Essay kopieren"),type:'button'});
      copyButton.onclick = () => void this.flush().then(ok => {
        if (!ok || !this.controller.snapshot) return;
        const text = essayMarkdown(this.controller.snapshot);
        if (text.trim()) void copy(text);
        else new Notice(t("Write an essay paragraph first.", "Schreibe zuerst einen Essayabsatz."));
      });
      tools.createEl('button',{text:t("Save as .md", "Als .md speichern"),type:'button'}).onclick = this.exportText;
      this.status = tools.createEl('small', { attr: { role: 'status' } });
    } else host.createEl('p', { text: t("An essay needs a thesis outside a category tree.", "Ein Essay braucht eine These außerhalb eines Kategorienbaums.") });
    for (const section of sections) {
      const group = host.createDiv({ cls: 'eome-arg-essay-section' });
      const heading = group.createEl('strong', { text: section.title });
      if (section.rank !== undefined) heading.createEl('small', { text: [t("●● Strong", "●● Stark"), t("Unrated", "Unbewertet"), t("● Weak", "● Schwach"), t("No force", "Ohne Stärke")][section.rank] });
      let previous: string | undefined;
      for (const field of section.fields) {
        const { row, key } = field;
        const label = row.title;
        const id = row.card.placement;
        if (previous!==id) renderEssayCard(group,app,file,resources,snapshot,row.card,this.mapCard(id),()=>this.reveal(id));
        previous = id;
        const draft = this.drafts.get(key) ?? { field, text: field.paragraph?.markdown ?? '' };
        const {el:area} = panelField(group,{app,file,owner:resources},{
          text:draft.text, placeholder:t("Write a paragraph…", "Absatz schreiben …"), label:section.title + ' · ' + label,
          change:text => {
            draft.text = text;
            this.drafts.set(key,draft);
            this.status?.setText(t("Draft", "Entwurf"));
          },
          finish:()=>void this.flush(),
        });
        this.fields.set(key, area);
        if (!this.inputs.has(row.card.placement)) this.inputs.set(row.card.placement, area);
        if (field.paragraph) this.inputs.set(field.paragraph.properties.placement, area);
      }
    }
    if (unplaced.length) host.createEl('h4', { text: t("Currently outside the essay", "Derzeit nicht im Essay") });
    for (const card of unplaced) {
      const item = host.createDiv({ cls: 'eome-arg-text-item' });
      item.tabIndex = -1;
      this.inputs.set(card.properties.placement, item);
      item.createEl('strong', { text: card.properties.definition?.links?.[0]?.target ?? card.properties.entity });
      renderWorkshopMarkdown(app,file,resources,item.createDiv({cls:'markdown-rendered'}),card.markdown);
      iconButton(item, t("Copy text", "Text kopieren"), 'copy', () => void copy(card.markdown));
      if (!card.node.children.length) iconButton(item, t("Remove paragraph", "Absatz entfernen"), 'trash-2', () => this.remove(source => {
        const current = this.controller.snapshot?.document.definitions.get(card.properties.entity);
        if (current?.markdown !== card.markdown) throw new Error(t("The paragraph has changed.", "Der Absatz wurde geändert."));
        return removeLeaf(source, card.properties.placement);
      }));
    }
    for (const [key, draft] of this.drafts) {
      if (sections.some(s => s.fields.some(f => f.key === key))) continue;
      host.createEl('p', { text: t("Draft without a corresponding card", "Entwurf ohne aktuelle Karte") });
      renderWorkshopMarkdown(app,file,resources,host.createDiv({cls:'markdown-rendered'}),draft.text);
      iconButton(host,t("Copy text", "Text kopieren"),'copy',()=>void copy(draft.text));
    }
    if (this.dirty) this.status?.setText(t("Unsaved draft", "Ungespeicherter Entwurf"));
    this.discard = host.createEl('button', { text: t("Discard drafts", "Entwürfe verwerfen") });
    this.discard.hidden = !this.dirty;
    this.discard.onclick = () => {
      this.drafts.clear();
      owner.removeChild(resources);
      host.empty();
      if (this.controller.snapshot) this.render(host, this.controller.snapshot, context);
    };
  }

  flush(): Promise<boolean> {
    if (this.saving) return this.saving;
    if (!this.dirty) return Promise.resolve(true);
    this.saving = this.save().then(result => { this.saving = undefined; return result; });
    return this.saving;
  }

  private async save(): Promise<boolean> {
    try {
      while (this.drafts.size) {
        const [key, draft] = [...this.drafts][0];
        const text = draft.text;
        const snapshot = this.controller.snapshot;
        const field = snapshot && essayPlan(snapshot).fields.find(f => f.key === key);
        if (!field || field.paragraph?.properties.entity !== draft.field.paragraph?.properties.entity ||
            field.paragraph?.markdown !== draft.field.paragraph?.markdown) throw new Error(t("The paragraph changed externally. Your draft has been preserved.", "Der Absatz wurde extern geändert. Dein Entwurf bleibt erhalten."));
        if ((field.paragraph?.markdown ?? '') !== text) {
          await this.controller.mutate(source => writeParagraph(source, field, text), snapshot);
          const fresh = essayPlan(this.controller.snapshot!).fields.find(f => f.key === key);
          if (fresh) {
            draft.field = fresh;
            const input = this.fields.get(key);
            if (input && fresh.paragraph) this.inputs.set(fresh.paragraph.properties.placement, input);
          }
          this.changed();
        }
        if (draft.text === text) this.drafts.delete(key);
      }
      if (this.discard) this.discard.hidden = true;
      this.status?.setText(t("Saved", "Gespeichert"));
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : t("Save failed.", "Speichern fehlgeschlagen.");
      if (this.discard) this.discard.hidden = false;
      this.status?.setText(message);
      new Notice(message);
      return false;
    }
  }
}
