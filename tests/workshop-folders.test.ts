import './german-workshop';
import { describe, expect, it } from 'vitest';
import { blankWorkshop } from '../src/experimental/argument-workshop/codec';
import { workshopSnapshot } from '../src/experimental/argument-workshop/controller';
import { essayPlan } from '../src/experimental/argument-workshop/essay-plan';
import { combine, separate } from '../src/experimental/argument-workshop/joint-actions';
import { layoutWorkshop } from '../src/experimental/argument-workshop/map-layout';
import { outlineRows } from '../src/experimental/argument-workshop/outline-rows';
import { insertQuickCard, quickCards } from '../src/experimental/argument-workshop/quick-add';
import { applyWorkshopDrop, planWorkshopDrop } from '../src/experimental/argument-workshop/workshop-drop';
import { changeWorkshopSettings } from '../src/experimental/argument-workshop/workshop-layout-preference';

const original = blankWorkshop() + [
  '- [t]: Sonntags öffnen', '  role: thesis',
  '\t- [a]: Strom ist günstiger', '\t  +> [t]', '\t  comment positive: Gut',
  '\t\t- [s]: Zahlen', '\t\t  kind: source', '\t\t  evidence: [a]',
  '\t- [b]: Personal kostet mehr', '\t  role: objection', '\t  -> [t]',
].join('\n') + '\n';
const ids = (id: string) => ({ placement: id, entity: id, link: 'r-' + id });
const base = insertQuickCard(original, quickCards.category, 'Kosten', ids('k'), 't');
const both = new Set(['a','b']);
function move(source: string, placement: string, target: string, selected?: Set<string>) {
  const snapshot = workshopSnapshot(source);
  const { plan, label } = planWorkshopDrop(snapshot, { type: 'card', placement, selected }, target, 'center');
  if (!plan || plan.type === 'create') throw Error(label);
  return applyWorkshopDrop(source, snapshot, plan, () => 'new-link');
}
const fields = (source: string) => essayPlan(workshopSnapshot(source)).sections.flatMap(s => s.fields.map(f => f.key));

describe('folders retain the target of an argument', () => {
  it('moves an entire mixed selection in and out with the same links, essay and comments', () => {
    const source = move(base, 'a', 'k', both);
    const snapshot = workshopSnapshot(source);
    expect(snapshot.graph.edges).toEqual(workshopSnapshot(original).graph.edges);
    expect(snapshot.threads.get('a')?.[0].text).toBe('Gut');
    expect(fields(source)).toEqual(fields(original));
    expect(outlineRows(snapshot).map(r => [r.role, r.depth, r.other.length])).toEqual([
      ['These',0,0],['Kategorie',1,0],['Grund',2,0],['Quelle',3,0],['Einwand',2,0],
    ]);
    const removed = move(move(source,'a','t'),'b','t');
    expect(workshopSnapshot(removed).graph.edges).toEqual(snapshot.graph.edges);
    expect(layoutWorkshop(workshopSnapshot(removed)).folders.size).toBe(0);
    expect(() => move(source, 'k', 'a')).toThrow();
    expect(() => move(source + '- [other]: Andere These\n', 'k', 'other')).toThrow();
  });
  for (const rankDir of ['TB', 'BT', 'LR', 'RL'] as const) {
    it('draws independent arrows in a single frame without extra guide lines, ' + rankDir, () => {
      const layout = layoutWorkshop(workshopSnapshot(changeWorkshopSettings(move(base, 'a', 'k', both), { rankDir })));
      expect(layout.folders.has('k')).toBe(true);
      expect(layout.edges.filter(e => e.target === 't').map(e => e.kind)).toEqual(['support','attack']);
      expect(layout.guides).toEqual([]);
      const frame = layout.cards.get('k')!;
      for (const id of both) {
        const part = layout.cards.get(id)!;
        expect(part.x).toBeGreaterThan(frame.x);
        expect(part.x + part.width).toBeLessThan(frame.x + frame.width);
        expect(part.y + part.height).toBeLessThan(frame.y + frame.height);
      }
    });
  }
  it('allows joint premises in a nested category and splits them in place', () => {
    const nested = insertQuickCard(base, quickCards.category, 'Lohn', ids('lohn'), 'k');
    const before = move(nested.replace('role: objection\n\t  ->', '+>'), 'a','lohn', both);
    const join = combine(workshopSnapshot(before), both)!;
    const next = workshopSnapshot(join.apply(before));
    const layout = layoutWorkshop(next);
    expect(layout.owners.get('a')).toBe(join.select);
    expect(layout.owners.get(join.select)).toBe('lohn');
    expect(layout.owners.get('lohn')).toBe('k');
    expect(layout.edges.filter(e => e.target === 't')).toHaveLength(1);
    expect(separate(next, join.select)!.apply(next.source)).toBe(before);
  });
  it('uses the owner as target for new reasons without attaching them to a folder', () => {
    const nested = insertQuickCard(base, quickCards.category, 'Lohn', ids('lohn'), 'k');
    const source = insertQuickCard(nested, quickCards.objection, 'Zu teuer', ids('c'), 'lohn');
    expect(workshopSnapshot(source).graph.edges.find(e => e.source === 'c')?.target).toBe('t');
    expect(move(source, 'a', 'lohn')).toContain('comment positive: Gut');
    expect(() => move(source, 's', 'lohn')).toThrow();
  });
});
