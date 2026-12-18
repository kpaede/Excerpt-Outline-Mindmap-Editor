import { t, localizedLabels } from '../../i18n';
import type { WorkshopSnapshot } from './controller';
import { ignoreHint, ratings, workshopChecks } from './checks';
import { reviseDefinition } from './operations';
import type { PanelActions } from './text-panel';
import { defaultHeading, iconButton } from './map-render';

const facetLabels = localizedLabels(() => ({ acceptance: t("Statement", "Aussage"), strength: t("Inferential strength", "Schlussstärke"), reliability: t("Source", "Quelle") }));

export function renderChecks(host: HTMLElement, snapshot: WorkshopSnapshot, actions?: PanelActions, render = (el:HTMLElement,value:string)=>el.setText(value)): void {
  const { hints, targets, count } = workshopChecks(snapshot);
  const names = new Map<string,string>();
  for (const card of snapshot.graph.cards) {
    if (!names.has(card.entity)) names.set(card.entity,defaultHeading(card,false) + ' · ' + (names.size+1));
  }
  const title = (entity:string) => names.get(entity) ?? t("Go to card", "Zur Karte");
  if (!count) host.createEl('p', { text: t("No outstanding issues.", "Keine offenen Hinweise.") });
  if (actions && targets.length) {
    const details = host.createEl('details', { cls: 'eome-arg-ratings' });
    details.open = actions.ratingsOpen;
    details.ontoggle = () => actions.toggleRatings(details.open);
    details.createEl('summary', { text: t("Assessments", "Bewertungen") });
    for (const target of targets) {
      const item = details.createDiv({ cls: 'eome-arg-text-item' });
      const button = item.createEl('button', { cls: 'eome-arg-jump', attr: { 'data-placement': target.placement } });
      render(button,title(target.entity));
      button.onclick = event => { if (!(event.target as Element).closest('a')) actions.reveal(target.placement); };
      for (const facet of target.facets) {
        const label = item.createEl('label', { text: facetLabels[facet] });
        const select = label.createEl('select');
        select.createEl('option', { text: t("Unrated", "Unbewertet"), value: '' });
        const value = target.definition.assessment?.[facet] ?? '';
        for (const [id, text] of ratings[facet]) select.createEl('option', { text, value: id });
        if (value && !ratings[facet].some(([id]) => id === value)) select.createEl('option', { text: value, value });
        select.value = value;
        select.onchange = () => actions.update(source => reviseDefinition(source, target.entity, {
          assessment: { ...target.definition.assessment, [facet]: select.value || undefined },
        }));
      }
    }
  }
  const visible = host.createDiv();
  const ignored = hints.filter(h => h.ignored);
  const hidden = ignored.length && actions ? host.createEl('details') : undefined;
  hidden?.createEl('summary', { text: t("Ignored issues · ", "Ignorierte Hinweise · ") + ignored.length });
  for (const hint of hints) {
    const group = hint.ignored ? hidden : visible;
    if (!group) continue;
    const row = group.createDiv({ cls: 'eome-arg-text-item eome-arg-hint' });
    const heading = row.createDiv({ cls: 'eome-arg-inline-actions' });
    heading.createEl('strong', { text: hint.title });
    if (actions) {
      iconButton(heading, hint.ignored ? t("Show issue again", "Hinweis wieder anzeigen") : t("Ignore issue", "Hinweis ignorieren"), hint.ignored ? 'eye' : 'eye-off',
        () => actions.update(source => ignoreHint(source, hint, !hint.ignored)));
      const jump = row.createEl('button', { cls: 'eome-arg-jump' });
      render(jump,hint.rule === 'unrated' ? hint.message + t(" Next →", " Weiter →") : title(hint.entity));
      let index = 0;
      jump.dataset.placement = hint.placements[0];
      row.onclick = event => {
        if (!(event.target as Element).closest('button')) jump.click();
      };
      jump.onclick = event => {
        if ((event.target as Element).closest('a')) return;
        jump.dataset.placement = hint.placements[index];
        actions.reveal(hint.placements[index]);
        index = (index + 1) % hint.placements.length;
      };
    } else render(row.createDiv(),title(hint.entity));
    if (!actions || hint.rule !== 'unrated') row.createDiv({ text: hint.message });
  }
}
