import './german-workshop';
import { describe, expect, it } from 'vitest';
import { blankWorkshop } from '../src/experimental/argument-workshop/codec';
import { workshopSnapshot } from '../src/experimental/argument-workshop/controller';
import { combine, separate } from '../src/experimental/argument-workshop/joint-actions';
import { layoutWorkshop } from '../src/experimental/argument-workshop/map-layout';
import { outlineRows } from '../src/experimental/argument-workshop/outline-rows';
import { insertQuickCard, quickCards } from '../src/experimental/argument-workshop/quick-add';
import { applyWorkshopDrop, planWorkshopDrop } from '../src/experimental/argument-workshop/workshop-drop';
import { addComment } from '../src/experimental/argument-workshop/comments';

const base = blankWorkshop() + '- [root]: Ziel\n  role: thesis\n';
const card = (placement: string) => ({ type: 'card' as const, placement });
const ids = new Set(['b', 'a']);
function example(role = '') {
  const relation = role ? '  role: ' + role + '\n\t  -> [root]' : '  +> [root]';
  return base + [
    '\t- [a]: A', '\t' + relation, '\t  comment positive: Gut',
    '\t\t- [s]: Studie', '\t\t  kind: source', '\t\t  evidence: [a]',
    '\t- [b]: B', '\t' + relation, '\t- [c]: C', '\t' + relation,
  ].join('\n') + '\n';
}

describe('direct joint reasoning on the map', () => {
  for (const [role, stance, label] of [['', 'support', 'Grund'], ['objection', 'attack', 'Einwand'], ['reply', 'reply', 'Erwiderung']]) {
    it('combines and separates ' + label + ' with comments, children and original order intact', () => {
      const source = example(role);
      const snapshot = workshopSnapshot(source);
      const action = combine(snapshot, ids)!;
      const preview = planWorkshopDrop(snapshot, card('b'), 'a', 'center', undefined, true);
      expect(preview.plan?.type).toBe('combine');
      expect(planWorkshopDrop(snapshot, card('b'), 'a', 'center').plan?.type).toBe('relation');
      const next = workshopSnapshot(action.apply(source));
      expect(next.graph.diagnostics).toEqual([]);
      expect(next.document.definitions.get(action.select)?.properties.definition).toMatchObject({ stance, premises: ['a','b'], conclusion: 'root' });
      expect(next.threads.get('a')?.[0].text).toBe('Gut');
      expect(layoutWorkshop(next).edges.map(e => e.label).sort()).toEqual([label, label, 'belegt'].sort());
      expect(outlineRows(next).find(r => r.card.entity === action.select)?.role).toBe(label);
      expect(layoutWorkshop(next).groups.size).toBe(1);
      expect(separate(next, action.select)!.apply(next.source)).toBe(source);
      const extended = planWorkshopDrop(next, card('c'), action.select, 'center').plan;
      if (extended?.type !== 'combine') throw Error('Expected extension');
      const three = workshopSnapshot(extended.action.apply(next.source));
      expect(layoutWorkshop(three).groups.get(action.select)?.members).toEqual(['a','b','c']);
      expect(separate(three, action.select)!.apply(three.source)).toBe(source);
      const named = next.source.replace('[' + action.select + ']:', '[' + action.select + ']: Eigene Erklärung');
      expect(separate(workshopSnapshot(named), action.select)).toBeUndefined();
      const commented = workshopSnapshot(addComment(next.source, action.select, { text: 'Am Rahmen' }));
      expect(separate(commented, action.select)).toBeUndefined();
    });
  }
  it('rejects mixed roles, targets, named links, independent strength ratings and cross-level sorting', () => {
    for (const variation of ['-> [root]', '+> [c]', '+> [root] ^named', '+> [root]\n\t  strength: gut']) {
      const snapshot = workshopSnapshot(example().replace('+> [root]', variation));
      expect(combine(snapshot, ids)).toBeUndefined();
      expect(planWorkshopDrop(snapshot, card('a'), 'b', 'center', undefined, true).plan).toBeUndefined();
    }
    const snapshot = workshopSnapshot(example());
    expect(planWorkshopDrop(snapshot, card('s'), 'b', 'before').plan).toBeUndefined();
    expect(planWorkshopDrop(snapshot, card('a'), 'b', 'after').plan?.type).toBe('move');
  });
  it('lets the drop target define the conclusion for a selection of free cards', () => {
    const source = base + '- [a]: A\n  draft: true\n  position: 50, 25\n- [b]: B\n';
    const snap = workshopSnapshot(source);
    const drag = { ...card('a'), selected: ids };
    expect(planWorkshopDrop(snap, drag, 'b', 'center').plan).toBeUndefined();
    const plan = planWorkshopDrop(snap, drag, 'root', 'center').plan;
    if (plan?.type !== 'combine') throw Error('No common target');
    const saved = workshopSnapshot(applyWorkshopDrop(source, snap, plan, () => 'unused'));
    expect(layoutWorkshop(saved).groups.get(plan.action.select)?.members).toEqual(['a','b']);
    expect(saved.graph.edges.filter(e => e.kind === 'conclusion')).toMatchObject([{ target: 'root' }]);
    expect(saved.source).not.toContain('draft:');
    expect(saved.source).not.toContain('position:');
    expect(planWorkshopDrop(workshopSnapshot(example()), drag, 'root', 'center').plan).toBeUndefined();
  });
  it('allows an argument to start at a neutral statement inside a category', () => {
    const add = (entity: string) => ({ entity, placement: entity, link: 'r-' + entity });
    const topic = insertQuickCard(base, quickCards.category, 'Kosten', add('cat'), 'root');
    const claim = insertQuickCard(topic, quickCards.statement, 'Teuer', add('a'), 'cat');
    const snapshot = workshopSnapshot(insertQuickCard(claim, quickCards.reason, 'Personal', add('b'), 'a'));
    expect(outlineRows(snapshot).map(r => [r.role, r.depth])).toEqual([['These',0],['Kategorie',1],['Aussage',2],['Grund',3]]);
    expect(layoutWorkshop(snapshot).guides).toHaveLength(2);
    expect(snapshot.graph.edges).toMatchObject([{ source: 'b', target: 'a', kind: 'support' }]);
    expect(snapshot.graph.diagnostics).toEqual([]);
    expect(planWorkshopDrop(snapshot, card('b'), 'cat', 'center').plan).toBeUndefined();
  });
});
