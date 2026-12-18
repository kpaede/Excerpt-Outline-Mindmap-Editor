export class PluginSettingTab {}

export class Modal {
  contentEl = document.createElement('div');

  constructor(_app?: unknown) {}

  close(): void {}
}

export class Setting {
  constructor(_containerEl?: HTMLElement) {}

  setName(_name: string): this {
    return this;
  }

  addText(_callback: (text: { setValue: (value: string) => { onChange: (callback: (value: string) => void) => void } }) => void): this {
    return this;
  }
}

export class Notice {
  constructor(_message: string) {}
}

export function setIcon(_element: HTMLElement, _icon: string): void {}

export function normalizePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/\/{2,}/g, '/').replace(/^\/+|\/+$/g, '');
}

// The mode-routing fixtures use only top-level scalar YAML values.
export function parseYaml(text: string): Record<string, string> {
  const entries = text.split('\n').flatMap(line => {
    const match = line.match(/^([\w-]+):\s*(.*?)\s*$/);
    return match ? [[match[1], match[2].replace(/^(['"])(.*?)\1$/, '$2')]] : [];
  });
  return Object.fromEntries(entries);
}

export class TFile {
  path = '';
  extension = 'md';
  name = '';
}

export class MenuItem {
  title = '';
  icon?: string;
  disabled = false;
  click: (() => void) | null = null;

  setTitle(title: string): this { this.title = title; return this; }
  setIcon(icon: string): this { this.icon = icon; return this; }
  setChecked(_checked:boolean): this { return this; }
  setDisabled(disabled: boolean): this { this.disabled = disabled; return this; }
  onClick(callback: () => void): this { this.click = callback; return this; }
}

export let lastMenu: Menu | null = null;

export class Menu {
  items: MenuItem[] = [];
  position: { x: number; y: number } | null = null;
  positionDocument: Document | null = null;

  constructor() { lastMenu = this; }
  setUseNativeMenu(_use:boolean): this { return this; }
  addItem(callback: (item: MenuItem) => void): this {
    const item = new MenuItem();
    callback(item);
    this.items.push(item);
    return this;
  }
  addSeparator(): this { return this; }
  showAtMouseEvent(_event: MouseEvent): void {}
  showAtPosition(position: { x: number; y: number }, doc?: Document): this {
    this.position = position;
    this.positionDocument = doc ?? null;
    return this;
  }
  onHide(_callback: () => void): void {}
  hide(): void {}
}

export class Component {
  children: Component[] = [];
  callbacks: (() => void)[] = [];
  load(): void {}
  unload(): void { this.children.forEach(child => child.unload()); this.callbacks.forEach(callback => callback()); this.children = []; this.callbacks = []; }
  register(callback: () => void): void { this.callbacks.push(callback); }
  addChild<T extends Component>(child: T): T { this.children.push(child); return child; }
  removeChild<T extends Component>(child: T): T { this.children = this.children.filter(item => item !== child); child.unload(); return child; }
}
