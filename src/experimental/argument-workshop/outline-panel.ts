import { t } from '../../i18n';
import { Notice } from 'obsidian';
import { cardDetails, iconButton } from './map-render';
import { outlineText, type OutlineOptions, type OutlineRow } from './outline-rows';
import type { PanelActions } from './text-panel';

export function applyOutlineOptions(panel: HTMLElement, options: OutlineOptions): void {
  for (const key of Object.keys(options) as (keyof OutlineOptions)[]) {
    panel.classList.toggle('eome-arg-hide-' + key, !options[key]);
  }
}

export function buildOutlineCopy(host: HTMLElement, getRows: () => OutlineRow[], getOptions: () => OutlineOptions): HTMLButtonElement {
  return iconButton(host, t("Copy outline", "Outline kopieren"), 'copy', () => {
    const rows = getRows();
    if (!rows.length) return;
    void host.win.navigator.clipboard.writeText(outlineText(rows, getOptions())).then(
      () => new Notice(t("Outline copied.", "Outline kopiert.")),
      () => new Notice(t("Copy failed.", "Kopieren fehlgeschlagen.")),
    );
  });
}

export function renderOutline(host: HTMLElement, rows: OutlineRow[], actions?: PanelActions, render = (el:HTMLElement,text:string) => el.setText(text)): void {
  if (!rows.length) host.createEl('p', { text: t("No cards in the outline yet.", "Noch keine Karten in der Outline.") });
  for (const { card, depth, number, role, title, relation, family, other } of rows) {
    const row = host.createDiv({ cls: 'eome-arg-outline-row' });
    row.setCssProps({ '--eome-arg-indent': Math.min(depth, 6) * 11 + 'px' });
    if (family) row.dataset.family = family;
    if (relation) row.dataset.relation = relation;
    if (card.definition?.stance === 'reply') row.dataset.role = 'reply';
    else if (card.definition?.role) row.dataset.role = card.definition.role;
    const button = actions ? row.createEl('button', { cls: 'eome-arg-jump', attr: { 'data-placement': card.placement } }) : row.createDiv();
    button.addClass('eome-arg-outline-title');
    button.title = [cardDetails(card), card.definition?.label, card.markdown].filter(Boolean).join('\n');
    if (number) button.createSpan({ cls: 'eome-arg-outline-number', text: number });
    render(button.createSpan({ cls: 'eome-arg-outline-role' }),role);
    render(button.createSpan({ cls: 'eome-arg-outline-text' }),title);
    if (actions) {
      button.onpointerdown = event => { if (event.button === 0) event.preventDefault(); };
      button.onclick = e => { if (!(e.target as Element).closest('a')) actions.reveal(card.placement); };
      button.ondblclick = e => {
        if ((e.target as Element).closest('a')) return;
        if ((e.target as Element).closest('.eome-arg-outline-role') && actions.editCaption) actions.editCaption(card.placement);
        else actions.editText(card.entity, card.placement);
      };
    }
    for (const link of other) {
      if (!actions) render(row.createDiv(),link.label);
      else {
        const jump = row.createEl('button', { cls: 'eome-arg-jump', attr: { 'data-placement': link.placement } });
        render(jump,link.label);
        jump.onclick = e => { if (!(e.target as Element).closest('a')) actions.reveal(link.placement); };
      }
    }
  }
}
