import { describe, expect, it } from 'vitest';
import { blankWorkshop, readWorkshop, standardOutline } from '../src/experimental/argument-workshop/codec';
import { workshopSnapshot, WorkshopController } from '../src/experimental/argument-workshop/controller';
import { beginCard, finishCard } from '../src/experimental/argument-workshop/card-edit';
import { comments, quickCards, quickTarget, sources, insertQuickCard } from '../src/experimental/argument-workshop/quick-add';
import { applyWorkshopDrop, planWorkshopDrop, type WorkshopDrop } from '../src/experimental/argument-workshop/workshop-drop';
import { outlineRows } from '../src/experimental/argument-workshop/outline-rows';
import { layoutWorkshop } from '../src/experimental/argument-workshop/map-layout';
import { mockVault } from './multiline-fixtures';

const english = blankWorkshop().replace('eome-view:', 'lang: en-US\neome-view:');
const base = english + [
  '- [claim]: Open on Sundays', '  role: thesis',
  '\t- [a]: Time', '\t  +> [claim]',
  '\t\t- [q]: Survey', '\t\t  kind: source', '\t\t  source-type: statistic', '\t\t  evidence: [a]',
  '- [arg]: Argument', '  kind: argument',
  '- [s]: Step', '  kind: inference', '  inference: [b] => [claim]',
  '- [b]: A premise',
  '- [group]: Group', '  kind: category',
  '- [note]: Hello', '  kind: comment', '  annotation: [group]',
  '- [check]: Verify', '  kind: criterion', '  assesses: [q]',
  '- [text]: Paragraph', '  kind: essay', '  essay-for: [claim]',
].join('\n') + '\n';
const snapshot = workshopSnapshot(base);
const card = (placement: string) => ({ type: 'card' as const, placement });

function commit(plan: WorkshopDrop | undefined, current = snapshot) {
  if (!plan || plan.type === 'create') throw new Error('Expected a valid association');
  return workshopSnapshot(applyWorkshopDrop(current.document.source, current, plan, () => 'new-link'));
}

describe('workshop attachments', () => {
  const logical = ['claim', 'a', 'arg', 'b'];
  const all = [...logical, 's', 'q', 'group', 'note', 'check', 'text'];
  const rules = [
    [quickCards.reason, logical], [quickCards.objection, logical], [quickCards.reply, logical],
    [quickCards.critique, ['arg']], [quickCards.premise, ['a', 's', 'b']],
    [sources.find(source => source.sourceType === 'publication')!, ['claim', 'a', 'b']], [quickCards.criterion, [...logical, 's', 'q']],
    [quickCards.essay, [...logical, 's', 'q']], [quickCards.comment, [...logical, 's', 'q', 'group', 'note', 'check']],
    [quickCards.category, [...logical, 'group']], [quickCards.statement, ['group']],
  ] as const;
  for (const [item, allowed] of rules) {
    it('agrees on click, drag, persistence and reload for ' + item.label, () => {
      for (const target of all) {
        const accepted = (allowed as readonly string[]).includes(target);
        const plan = planWorkshopDrop(snapshot, { type: 'palette', item }, target, 'center').plan;
        expect(!!quickTarget(snapshot.document, item, target)).toBe(accepted);
        expect(!!plan).toBe(accepted);
        const insert = () => insertQuickCard(base, item, 'Text', { entity: 'new', placement: 'new', link: 'new-link' }, target);
        if (!accepted) expect(insert).toThrow();
        else {
          const next = workshopSnapshot(insert());
          expect(next.graph.diagnostics).toEqual([]);
          if (item.kind === 'comment') {
            expect(next.threads.get(target)?.map(entry => entry.text)).toContain('Text');
            expect(next.graph.cards).toHaveLength(snapshot.graph.cards.length);
          } else expect(next.document.definitions.get('new')?.markdown).toBe('Text');
          expect(standardOutline(next.document)).toBe(next.source);
        }
      }
    });
  }

  it('creates a joint inference from one support, keeps evidence and cancels in one step', async () => {
    const vault = mockVault(base);
    const controller = new WorkshopController(vault.app, vault.file);
    controller.load(base);
    const edit = await beginCard(controller, { item: quickCards.premise, at: 'a' });
    expect(vault.getText()).toContain('inference: [a] + [premise] => [claim]');
    expect(vault.getText()).not.toContain('+> [claim]');
    expect(vault.getText()).toContain('evidence: [a]');
    await finishCard(controller, edit, '', false);
    expect(vault.getText()).toBe(base);
  });

  it('blocks mixed assignments and still preserves a hand-authored mixed tree', () => {
    expect(planWorkshopDrop(snapshot, card('a'), 'group', 'center').plan).toBeUndefined();
    const next = workshopSnapshot(base.replace('- [group]: Group\n  kind: category\n', '').replace(
      '\t- [a]: Time', '- [group]: Group\n  kind: category\n\t- [a]: Time'));
    const rows = outlineRows(next);
    expect(rows.find(row => row.card.entity === 'a')?.other[0].placement).toBe('claim');
    expect(rows.find(row => row.card.entity === 'a')?.depth).toBe(1);
    expect(layoutWorkshop(next).guides).toHaveLength(1);
    expect(next.graph.edges.find(edge => edge.source === 'a')?.target).toBe('claim');
  });

  it('parks and attaches a source, keeping it distinct from a premise', () => {
    const source = insertQuickCard(base, sources.find(source => source.sourceType === 'publication')!, 'Paper', { entity: 'paper', placement: 'paper', link: 'new-link' }, undefined, { x: 10, y: 120 });
    const parked = workshopSnapshot(source);
    expect(parked.document.definitions.get('paper')?.properties.draft).toBe(true);
    expect(planWorkshopDrop(parked, card('paper'), 'arg', 'center').plan).toBeUndefined();
    const next = commit(planWorkshopDrop(parked, card('paper'), 'b', 'center').plan, parked);
    expect(next.document.definitions.get('paper')?.properties.position).toBeUndefined();
    expect(next.graph.edges.filter(edge => edge.source === 'paper')).toMatchObject([{ kind: 'evidence', target: 'b' }]);
    expect(next.document.definitions.get('s')?.properties.definition?.premises).toEqual(['b']);
  });

  it('adds an existing step to an argument and rejects another identical assignment', () => {
    const next = commit(planWorkshopDrop(snapshot, card('s'), 'arg', 'center').plan);
    expect(next.source).toContain('steps: [s]');
    expect(planWorkshopDrop(next, card('s'), 'arg', 'center').plan).toBeUndefined();
  });

  it('uses English identifiers, free comments and source types in English notes', async () => {
    const vault = mockVault(english);
    const controller = new WorkshopController(vault.app, vault.file);
    controller.load(english);
    for (const item of [quickCards.thesis, quickCards.objection, sources.find(source => source.sourceType === 'publication')!]) {
      await beginCard(controller, { item, at: 'thesis' });
    }
    const item = comments.find(c => c.verdict === 'needs-work')!;
    await controller.mutate(text => insertQuickCard(text, item, 'Which source supports this claim?',
      { entity: 'unused', placement: 'unused', link: 'unused' }, 'thesis'));
    const source = vault.getText();
    expect(source).toContain('[thesis]:\n  role: thesis');
    expect(source).toContain('[objection]:\n\t  role: objection\n\t  -> [thesis]');
    expect(source).toContain('[publication]:\n\t  kind: source\n\t  source-type: publication\n\t  evidence: [thesis]');
    expect(source).toContain('comment needs-work: Which source supports this claim?');
    expect(source).not.toContain('title:');
  });
});

