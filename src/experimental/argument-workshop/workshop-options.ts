import { t } from '../../i18n';
import { connectionControls } from './connection-options';
import { Component, Setting } from 'obsidian';
import { FloatingToolbar } from '../../ui/toolbar/floating-toolbar';
import { GeneralSettingsMenu } from '../../ui/menus/general-settings-menu';
import { LayoutOptionsMenu } from '../../ui/menus/layout-options-menu';
import { NodeOptionsMenu } from '../../ui/menus/node-options-menu';
import { ZoomOptionsMenu } from '../../ui/menus/zoom-options-menu';
import { contentTypes, type ContentType, families, familyKeys, type Family, type Direction } from './vocabulary';
import { directionKey, workshopNodeWidth, type workshopSettings, type changeWorkshopSettings } from './workshop-layout-preference';

interface Actions {
  read(): Promise<ReturnType<typeof workshopSettings> | undefined>;
  save(changes: Parameters<typeof changeWorkshopSettings>[1]): Promise<void>;
  nodes(): { text: string }[];
  undo(): void;
  redo(): void;
  fit(): void;
  scale(): number;
  zoom(value: number, commit: boolean): void;
}

function workshopControls(host: HTMLElement, options: ReturnType<typeof workshopSettings>, actions: Actions): void {
  host.createEl('h3',{text:t("New cards via keyboard", "Neue Karten per Tastatur")});
  new Setting(host).setName(t("Card type", "Kartentyp")).addDropdown(dropdown=>dropdown
    .addOptions(contentTypes).setValue(options.keyboard.content)
    .onChange(value=>actions.save({keyboardCard:value as ContentType})));
  new Setting(host).setName(t("Relation to parent", "Beziehung zur Elternkarte")).addDropdown(dropdown=>dropdown
    .addOptions({...families,none:t("None", "Ohne")}).setValue(options.keyboard.predicate?.family ?? 'none')
    .onChange(value=>actions.save({keyboardRelation:value as Family|'none'})));
  host.createEl('h3', { text: t("Lines for new relations", "Linien für neue Beziehungen") });
  for (const family of familyKeys) {
    new Setting(host).setName(families[family]).addDropdown(dropdown => dropdown
      .addOption('',t("Type default", "Vorgabe des Typs"))
      .addOptions({forward:t("→ To target", "→ Zum Ziel"),backward:t("← From target", "← Vom Ziel"),both:t("↔ Bidirectional", "↔ Beidseitig"),symmetric:t("— No arrow", "— Ohne Pfeil")})
      .setValue(options.directions[family] ?? '')
      .onChange(value=>actions.save({[directionKey(family)]:value ? value as Direction : undefined})));
  }
  host.createEl('h3', { text: t("Outline", "Gliederung") });
  for (const [label, option, key] of [
    [t("Numbering", "Nummerierung"), 'numbers', 'outlineNumbers'], [t("Roles", "Rollen"), 'labels', 'outlineLabels'],
    [t("Indentation", "Einrückung"), 'indent', 'outlineIndent'], [t("Colors", "Farben"), 'colour', 'outlineColour'],
  ] as const) {
    new Setting(host).setName(label).addToggle(toggle => toggle.setValue(options.outline[option])
      .onChange(value => actions.save({ [key]: value })));
  }
}

export class WorkshopOptions extends Component {
  readonly toolbar: FloatingToolbar;
  private menu?: GeneralSettingsMenu | LayoutOptionsMenu | NodeOptionsMenu | ZoomOptionsMenu;

  constructor(frame: HTMLElement, actions: Actions) {
    super();
    const open = (anchor: HTMLElement, make: (options: ReturnType<typeof workshopSettings>) => NonNullable<typeof this.menu>) => {
      void actions.read().then(options => {
        if (!options || !anchor.isConnected) return;
        this.close();
        this.menu = make(options);
      });
    };
    this.toolbar = new FloatingToolbar(frame, {
      ...actions,
      general: anchor => open(anchor, options => new GeneralSettingsMenu(anchor, options.general,
        settings => void actions.save({ ...settings }), {
          hideTaskOptions:true, getFlatNodes: () => actions.nodes(), addOptions: host => workshopControls(host, options, actions),
        })),
      layout: anchor => open(anchor, options => new LayoutOptionsMenu(anchor, {
        connectionControls:host=>connectionControls(host,options,changes=>actions.save(changes)),
        layoutOptions: { ...options }, relayout: () => {},
        updateLayoutOptions: patch => actions.save(patch), commitSlider: patch => actions.save(patch),
        resetLayoutOptions: () => actions.save('reset'),
      })),
      node: anchor => open(anchor, options => new NodeOptionsMenu(anchor, { nodeWidth: options.nodeWidth }, () => {}, {
        defaultWidth: workshopNodeWidth, commitWidth: nodeWidth => void actions.save({ nodeWidth }),
      })),
      zoom: anchor => {
        if (this.menu instanceof ZoomOptionsMenu && this.menu.isOpen()) { this.close(); return; }
        open(anchor, options => new ZoomOptionsMenu(anchor, {
          cy: { zoom: () => actions.scale() }, layoutOptions: options, fitToView: () => actions.fit(),
          setZoomFactor: (value, commit) => actions.zoom(value, !!commit),
          commitZoom: value => actions.zoom(value, true),
        }));
      },
    });
  }
  close(): void { this.menu?.close(); this.menu = undefined; }
  onunload(): void { this.close(); }
}
