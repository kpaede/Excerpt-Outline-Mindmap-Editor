import { t } from '../../i18n';
import type { Component } from 'obsidian';
import type { MapCard } from './map-layout';
import { cardDetails, iconButton } from './map-render';

export function matchingCards(cards: MapCard[], query: string): string[] {
  const words = query.normalize().trim().toLowerCase().split(/\s+/);
  if (!words[0]) return [];
  return cards.filter(card => {
    const text = [card.markdown, card.definition?.label, card.entity, cardDetails(card)].join(' ').normalize().toLowerCase();
    return words.every(word => text.includes(word));
  }).map(card => card.placement);
}

/** Scoped to one workshop pane. The map and outline stay in place during search. */
export class CardSearch {
  private readonly field: HTMLInputElement;
  private readonly counter: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly previous: HTMLButtonElement;
  private readonly next: HTMLButtonElement;
  private cards: MapCard[] = [];
  private results: string[] = [];
  private index = 0;

  constructor(parent: HTMLElement, controls: Component, private readonly reveal: (placement: string) => void,
    private readonly leave: () => void) {
    this.bar = parent.createDiv({ cls: 'eome-arg-search' });
    this.bar.hidden = true;
    this.field = this.bar.createEl('input', { type: 'search', placeholder: t("Search cards", "Karten durchsuchen"), attr: { 'aria-label': t("Search cards", "Karten durchsuchen") } });
    this.counter = this.bar.createSpan({ attr: { role: 'status' } });
    this.previous = iconButton(this.bar, t("Previous match", "Vorheriger Treffer"), 'chevron-up', () => this.step(-1));
    this.next = iconButton(this.bar, t("Next match", "Nächster Treffer"), 'chevron-down', () => this.step(1));
    iconButton(this.bar, t("Close search", "Suche schließen"), 'x', () => this.close());
    controls.registerDomEvent(this.field, 'input', () => this.update(true));
    controls.registerDomEvent(this.bar, 'keydown', event => {
      if (event.isComposing || (event.key !== 'Escape' && (event.key !== 'Enter' || event.target !== this.field))) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') this.close();
      else this.step(event.shiftKey ? -1 : 1);
    });
  }

  open(): void {
    this.bar.hidden = false;
    this.field.focus();
    this.field.select();
    this.update(true);
  }

  setCards(cards: MapCard[]): void {
    this.cards = cards;
    if (!this.bar.hidden) this.update(false);
  }

  private close(): void {
    this.bar.hidden = true;
    this.leave();
  }

  private update(jump: boolean): void {
    const previous = this.results[this.index];
    this.results = matchingCards(this.cards, this.field.value);
    this.index = jump ? 0 : Math.max(0, this.results.indexOf(previous));
    this.next.disabled = this.previous.disabled = !this.results.length;
    this.show(jump);
  }

  private step(delta: number): void {
    const count = this.results.length;
    if (!count) return;
    this.index = (this.index + delta + count) % count;
    this.show(true);
  }

  private show(jump: boolean): void {
    const count = this.results.length;
    this.counter.setText(count ? (this.index + 1) + ' / ' + count : this.field.value.trim() ? t("No matches", "Keine Treffer") : '');
    if (jump && count) this.reveal(this.results[this.index]);
  }
}
