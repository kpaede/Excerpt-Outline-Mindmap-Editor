import './german-workshop';
import { describe, expect, it } from 'vitest';
import { blankWorkshop, standardOutline } from '../src/experimental/argument-workshop/codec';
import { addComment, deleteComment } from '../src/experimental/argument-workshop/comments';
import { WorkshopController, workshopSnapshot } from '../src/experimental/argument-workshop/controller';
import { childCard } from '../src/experimental/argument-workshop/card-edit';
import { layoutWorkshop } from '../src/experimental/argument-workshop/map-layout';
import { outlineRows } from '../src/experimental/argument-workshop/outline-rows';
import { selectionContext } from '../src/experimental/argument-workshop/palette-selection';
import { insertQuickCard, quickCards, comments, sources } from '../src/experimental/argument-workshop/quick-add';
import { applyWorkshopDrop, planWorkshopDrop } from '../src/experimental/argument-workshop/workshop-drop';
import { mockVault } from './multiline-fixtures';

const base = blankWorkshop() + '- [topic]: Transport\n  role: thesis\n';
const reason = base + '\t- [a]: Bikes\n\t  +> [topic]\n';
const ids = { entity: 'new', placement: 'new', link: 'unused' };
const card = (placement: string) => ({ type: 'card' as const, placement });
const context = (source: string, placement: string, edge?: string) => {
  const snapshot = workshopSnapshot(source);
  return selectionContext(snapshot, snapshot.graph.cards.find(c => c.placement === placement)!, edge)!;
};

describe('one palette for editing and creating', () => {
  it('changes the selected edge only and never creates another box', () => {
    const source = reason + '\t  -> [other] ^link\n- [other]: Travel\n';
    const selected = context(source, 'a', 'link');
    expect(selected.selected(quickCards.objection)).toBe(true);
    expect(selected.selected(quickCards.reason)).toBe(false);
    expect(selected.change(quickCards.reason)!(source)).toBe(source.replace('-> [other]', '+> [other]'));
    expect(selected.change(quickCards.reply)).toBeUndefined();
  });

  it('highlights a co-premise and edits its shared relation', () => {
    const source = insertQuickCard(reason, quickCards.premise, 'Time', ids, 'a');
    const selected = context(source, 'new');
    expect(selected.selected(quickCards.premise)).toBe(true);
    expect(selected.selected(quickCards.reason)).toBe(true);
    expect(selected.change(quickCards.reply)!(source)).toBe(source.replace('stance: support', 'stance: reply'));
  });

  it('reclassifies an existing source and preserves evidence', () => {
    const source = insertQuickCard(reason, sources[0], 'Numbers', ids, 'a');
    const selected = context(source, 'new');
    expect(selected.selected(sources[0])).toBe(true);
    expect(selected.change(quickCards.reason)).toBeUndefined();
    const next = selected.change(sources.find(s => s.sourceType === 'statistic')!)!(source);
    expect(next).toContain('source-type: statistic');
    expect(next).toContain('evidence: [a]');
    expect(context(next, 'new').change(sources[0])!(next)).toBe(source);
  });
});

describe('comments on boxes', () => {
  it('preserves the graph, layout and outline across four colours and a multiline comment', () => {
    const original = reason.replace(/\n/g, '\r\n');
    const before = workshopSnapshot(original);
    let source = original;
    expect(comments.map(c => c.verdict)).toEqual([undefined, 'positive', 'needs-work', 'problem']);
    for (const item of comments) {
      expect(planWorkshopDrop(before, { type: 'palette', item }, 'a', 'center').plan).toMatchObject({ type: 'create', item, target: 'a' });
      expect(insertQuickCard(source, item, '', ids, 'a')).toBe(source);
    }
    for (const item of comments) source = insertQuickCard(source, item, 'Mein Text', ids, 'a');
    source = addComment(source, 'a', { text: 'Question\n\n- [test]: Text\n-> [topic]' });
    const after = workshopSnapshot(source);
    expect(after.threads.get('a')).toHaveLength(5);
    expect(after.threads.get('a')?.map(entry => entry.verdict)).toEqual([undefined, 'positive', 'needs-work', 'problem', undefined]);
    expect(after.threads.get('a')?.[4].text).toBe('Question\n\n- [test]: Text\n-> [topic]');
    expect(standardOutline(after.document)).toBe(source);
    expect(source.replace(/\r\n/g, '')).not.toContain('\n');
    expect(layoutWorkshop(after).edges).toEqual(layoutWorkshop(before).edges);
    expect([...layoutWorkshop(after).cards.keys()]).toEqual(['topic', 'a']);
    expect(outlineRows(after).map(row => row.title)).toEqual(['Transport', 'Bikes']);
    expect(addComment(source, 'topic', { text: '  ' })).toBe(source);
    expect(planWorkshopDrop(before, { type: 'palette', item: comments[0] }, undefined, 'center', { x: 1, y: 1 }).plan).toBeUndefined();
  });

  it('deletes only the chosen comment and restores with undo', async () => {
    const initial = addComment(reason, 'topic', { text: 'One' });
    const source = addComment(initial, 'topic', { text: 'Two' });
    const vault = mockVault(source);
    const controller = new WorkshopController(vault.app, vault.file);
    controller.load(source);
    const second = controller.snapshot!.threads.get('topic')![1];
    await controller.mutate(text => deleteComment(text, 'topic', 1, second));
    expect(vault.getText()).toBe(initial);
    await controller.restore(false);
    expect(vault.getText()).toBe(source);
  });
});

