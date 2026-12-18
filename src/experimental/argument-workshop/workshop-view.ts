import { t, onLanguageChange } from '../../i18n';
import {insertOnLine,type InsertDrop} from './insert-on-line';
import { copyCards, pasteCards } from './card-clipboard';
import { pasteExcerpt, readExcerpt, registerExcerptPaste } from './excerpt-paste';
import { rewire, type WireDrop } from './rewire';
import { toggleRole } from './frame-members';
import { editCaption, type CardField } from './inline-caption';
import { gloss, contentOf } from './vocabulary';
import { buildTools } from './tool-palette';
import { changeContent, attach, makeStructure, jointSelection, reviseRelation } from './landscape';
import { documentIdGenerator } from './card-ids';
import { showRelation, showCardType, cardActions } from './landscape-menu';
import type { ToolDrop } from './tool-drop';
import { ConfirmCardDeletion, deleteCards, deletionScope } from './delete-cards';
import { additive, extendedSelection } from './card-selection';
import { workshopPanels } from './workshop-panels';
import { workshopChecks } from './checks';
import { CommentPanel } from './comment-panel';
import type { Feedback } from './model';
import { acceptsBranch } from './grouping';
import { separate } from './joint-actions';
import { CardSearch } from './card-search';
import { hierarchicalNeighbor, type NavigationDirection } from '../../view/navigation';
import { navigateCards, revealOffset } from './card-navigation';
import { OutlineReview } from './confirm-outline';
import { beginMapCard, type CardEdit, type MapCardRequest } from './card-edit';
import { InlineCardEditor, showRetainedText } from './inline-card-editor';
import { Component, TextFileView, Notice, Scope, TFile, type WorkspaceLeaf } from 'obsidian';
import { VIEW_TYPE_ARGUMENT_WORKSHOP } from '../../constants';
import type MindmapPlugin from '../../main';
import { DocumentConflictError } from '../../storage/document-writer';
import { WorkshopController, workshopSnapshot, needsOutlinePreview, type WorkshopSnapshot } from './controller';
import { connectMissing, applyBranch, type BranchDrop } from './card-motion';
import { reviseDefinition } from './operations';
import { exportWorkshopSvg, defaultHeading, renderWorkshopMarkdown, iconButton, renderWorkshopMap, updateBadge } from './map-render';
import { durableId, openCardDialog, openLinkDialog, type DialogTarget } from './dialogs';
import { buildOutlineCopy } from './outline-panel';
import { outlineRows } from './outline-rows';
import { panelLabels, renderTextPanel, type PanelMode } from './text-panel';
import { essayMarkdown, essayPlan } from './essay-plan';
import { EssayEditor } from './essay-editor';
import { exportReadableMarkdown } from './projection';
import { exportArgdownSample } from './argdown';
import { showWorkshopMenu } from './workshop-actions';
import { WorkshopDrag, type CommentDrop } from './workshop-drag';
import { WorkshopViewport } from './workshop-viewport';
import { applyLink } from './workshop-drop';
import { WorkshopOptions } from './workshop-options';
import { comments, type QuickCard } from './quick-add';

export class WorkshopView extends TextFileView {
  private controller?: WorkshopController;
  private inline?: InlineCardEditor;
  private review?: OutlineReview;
  private closing = false;
  private inserting = false;
  private renderResources?: Component;
  private controls?: Component;
  private drag?: WorkshopDrag;
  private search?: CardSearch;
  private viewport?: WorkshopViewport;
  private essay?: EssayEditor;
  private ratingsOpen = false;
  private mode: PanelMode = 'outline';
  private selection = new Set<string>();
  private get selected(): string | undefined { return this.selection.size === 1 ? this.selection.values().next().value : undefined; }
  private set selected(id: string | undefined) { this.selection = new Set(id ? [id] : []); }
  private deletion?: ConfirmCardDeletion;
  private deleting = false;
  private map!: HTMLElement;
  private panel!: HTMLElement;
  private openSide!: () => void;
  private outlineCopy!: HTMLButtonElement;
  private panelResources?: Component;
  private panelScroll: Record<PanelMode, number> = { outline: 0, essay: 0, check: 0 };
  private selectedEdge?: string;
  private checkFocus?: {placement:string;comment?:string};
  private tools!: ReturnType<typeof buildTools>;
  private message!: HTMLElement;
  private tabs!: HTMLElement;
  private zoom: 'auto' | 'fit' | number = 'auto';
  private scale = 1;
  private options!: WorkshopOptions;
  private comments!: CommentPanel;
  private empty!: HTMLElement;
  private cards = new Map<string, HTMLElement>();

  constructor(leaf: WorkspaceLeaf, private readonly plugin: MindmapPlugin) {
    super(leaf);
    this.allowNoFile = false;
    this.scope = new Scope(this.app.scope);
    this.scope.register(['Mod'], 'Enter', event => {
      if (event.isComposing || !this.panel || !event.target || !this.panel.contains(event.target as Node)) return;
      const field = event.target as HTMLElement;
      if (field.matches('.eome-arg-compose textarea')) {
        void this.comments.flush();
      } else if (field.matches('.eome-arg-essay-section textarea')) void this.essay?.flush();
      else return;
      return false;
    });
  }
  getViewType(): string { return VIEW_TYPE_ARGUMENT_WORKSHOP; }
  getIcon(): string { return 'git-fork'; }
  getDisplayText(): string { return this.file ? t('Argument workshop · ', 'Argumentationswerkstatt · ') + `${this.file.basename}` : t("Argument workshop", "Argumentationswerkstatt"); }
  // This view is selected by the note's format, not by the generic .md extension.
  canAcceptExtension(): boolean { return false; }

  // Keep the native TextFileView pane menu. All edits go through the guarded
  // document writer. Never expose a generated outline to Obsidian's autosave.
  getViewData(): string { return this.data; }
  setViewData(data: string): void {
    this.data = data;
    if (this.inline) {
      if (!this.controller?.busy && this.controller?.snapshot?.source !== data) {
        this.showError(t("The file changed externally. Your card text remains in the editor.", "Die Datei wurde extern geändert. Dein Kartentext bleibt im Editor."));
      }
      return;
    }
    if (this.controller && !this.controller.busy) {
      try {
        if (this.controller.load(data)) this.render();
      } catch (error) {
        this.controller.snapshot = undefined;
        this.render();
        this.showError(error);
      }
    }
  }
  clear(): void { this.data = ''; }

  async onLoadFile(file: TFile): Promise<void> {
    this.closing = false;
    const controller: WorkshopController = new WorkshopController(this.app, file, async (before, after) =>
      !this.closing && this.controller === controller && !!await this.review?.show(before, after) && this.controller === controller);
    this.controller = controller;
    this.checkFocus = undefined;
    this.selected = undefined;
    this.selectedEdge = undefined;
    this.panelScroll = { outline: 0, essay: 0, check: 0 };
    this.build();
    await super.onLoadFile(file);
    if (controller !== this.controller) return;
    const cards = controller.snapshot?.graph.cards.filter(c => c.definition?.kind !== 'essay');
    const first = cards?.find(card => card.definition?.role === 'thesis') ?? cards?.[0];
    if (first) this.map.ownerDocument.defaultView?.requestAnimationFrame(() => {
      if (controller !== this.controller || this.selected) return;
      this.viewport?.home();
      this.reveal(first.placement);
      const doc = this.map.ownerDocument;
      if (this.app.workspace.getMostRecentLeaf() === this.leaf && doc.activeElement === doc.body) {
        this.map.focus({ preventScroll: true });
      }
    });
    if (this.essay?.dirty && controller.snapshot) {
      this.mode = 'essay';
      this.renderPanel(controller, controller.snapshot);
    }
  }

