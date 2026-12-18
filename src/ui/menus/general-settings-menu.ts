import { t } from '../../i18n';
import { TFile, Setting, ToggleComponent, Notice } from 'obsidian';
import { FrontmatterStorage } from '../../storage/frontmatter-storage';
import { applyMobileMenuPosition } from './menu-positioning';
import { countMultilineThoughts, type NodeEditingMode } from '../../editor/editing-mode';

type ClickHandlerElement = HTMLElement & {
  _clickHandler?: (event: MouseEvent) => void;
};

interface GeneralSettingsView {
  hideTaskOptions?:boolean;
  file?: TFile | null;
  frontmatterStorage?: FrontmatterStorage;
  getFlatNodes?(): { text: string }[];
  addOptions?(host: HTMLElement): void;
}

export interface GeneralSettings {
  keyboardNavigation: 'hierarchical' | 'spatial';
  showCheckboxesOnHover?: boolean;
  inheritParentListTypeForChildren?: boolean;
  nodeEditingMode?: NodeEditingMode;
}

/**
 * GeneralSettingsMenu creates a menu-style interface for general options
 * positioned next to the clicked button
 */
export class GeneralSettingsMenu {
  private container!: HTMLDivElement;
  private settings: GeneralSettings;
  private onSave: (settings: GeneralSettings) => void;
  private anchorEl: HTMLElement;
  private view?: GeneralSettingsView;
  private outsideClickTimeout: number | null = null;

  constructor(anchorEl: HTMLElement, settings: GeneralSettings, onSave: (settings: GeneralSettings) => void, view?: GeneralSettingsView) {
    this.anchorEl = anchorEl;
    this.settings = { ...settings };
    this.onSave = onSave;
    this.view = view;
    this.createMenu();
  }

  private createMenu() {
    this.container = document.body.createDiv({ cls: 'general-settings-menu' });
    this.positionMenu();
    this.buildContent();
    this.addClickOutsideHandler();
  }

  private positionMenu() {
    const rect = this.anchorEl.getBoundingClientRect();
    const menuWidth = 320;
    const left = Math.max(
      12,
      Math.min(rect.left + window.scrollX - menuWidth - 12, window.scrollX + window.innerWidth - menuWidth - 12)
    );
    // Only set dynamic position variables; other layout handled by CSS
    this.container.setCssProps({
      '--menu-left': `${left}px`,
      '--menu-top': `${rect.top + window.scrollY}px`,
    });
    this.applyMobilePosition(left, menuWidth);
    applyMobileMenuPosition(this.container, menuWidth);
  }

  private applyMobilePosition(left: number, menuWidth: number): void {
    if (!document.body.classList.contains('mindmap-touch-toolbar')) return;

    const visualViewport = window.visualViewport;
    const viewportWidth = Math.round(visualViewport?.width || document.documentElement.clientWidth || window.innerWidth);
    const viewportHeight = Math.round(visualViewport?.height || document.documentElement.clientHeight || window.innerHeight);
    const top = 8;
    const maxWidth = Math.max(180, viewportWidth - 24);
    const width = Math.min(menuWidth, maxWidth);

    this.container.setCssStyles({
      position: 'fixed',
      top: `${top}px`,
      right: 'auto',
      width: `${width}px`,
      maxWidth: `${maxWidth}px`,
      maxHeight: `${Math.max(160, viewportHeight - top - 12)}px`,
      overflowY: 'auto',
    });

    if (document.body.classList.contains('mindmap-toolbar-side')) {
      this.container.setCssStyles({
        left: `${Math.max(12, Math.min(left, viewportWidth - width - 12))}px`,
        transform: 'none',
      });
    } else {
      this.container.setCssStyles({
        left: '50%',
        transform: 'translateX(-50%)',
      });
    }
  }