describe('normalising and repairing an authored outline', () => {
  const source = blankWorkshop() + '- [these]: Senf ist cool\n  Rolle: These\n\t- [ ] [grund-2]:\n\t  Titel: LOL\n\t  +> [thesManchmale]\n';
  it('repairs just one missing endpoint rather than silently guessing', () => {
    const snapshot = workshopSnapshot(source);
    const [issue] = snapshot.graph.diagnostics;
    expect(issue.message).toContain('[thesManchmale]');
    expect(snapshot.source).toBe(source);
    const next = commit({ type: 'relation', entity: issue.entity, relation: 'support', replace: issue.link, target: 'these' }, snapshot);
    expect(next.graph.diagnostics).toEqual([]);
    expect(next.source).toContain('- [ ] [grund-2]:\n\t  title: LOL\n\t  +> [these]');
    expect(next.source).toContain('Rolle: These');
  });

  it('keeps the outline usable when endpoints are wrong, duplicated or missing', () => {
    const invalid = workshopSnapshot(base + '- [bad]: Test\n  +> [q]\n  -> [bad]\n  +> [a]\n  +> [a]\n- [empty]:\n  kind: source\n');
    expect(invalid.graph.diagnostics).toHaveLength(4);
    expect(invalid.graph.edges.filter(edge => edge.source === 'bad')).toHaveLength(1);
    expect(invalid.graph.cards).toHaveLength(11);
    expect(invalid.threads.get('group')?.[0].text).toBe('Hello');
  });

  it('retains a plain colon entry and leaves the original intact', () => {
    const mixed = source + '- : fghfgh\n';
    const snapshot = workshopSnapshot(mixed);
    expect(snapshot.source).toBe(mixed);
    expect(snapshot.graph.cards[2].markdown).toBe(': fghfgh');
    expect(snapshot.document.source).toContain('- [fghfgh]: : fghfgh');
  });

  it('keeps the body and frontmatter unchanged and produces idempotent square-bracket syntax', () => {
    const text = (source + '- <a>: Test\n  Verwendet: ^s\n- -- [these] => [grund-2] -- ^s: Schritt\n- Quelle [q]: Text\n  Art: Statistik\n  Belegt: [these]\n  \n  role: literal\n  - [[Link]]\n').replace(/\n/g, '\r\n');
    const changed = standardOutline(readWorkshop(text));
    expect(changed).toContain('[a]: Test\r\n  kind: argument\r\n  steps: [s]');
    expect(changed).toContain('kind: inference\r\n  inference: [these] => [grund-2]');
    expect(changed).toContain('kind: source\r\n  source-type: statistic\r\n  evidence: [these]');
    expect(readWorkshop(changed).definitions.get('q')?.markdown).toBe('Text\nrole: literal\n- [[Link]]');
    expect(standardOutline(readWorkshop(changed))).toBe(changed);
    expect(changed.replace(/\r\n/g, '')).not.toContain('\n');
  });
});