  async onUnloadFile(file: TFile): Promise<void> {
    const controller = this.controller;
    if (controller?.file !== file) return;
    this.closing = true;
    this.deletion?.close();
    this.deletion = undefined;
    this.review?.close(false);
    if (this.inline && !await this.inline.finish()) {
      this.inline.retain();
      this.inline = undefined;
      new Notice(t("The card text will be available when you reopen the document in this session.", "Der Kartentext bleibt beim nächsten Öffnen in dieser Sitzung verfügbar."));
    }
    if (!await this.comments.flush()) new Notice(t("Your comment draft is retained for this session.", "Der Kommentarentwurf bleibt für diese Sitzung erhalten."));
    const essay = this.essay;
    if (essay && !(await essay.flush())) new Notice(t("Your unsaved essay draft is retained for this Obsidian session.", "Der ungespeicherte Essayentwurf bleibt für diese Obsidian-Sitzung verfügbar."));
    if (this.controller !== controller) return;
    if (essay) this.removeChild(essay);
    this.essay = undefined;
    if (this.controls) this.removeChild(this.controls);
    this.controls = undefined;
    this.review = undefined;
    this.drag = undefined;
    this.search = undefined;
    this.viewport = undefined;
    this.disposeRendering();
    this.controller = undefined;
    this.clear();
    this.cards.clear();
    this.contentEl.empty();
  }

  protected async onClose(): Promise<void> {
    if (this.controller) await this.onUnloadFile(this.controller.file);
  }

  private build(): void {
    this.contentEl.empty();
    const root = this.contentEl.createDiv({ cls: 'eome-arg-workshop' });
    const controls = this.addChild(new Component());
    this.controls = controls;
    controls.register(onLanguageChange(()=>void this.refreshLanguage()));
    const owner = this.controller!;
    const saveOptions = async (changes: Parameters<typeof owner.updateSettings>[0]) => {
      if (this.controller !== owner || !await this.prepareInline()) return;
      try {
        if (await owner.updateSettings(changes) && this.controller === owner) {
          this.render();
          if (this.selected) this.reveal(this.selected);
        }
      } catch (error) { if (owner === this.controller) this.showError(error); }
    };
    this.search = new CardSearch(root, controls, placement => {
      if (this.cards.has(placement)) this.reveal(placement);
      else this.showHidden(placement, true);
    }, () => {
      this.onResize();
      if (this.inline) this.inline.focus();
      else this.map.focus({ preventScroll: true });
    });
    this.message = root.createDiv({ cls: 'eome-arg-status', attr: { role: 'status' } });
    const dragStatus = root.createDiv({ cls: 'eome-arg-sr-only', attr: { role: 'status' } });
    const columns = root.createDiv({ cls: 'eome-arg-columns' });
    const palette = columns.createDiv({ cls: 'eome-arg-palette' });
    const heading = palette.createDiv({ cls: 'eome-arg-palette-heading', text: t("Building blocks", "Bausteine") });
    const list = palette.createDiv({ cls: 'eome-arg-palette-list' });
    const mapFrame = columns.createDiv({ cls: 'eome-arg-map-frame mindmap-wrapper' });
    this.zoom = 'auto';
    this.options = controls.addChild(new WorkshopOptions(mapFrame, {
      undo: () => void this.restore(false), redo: () => void this.restore(true),
      fit: () => {
        this.cancelZoom();
        this.zoom = 'fit';
        this.scaleMap();
        this.viewport?.home();
        if (owner.snapshot?.settings.zoomFactor) void saveOptions({ zoomFactor: undefined });
      },
      scale: () => this.scale,
      zoom: (value, commit) => {
        this.setScale(value,undefined,commit);
      },
      read: async () => await this.prepareInline() ? owner.snapshot?.settings : undefined,
      save: saveOptions,
      nodes: () => owner.snapshot?.graph.cards.filter(card => card.definition?.kind !== 'essay').map(card => ({ text: card.markdown })) ?? [],
    }));
    this.comments = controls.addChild(new CommentPanel(async (transform, snapshot, placement) => {
      if (owner !== this.controller) throw new DocumentConflictError();
      await owner.mutate(transform,snapshot);
      if (owner !== this.controller || !owner.snapshot) return;
      this.data = owner.snapshot.source;
      this.drag?.updateSnapshot(owner.snapshot);
      this.options.toolbar.setHistory(owner.canUndo(),owner.canRedo());
      const entity = snapshot.graph.cards.find(c => c.placement === placement)?.entity;
      for (const card of owner.snapshot.graph.cards) {
        if (card.entity !== entity) continue;
        const badge = this.cards.get(card.placement)?.querySelector<HTMLElement>('.eome-arg-comment-count');
        if (badge) updateBadge(badge,owner.snapshot,entity);
      }
      this.updateTabs(owner.snapshot);
    }, (placement,comment) => this.highlightCheck(placement,comment), () => owner.snapshot, owner.file, () => {
      if (!this.closing && owner === this.controller && owner.snapshot && this.mode === 'check') {
        this.panelScroll.check = this.panel.scrollTop;
        this.renderPanel(owner,owner.snapshot);
        this.renderSelection();
      }
    }));
    const bar = this.options.toolbar.buttonsGroup;
    bar.createDiv({ cls: 'toolbar-separator' });
    iconButton(bar, t("Search cards", "Karten durchsuchen"), 'search', () => void this.openSearch());
    iconButton(bar, t("Open Markdown source", "Markdown-Quelle öffnen"), 'file-text', () => void this.openSource());
    iconButton(bar, t("Export", "Exportieren"), 'download', anchor => showWorkshopMenu(anchor, menu => {
      for (const [format, title] of [['md', 'Markdown'], ['essay', t("Essay as Markdown", "Essay als Markdown")], ['svg', 'SVG'], ['argdown', t("Argdown (subset)", "Argdown (Teilmenge)")]] as const) {
        if (format === 'essay' && (!owner.snapshot || !essayPlan(owner.snapshot).sections.length)) continue;
        menu.addItem(item => item.setTitle(title).onClick(() => void this.export(format).catch(error => this.showError(error))));
      }
    }));
    this.map = mapFrame.createDiv({ cls: 'eome-arg-map', attr: { 'aria-label': t("Argument map", "Argumentkarte"), role: 'region', tabindex: '0' } });
    controls.register(()=>this.cancelZoom());
    controls.registerDomEvent(this.map,'wheel',event=>{
      if ((event.target as Element).closest('input,textarea,select,.cm-editor,iframe,video,audio,[contenteditable=true]')) return;
      event.preventDefault();
      event.stopPropagation();
      const unit = event.deltaMode===1 ? 16 : event.deltaMode===2 ? this.map.clientHeight : 1;
      if (event.ctrlKey || event.metaKey) this.setScale(this.scale * Math.exp(-event.deltaY * unit * .006),event);
      else {
        const horizontal=event.shiftKey && !event.deltaX;
        this.map.scrollBy({left:(horizontal ? event.deltaY : event.deltaX)*unit,top:horizontal ? 0 : event.deltaY*unit,behavior:'instant'});
      }
    },{capture:true,passive:false});
    registerExcerptPaste(controls,this.map,()=>this.selected,(key,text)=>void this.insertExcerpt(key,text));
    this.empty = mapFrame.createDiv({ cls: 'eome-arg-map-empty' });
    this.empty.hidden = true;
    const start = this.button(this.empty, t("Create card", "Karte anlegen"), () => {
      this.placeTool();
    });
    start.addClass('mod-cta');
    const minimap = mapFrame.createEl('button', { cls: 'eome-arg-minimap', attr: {
      type: 'button', 'aria-label': t("Map overview", "Kartenübersicht"), title: t("Map overview", "Kartenübersicht"),
    } });
    minimap.hidden = true;
    this.viewport = controls.addChild(new WorkshopViewport(this.map, minimap, () => this.clearSelection(),
      (ids, extend) => this.markCards(ids, extend)));
    this.drag = controls.addChild(new WorkshopDrag(root, this.map, dragStatus, (drop, snapshot) => this.commitDrop(drop, snapshot),
      () => this.tools.read(), () => this.selection));
    this.tools = buildTools(list, this.drag, () => this.placeTool(this.selected), type => {
      const snapshot = this.controller?.snapshot;
      if (!snapshot) return;
      const id = documentIdGenerator(snapshot.document)(type, 'group');
      const placements = new Set(this.selection);
      void this.apply(source => makeStructure(source, placements, type, id), undefined, snapshot).then(() => {
        if (this.cards.has(id)) this.reveal(id,false);
      });
    }, item => void this.createCard({ item, at: this.selected }), (id,predicate) => {
      const current = this.controller?.snapshot;
      if (current && this.selectedEdge?.startsWith('group:') && this.selected) {
        const key=this.selected;
        void this.apply(source=>connectMissing(source,[key],{content:'statement',predicate}),key,current);
        return;
      }
      if (current && this.selectedEdge === id) void this.apply(source =>
        reviseRelation(source,id,r=>({...r,...predicate})),undefined,current);
    },(entity,content,subtype)=>{
      const current = this.controller?.snapshot;
      if (current && this.selected) void this.apply(source=>changeContent(source,entity,content,subtype),this.selected,current);
    });
    controls.registerDomEvent(this.map, 'dblclick', event => {
      if ((event.target as Element).closest('.eome-arg-card, .eome-arg-edge')) return;
      this.placeTool();
    });
    controls.registerDomEvent(root, 'click', event => {
      if (!additive(event) || this.inline) return;
      const element = event.target as Element;
      if (element.closest('input, textarea, select, a, .clickable-icon, [contenteditable=true]')) return;
      const id = element.closest<HTMLElement>('[data-card-placement]')?.dataset.cardPlacement ??
        element.closest<HTMLElement>('.eome-arg-outline-title')?.dataset.placement;
      if (!id) return;
      event.preventDefault();
      event.stopPropagation();
      this.markCards([id], true, true);
    }, true);
    controls.registerDomEvent(root, 'keydown', event => this.handleMapKey(event));
    const side = columns.createDiv({ cls: 'eome-arg-side' });
    const review = side.createDiv({ cls: 'eome-arg-side-form' });
    review.hidden = true;
    this.review = new OutlineReview(review,()=>this.openSide());
    showRetainedText(this.controller!.file, side);
    this.tabs = side.createDiv({ cls: 'eome-arg-tabs', attr: { 'aria-label': t("Text view", "Textansicht"), role: 'group' } });
    for (const mode of Object.keys(panelLabels) as PanelMode[]) {
      const button = this.button(this.tabs, panelLabels[mode], () => {
        if (this.mode !== mode) void this.switchPanel(mode);
      });
      button.dataset.mode = mode;
    }
    const controller = this.controller!;
    this.essay = this.addChild(new EssayEditor(controller, () => {
      if (controller !== this.controller || !controller.snapshot || this.closing) return;
      this.data = controller.snapshot.source;
      this.options.toolbar.setHistory(controller.canUndo(), controller.canRedo());
      this.message.empty();
      this.drag?.updateSnapshot(controller.snapshot);
      this.search?.setCards(controller.snapshot.graph.cards);
      this.renderSelection();
    }, placement=>this.cards.get(placement), placement => this.focusCard(placement), () => void this.export('essay').catch(error => this.showError(error)),
    transform => void this.apply(transform)));
    this.panel = side.createDiv({ cls: 'eome-arg-panel' });
    this.outlineCopy = buildOutlineCopy(this.tabs, () => {
      const current = this.inline?.edit.display ?? controller.snapshot;
      if (!current) return [];
      const rows = outlineRows(current);
      const inline = this.inline;
      if (inline) for (const row of rows) {
        if (row.card.entity === inline.edit.entity) {
          row.card = { ...row.card, markdown: inline.text };
          row.title = inline.text || '…';
        }
      }
      return rows;
    }, () => controller.snapshot!.settings.outline);
    this.openSide = workshopPanels(controls,columns,mapFrame,palette,heading,side,this.tabs,()=>this.onResize(),()=>{
      this.checkFocus = undefined;
      this.renderCheckFocus();
    });
  }

