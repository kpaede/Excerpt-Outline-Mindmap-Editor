import { t } from '../../i18n';
import type { MindmapView } from '../../view/mindmap-view';
import { applyMobileMenuPosition } from './menu-positioning';

type ZoomHost = Pick<MindmapView, 'fitToView' | 'setZoomFactor'> & {
  cy?: { zoom(): number } | null;
  layoutOptions: { zoomFactor?: number };
  commitZoom?: (value: number) => void;
};

export class ZoomOptionsMenu {
  private cleanup?: () => void;
  private menu: HTMLDivElement;
  private view: ZoomHost;

  constructor(anchorEl: HTMLElement, view: ZoomHost) {
    this.view = view;
    this.menu = this.createMenu(anchorEl);
    document.body.appendChild(this.menu);
    this.setupEventListeners();
  }

  private createMenu(anchorEl: HTMLElement): HTMLDivElement {
    const menu = createDiv();
    menu.className = 'zoom-options-menu';

    const rect = anchorEl.getBoundingClientRect();
    const menuWidth = 320;
    const left = Math.max(
      12,
      Math.min(rect.left + window.scrollX - menuWidth - 12, window.scrollX + window.innerWidth - menuWidth - 12)
    );

    menu.setCssProps({
      '--menu-left': `${left}px`,
      '--menu-top': `${rect.top + window.scrollY}px`,
    });

    this.buildMenuContent(menu);
    this.applyMobilePosition(menu, left, menuWidth);
    applyMobileMenuPosition(menu, menuWidth);
    return menu;
  }

  private applyMobilePosition(menu: HTMLElement, left: number, menuWidth: number): void {
    if (!document.body.classList.contains('mindmap-touch-toolbar')) return;

    const visualViewport = window.visualViewport;
    const viewportWidth = Math.round(visualViewport?.width || document.documentElement.clientWidth || window.innerWidth);
    const viewportHeight = Math.round(visualViewport?.height || document.documentElement.clientHeight || window.innerHeight);
    const top = 8;
    const maxWidth = Math.max(180, viewportWidth - 24);
    const width = Math.min(menuWidth, maxWidth);

    menu.setCssStyles({
      position: 'fixed',
      top: `${top}px`,
      right: 'auto',
      width: `${width}px`,
      maxWidth: `${maxWidth}px`,
      maxHeight: `${Math.max(160, viewportHeight - top - 12)}px`,
      overflowY: 'auto',
    });

    if (document.body.classList.contains('mindmap-toolbar-side')) {
      menu.setCssStyles({
        left: `${Math.max(12, Math.min(left, viewportWidth - width - 12))}px`,
        transform: 'none',
      });
    } else {
      menu.setCssStyles({
        left: '50%',
        transform: 'translateX(-50%)',
      });
    }
  }

  private buildMenuContent(container: HTMLElement): void {
    const currentZoom = this.view.cy?.zoom() ?? this.view.layoutOptions.zoomFactor ?? 1;

    container.createEl('h3', { text: t("Zoom options", "Zoomoptionen") });

    const settingEl = container.createDiv({ cls: 'setting-item' });
    const infoEl = settingEl.createDiv({ cls: 'setting-item-info' });
    infoEl.createDiv({ text: 'Zoom', cls: 'setting-item-name' });
    infoEl.createDiv({ text: t("Current canvas zoom level", "Aktueller Zoom der Arbeitsfläche"), cls: 'setting-item-description' });

    const controlEl = settingEl.createDiv({ cls: 'setting-item-control' });
    const slider = controlEl.createEl('input', { type: 'range' });
    slider.min = '0.25';
    slider.max = '3';
    slider.step = '0.05';
    slider.value = String(currentZoom);
    slider.classList.add('slider-margin-right');

    const valueEl = controlEl.createSpan({
      text: this.formatZoom(currentZoom),
      cls: 'setting-item-value',
    });

    slider.addEventListener('input', () => {
      const nextZoom = Number(slider.value);
      this.view.setZoomFactor(nextZoom, !this.view.commitZoom);
      valueEl.textContent = this.formatZoom(nextZoom);
    });

    if (this.view.commitZoom) slider.onchange = () => this.view.commitZoom?.(Number(slider.value));
    const actions = container.createDiv({ cls: 'zoom-options-actions' });
    const fitButton = actions.createEl('button', { text: t("Fit to view", "Ansicht einpassen") });
    fitButton.addEventListener('click', () => {
      this.view.fitToView();
      const fittedZoom = this.view.cy?.zoom() ?? currentZoom;
      slider.value = String(fittedZoom);
      valueEl.textContent = this.formatZoom(fittedZoom);
    });

    const resetButton = actions.createEl('button', { text: '100%' });
    resetButton.addEventListener('click', () => {
      this.view.setZoomFactor(1, true);
      slider.value = '1';
      valueEl.textContent = this.formatZoom(1);
    });

    const closeButton = container.createEl('button', { text: t("Close", "Schließen") });
    closeButton.classList.add('fullwidth-button');
    closeButton.addEventListener('click', () => this.close());
  }

  private formatZoom(zoomFactor: number): string {
    return `${Math.round(zoomFactor * 100)}%`;
  }

  private setupEventListeners(): void {
    const handleClickOutside = (event: MouseEvent) => {
      if (!this.menu.contains(event.target as Node)) {
        this.close();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        this.close();
      }
    };

    const timer = window.setTimeout(() => {
      document.addEventListener('click', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }, 10);

    this.cleanup = () => {
      window.clearTimeout(timer);
      document.removeEventListener('click', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }

  public close(): void {
    this.cleanup?.();
    this.cleanup = undefined;
    if (this.menu.parentElement) {
      this.menu.remove();
    }
  }

  public isOpen(): boolean {
    return this.menu.parentElement !== null;
  }
}