  private buildContent() {
    this.container.createEl('h3', { text: t("General settings", "Allgemeine Einstellungen") });
    // Header styling provided via CSS

    this.addSelectSetting(
      t("Keyboard Navigation", "Tastaturnavigation"),
      t("Choose how arrow keys move the selection.", "Lege fest, wie die Pfeiltasten die Auswahl bewegen."),
      ['hierarchical', 'spatial'],
      [t("Hierarchical (Tree)", "Hierarchisch (Baumstruktur)"), t("Spatial (Visual)", "Räumlich (visuell)")],
      () => this.settings.keyboardNavigation,
      (val) => {
        this.settings.keyboardNavigation = val as 'hierarchical' | 'spatial';
        this.onSave(this.settings);
      }
    );

    if (!this.view?.hideTaskOptions) new Setting(this.container)
      .setName(t("Show checkbox toggle on non-checkbox nodes", "Kontrollkästchen auch bei normalen Knoten anbieten"))
      .setDesc(t("Display a checkbox icon when hovering over nodes that are not already task list items.", "Zeige beim Überfahren von Knoten ohne Aufgabenstatus ein Symbol für das Kontrollkästchen."))
      .addToggle((toggle: ToggleComponent) =>
        toggle
          .setValue(this.settings.showCheckboxesOnHover ?? false)
          .onChange(async (value: boolean) => {
            this.settings.showCheckboxesOnHover = value;
            this.onSave(this.settings);
            if (this.view?.file && this.view?.frontmatterStorage) {
              try {
                await this.view.frontmatterStorage.updateGeneralSettings(this.view.file, this.settings);
              } catch (error) {
                console.error(t("Failed to save general settings to frontmatter:", "Allgemeine Einstellungen konnten nicht im Frontmatter gespeichert werden:"), error);
              }
            }
          })
      );

    if (!this.view?.hideTaskOptions) new Setting(this.container)
      .setName(t("Inherit parent type for new children", "Listentyp des übergeordneten Knotens übernehmen"))
      .setDesc(t("Create new child nodes with the same bullet or checkbox type as their parent.", "Neue Unterknoten übernehmen den Aufzählungs- oder Aufgabentyp ihres übergeordneten Knotens."))
      .addToggle((toggle: ToggleComponent) =>
        toggle
          .setValue(this.settings.inheritParentListTypeForChildren ?? false)
          .onChange(async (value: boolean) => {
            this.settings.inheritParentListTypeForChildren = value;
            this.onSave(this.settings);
            if (this.view?.file && this.view?.frontmatterStorage) {
              try {
                await this.view.frontmatterStorage.updateGeneralSettings(this.view.file, this.settings);
              } catch (error) {
                console.error(t("Failed to save general settings to frontmatter:", "Allgemeine Einstellungen konnten nicht im Frontmatter gespeichert werden:"), error);
              }
            }
          })
      );

    const modeDescription = () => {
      const count = countMultilineThoughts(this.view?.getFlatNodes?.() ?? []);
      return t(`Classic closes on Enter. ${count} multiline ${count === 1 ? 'thought keeps its' : 'thoughts keep their'} full editor. No text is converted.`, `Enter beendet die einzeilige Bearbeitung. Mehrzeilige Knoten (${count}) behalten den vollständigen Editor. Texte bleiben unverändert.`);
    };
    const modeDescriptionEl = this.addSelectSetting(
      t("Node editing", "Knoten bearbeiten"),
      modeDescription(),
      ['multiline', 'single-line'],
      [t("Multiline Markdown", "Mehrzeiliges Markdown"), t("Classic single line", "Klassisch, einzeilig")],
      () => this.settings.nodeEditingMode ?? 'multiline',
      value => {
        this.settings.nodeEditingMode = value as NodeEditingMode;
        modeDescriptionEl.textContent = modeDescription();
        this.onSave(this.settings);
        if (value === 'single-line') new Notice(modeDescription(), 7000);
      }
    );

    this.view?.addOptions?.(this.container);
    const closeBtn = this.container.createEl('button', { text: t("Close", "Schließen") });
    closeBtn.classList.add('fullwidth-button');
    closeBtn.addEventListener('click', () => this.close());
  }

  private addSelectSetting(
    label: string,
    desc: string,
    options: string[],
    optionLabels: string[],
    getValue: () => string,
    setValue: (v: string) => void
  ): HTMLDivElement {
    const settingDiv = this.container.createDiv({ cls: 'setting-item' });
    
    const labelDiv = settingDiv.createDiv({ cls: 'setting-item-info' });
    labelDiv.createDiv({ text: label, cls: 'setting-item-name' });
    const descriptionEl = labelDiv.createDiv({ text: desc, cls: 'setting-item-description' });
    
    const controlDiv = settingDiv.createDiv({ cls: 'setting-item-control' });
    const select = controlDiv.createEl('select');
    
    options.forEach((opt, index) => {
      const optionEl = select.createEl('option', { value: opt, text: optionLabels[index] });
      if (opt === getValue()) {
        optionEl.selected = true;
      }
    });

    select.addEventListener('change', () => {
      void (async () => {
        setValue(select.value);
        if (this.view?.file && this.view?.frontmatterStorage) {
          try {
            await this.view.frontmatterStorage.updateGeneralSettings(this.view.file, this.settings);
          } catch (error) {
            console.error(t("Failed to save general settings to frontmatter:", "Allgemeine Einstellungen konnten nicht im Frontmatter gespeichert werden:"), error);
          }
        }
    
      })();
    });
    return descriptionEl;
  }

  private addClickOutsideHandler() {
    const handler = (event: MouseEvent) => {
      if (!this.container.contains(event.target as Node) && 
          !this.anchorEl.contains(event.target as Node)) {
        this.close();
      }
    };
    this.outsideClickTimeout = window.setTimeout(() => {
      this.outsideClickTimeout = null;
      document.addEventListener('click', handler);
    }, 100);
    const container = this.container as ClickHandlerElement;
    container._clickHandler = handler;
  }

  public close() {
    if (this.outsideClickTimeout !== null) {
      window.clearTimeout(this.outsideClickTimeout);
      this.outsideClickTimeout = null;
    }
    if (this.container) {
      const container = this.container as ClickHandlerElement;
      const handler = container._clickHandler;
      if (handler) {
        document.removeEventListener('click', handler);
      }
      this.container.remove();
    }
  }
}