  private async refreshLanguage(): Promise<void> {
    const controller = this.controller;
    if (!controller?.snapshot || controller.busy || this.deletion || this.contentEl.querySelector('.is-reviewing')) return;
    if (!await this.prepareInline() || this.controller!==controller || !controller.snapshot) return;
    this.disposeRendering();
    if (this.essay) this.removeChild(this.essay);
    if (this.controls) this.removeChild(this.controls);
    controller.snapshot = workshopSnapshot(controller.snapshot.source);
    this.build();
    this.render();
  }

  private async openSearch(): Promise<void> {
    if (!await this.prepareInline()) return;
    this.search?.open();
    this.onResize();
  }

  private markCards(ids: string[], extend: boolean, toggle = false): void {
    if (this.inline) return;
    this.selection = extendedSelection(extend ? this.selection : [], ids.filter(id => this.cards.has(id)), toggle);
    this.selectedEdge = undefined;
    if (this.mode === 'check' && this.controller?.snapshot) this.comments.select(this.controller.snapshot, this.selected);
    this.renderSelection();
    this.map.focus({ preventScroll: true });
  }

  private clearSelection(): void {
    if (this.inline) {
      const current = this.controller;
      void this.finishInline().then(ok => { if (ok && this.controller === current && !this.inline) this.clearSelection(); });
      return;
    }
    this.markCards([], false);
  }

  private deleteSelection(): void {
    const controller = this.controller;
    const snapshot = controller?.snapshot;
    if (!controller || !snapshot || this.deleting || this.inline || this.deletion) return;
    if (this.selectedEdge) {
      const edge = this.selectedEdge;
      if (snapshot.relations.some(r=>r.id===edge) || snapshot.document.cards.some(c=>c.properties.definition?.links?.some(l=>l.id===edge)))
        void this.apply(source=>deleteCards(source,new Set(),edge),undefined,snapshot);
      return;
    }
    if (!this.selection.size) return;
    const ids = new Set(this.selection);
    const branch = deletionScope(snapshot,ids);
    const remove = async (full:boolean) => {
      if (controller !== this.controller || this.closing || this.deleting) return;
      this.deleting = true;
      try {
        await this.commitEdit(source => deleteCards(source, full ? branch : ids), undefined, snapshot);
        if (controller === this.controller) this.clearSelection();
      } catch (error) {
        if (controller === this.controller) this.showError(error);
      } finally { this.deleting = false; }
    };
    if (branch.size <= ids.size) { void remove(false); return; }
    this.deletion = new ConfirmCardDeletion(this.app, ids.size, branch.size - ids.size,
      [...branch].some(id=>snapshot.frames.members.has(id)), ids.size===1 && snapshot.frames.members.has([...ids][0]), full => void remove(full), () => {
      this.deletion = undefined;
      if (!this.closing && this.controller === controller) this.map.focus({ preventScroll: true });
    });
    this.deletion.open();
  }

