import { t } from '../../i18n';
import { setIcon } from 'obsidian';

interface ToolbarActions {
  undo(): void;
  redo(): void;
  fit(): void;
  zoom(anchor: HTMLElement): void;
  layout(anchor: HTMLElement): void;
  node(anchor: HTMLElement): void;
  general(anchor: HTMLElement): void;
}

/** Shared EOME toolbar, including the mobile disclosure and zoom indicator. */
export class FloatingToolbar {
  private container: HTMLDivElement;
  readonly buttonsGroup: HTMLDivElement;
  readonly undoButton: HTMLButtonElement;
  readonly redoButton: HTMLButtonElement;
  readonly outlineStats: HTMLDivElement;
  private zoomIndicator: HTMLButtonElement;
  private showControls = false;

  constructor(wrapper: HTMLElement, actions: ToolbarActions, zoom = 1) {
    this.container = wrapper.createDiv({ cls: 'vertical-toolbar' });
    this.container.addClass('buttons-group');
    const toggleGroup = this.container.createDiv({ cls: 'buttons-group controls-toggle' });
    const toggleBtn = toggleGroup.createEl('button');
    toggleBtn.addClass('clickable-icon', 'mindmap-toolbar-toggle');
    const menuIcon = toggleBtn.createSpan({ cls: 'mindmap-toolbar-menu-icon' });
    menuIcon.createSpan();
    menuIcon.createSpan();
    menuIcon.createSpan();
    toggleBtn.setAttribute('aria-label', t("Toggle toolbar", "Werkzeugleiste ein- oder ausblenden"));
    toggleBtn.onclick = () => {
      this.showControls = !this.showControls;
      this.buttonsGroup.dataset.visible = String(this.showControls);
      toggleBtn.classList.toggle('is-active', this.showControls);
    };
    this.buttonsGroup = this.container.createDiv({ cls: 'buttons-group toolbar-buttons-group buttons-group--vertical' });
    this.buttonsGroup.dataset.visible = String(this.showControls);
    // Undo Button
    const undoBtn = this.buttonsGroup.createEl('button');
    undoBtn.addClass('clickable-icon');
    setIcon(undoBtn, 'undo');
    undoBtn.setAttribute('aria-label', t("Undo", "Rückgängig"));
    undoBtn.onclick = () => {
      actions.undo();
    };

    // Redo Button
    const redoBtn = this.buttonsGroup.createEl('button');
    redoBtn.addClass('clickable-icon');
    setIcon(redoBtn, 'redo');
    redoBtn.setAttribute('aria-label', t("Redo", "Wiederholen"));
    redoBtn.onclick = () => {
      actions.redo();
    };

    // Store references for updating button states
    this.undoButton = undoBtn;
    this.redoButton = redoBtn;

    // Fit to view button, styled like undo/redo
    const fitBtn = this.buttonsGroup.createEl('button');
    fitBtn.addClass('clickable-icon');
    setIcon(fitBtn, 'maximize-2');
    fitBtn.setAttribute('aria-label', t("Fit to view", "Ansicht einpassen"));
    fitBtn.onclick = () => {
      actions.fit();
    };

    this.zoomIndicator = this.buttonsGroup.createEl('button', { cls: 'mindmap-zoom-indicator' });
    this.zoomIndicator.setAttribute('type', 'button');
    this.zoomIndicator.addEventListener('click', () => actions.zoom(this.zoomIndicator));
    this.setZoomFactor(zoom);

    this.outlineStats = this.container.createDiv({ cls: 'mindmap-outline-stats' });

    // Separator
    this.buttonsGroup.createDiv({ cls: 'toolbar-separator' });

    // Layout Options Button
    const layoutBtn = this.buttonsGroup.createEl('button');
    layoutBtn.addClass('clickable-icon');
    setIcon(layoutBtn, 'layout-dashboard');
    layoutBtn.setAttribute('aria-label', t("Layout options", "Layoutoptionen"));
    layoutBtn.onclick = () => {
      actions.layout(layoutBtn);
    };

    // Node Options Button
    const nodeBtn = this.buttonsGroup.createEl('button');
    nodeBtn.addClass('clickable-icon');
    setIcon(nodeBtn, 'square');
    nodeBtn.setAttribute('aria-label', t("Node options", "Knotenoptionen"));
    nodeBtn.onclick = () => {
      actions.node(nodeBtn);
    };

    // General Settings Button
    const generalBtn = this.buttonsGroup.createEl('button');
    generalBtn.addClass('clickable-icon');
    setIcon(generalBtn, 'settings');
    generalBtn.setAttribute('aria-label', t("General settings", "Allgemeine Einstellungen"));
    generalBtn.onclick = () => {
      actions.general(generalBtn);
    };
  }

  public setZoomFactor(zoomFactor: number): void {
    if (!this.zoomIndicator) return;

    this.zoomIndicator.textContent = `${Math.round(zoomFactor * 100)}%`;
    this.zoomIndicator.setAttribute('aria-label', `Zoom ${Math.round(zoomFactor * 100)}%`);
  }

  public setOutlineStats(nodes: number, depth: number): void {
    if (!this.outlineStats) return;
    this.outlineStats.textContent = String(nodes);
    const description = `${nodes} ${nodes === 1 ? t('thought','Gedanke') : t('thoughts','Gedanken')} · ${depth} ${depth === 1 ? t("child level", "Unterebene") : t("child levels", "Unterebenen")}`;
    this.outlineStats.setAttribute('aria-label', description);
    this.outlineStats.title = description;
  }

  setHistory(undo: boolean, redo: boolean): void {
    this.undoButton.disabled = !undo;
    this.redoButton.disabled = !redo;
    this.undoButton.classList.toggle('disabled', !undo);
    this.redoButton.classList.toggle('disabled', !redo);
  }
}
