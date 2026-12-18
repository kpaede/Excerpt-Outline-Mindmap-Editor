import { describe, expect, it } from 'vitest';
import { extendedSelection, intersectCards } from '../src/experimental/argument-workshop/card-selection';
import { blankWorkshop, readWorkshop } from '../src/experimental/argument-workshop/codec';
import { WorkshopController, workshopSnapshot } from '../src/experimental/argument-workshop/controller';
import { deleteCards, deletionScope } from '../src/experimental/argument-workshop/delete-cards';
import { changeWorkshopSettings } from '../src/experimental/argument-workshop/workshop-layout-preference';
import { layoutWorkshop } from '../src/experimental/argument-workshop/map-layout';
import { comments, insertQuickCard, quickCards, quickTarget } from '../src/experimental/argument-workshop/quick-add';
import { planWorkshopDrop } from '../src/experimental/argument-workshop/workshop-drop';
import { mockVault } from './multiline-fixtures';

const base = blankWorkshop() + [
  '- [root]: Topic', '  role: thesis',
  '\t- [a]: A', '\t  +> [root]',
  '\t\t- [b]: B', '\t\t  -> [a]',
  '\t\t\t- [x] [c]: C', '\t\t\t  comment positive: Keep me', '\t\t\t  ', '\t\t\t  Second line',
  '\t- [d]: D', '\t  +> [root]',
  '- [essay]: Paragraph', '  kind: essay', '  essay-for: [a]',
].join('\n') + '\n';

describe('workshop selection', () => {
  it('uses intersecting rectangles, excludes touching boundaries and toggles individual cards', () => {
    const ids = intersectCards({ left: 10, top: 10, right: 30, bottom: 30 }, [
      ['a', { left: 0, top: 0, right: 12, bottom: 12 }],
      ['b', { left: 11, top: 11, right: 21, bottom: 21 }],
      ['c', { left: 30, top: 12, right: 45, bottom: 34 }],
    ]);
    expect(ids).toEqual(['a', 'b']);
    expect([...extendedSelection(['a', 'c'], ids)]).toEqual(['a', 'c', 'b']);
    expect([...extendedSelection(ids, ['a'], true)]).toEqual(['b']);
  });

  it('keeps unselected descendants, Markdown, checkboxes and essay text with one undo', async () => {
    const source = base.replace(/\n/g, '\r\n');
    const vault = mockVault(source);
    const controller = new WorkshopController(vault.app, vault.file);
    controller.load(source);
    await controller.mutate(text => deleteCards(text, new Set(['a', 'b', 'd'])));
    const after = controller.snapshot!;
    expect([...after.document.definitions.keys()]).toEqual(['root', 'c', 'essay']);
    expect(after.document.definitions.get('c')!.node.indent).toBe('\t');
    expect(after.document.definitions.get('c')!.node.checkbox).toBe('checked');
    expect(after.threads.get('c')![0].text).toBe('Keep me');
    expect(after.document.definitions.get('c')!.markdown).toContain('Second line');
    expect(after.graph.orphanTexts).toEqual(['essay']);
    expect(vault.getText().replace(/\r\n/g, '')).not.toContain('\n');
    await controller.restore(false);
    expect(vault.getText()).toBe(source);
    await controller.restore(true);
    expect(vault.getText()).toBe(after.source);
  });

  it('deletes only an occurrence and preserves a reused definition in the next occurrence', () => {
    const reused = base + '- [c] ^another\n- [c] ^last\n';
    const result = readWorkshop(deleteCards(reused, new Set(['c'])));
    const survivor = result.definitions.get('c')!;
    expect(survivor.properties.placement).toBe('another');
    expect(survivor.node.checkbox).toBe('checked');
    expect(survivor.properties.definition?.comments?.[0].text).toBe('Keep me');
    expect(survivor.markdown).toBe(readWorkshop(base).definitions.get('c')?.markdown);
    expect(deleteCards(reused, new Set(['another', 'last']))).toBe(base);
  });

  it('promotes a direct child and removes dangling references to the deleted target', () => {
    const snapshot = workshopSnapshot(deleteCards(base, new Set(['a'])));
    expect(snapshot.graph.diagnostics.some(d => d.entity === 'b' && d.message.includes('[a]'))).toBe(false);
    expect(snapshot.graph.edges.some(e => e.source === 'b' && e.target === 'root')).toBe(true);
    expect(layoutWorkshop(snapshot).cards.has('b')).toBe(true);
    expect(() => deleteCards(base, new Set(['a', 'missing']))).toThrow();
  });

  it('can remove every card without adding a format marker to an implicit outline', () => {
    const implicit = base.replace('eome-outline-format: 2\n', '');
    expect(deleteCards(implicit, new Set(['root', 'a', 'b', 'c', 'd', 'essay']))).toBe('---\neome-view: workshop\n---\n');
  });

  it('only offers a branch choice when additional descendants could be removed',()=>{
    const snapshot=workshopSnapshot(base);
    expect(deletionScope(snapshot,new Set(['a']))).toEqual(new Set(['a','b','c']));
    for(const keys of [['a','b','c'],['c','d'],['d']]) expect(deletionScope(snapshot,new Set(keys))).toEqual(new Set(keys));
  });
  it('keeps keyboard presets independent of layout resets and applies the configured line',()=>{
    const source=changeWorkshopSettings(base,{keyboardCard:'concept',keyboardRelation:'critique','line-critique':'both'});
    expect(workshopSnapshot(changeWorkshopSettings(source,'reset')).settings.keyboard).toMatchObject({
      content:'concept',predicate:{family:'critique',direction:'both',sketch:false},
    });
  });
});

it('offers the same four comments for each displayed type, including conclusions, tasks and reused cards', () => {
  const snapshot = workshopSnapshot(base + [
    '- [s]: Joint', '  kind: inference', '  inference: [a] + [b] => [root]',
    '- [n]: Note', '  kind: note', '  annotation: [d]',
    '- [p]: Check', '  kind: criterion', '  assesses: [root]',
    '- [q]: Source', '  kind: source', '  evidence: [c]',
    '- [g]: Group', '  kind: category', '- [arg]: Argument', '  kind: argument',
    '- [c] ^ref', '- [free]: Draft', '  draft: true',
  ].join('\n') + '\n');
  for (const id of layoutWorkshop(snapshot).cards.keys()) for (const item of comments) {
    const match = quickTarget(snapshot.document, item, id);
    expect(match, id).toBeDefined();
    expect(planWorkshopDrop(snapshot, { type: 'palette', item }, id, 'center').plan).toMatchObject({ type: 'create', target: id });
    const text = insertQuickCard(snapshot.source, item, 'Feedback', { entity: 'unused', placement: 'unused', link: 'unused' }, id);
    const entries = workshopSnapshot(text).threads.get(match!.target.properties.entity)!;
    expect(entries[entries.length - 1].text).toBe('Feedback');
  }
  expect(planWorkshopDrop(snapshot, { type: 'palette', item: quickCards.category }, undefined, 'center', { x: 5, y: 60 }).plan).toMatchObject({ type: 'create', item: quickCards.category });
});