  private handleMapKey(event: KeyboardEvent): void {
    if (event.defaultPrevented || this.inline || event.isComposing || event.altKey) return;
    const el = event.target as HTMLElement;
    if (el.closest('input, textarea, select, [contenteditable=true], .cm-editor, .eome-arg-compose, .eome-arg-essay-section')) return;
    const mod = event.metaKey || event.ctrlKey;
    if (mod && !event.shiftKey && event.key.toLowerCase()==='c' && this.selection.size &&
        !this.selectedEdge && !this.map.win.getSelection()?.toString()) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) void this.copyCards(this.selection);
      return;
    }
    if (mod && event.key.toLowerCase()==='a' && !event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      this.markCards([...this.cards.keys()],false);
      return;
    }
    if (mod && ['+','=','-','0'].includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      this.setScale(event.key==='0' ? 1 : this.scale * (event.key==='-' ? 1/1.15 : 1.15));
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.clearSelection();
      return;
    }

    if (mod && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      event.stopPropagation();
      void this.restore(event.shiftKey);
      return;
    }
    if (mod && event.shiftKey && event.key.toLowerCase() === 'm' && this.selected) {
      event.preventDefault();
      event.stopPropagation();
      void this.createCard({ item: comments[0], at: this.selected });
      return;
    }
    if (!mod && (event.key === 'Delete' || event.key === 'Backspace')) {
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) this.deleteSelection();
      return;
    }
    if (el !== this.map && !el.closest('.eome-arg-card-title, .eome-arg-outline-title') &&
        !(event.key.startsWith('Arrow') && el.closest('.eome-arg-palette'))) return;
    if (el.closest('.eome-arg-card-title') && event.key==='Enter' && !mod) return;
    if (event.key === 'ContextMenu') {
      const first = this.selection.values().next().value;
      const box = first && this.cards.get(first);
      if (box) { event.preventDefault(); this.openCardMenu(first, box); }
      return;
    }
    if (event.shiftKey && !event.key.startsWith('Arrow')) return;
    if (mod && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      event.stopPropagation();
      void this.openSearch();
      return;
    }
    const placement = el.closest<HTMLElement>('[data-card-placement]')?.dataset.cardPlacement ??
      [...this.selection].pop();
    const target = this.dialogTarget();
    const card = target?.snapshot.document.cards.find(entry => entry.properties.placement === placement);
    if (!placement && !mod && event.key.startsWith('Arrow')) {
      const first = this.cards.keys().next().value;
      if (first) { event.preventDefault(); this.focusCard(first); }
      return;
    }
    if (!target || !card || !placement) return;
    const key = event.key;
    if (mod && this.selection.size !== 1) return;
    if (mod && (key === 'ArrowLeft' || key === 'ArrowRight')) {
      event.preventDefault();
      if (!event.repeat) void this.createCard({ siblingOf: placement, before: key === 'ArrowLeft' });
    } else if (mod && key === 'ArrowDown') {
      event.preventDefault();
      if (!event.repeat) void this.createCard({tool:target.snapshot.settings.keyboard,
        destination:{kind:'card',id:card.properties.entity}});
    } else if (!mod && key.startsWith('Arrow')) {
      event.preventDefault();
      event.stopPropagation();
      const { document, settings } = target.snapshot;
      let next: string | undefined;
      if (settings.general.keyboardNavigation === 'spatial') next = navigateCards(this.cards, placement, key);
      else {
        const visible = document.cards.filter(entry => this.cards.has(entry.properties.placement));
        const lines = new Set(visible.map(entry => entry.node.line));
        const line = hierarchicalNeighbor(visible.map(entry => ({ ...entry.node, children: entry.node.children.filter(child => lines.has(child.line)) })), card.node.line,
          key.slice(5).toLowerCase() as NavigationDirection);
        next = document.cards.find(entry => entry.node.line === line)?.properties.placement;
        if (!next && (key==='ArrowLeft'||key==='ArrowRight') && !target.snapshot.bindings.parent.has(card.properties.entity)) {
          const roots=visible.filter(c=>!target.snapshot.bindings.parent.has(c.properties.entity));
          next=roots[roots.indexOf(card)+(key==='ArrowLeft'?-1:1)]?.properties.placement;
        }
      }
      if (next && event.shiftKey) {
        this.markCards([next],true);
        this.cards.get(next)?.scrollIntoView({block:'nearest',inline:'nearest'});
      } else if (next) this.focusCard(next);
    } else if (!mod && (key === 'F2' || key === 'Enter')) {
      event.preventDefault();
      if (!event.repeat) void this.editText(card.properties.entity, placement);
    }
  }

  private showHidden(placement: string, search = false): void {
    const snapshot = this.controller?.snapshot;
    const card = snapshot?.document.cards.find(c => c.properties.placement === placement);
    if (!card || !snapshot || card.properties.definition?.kind === 'essay') {
      void this.openEssay(placement,search);
      return;
    }
    const ids = snapshot.document.cards.filter(c => c.properties.definition?.structure && c.properties.definition.collapsed &&
      c.node.line < card.node.line && c.node.endLine >= card.node.line).map(c => c.properties.entity);
    for (const frame of snapshot.frames.ancestors(placement)) {
      const p = snapshot.document.cards.find(c=>c.properties.placement===frame)?.properties;
      if (p?.definition?.collapsed && !ids.includes(p.entity)) ids.push(p.entity);
    }
    if (ids.length) void this.apply(source => ids.reduce((s,id) => reviseDefinition(s,id,{collapsed:undefined}),source),placement,snapshot);
  }

  private focusCard(placement: string): void {
    if (!this.cards.has(placement)) { this.showHidden(placement); return; }
    if (!this.inline) this.map.focus({ preventScroll: true });
    this.reveal(placement);
  }

  onResize(): void {
    if (this.zoom === 'fit' || this.zoom === 'auto') this.scaleMap();
    this.viewport?.update();
  }

  private zoomTimer?: number;
  private cancelZoom() {
    this.map.win.clearTimeout(this.zoomTimer);
    this.zoomTimer = undefined;
  }

  private setScale(value:number, pointer?:WheelEvent, commit = true) {
    const surface = this.map.firstElementChild;
    if (!surface || !this.controller?.snapshot) return;
    this.cancelZoom();
    const area = this.map.getBoundingClientRect();
    const x = pointer?.clientX ?? area.left + this.map.clientWidth/2;
    const y = pointer?.clientY ?? area.top + this.map.clientHeight/2;
    const old = surface.getBoundingClientRect();
    this.zoom = Math.max(.1,Math.min(3,value));
    this.scaleMap();
    const rect = surface.getBoundingClientRect();
    if (old.width && old.height) this.map.scrollBy({
      left:rect.left+(x-old.left)*rect.width/old.width-x,
      top:rect.top+(y-old.top)*rect.height/old.height-y,behavior:'instant',
    });
    this.viewport?.update();
    if (!commit) return;
    const owner = this.controller;
    const zoomFactor = Number(this.scale.toFixed(3));
    const save = () => {
      if (this.closing || owner!==this.controller) return;
      if (owner.busy || this.inline || this.deletion || this.comments.dirty || this.essay?.dirty ||
          this.map.closest('.is-argument-dragging')) {
        this.zoomTimer = this.map.win.setTimeout(save,350);
        return;
      }
      this.zoomTimer = undefined;
      void owner.updateSettings({zoomFactor}).then(changed=>{
        if (!changed || this.controller!==owner || !owner.snapshot) return;
        this.data = owner.snapshot.source;
        this.drag?.updateSnapshot(owner.snapshot);
      }).catch(error=>{ if (this.controller===owner) this.showError(error); });
    };
    this.zoomTimer = this.map.win.setTimeout(save,350);
  }

  private scaleMap(): void {
    const surface = this.map.firstElementChild as HTMLElement | null;
    if (!surface) return;
    const fit = Math.min(1, (this.map.clientWidth - 2) / surface.offsetWidth, (this.map.clientHeight - 2) / surface.offsetHeight);
    const scale = this.zoom === 'auto' ? Math.max(.74, fit)
      : this.zoom === 'fit' ? Math.max(.05, fit) : Number(this.zoom);
    this.scale = scale;
    this.map.toggleClass('is-overview', scale < .62);
    this.options.toolbar.setZoomFactor(scale);
    this.map.setCssProps({ '--eome-arg-map-scale': String(scale) });
    this.viewport?.update();
  }

  private async refresh(): Promise<void> {
    const controller = this.controller;
    if (!controller) return;
    try {
      if (await controller.refresh() && controller === this.controller) this.render();
    } catch (error) {
      if (controller !== this.controller) return;
      controller.snapshot = undefined;
      this.render();
      this.showError(error);
    }
  }

  private disposeRendering(): void {
    if (this.panelResources) this.removeChild(this.panelResources);
    this.panelResources = undefined;
    if (this.renderResources) this.removeChild(this.renderResources);
    this.renderResources = undefined;
  }

  private editField(entity:string,key:CardField,anchor:Element,fallback:string) {
    const base = this.controller?.snapshot;
    const d = base?.document.definitions.get(entity)?.properties.definition;
    const surface = anchor.closest<HTMLElement>('.eome-arg-surface');
    if (!d || !surface || !this.renderResources || this.inline) return;
    editCaption(surface,anchor,this.renderResources,key === 'caption' ? t("Card label", "Kartenbezeichnung") : t("Card detail", "Kartendetail"),
      d[key] || fallback, text => void this.apply(source => reviseDefinition(source,entity,{
        [key]:key === 'label' ? text : text && text !== fallback ? text : undefined,
      }),undefined,base));
  }

  private render(display?: WorkshopSnapshot, expanded?: string): void {
    if (this.inline || this.closing) return;
    const controller = this.controller;
    const snapshot = display ?? controller?.snapshot;
    const viewport = { x: this.map.scrollLeft, y: this.map.scrollTop };
    this.panelScroll[this.mode] = this.panel.scrollTop;
    this.disposeRendering();
    this.map.empty();
    this.cards.clear();
    this.search?.setCards(snapshot?.graph.cards ?? []);
    this.options.toolbar.setHistory(!!snapshot && !!controller?.canUndo(), !!snapshot && !!controller?.canRedo());
    this.message.textContent = controller?.snapshot && needsOutlinePreview(controller.snapshot)
      ? t("Preview · You can review the Markdown before saving for the first time.", "Vorschau · Beim ersten Speichern kannst du das Markdown prüfen.") : '';
    this.empty.hidden = !snapshot || snapshot.graph.cards.some(c => c.definition?.kind !== 'essay');
    if (!controller || !snapshot) {
      this.panel.empty();
      this.outlineCopy.hidden = true;
      this.selection.clear();
      this.selectedEdge = undefined;
      this.options.toolbar.outlineStats.setText('');
      this.viewport?.clear();
      this.drag?.clearSurface();
      this.renderSelection();
      return;
    }
    if (this.selected && !snapshot.graph.cards.some(card => card.placement === this.selected && card.definition?.kind !== 'essay')) {
      this.selected = snapshot.graph.cards.find(card => card.definition?.role === 'thesis')?.placement
        ?? snapshot.graph.cards.find(c => c.definition?.kind !== 'essay')?.placement;
    }
    if (this.zoomTimer === undefined) {
      if (snapshot.settings.zoomFactor) this.zoom = snapshot.settings.zoomFactor;
      else if (typeof this.zoom === 'number') this.zoom = 'auto';
    }
    this.data = controller.snapshot!.source;
    const resources = this.addChild(new Component());
    this.renderResources = resources;
    const current = () => controller.snapshot ?? snapshot;
    const selectRelation = (id:string) => {
      if (this.inline) return;
      this.selection.clear();
      this.selectedEdge = id;
      if (this.mode === 'check') this.comments.select(current(),undefined);
      this.renderSelection();
      this.map.focus({preventScroll:true});
    };
    const rendered = renderWorkshopMap(this.map, this.app, controller.file, resources, snapshot, {
      select: (placement, edge) => {
        if (!this.inline) this.reveal(placement, false, false, edge);
        else if (this.inline.edit.placement !== placement) void this.finishInline().then(ok => {
          if (ok && controller === this.controller && this.cards.has(placement)) this.reveal(placement, true, false, edge);
        });
      },
      editText: (entity, placement) => void this.editText(entity, placement),
      typeMenu:(placement,anchor)=>{
        const target=this.dialogTarget();
        const card=target?.snapshot.graph.cards.find(c=>c.placement===placement);
        if (!this.inline && target && card) showCardType(target,placement,anchor,()=>
          this.editField(card.entity,'caption',anchor,defaultHeading(card,!!card.definition?.structure)),this.tools.variants,
          (type,subtype)=>{ if (this.selected===placement && !this.selectedEdge) this.tools.applyCard(type,subtype); });
      },
      comments: at => {
        void this.prepareInline().then(ok => {
          if (!ok || controller !== this.controller || !this.cards.has(at)) return;
          this.reveal(at, false);
          void this.showComments(at);
        });
      },
      add: (placement, anchor,event) => this.openCardMenu(placement, anchor,event),
      field: (entity,key,anchor,fallback) => this.editField(entity,key,anchor,fallback),
      relation: {
        select: selectRelation,
        menu: (id,x,y) => {
          const target = this.dialogTarget();
          if (!this.inline && target) showRelation(target, id, x, y, this.map.ownerDocument, at => this.focusCard(at),this.tools);
        },
        edit: (id,anchor) => {
          if (this.inline) return;
          const base = current();
          const relation = base.relations.find(r=>r.id===id);
          const edge = base.graph.edges.find(e=>e.id===id);
          if (!relation && !edge) return;
          const initial = relation ? gloss(relation) : edge!.label;
          editCaption(rendered.surface,anchor,resources,t("Relation label", "Beziehungsbezeichnung"),initial,text => {
            const caption = text || undefined;
            if (relation) void this.apply(source => reviseRelation(source,id,r=>({...r,
              caption:caption === gloss({...r,caption:undefined}) ? undefined : caption})),undefined,base);
            else if (edge) {
              const links = base.document.definitions.get(edge.source)?.properties.definition?.links;
              void this.apply(source => reviseDefinition(source,edge.source,{
                links:links?.map(link=>link.id === id ? {...link,caption} : link),
              }),undefined,base);
            }
          });
        },
      },
      resize: (layout, surface) => {
        this.scaleMap();
        this.viewport?.setSurface(surface, layout);
        this.drag?.setSurface(current(), layout, surface);
        this.renderSelection();
      },
      role: (placement,key) => void this.apply(source => toggleRole(source,placement,key),placement,current()),
      expand: (entity, placement) => void this.apply(source => reviseDefinition(source, entity, { collapsed: undefined }), placement, current()),
    }, expanded);
    this.cards = rendered.elements;
    this.scaleMap();
    this.map.scrollLeft = viewport.x;
    this.map.scrollTop = viewport.y;
    this.viewport?.setSurface(rendered.surface, rendered.layout);
    this.drag?.setSurface(snapshot, rendered.layout, rendered.surface);
    this.renderPanel(controller, snapshot);
    const drafts = snapshot.graph.cards.filter(card => card.draft).length;
    this.options.toolbar.outlineStats.title = (`${this.cards.size} ${this.cards.size === 1 ? t("Card", "Karte") : t("Cards", "Karten")}${drafts ? t(` · ${drafts} drafts`, ` · ${drafts} im Entwurf`) : ''}`);
    this.renderSelection();
  }

  private renderPanel(controller: WorkshopController, snapshot: WorkshopSnapshot): void {
    if (this.panelResources) this.removeChild(this.panelResources);
    this.panelResources = this.addChild(new Component());
    this.panel.empty();
    this.outlineCopy.hidden = this.mode !== 'outline';
    const context = {app:this.app,file:controller.file,owner:this.panelResources};
    if (this.mode === 'check') {
      this.comments.render(this.panel, snapshot, this.selected, (el,value)=>renderWorkshopMarkdown(this.app,controller.file,context.owner,el,value),context);
    }
    if (this.mode === 'essay') this.essay?.render(this.panel, snapshot,context);
    else renderTextPanel(this.panel, this.app, controller.file, this.panelResources, snapshot, this.mode, {
      editCaption: placement => {
        const box = this.cards.get(placement);
        const button = box?.querySelector<HTMLElement>('.eome-arg-card-title');
        const card = snapshot.graph.cards.find(c=>c.placement===placement);
        if (button && box && card) this.editField(card.entity,'caption',button,defaultHeading(card,box.hasClass('is-joint')));
      },
      ratingsOpen: this.ratingsOpen,
      toggleRatings: open => { this.ratingsOpen = open; },
      update: transform => void this.apply(transform, undefined, snapshot),
      reveal: placement => {
        if (this.mode==='check') { this.highlightCheck(placement); return; }
        if (!this.cards.has(placement)) this.showHidden(placement);
        else if (!this.inline) this.focusCard(placement);
        else if (this.inline.edit.placement === placement) this.inline.focus();
        else void this.finishInline().then(ok => {
          if (ok && controller === this.controller && this.cards.has(placement)) this.focusCard(placement);
        });
      },
      editText: (entity, placement) => void this.editText(entity, placement),
      standardize: text => void this.standardize(snapshot, text),
      repair: (entity, link, target) => {
        const definition = snapshot.document.definitions.get(entity)?.properties.definition;
        const relation = definition?.links?.find(item => item.id === link)?.kind;
        if (relation) void this.apply(source=>applyLink(source,snapshot,
          {type:'relation',entity,replace:link,relation,target},()=>durableId('bezug')),undefined,snapshot);
      },
      properties: entity => void this.edit(entity),
      links: entity => {
        const target = this.dialogTarget();
        const card = target?.snapshot.document.definitions.get(entity);
        if (target && card) openLinkDialog(target, card);
      },
    });
    this.updateTabs(snapshot);
    this.panel.scrollTop = this.panelScroll[this.mode];
  }

  private updateTabs(snapshot: WorkshopSnapshot): void {
    this.tabs.querySelectorAll<HTMLButtonElement>('button[data-mode]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.mode === this.mode));
      if (button.dataset.mode === 'check') {
        const n = workshopChecks(snapshot).openCards;
        button.setText(n ? t("Check · ", "Prüfung · ") + n : t("Check", "Prüfung"));
        button.title = (n === 1 ? t("One card", "Eine Karte") : n + t(" cards", " Karten")) + t(" with open issues or comments", " mit offenen Hinweisen oder Kommentaren");
        button.setAttribute('aria-label', t("Check · ", "Prüfung · ") + button.title);
      }
    });
  }

  private async copyCards(selection:ReadonlySet<string>) {
    const snapshot=this.controller?.snapshot;
    if (!snapshot) return;
    try {
      await this.map.win.navigator.clipboard.writeText(copyCards(snapshot,selection));
    } catch (error) { this.showError(error); }
  }

  private async insertExcerpt(placement:string,provided?:string) {
    const controller=this.controller;
    const snapshot=controller?.snapshot;
    if (!controller || !snapshot || this.inline) return;
    let text:string;
    try {
      text=provided ?? await readExcerpt(this.map.win.navigator.clipboard);
    } catch {
      new Notice(t("Cannot read the clipboard. Select a card and paste with Ctrl or Cmd + V.", "Zwischenablage nicht lesbar. Wähle die Karte und füge mit Strg oder Cmd + V ein."));
      return;
    }
    if (this.closing || this.controller!==controller) return;
    let first:string|undefined;
    try {
      await this.commitEdit(source=>{
        const pasted=pasteCards(source,placement,text) ?? pasteExcerpt(source,placement,text);
        first=pasted.first;
        return pasted.source;
      },()=>first!,snapshot);
      if (this.controller===controller) this.map.focus({preventScroll:true});
    } catch(error) {
      if (controller===this.controller) this.showError(error);
    }
  }

  private placeTool(placement?: string): void {
    const tool = this.tools.read();
    const card = this.controller?.snapshot?.graph.cards.find(c => c.placement === placement);
    void this.createCard({ tool, destination: card ? { kind: 'card', id: card.entity } : { kind: 'free' } });
  }

  private commitDrop(drop: CommentDrop | ToolDrop | BranchDrop | WireDrop | InsertDrop, snapshot: WorkshopSnapshot): void {
    if (this.controller?.snapshot !== snapshot && this.inline?.edit.display !== snapshot) return;
    if (drop.type==='insert') {
      if (drop.placement) void this.apply(source=>insertOnLine(source,snapshot,drop).source,drop.placement,snapshot);
      else void this.createCard(drop);
      return;
    }
    if (drop.type==='rewire') {
      void this.apply(source=>rewire(source,snapshot,drop),undefined,snapshot);
      return;
    }
    if (drop.type === 'branch') {
      void this.apply(source=>applyBranch(source,snapshot,drop),drop.placement,snapshot);
      return;
    }
    if (drop.type === 'tool') {
      const { from, tool, destination } = drop;
      if (from) void this.apply(source => attach(source, from, tool, destination), snapshot.document.definitions.get(from)?.properties.placement, snapshot);
      else void this.createCard({ tool, destination, position:drop.position });
      return;
    }
    void this.createCard({item:drop.item,at:drop.target});
  }

  private reveal(placement: string, scroll = true, center = false, edge?: string): void {
    const changed = this.selected !== placement;
    this.selected = placement;
    this.selectedEdge = edge;
    if (changed && this.mode === 'check' && this.controller?.snapshot) {
      this.comments.select(this.controller.snapshot, placement);
    }
    this.renderSelection();
    if (!this.inline && !scroll) this.map.focus({ preventScroll: true });
    const activeLink = this.panel.querySelector<HTMLElement>('.eome-arg-outline-title[aria-current=true]')
      ?? this.panel.querySelector<HTMLElement>('[aria-current=true]');
    if (activeLink && this.mode !== 'check' && activeLink.offsetHeight) {
      const row = activeLink.getBoundingClientRect();
      const panel = this.panel.getBoundingClientRect();
      if (row.top < panel.top) this.panel.scrollTop += row.top - panel.top - 8;
      if (row.bottom > panel.bottom) this.panel.scrollTop += row.bottom - panel.bottom + 8;
    }
    if (scroll) this.scrollToCard(placement,center);
  }

  private highlightCheck(placement:string,comment?:string) {
    if (this.mode!=='check') return;
    this.checkFocus = {placement,comment};
    this.renderCheckFocus();
    const visible = this.visibleCheckTarget();
    if (visible) this.scrollToCard(visible);
  }

  private visibleCheckTarget() {
    const id = this.checkFocus?.placement;
    if (!id || this.mode!=='check') return;
    if (this.cards.has(id)) return id;
    // Keep collapsed frames intact when reviewing a hidden member.
    const snapshot = this.controller?.snapshot;
    if (!snapshot) return;
    return [...snapshot.frames.ancestors(id)].find(parent=>this.cards.has(parent));
  }

  private renderCheckFocus() {
    let matched = false;
    this.panel.querySelectorAll<HTMLElement>('.eome-arg-comment[data-placement]').forEach(row=>{
      const active = row.dataset.placement===this.checkFocus?.placement && row.dataset.comment===this.checkFocus?.comment;
      if (active) matched = true;
      row.toggleClass('is-check-current',active);
      row.querySelector('button')?.setAttribute('aria-pressed',String(active));
    });
    if (this.checkFocus?.comment!==undefined && !matched) this.checkFocus = undefined;
    const visible = this.visibleCheckTarget();
    const target = visible && this.cards.get(visible);
    this.map.querySelectorAll('.is-check-target').forEach(el=>{
      if (el!==target) el.removeClass('is-check-target');
    });
    if (target) target.addClass('is-check-target');
  }

  private scrollToCard(placement:string,center=false) {
    const box = this.cards.get(placement);
    if (!box) return;
    const bounds = (box.querySelector('.eome-arg-inline-input') ?? (box.hasClass('is-joint') && box.querySelector('.eome-arg-card-header') || box)).getBoundingClientRect();
    const viewport = this.map.getBoundingClientRect();
    const offset = (start: number, size: number, extent: number) => center
      ? start + (size - extent) / 2 : revealOffset(start, size, extent);
    const dx = offset(bounds.left - viewport.left, bounds.width, this.map.clientWidth);
    const dy = offset(bounds.top - viewport.top, bounds.height, this.map.clientHeight);
    if (dx || dy) this.map.scrollTo({ left: this.map.scrollLeft + dx, top: this.map.scrollTop + dy, behavior: 'instant' });
  }

  private renderSelection(): void {
    const snapshot = this.inline?.edit.display ?? this.controller?.snapshot;
    for (const id of this.selection) if (!this.cards.has(id)) this.selection.delete(id);
    if (snapshot) this.options.toolbar.outlineStats.setText(this.selection.size > 1
      ? this.selection.size + '/' + this.cards.size : String(this.cards.size));
    if (this.selectedEdge && !Array.from(this.map.querySelectorAll<SVGGElement>('.eome-arg-edge')).some(el=>el.dataset.edge === this.selectedEdge)) this.selectedEdge = undefined;
    const selected = snapshot?.graph.cards.find(c => c.placement === this.selected);
    const content = selected?.definition && !this.selectedEdge && contentOf(selected.definition);
    this.tools?.update(this.selection.size,snapshot?.relations.find(r=>r.id === this.selectedEdge),snapshot?.settings.directions,
      content && selected ? {entity:selected.entity,content,subtype:content==='argument' ? undefined : selected.definition?.subtype} : undefined,
      this.selectedEdge?.startsWith('group:') ? 'guide' : this.selectedEdge && snapshot?.bindings.bound.has(this.selectedEdge) ? 'parent':'free');
    const first = snapshot?.graph.edges.find(link => link.source === selected?.entity);
    const joint = first?.kind === 'premise' && this.cards.get(selected!.placement)?.hasClass('is-premise');
    const active = this.selectedEdge ?? selected?.definition?.links?.[0]?.id ??
      (joint ? first.target + ':conclusion' : first?.id);
    this.map.querySelectorAll<SVGGElement>('.eome-arg-edge').forEach(el => {
      el.setAttribute('aria-pressed', String(el.dataset.edge === active));
    });
    const members = new Set(snapshot?.frames.members.get(this.selected ?? '') ?? []);
    for (const [id, el] of this.cards) {
      el.classList.toggle('is-frame-member',members.has(id));
      el.classList.toggle('is-selected', this.selection.has(id));
      el.querySelector('.eome-arg-card-title')?.setAttribute('aria-pressed', String(this.selection.has(id)));
    }
    if (this.mode==='check') {
      this.renderCheckFocus();
      return;
    }
    this.panel.querySelectorAll<HTMLElement>('[data-placement]').forEach(el => {
      if (this.selection.has(el.dataset.placement!)) el.setAttribute('aria-current', 'true');
      else el.removeAttribute('aria-current');
    });
  }

  private openCardMenu(placement: string, anchor: HTMLElement,event?:MouseEvent): void {
    if (this.inline) return;
    if (this.selectedEdge || !this.selection.has(placement)) this.reveal(placement, false);
    const target = this.dialogTarget();
    const card = target?.snapshot.document.cards.find(entry => entry.properties.placement === placement);
    if (!target || !card) return;
    const canonical = target.snapshot.document.definitions.get(card.properties.entity);
    const expected = new Set(this.selection);
    showWorkshopMenu(anchor, menu => {
      const add = (title: string, icon: string, action: () => void) => menu.addItem(item => item.setTitle(title).setIcon(icon).onClick(action));
      const remove = () => add(expected.size > 1 ? expected.size + t(" cards to delete", " Karten löschen") : card.properties.definition?.structure ? t("Remove complex", "Komplex entfernen") : t("Delete card", "Karte löschen"), 'trash-2', () => {
        if (expected.size === this.selection.size && [...expected].every(id => this.selection.has(id))) this.deleteSelection();
      });
      const action = card.properties.definition?.kind==='inference' && separate(target.snapshot, placement);
      if (action && expected.size === 1) add(action.label, 'split', () => void this.apply(action.apply, action.select, target.snapshot));
      if (expected.size > 1) {
        add(expected.size+t(" cards to copy", " Karten kopieren"),'copy',()=>void this.copyCards(expected));
        const ids = new Set(target.snapshot.graph.cards.filter(c => expected.has(c.placement)).map(c => c.entity));
        const joint = jointSelection(target.snapshot.relations, ids);
        if (joint) add(t("Merge relations", "Beziehungen zusammenführen"), 'combine', () => void this.apply(joint, placement, target.snapshot));
        remove();
        return;
      }
      if (canonical) {
        const entity=canonical.properties.entity;
        add(t("Edit text", "Text bearbeiten"), 'pencil', () => void this.editText(entity,placement));
        add(t("Comment", "Kommentieren"), 'message-square', () => void this.showComments(placement));
        add(t("Properties", "Eigenschaften"), 'settings', () => void this.edit(entity));
        menu.addSeparator();
        add(t("Copy", "Kopieren"),'copy',()=>void this.copyCards(expected));
        add(t("Insert as child", "Als Unterkarte einfügen"),'clipboard-paste',()=>void this.insertExcerpt(placement));
        menu.addSeparator();
        cardActions(menu,target,card,canonical);
      }
      remove();
    },event);
  }

  private dialogTarget(): DialogTarget | undefined {
    const controller = this.controller;
    const snapshot = controller?.snapshot;
    if (!controller || !snapshot) return undefined;
    return { app: this.app, file: controller.file, snapshot, save: async (transform, select) => {
      if (this.controller !== controller) throw new DocumentConflictError();
      await this.commitEdit(transform, select, snapshot);
    } };
  }

  private async standardize(snapshot: WorkshopSnapshot, text: string): Promise<void> {
    if (!await this.prepareInline() || this.controller?.snapshot !== snapshot) return;
    if (!needsOutlinePreview(snapshot) && !await this.review?.show(snapshot.source, text, true)) return;
    if (this.controller?.snapshot === snapshot) await this.apply(() => text, this.selected, snapshot);
  }

  private async openSource(): Promise<void> {
    if (await this.prepareInline() && this.file) await this.plugin.openMarkdownReplacingLeaf(this.file, this.leaf);
  }

  private async switchPanel(mode: PanelMode): Promise<void> {
    if (!await this.prepareInline()) return;
    const controller = this.controller;
    if (!controller?.snapshot) return;
    this.panelScroll[this.mode] = this.panel.scrollTop;
    this.checkFocus = undefined;
    this.renderCheckFocus();
    this.mode = mode;
    this.renderPanel(controller, controller.snapshot);
    this.renderSelection();
  }

  private async showComments(placement: string, colour?: Pick<Feedback, 'verdict'>): Promise<void> {
    this.openSide();
    this.reveal(placement);
    if (this.mode !== 'check') await this.switchPanel('check');
    const snapshot = this.controller?.snapshot;
    if (snapshot && this.mode === 'check') this.comments.open(snapshot, placement, colour);
  }

  private async openEssay(placement: string, search = false): Promise<void> {
    this.openSide();
    if (this.mode !== 'essay') await this.switchPanel('essay');
    if (this.mode === 'essay') {
      const current = this.controller?.snapshot;
      const card = current?.document.cards.find(c => c.properties.placement === placement);
      const definition = card && current?.document.definitions.get(card.properties.entity)?.properties;
      const target = definition?.definition?.kind === 'inference' ? definition.definition.premises?.[0] : undefined;
      this.essay?.focus(definition?.placement ?? placement, target && current?.document.definitions.get(target)?.properties.placement, search);
    }
  }

  private async edit(entity: string): Promise<void> {
    if (!await this.finishInline()) return;
    const target = this.dialogTarget();
    const card = target?.snapshot.document.definitions.get(entity);
    if (target && card) openCardDialog(target, card);
  }

  private async finishInline(): Promise<boolean> {
    return !this.inline || await this.inline.finish();
  }

  private async prepareInline(): Promise<boolean> {
    const controller = this.controller;
    if (!await this.finishInline() || !await this.comments.flush() || !await this.essay?.flush() || this.closing || controller !== this.controller) return false;
    return true;
  }

  private async createCard(request: MapCardRequest | {item:QuickCard;at?:string}): Promise<void> {
    const controller = this.controller;
    if (this.inserting || !controller) return;
    this.inserting = true;
    try {
      if (!await this.prepareInline()) return;
      if ('item' in request) {
        const { item, at } = request;
        const snapshot = controller.snapshot;
        const card = snapshot?.graph.cards.find(c => c.placement === at);
        const target = card && snapshot?.document.definitions.get(card.entity);
        if (!at || !snapshot || !card || !target || !acceptsBranch(snapshot.document, target, 'comment')) {
          throw new Error(t("Select one card for the comment.", "Wähle eine einzelne Karte für den Kommentar."));
        }
        await this.showComments(at, item);
        return;
      }
      const edit = await beginMapCard(controller, request);
      if (controller !== this.controller || this.closing) return;
      this.render(edit.display, edit.placement);
      this.mountEditor(edit);
    } catch (error) {
      if (controller === this.controller) this.showError(error);
    } finally { this.inserting = false; }
  }

  private async editText(entity: string, placement: string): Promise<void> {
    if (this.inline?.edit.placement === placement) { this.inline.focus(); return; }
    if (!await this.prepareInline()) return;
    const base = this.controller?.snapshot;
    if (base?.document.definitions.has(entity)) this.mountEditor({ base, display: base, entity, placement, created: false });
  }

  private mountEditor(edit: CardEdit): void {
    const box = this.cards.get(edit.placement);
    const controller = this.controller;
    if (!box || !controller || this.inline) return;
    const previous = this.selected;
    this.selected = edit.placement;
    this.selectedEdge = undefined;
    const placements = new Set(edit.display.graph.cards.filter(card => card.entity === edit.entity).map(card => card.placement));
    const liveTitles = Array.from(this.panel.querySelectorAll<HTMLElement>('.eome-arg-outline-text'))
      .filter(el => placements.has(el.parentElement?.dataset.placement ?? ''));
    this.inline = new InlineCardEditor(this.app, controller, edit, box, {
      change: text => {
        const first = text.split('\n', 1)[0] || '…';
        for (const row of liveTitles) row.setText(first);
      },
      error: error => this.showError(error),
      close: (focus, save) => {
        this.inline = undefined;
        if (controller !== this.controller || this.closing) return;
        if (!save && edit.created) this.selected = previous;
        const external = controller.snapshot?.source !== this.data;
        this.render();
        if (focus) this.map.focus({ preventScroll: true });
        if (this.selected && focus) this.reveal(this.selected);
        if (external || !save) void this.refresh();
      },
    });
    this.reveal(edit.placement);
  }

  private async commitEdit(transform: (source: string) => string, selected?: string | (() => string), snapshot?: WorkshopController['snapshot']): Promise<void> {
    const controller = this.controller;
    if (!controller?.snapshot) throw new DocumentConflictError();
    if (!await this.finishInline()) throw new Error(t("Card text has not been saved yet.", "Der Kartentext ist noch nicht gespeichert."));
    const beforeComments = controller.snapshot;
    if (!await this.comments.flush()) throw new Error(t("The comment has not been saved yet.", "Der Kommentar ist noch nicht gespeichert."));
    if (snapshot === beforeComments) snapshot = controller.snapshot;
    if (!(await this.essay?.flush())) throw new Error(t("Save the open essay draft first.", "Sichere zuerst den offenen Essayentwurf."));
    if (controller !== this.controller) throw new DocumentConflictError();
    // A modal or gesture must not commit choices made against an older snapshot.
    await controller.mutate(transform, snapshot);
    if (controller !== this.controller) return;
    this.render();
    const id = typeof selected === 'function' ? selected() : selected;
    if (id) this.reveal(id);
  }

  private async apply(transform: (source: string) => string, selected?: string, snapshot?: WorkshopSnapshot): Promise<void> {
    const controller = this.controller;
    try { await this.commitEdit(transform, selected, snapshot); }
    catch (error) {
      if (controller !== this.controller) return;
      await this.refresh();
      if (controller !== this.controller) return;
      this.render();
      this.showError(error);
    }
  }

  private async restore(redo: boolean): Promise<void> {
    const controller = this.controller;
    if (!controller || !await this.finishInline() || !await this.comments.flush() || !(await this.essay?.flush()) || this.controller !== controller) return;
    const previous = controller.snapshot?.graph.cards.filter(c => c.definition?.kind !== 'essay') ?? [];
    const index = previous.findIndex(card => card.placement === this.selected);
    if (await controller.restore(redo) && this.controller === controller) {
      const current = controller.snapshot?.graph.cards.filter(c => c.definition?.kind !== 'essay') ?? [];
      if (redo && current.length > previous.length) {
        const old = new Set(previous.map(card => card.placement));
        this.selected = current.find(card => !old.has(card.placement))?.placement;
      } else if (index >= 0 && !current.some(card => card.placement === this.selected)) {
        const target = previous[index].definition?.links?.[0]?.target;
        this.selected = current.find(card => card.entity === target)?.placement ?? current[Math.max(0, index - 1)]?.placement;
      }
      this.render();
      if (this.selected) this.focusCard(this.selected);
      else this.map.focus({ preventScroll: true });
    }
  }

  private async export(format: 'md' | 'svg' | 'argdown' | 'essay'): Promise<void> {
    if (!await this.finishInline() || !await this.comments.flush() || !(await this.essay?.flush())) return;
    const controller = this.controller;
    const snapshot = controller?.snapshot;
    if (!controller || !snapshot) return;
    const source = snapshot.document.source;
    const argdown = format === 'argdown' ? exportArgdownSample(source) : undefined;
    const text = format === 'essay' ? essayMarkdown(snapshot) : argdown?.text ?? (format === 'md' ? exportReadableMarkdown(source) : exportWorkshopSvg(this.contentEl.ownerDocument, snapshot));
    const base = controller.file.path.replace(/\.md$/i, '') + (format === 'essay' ? '-essay' : '-export');
    if (format === 'essay' && !text.trim()) { new Notice(t("Write an essay paragraph first.", "Schreibe zuerst einen Essayabsatz.")); return; }
    const extension = format === 'essay' ? 'md' : format;
    let path = `${base}.${extension}`;
    for (let n = 2; await this.app.vault.adapter.exists(path); n++) path = `${base}-${n}.${extension}`;
    await this.app.vault.create(path, text);
    new Notice(t('Export saved: ', 'Export gespeichert: ') + `${path}`);
    if (argdown) this.message.textContent = t('Argdown subset. Omitted: ', 'Argdown-Teilmenge. Ausgelassen: ') + `${argdown.omissions.join(' · ')}`;
  }

  private button(host: HTMLElement, text: string, action: () => void): HTMLButtonElement {
    const button = host.createEl('button', { text });
    button.onclick = action;
    return button;
  }
  private showError(error: unknown): void {
    this.message.textContent = error instanceof DocumentConflictError
      ? t("The file has changed. Copy your draft and press Esc to load the current version.", "Die Datei wurde geändert. Kopiere deinen Entwurf und drücke Esc, um die aktuelle Fassung zu laden.")
      : error instanceof Error ? error.message : t("Change failed.", "Änderung fehlgeschlagen.");
  }
}
