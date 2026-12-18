import { Menu } from 'obsidian';

export function showWorkshopMenu(anchor: HTMLElement, populate: (menu: Menu) => void,event?:MouseEvent): void {
  const menu = new Menu();
  populate(menu);
  if (event) { menu.showAtMouseEvent(event); return; }
  const bounds = anchor.getBoundingClientRect();
  menu.showAtPosition({ x: bounds.left, y: bounds.bottom }, anchor.ownerDocument);
}
