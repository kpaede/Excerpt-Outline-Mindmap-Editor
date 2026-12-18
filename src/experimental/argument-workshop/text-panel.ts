import { renderChecks } from './check-panel';
import { essayMarkdown } from './essay-plan';
import { standardOutline } from './codec';
import { targets, linkKindsFor } from './attachment-rules';
import { outlineRows } from './outline-rows';
import { applyOutlineOptions, renderOutline } from './outline-panel';
import type { App, Component, TFile } from 'obsidian';
import type { WorkshopSnapshot } from './controller';
import { inlineRenderer, cardTitle, renderWorkshopMarkdown } from './map-render';

export type PanelMode = 'outline' | 'essay' | 'check';
export const panelLabels: Record<PanelMode, string> = { outline: 'Outline', essay: 'Essay', check: 'Check' };
export interface PanelActions {
  ratingsOpen: boolean;
  toggleRatings(open: boolean): void;
  update(transform: (source: string) => string): void;
  reveal(placement: string): void;
  editCaption?(placement: string): void;
  editText(entity: string, placement: string): void;
  repair(entity: string, link: string, target: string): void;
  properties(entity: string): void;
  links(entity: string): void;
  standardize(text: string): void;
}

function jump(host: HTMLElement, label: string, placement: string, actions?: PanelActions): HTMLElement {
  if (!actions) return host.createEl('strong', { text: label });
  const button = host.createEl('button', { text: label, cls: 'eome-arg-jump', attr: { 'data-placement': placement } });
  // Pointer navigation can leave a Markdown editor and its selection intact.
  button.onpointerdown = event => { if (event.button === 0) event.preventDefault(); };
  button.onclick = () => actions.reveal(placement);
  return button;
}

export function renderTextPanel(host: HTMLElement, app: App, file: TFile, component: Component,
  snapshot: WorkshopSnapshot, mode: PanelMode, actions?: PanelActions): void {
  if (mode === 'outline') {
    applyOutlineOptions(host, snapshot.settings.outline);
    renderOutline(host, outlineRows(snapshot), actions, inlineRenderer(app,file,component));
    return;
  }
  const { graph, document } = snapshot;
  const byEntity = new Map(graph.cards.filter(card => document.definitions.get(card.entity)?.properties.placement === card.placement)
    .map(card => [card.entity, card]));
  const markdown = (body: HTMLElement, value: string) => {
    renderWorkshopMarkdown(app, file, component, body.createDiv({ cls: 'markdown-rendered' }), value);
  };
  if (mode === 'essay') {
    const text = essayMarkdown(snapshot);
    if (text) markdown(host, text);
    else host.createEl('p', { text: 'Noch kein Essaytext.' });
  } else {
    renderChecks(host, snapshot, actions,inlineRenderer(app,file,component));
    if (graph.diagnostics.length) host.createEl('h4', { text: 'Struktur und Bezüge' });
    for (const finding of graph.diagnostics) {
      const card = byEntity.get(finding.entity) ?? graph.cards.find(item => item.entity === finding.entity);
      if (!card) { host.createEl('p', { text: finding.message }); continue; }
      const row = host.createDiv({ cls: 'eome-arg-text-item eome-arg-finding' });
      jump(row, finding.message, card.placement, actions);
      const d = card.definition;
      if (!actions || !d) continue;
      const link = d.links?.find(item => item.id === finding.link);
      if (link && linkKindsFor(d.kind).includes(link.kind)) {
        const select = row.createEl('select', { attr: { 'aria-label': 'Neues Ziel für ' + card.entity } });
        select.createEl('option', { text: 'Ziel auswählen …', value: '' });
        for (const other of byEntity.values()) {
          if (!other.definition || other.entity === card.entity || !targets[link.kind].includes(other.definition.kind) ||
              d.links?.some(item => item.kind === link.kind && item.target === other.entity)) continue;
          select.createEl('option', { value: other.entity, text: cardTitle(other) + ' [' + other.entity + ']' });
        }
        if (select.options.length > 1) {
          select.onchange = () => { if (select.value) actions.repair(card.entity, link.id, select.value); };
          continue;
        }
        select.remove();
      }
      if (link || (!d.links?.length && !d.inferences?.length && d.kind !== 'inference')) {
        row.createEl('button', { text: 'Beziehungen' }).onclick = () => actions.links(card.entity);
      } else row.createEl('button', { text: 'Eigenschaften' }).onclick = () => actions.properties(card.entity);
    }
    if (actions) {
      const proposed = standardOutline(document);
      if (proposed !== document.source) {
        const button = host.createEl('button', { text: 'Schreibweise vereinheitlichen …' });
        button.onclick = () => actions.standardize(proposed);
      }
    }
  }
  if (!host.childElementCount) host.createEl('p', { text: mode === 'check' ? 'Keine Prüfpunkte.' : 'Noch keine zugeordneten Argumente.' });
}