describe('grouping trees', () => {
  const grouped = insertQuickCard(base, quickCards.category, 'Transit', ids, 'topic');
  it('adds neutral folders without reclassifying the thesis', () => {
    const snapshot = workshopSnapshot(grouped);
    expect(snapshot.graph.diagnostics).toEqual([]);
    expect(childCard(snapshot, 'topic')).toBe(quickCards.reason);
    expect(outlineRows(snapshot).map(r => r.role)).toEqual(['These', 'Kategorie']);
    const nested = insertQuickCard(grouped, quickCards.category, 'Bus', { ...ids, placement: 'bus', entity: 'bus' }, 'new');
    const next = workshopSnapshot(nested);
    expect(next.graph.edges).toEqual([]);
    expect(layoutWorkshop(next).guides).toHaveLength(2);
    expect(next.graph.diagnostics).toEqual([]);
  });
  it('permits folders alongside arguments, while neutral statements have a specific place', () => {
    const snapshot = workshopSnapshot(grouped + '- [a]: Bikes\n');
    for (const item of [quickCards.reason, quickCards.objection, quickCards.reply]) {
      expect(planWorkshopDrop(snapshot, { type: 'palette', item }, 'topic', 'center').plan).toBeDefined();
      const added = insertQuickCard(grouped, item, 'Text', { ...ids, placement: 'child', entity: 'child' }, 'new');
      expect(workshopSnapshot(added).graph.edges[0].target).toBe('topic');
    }
    expect(planWorkshopDrop(snapshot, card('a'), 'new', 'before').plan).toBeUndefined();
    expect(planWorkshopDrop(snapshot, { type: 'palette', item: quickCards.statement }, 'topic', 'center').plan).toBeUndefined();
    expect(planWorkshopDrop(snapshot, { type: 'palette', item: sources[0] }, 'new', 'center').plan).toBeUndefined();
    expect(insertQuickCard(reason, quickCards.category, 'Costs', ids, 'topic')).toContain('kind: category');
    expect(insertQuickCard(reason, quickCards.category, 'Costs', ids, 'a')).toContain('kind: category');
    for (const item of [quickCards.note, quickCards.comment, quickCards.category]) {
      expect(planWorkshopDrop(snapshot, { type: 'palette', item }, 'new', 'center').plan).toBeDefined();
    }
  });
});

it('places a neutral subtree first or last without creating an argument', () => {
  const snapshot = workshopSnapshot(base + '\t- [a]: A\n- [b]: B\n\t- [c]: C\n');
  for (const position of ['first', 'last'] as const) {
    const plan = planWorkshopDrop(snapshot, card('b'), 'topic', 'center', undefined, false, position).plan;
    if (plan?.type !== 'move') throw Error('Expected subtree movement');
    const next = workshopSnapshot(applyWorkshopDrop(snapshot.source, snapshot, plan, () => 'unused'));
    expect(next.graph.edges).toEqual([]);
    expect(next.document.cards.map(c => c.properties.entity)).toEqual(position === 'first'
      ? ['topic', 'b', 'c', 'a'] : ['topic', 'a', 'b', 'c']);
  }
});
