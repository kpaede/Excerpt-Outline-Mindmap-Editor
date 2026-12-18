import { t } from '../../i18n';
import type { MindmapView } from '../../view/mindmap-view';
import { normalizeEdgeStyle, type LayoutOptions } from '../../domain/layout-options';
import { applyMobileMenuPosition } from './menu-positioning';

type LayoutHost = Pick<MindmapView, 'layoutOptions' | 'relayout' | 'updateLayoutOptions' | 'resetLayoutOptions'> &
  Partial<Pick<MindmapView, 'file' | 'frontmatterStorage'>> & {
    connectionControls?: (host:HTMLElement)=>void;
    commitSlider?: (changes: Partial<LayoutOptions>) => Promise<void>;
  };

export class LayoutOptionsMenu {
  private cleanup?: () => void;
  private menu: HTMLDivElement;
  private view: LayoutHost;

  constructor(
    anchorEl: HTMLElement,
    view: LayoutHost
  ) {
    this.view = view;
    this.menu = this.createMenu(anchorEl);
    document.body.appendChild(this.menu);
    this.setupEventListeners();
  }

  private createMenu(anchorEl: HTMLElement): HTMLDivElement {
    const menu = createDiv();
    menu.className = 'layout-options-menu';

    // Position relative to anchor element
    const rect = anchorEl.getBoundingClientRect();
    const menuWidth = 460;
    const left = Math.max(12, Math.min(rect.left + window.scrollX - menuWidth - 12, window.scrollX + window.innerWidth - menuWidth - 12));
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

    menu.setCssStyles({
      position: 'fixed',
      top: `${top}px`,
      right: 'auto',
      width: `${Math.min(menuWidth, maxWidth)}px`,
      maxWidth: `${maxWidth}px`,
      maxHeight: `${Math.max(160, viewportHeight - top - 12)}px`,
      overflowY: 'auto',
    });

    if (document.body.classList.contains('mindmap-toolbar-side')) {
      menu.setCssStyles({
        left: `${Math.max(12, Math.min(left, viewportWidth - Math.min(menuWidth, maxWidth) - 12))}px`,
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
    const title = container.createEl('h3', { text: t("Layout options", "Layoutoptionen") });
    title.addClass('layout-options-menu-title');

    const opts = this.view.layoutOptions;

    // Rank Direction
    this.addDropdownSetting(
      container,
      t("Rank Direction", "Ausrichtung"),
      t("Direction for rank nodes", "Anordnung der Ebenen"),
      {
        TB: t("TB (Top → Bottom)", "TB (oben → unten)"),
        BT: t("BT (Bottom → Top)", "BT (unten → oben)"),
        LR: t("LR (Left → Right)", "LR (links → rechts)"),
        RL: t("RL (Right → Left)", "RL (rechts → links)"),
      },
      opts.rankDir,
      async (value) => {
        opts.rankDir = value as 'TB' | 'BT' | 'LR' | 'RL';
        this.view.relayout();
        await this.view.updateLayoutOptions({ rankDir: value as 'TB' | 'BT' | 'LR' | 'RL' });
      }
    );

    if (this.view.connectionControls) this.view.connectionControls(container);
    else this.addDropdownSetting(
      container,
      t("Connection lines", "Verbindungslinien"),
      t("Connect nodes directly or with right-angle bends", "Knoten direkt oder mit rechtwinkligen Linien verbinden"),
      { straight: t("Direct", "Direkt"), orthogonal: t("Right angles (90°)", "Rechtwinklig (90°)") },
      opts.edgeStyle ?? 'straight',
      async (value) => {
        await this.view.updateLayoutOptions({ edgeStyle: normalizeEdgeStyle(value) });
      }
    );

    // Alignment
    this.addDropdownSetting(
      container,
      t("Alignment", "Ausrichtung der Knoten"),
      t("Bias node alignment within each rank", "Bevorzugte Ausrichtung der Knoten innerhalb jeder Ebene"),
      {
        none: 'none',
        UL: t("Left", "Links"),
        UR: t("Right", "Rechts"),
      },
      opts.align ?? 'none',
      async (value) => {
        const alignValue = value === 'none' ? undefined : (value as 'UL' | 'UR');
        opts.align = alignValue;
        this.view.relayout();
        await this.view.updateLayoutOptions({ align: alignValue });
      }
    );

    // Ranker
    this.addDropdownSetting(
      container,
      t("Ranker", "Ebenenzuweisung"),
      t("Algorithm for assigning ranks", "Algorithmus zur Zuordnung der Ebenen"),
      {
        'network-simplex': 'network-simplex',
        'tight-tree': 'tight-tree',
        'longest-path': 'longest-path',
      },
      opts.ranker,
      async (value) => {
        const rankerValue = value as 'network-simplex' | 'tight-tree' | 'longest-path';
        opts.ranker = rankerValue;
        this.view.relayout();
        await this.view.updateLayoutOptions({ ranker: rankerValue });
      }
    );

    this.addDropdownSetting(
      container,
      t("Tree arrangement", "Baumanordnung"),
      t("Place separate heading trees vertically or horizontally", "Bäume verschiedener Überschriften untereinander oder nebeneinander anordnen"),
      {
        vertical: t("Vertical", "Vertikal"),
        horizontal: 'Horizontal',
      },
      opts.headingTreeLayout ?? 'vertical',
      async (value) => {
        const headingTreeLayout = value as 'vertical' | 'horizontal';
        opts.headingTreeLayout = headingTreeLayout;
        this.view.relayout();
        await this.view.updateLayoutOptions({ headingTreeLayout });
      }
    );

    // Sliders - make all callbacks async and save to frontmatter.
    // Edge separation and graph margins are intentionally omitted here:
    // with our unlabeled edges and centered viewport they have no useful visible effect.
    this.addSliderSetting(container, t("Node Separation", "Knotenabstand"), t("Pixels between adjacent nodes horizontally", "Horizontaler Abstand benachbarter Knoten in Pixeln"), 0, 300, 10, () => opts.nodeSep, async (v) => {
      opts.nodeSep = v; 
      this.view.relayout(); 
      await this.saveToFrontmatter({ nodeSep: v }); 
    });
    this.addSliderSetting(container, t("Rank Separation", "Ebenenabstand"), t("Pixels between ranks vertically", "Vertikaler Abstand der Ebenen in Pixeln"), 0, 300, 10, () => opts.rankSep, async (v) => {
      opts.rankSep = v; 
      this.view.relayout(); 
      await this.saveToFrontmatter({ rankSep: v }); 
    });
    this.addSliderSetting(container, t("Spacing Factor", "Abstandsfaktor"), t("Overall spacing multiplier", "Multiplikator für alle Abstände"), 0.5, 3.0, 0.1, () => opts.spacingFactor, async (v) => {
      opts.spacingFactor = v; 
      this.view.relayout(); 
      await this.saveToFrontmatter({ spacingFactor: v }); 
    });

    const resetBtn = container.createEl('button', { text: t("Reset layout options", "Layoutoptionen zurücksetzen") });
    resetBtn.addClass('fullwidth-button', 'layout-reset-button');
    resetBtn.addEventListener('click', () => {
      void (async () => {
        await this.view.resetLayoutOptions();
        this.close();
    
      })();
    });

    const closeBtn = container.createEl('button', { text: t("Close", "Schließen") });
    closeBtn.addClass('fullwidth-button');
    closeBtn.addEventListener('click', () => this.close());
  }

  private addDropdownSetting(
    container: HTMLElement,
    name: string,
    desc: string,
    options: Record<string, string>,
    currentValue: string,
    onChange: (value: string) => Promise<void>
  ): void {
    const settingEl = container.createDiv({ cls: 'setting-item' });
    
    const infoEl = settingEl.createDiv({ cls: 'setting-item-info' });
    infoEl.createDiv({ text: name, cls: 'setting-item-name' });
    infoEl.createDiv({ text: desc, cls: 'setting-item-description' });
    
    const controlEl = settingEl.createDiv({ cls: 'setting-item-control' });
    const select = controlEl.createEl('select');
    
    Object.entries(options).forEach(([value, label]) => {
      const option = select.createEl('option', { text: label, value });
      if (value === currentValue) {
        option.selected = true;
      }
    });
    
    select.addEventListener('change', () => void onChange(select.value));
  }

  private addSliderSetting(
    container: HTMLElement,
    name: string,
    desc: string,
    min: number,
    max: number,
    step: number,
    getValue: () => number,
    setValue: (v: number) => Promise<void>,
    formatValue: (v: number) => string = (v) => String(v)
  ): void {
    const settingEl = container.createDiv({ cls: 'setting-item' });
    
    const infoEl = settingEl.createDiv({ cls: 'setting-item-info' });
    infoEl.createDiv({ text: name, cls: 'setting-item-name' });
    infoEl.createDiv({ text: desc, cls: 'setting-item-description' });
    
    const controlEl = settingEl.createDiv({ cls: 'setting-item-control' });
    
    const slider = controlEl.createEl('input', { type: 'range' });
    slider.min = String(min);
    slider.max = String(max);
    slider.step = String(step);
    slider.value = String(getValue());
    
    const valueEl = controlEl.createSpan({
      text: formatValue(getValue()),
      cls: 'setting-item-value',
    });
    
    slider.addEventListener('input', () => {
      valueEl.textContent = formatValue(Number(slider.value));
      if (!this.view.commitSlider) void setValue(Number(slider.value));
    });
    if (this.view.commitSlider) slider.addEventListener('change', () => void setValue(Number(slider.value)));
  }

  private setupEventListeners(): void {
    // Close menu when clicking outside
    const handleClickOutside = (e: MouseEvent) => {
      if (!this.menu.contains(e.target as Node)) {
        this.close();
      }
    };
    
    // Close menu on escape key
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        this.close();
      }
    };
    
    const timer = window.setTimeout(() => {
      document.addEventListener('click', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }, 10);
    
    // Store cleanup functions
    this.cleanup = () => {
      window.clearTimeout(timer);
      document.removeEventListener('click', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }

  private async saveToFrontmatter(options: Partial<LayoutOptions>): Promise<void> {
    if (this.view.commitSlider) return this.view.commitSlider(options);
    if (this.view.file && this.view.frontmatterStorage) {
      try {
        await this.view.frontmatterStorage.updateLayoutOptions(this.view.file, options);
      } catch (error) {
        console.error(t("Failed to save layout options to frontmatter:", "Layoutoptionen konnten nicht im Frontmatter gespeichert werden:"), error);
      }
    }
  }

  public close(): void {
    this.cleanup?.();
    this.cleanup = undefined;
    if (this.menu.parentElement) {
      this.menu.remove();
    }
  }
}
