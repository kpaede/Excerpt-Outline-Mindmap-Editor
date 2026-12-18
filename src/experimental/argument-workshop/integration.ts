import { localizedCommand } from '../../commands/localized-command';
import { t, onLanguageChange } from '../../i18n';
import { fitWorkshopEmbed, parseWorkshopEmbed } from './workshop-embed';
import { Component, MarkdownRenderChild, Notice, TFile, type MarkdownPostProcessorContext } from 'obsidian';
import englishExample from '../../../docs/argument-workshop/freedom.md';
import example from '../../../docs/argument-workshop/denklandschaft.md';
import { VIEW_TYPE_ARGUMENT_WORKSHOP, viewLabels } from '../../constants';
import type MindmapPlugin from '../../main';
import { blankWorkshop } from './codec';
import { workshopSnapshot } from './controller';
import { renderWorkshopMap } from './map-render';
import { renderTextPanel, type PanelMode } from './text-panel';
import { WorkshopView } from './workshop-view';

async function createWorkshop(plugin: MindmapPlugin, demo: boolean): Promise<void> {
  const base = demo ? t("Argument workshop example", "Argumentationswerkstatt Beispiel") : t("Argument workshop", "Argumentationswerkstatt");
  let path = `${base}.md`;
  for (let n = 2; await plugin.app.vault.adapter.exists(path); n++) path = `${base} ${n}.md`;
  const file = await plugin.app.vault.create(path, demo ? t(englishExample,example) : blankWorkshop());
  await plugin.openWorkshopReplacingLeaf(file);
}

function report(error: unknown): void { new Notice(error instanceof Error ? error.message : t("Could not open the argument workshop.", "Argumentationswerkstatt konnte nicht geöffnet werden.")); }

export function registerArgumentWorkshop(plugin: MindmapPlugin): void {
  plugin.registerView(VIEW_TYPE_ARGUMENT_WORKSHOP, leaf => new WorkshopView(leaf, plugin));
  plugin.register(() => plugin.app.workspace.detachLeavesOfType(VIEW_TYPE_ARGUMENT_WORKSHOP));
  localizedCommand(plugin,{ id: 'create-argument-workshop', name: () => t("Create argument workshop", "Argumentationswerkstatt anlegen"),
    callback: () => { void createWorkshop(plugin, false).catch(report); } });
  localizedCommand(plugin,{ id: 'create-argument-workshop-example', name: () => t("Create argument workshop example", "Beispiel für die Argumentationswerkstatt anlegen"),
    callback: () => { void createWorkshop(plugin, true).catch(report); } });
  localizedCommand(plugin,{
    id: 'open-argument-workshop', name: () => viewLabels.workshop,
    checkCallback(checking) {
      const file = plugin.app.workspace.getActiveFile();
      if (!file || file.extension !== 'md') return false;
      if (!checking) void plugin.openWorkshopReplacingLeaf(file).catch(report);
      return true;
    },
  });
  plugin.registerMarkdownCodeBlockProcessor('argument-workshop-eome', (source, el, ctx) => {
    const options=parseWorkshopEmbed(source);
    if (!options) {
      el.createEl('p', { text:t("Enter a note, then optionally a size (1–400%), map, outline, essay or check on the next line.", "Gib eine Notiz und optional eine Größe (1–400 %), map, outline, essay oder check in der nächsten Zeile an.") });
      return;
    }
    const {reference,mode,percent}=options;
    const file = plugin.app.metadataCache.getFirstLinkpathDest(reference, ctx.sourcePath);
    if (!(file instanceof TFile) || file.extension !== 'md') { el.createEl('p', { text: t("Workshop note not found.", "Werkstattnotiz nicht gefunden.") }); return; }
    if (file.path === ctx.sourcePath || el.closest('.eome-arg-embed')) {
      el.createEl('p', { text: t("Skipped nested workshop embed.", "Verschachtelte Werkstatt-Einbettung ausgelassen.") });
      return;
    }
    el.addClass('eome-arg-embed');
    renderWorkshopEmbed(plugin, file, el, ctx, mode, percent);
  });
}

class WorkshopEmbed extends MarkdownRenderChild {
  private rendering?: Component;
  private revision = 0;
  constructor(private readonly plugin: MindmapPlugin, private readonly file: TFile, host: HTMLElement, private readonly mode: 'map' | PanelMode, private readonly percent:number) {
    super(host);
  }
  onload(): void {
    let visible=false;
    let dirty=true;
    let deleted=false;
    let frame=0;
    const win=this.containerEl.win;
    const schedule=()=>{
      if (!visible || !dirty || deleted || frame) return;
      frame=win.requestAnimationFrame(()=>{
        frame=0;
        if (!visible || deleted) return;
        dirty=false;
        void this.render();
      });
    };
    const invalidate=(file:unknown)=>{
      if (file!==this.file) return;
      this.revision++;
      dirty=true;
      schedule();
    };
    this.register(onLanguageChange(()=>invalidate(this.file)));
    this.registerEvent(this.plugin.app.vault.on('modify',invalidate));
    this.registerEvent(this.plugin.app.vault.on('rename',invalidate));
    this.registerEvent(this.plugin.app.vault.on('delete', file => {
      if (file !== this.file) return;
      deleted=true;
      this.revision++;
      this.clear();
      this.containerEl.createEl('p', { text: t("Workshop note deleted.", "Werkstattnotiz wurde gelöscht.") });
    }));
    const observer=new IntersectionObserver(entries=>{
      visible=entries[entries.length-1].isIntersecting;
      schedule();
    },{rootMargin:'200px'});
    observer.observe(this.containerEl);
    this.register(()=>{observer.disconnect();win.cancelAnimationFrame(frame);});
  }
  onunload(): void { this.revision++; this.clear(); }
  private clear(): void {
    if (this.rendering) this.removeChild(this.rendering);
    this.rendering = undefined;
    this.containerEl.empty();
  }
  private async render(): Promise<void> {
    const revision = ++this.revision;
    try {
      const source = await this.plugin.app.vault.read(this.file);
      if (revision !== this.revision) return;
      const snapshot = workshopSnapshot(source);
      this.clear();
      const rendering = this.addChild(new Component());
      this.rendering = rendering;
      const toolbar=this.containerEl.createDiv({cls:'eome-arg-embed-bar'});
      const button = toolbar.createEl('button', { type:'button', text: t("Open workshop", "Werkstatt öffnen") });
      rendering.registerDomEvent(button, 'click', () => { void this.plugin.openWorkshopReplacingLeaf(this.file).catch(report); });
      const host = this.containerEl.createDiv({ cls: this.mode === 'map' ? 'eome-arg-map eome-arg-embed-map' : 'eome-arg-panel' });
      if (this.mode === 'map') {
        const {surface}=renderWorkshopMap(host, this.plugin.app, this.file, rendering, snapshot);
        fitWorkshopEmbed(host,surface,rendering,this.percent);
      } else renderTextPanel(host, this.plugin.app, this.file, rendering, snapshot, this.mode);
    } catch (error) {
      if (revision !== this.revision) return;
      this.clear();
      this.containerEl.createEl('p', { text: error instanceof Error ? error.message : t("Could not load workshop.", "Werkstatt konnte nicht geladen werden.") });
    }
  }
}

export function renderWorkshopEmbed(plugin: MindmapPlugin, file: TFile, host: HTMLElement, ctx: MarkdownPostProcessorContext, mode: 'map' | PanelMode = 'map', percent=100): void {
  ctx.addChild(new WorkshopEmbed(plugin, file, host, mode, percent));
}
