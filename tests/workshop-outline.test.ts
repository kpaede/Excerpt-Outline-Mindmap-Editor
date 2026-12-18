import './german-workshop';
import { changeWorkshopSettings } from '../src/experimental/argument-workshop/workshop-layout-preference';
import { describe, expect, it } from 'vitest';
import { matchingCards } from '../src/experimental/argument-workshop/card-search';
import { blankWorkshop } from '../src/experimental/argument-workshop/codec';
import { workshopSnapshot } from '../src/experimental/argument-workshop/controller';
import { outlineRows, outlineText } from '../src/experimental/argument-workshop/outline-rows';

const note = blankWorkshop() + [
  '- [these]: Bibliothek öffnen', '  Rolle: These',
  '\t- [a]: Erreichbarkeit', '\t  +> [these]',
  '\t- [b]: Personalkosten', '\t  Rolle: Einwand', '\t  -> [these]',
  '\t\t- [c]: Freiwillige', '\t\t  Rolle: Erwiderung', '\t\t  -> [b]',
  '- Quelle [q]: Umfrage', '  Art: Statistik', '  Belegt: [a]',
  '- Kommentar [k]: Umfang prüfen', '  Kommentiert: [q]',
  '- Essay [text]: Ein Absatz', '  Essay zu: [b]',
  '- [idee]: Pilotprojekt', '  Entwurf: ja',
].join('\n') + '\n';

describe('workshop outline', () => {
  it('stores the four display preferences with the file and keeps copy in sync', () => {
    const changed = changeWorkshopSettings(note, { outlineNumbers: false, outlineLabels: false, outlineIndent: false, outlineColour: false });
    const snapshot = workshopSnapshot(changed);
    expect(snapshot.settings.outline).toEqual({ numbers: false, labels: false, indent: false, colour: false });
    expect(outlineText(outlineRows(snapshot), snapshot.settings.outline).split('\n')[1]).toBe('Erreichbarkeit');
    expect(workshopSnapshot(note).settings.outline).toEqual({ numbers: true, labels: true, indent: true, colour: true });
    expect(workshopSnapshot(changeWorkshopSettings(changed, 'reset')).settings.outline).toEqual(snapshot.settings.outline);
  });

  it('numbers branches independently from supporting material and free drafts', () => {
    const rows = outlineRows(workshopSnapshot(note));
    expect(rows.map(r => [r.card.entity, r.number, r.role, r.depth])).toEqual([
      ['these', '', 'These', 0], ['a', '1', 'Grund', 1], ['q', '', 'Statistik', 2],
      ['b', '2', 'Einwand', 1], ['c', '2.1', 'Erwiderung', 2], ['idee', 'P1', 'Entwurf', 0],
    ]);
    expect(rows.every(r => !r.other.length)).toBe(true);
    const plain = outlineText(rows, { numbers: false, labels: false, indent: false, colour: false });
    expect(plain).toBe('Bibliothek öffnen\nErreichbarkeit\nUmfrage\nPersonalkosten\nFreiwillige\nPilotprojekt');
    expect(outlineText(rows, { numbers: true, labels: true, indent: true, colour: true })).toContain('\n\t\t2.1 Erwiderung Freiwillige');
  });

  it('keeps additional targets, cycles, missing references and reused placements reachable once', () => {
    const rows = outlineRows(workshopSnapshot(note + '- [d]: Zwei Ziele\n  +> [a]\n  -> [b]\n- [d] ^zweite\n- [fehlt] ^kaputt\n- [e]: E\n  +> [f]\n- [f]: F\n  +> [e]\n'));
    expect(rows.filter(row => row.card.entity === 'd')).toHaveLength(2);
    expect(rows.find(row => row.card.placement === 'd')?.other).toEqual([{ placement: 'b', label: 'Einwand → Personalkosten' }]);
    expect(rows.find(row => row.card.placement === 'zweite')?.role).toBe('Verweis');
    expect(rows.find(row => row.card.placement === 'kaputt')?.role).toBe('Fehlender Bezug');
    expect(rows.filter(row => ['e', 'f'].includes(row.card.entity))).toHaveLength(2);
  });

  it('respects Markdown order among linked and plain children without inventing a relation', () => {
    const rows = outlineRows(workshopSnapshot(blankWorkshop() + '- [a]: A\n\t- [b]: B\n\t- [c]: C\n\t  +> [a]\n'));
    expect(rows.map(r => r.card.entity)).toEqual(['a', 'b', 'c']);
    expect(rows[1].relation).toBeUndefined();
  });
});

it('finds words across titles, Markdown lines, types and roles including essays', () => {
  const { graph } = workshopSnapshot(note + '- [test]: Weitere Idee\n  Titel: Lösung\n  \n  Zweite Zeile\n');
  expect(matchingCards(graph.cards, '  ')).toEqual([]);
  expect(matchingCards(graph.cards, 'EINWAND personal')).toEqual(['b']);
  expect(matchingCards(graph.cards, 'STATISTIK Umfrage')).toEqual(['q']);
  expect(matchingCards(graph.cards, 'Lo\u0308sung zeile')).toEqual(['test']);
  expect(matchingCards(graph.cards, 'Ein Absatz')).toEqual(['text']);
});
