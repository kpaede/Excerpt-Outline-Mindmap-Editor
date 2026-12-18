import './german-workshop';
import { describe, expect, it } from 'vitest';
import { WorkshopController, workshopSnapshot } from '../src/experimental/argument-workshop/controller';
import { beginCard, finishCard } from '../src/experimental/argument-workshop/card-edit';
import { blankWorkshop } from '../src/experimental/argument-workshop/codec';
import { layoutWorkshop } from '../src/experimental/argument-workshop/map-layout';
import { outlineRows } from '../src/experimental/argument-workshop/outline-rows';
import { assertedCore } from '../src/experimental/argument-workshop/projection';
import { insertQuickCard, quickCards, sources } from '../src/experimental/argument-workshop/quick-add';
import { changeStance } from '../src/experimental/argument-workshop/relation-edit';
import { applyWorkshopDrop, planWorkshopDrop } from '../src/experimental/argument-workshop/workshop-drop';
import { changeWorkshopSettings } from '../src/experimental/argument-workshop/workshop-layout-preference';
import { FrontmatterStorage } from '../src/storage/frontmatter-storage';
import { parseNoteProperties, preferredView } from '../src/integration/note-view-preference';
import { mockVault } from './multiline-fixtures';

const base = blankWorkshop() + [
  '- [root]: These', '  role: thesis',
  '\t- [a]: **Erste** Aussage', '\t  +> [root]',
  '\t\t- [s]: Beleg', '\t\t  kind: source', '\t\t  source-type: statistic', '\t\t  evidence: [a]',
  '- [b]: Zweites Ziel',
].join('\n') + '\n';
const join = (input: string) => insertQuickCard(input, quickCards.premise, 'Zusammen',
  { entity: 'new', placement: 'new', link: 'unused' }, 'a');

describe('workshop selection and assignment', () => {
  it('only changes the selected connection and preserves explicit IDs', () => {
    const source = base.replace('+> [root]', '+> [root] ^one\n\t  +> [b] ^two');
    const changed = changeStance(source, 'a', 'attack', 'two');
    expect(changed).toBe(source.replace('+> [b]', '-> [b]'));
    expect(() => changeStance(changed, 'a', 'support', 'missing')).toThrow();
    expect(() => changeStance(source, 's', 'attack', 'r-s-evidence-a')).toThrow();
  });

  it('can make an ordinary branch explicit without modifying its target', () => {
    const source = base.replace('\t  +> [root]\n', '');
    expect(changeStance(source, 'a', 'support', undefined, 'root')).toBe(base);
  });

  it('keeps the fixed thesis out of drag actions and distinguishes all source types', () => {
    const snapshot = workshopSnapshot(base);
    expect(planWorkshopDrop(snapshot, { type: 'palette', item: quickCards.thesis }, 'b', 'center').plan).toBeUndefined();
    expect(planWorkshopDrop(snapshot, { type: 'card', placement: 'root' }, 'b', 'after').plan).toBeUndefined();
    expect(new Set(sources.map(item => item.sourceType)).size).toBe(17);
    for (const item of sources) {
      expect(item.link).toBe('evidence');
      expect(planWorkshopDrop(snapshot, { type: 'palette', item }, 's', 'center').plan).toBeUndefined();
      expect(planWorkshopDrop(snapshot, { type: 'palette', item }, 'a', 'center').plan?.type).toBe('create');
    }
  });

  for (const stance of ['support', 'attack', 'reply'] as const) {
    it('keeps ' + stance + ' and attached evidence when adding and moving a co-premise', () => {
      const source = join(changeStance(base, 'a', stance, 'r-a-support-root'));
      const snapshot = workshopSnapshot(source);
      const layout = layoutWorkshop(snapshot);
      const group = layout.owners.get('a')!;
      expect(layout.groups.get(group)?.members).toEqual(['a', 'new']);
      expect(layout.edges.map(edge => edge.kind).sort()).toEqual(['conclusion', 'evidence']);
      expect(layout.cards.get('a')!.x).toBeLessThan(layout.cards.get('new')!.x);
      expect(layout.cards.get(group)?.card.definition?.stance).toBe(stance);
      const role = { support: 'Grund', attack: 'Einwand', reply: 'Erwiderung' }[stance];
      expect(outlineRows(snapshot).find(row => row.card.placement === group)).toMatchObject({ role, title: '2 Prämissen' });
      if (stance !== 'support') expect(() => assertedCore(snapshot.document)).toThrow(/Einwände/);
      const drag = { type: 'card' as const, placement: group };
      expect(planWorkshopDrop(snapshot, drag, 'a', 'center').plan).toBeUndefined();
      const plan = planWorkshopDrop(snapshot, drag, 'b', 'center').plan;
      if (plan?.type !== 'conclusion') throw new Error('Missing group move');
      const moved = workshopSnapshot(applyWorkshopDrop(source, snapshot, plan, () => 'unused'));
      expect(moved.document.definitions.get('b')!.node.children[0].text).toContain('[' + group + ']');
      expect(moved.graph.edges.find(edge => edge.kind === 'conclusion')?.target).toBe('b');
      expect(moved.graph.edges.find(edge => edge.kind === 'evidence')?.target).toBe('a');
      expect(moved.graph.diagnostics).toEqual([]);
    });
  }

  it('keeps named reasons together and renders shared premises separately', () => {
    const source = join(base);
    const step = layoutWorkshop(workshopSnapshot(source)).owners.get('a')!;
    const named = source.replace('[' + step + ']:', '[' + step + ']: Erläuterung');
    const namedLayout = layoutWorkshop(workshopSnapshot(named));
    expect(namedLayout.groups.get(step)?.members).toEqual(['a', 'new']);
    expect(namedLayout.groups.get(step)!.header).toBeGreaterThan(40);
    expect(layoutWorkshop(workshopSnapshot(named), step).groups.get(step)?.members).toEqual(['a', 'new']);
    const shared = source + '- [other]:\n  kind: inference\n  inference: [a] => [b]\n';
    expect(layoutWorkshop(workshopSnapshot(shared)).groups.size).toBe(0);
  });
});

describe('shared EOME preferences', () => {
  for (const rankDir of ['LR', 'RL', 'TB', 'BT'] as const) {
    it('routes orthogonal arrows into the facing side in ' + rankDir, () => {
      const source = changeWorkshopSettings(join(base), { rankDir, nodeWidth: 235, edgeStyle: 'orthogonal' });
      const layout = layoutWorkshop(workshopSnapshot(source));
      const first = layout.cards.get('a')!;
      const other = layout.cards.get('new')!;
      expect(first.width).toBe(235);
      expect(layout.horizontal ? first.y < other.y : first.x < other.x).toBe(true);
      for (const edge of layout.edges) {
        const to = layout.cards.get(layout.byEntity.get(edge.target)!)!;
        const tip = edge.points[edge.points.length - 1];
        if (layout.horizontal) expect(tip.x).toBe(to.x + (rankDir === 'LR' ? to.width : 0));
        else expect(tip.y).toBe(to.y + (rankDir === 'TB' ? to.height : 0));
      }
    });
  }

  it('updates only frontmatter on ordinary Markdown, resets layout separately and undoes exactly', async () => {
    const source = '---\r\nlang: en\r\n---\r\n- Ordinary text\r\n  - [[Link]]\r\n';
    const vault = mockVault(source);
    const controller = new WorkshopController(vault.app, vault.file);
    controller.load(source);
    await controller.updateSettings({ rankDir: 'RL', nodeWidth: 240, keyboardNavigation: 'spatial' });
    const first = vault.getText();
    expect(first).toContain('---\r\n- Ordinary text\r\n  - [[Link]]\r\n');
    expect(preferredView(parseNoteProperties(first))).toBe('markdown');
    expect(FrontmatterStorage.readSettings(first)).toMatchObject({ rankDir: 'RL', nodeWidth: 240 });
    await controller.updateSettings('reset');
    expect(FrontmatterStorage.readSettings(vault.getText())).toEqual({ nodeWidth: 240, keyboardNavigation: 'spatial' });
    await controller.restore(false);
    expect(vault.getText()).toBe(first);
    await controller.restore(false);
    expect(vault.getText()).toBe(source);
  });

  it('preserves existing Markdown tasks but never adds a review checkbox to new workshop cards', async () => {
    const source = changeWorkshopSettings(base.replace('- [root]:', '- [x] [root]:'), { inheritParentListTypeForChildren: true });
    const vault = mockVault(source);
    const controller = new WorkshopController(vault.app, vault.file);
    controller.load(source);
    const edit = await beginCard(controller, { item: quickCards.reason, at: 'root' });
    expect(edit.display.document.definitions.get('root')?.node.checkbox).toBe('checked');
    expect(edit.display.document.definitions.get(edit.entity)?.node.checkbox).toBe('none');
    await finishCard(controller, edit, '', false);
    expect(vault.getText()).toBe(source);
  });
});

it('merges a draft with an existing reason only on an explicit co-premise gesture', () => {
  const snapshot = workshopSnapshot(base + '- [draft]: Idea\n  draft: true\n  position: 100, 50\n');
  const drag = { type: 'card' as const, placement: 'draft' };
  expect(planWorkshopDrop(snapshot, drag, 'a', 'center').plan?.type).toBe('relation');
  const plan = planWorkshopDrop(snapshot, drag, 'a', 'center', undefined, true).plan;
  if (plan?.type !== 'joint') throw new Error('Expected a co-premise');
  const joined = workshopSnapshot(applyWorkshopDrop(snapshot.source, snapshot, plan, () => 'unused'));
  expect(layoutWorkshop(joined).owners.get('draft')).toBe(layoutWorkshop(joined).owners.get('a'));
  expect(joined.document.definitions.get('draft')?.properties.position).toBeUndefined();
  const reorder = planWorkshopDrop(joined, drag, 'a', 'before').plan;
  if (reorder?.type !== 'move') throw new Error('Expected a reorder');
  const reordered = workshopSnapshot(applyWorkshopDrop(joined.source, joined, reorder, () => 'unused'));
  expect(reordered.source).toContain('inference: [draft] + [a] => [root]');
  expect([...layoutWorkshop(reordered).groups.values()][0].members).toEqual(['draft', 'a']);
  expect(reordered.graph.diagnostics).toEqual([]);
});

it('preserves frontmatter comments and refuses to overwrite a nested structure', () => {
  const input = '---\nexcerpt-outline-mindmap: nodeWidth:180 # layout\n  # important\ntitle: Keep\n---\n- Text';
  expect(FrontmatterStorage.withSettings(input, { nodeWidth: 250 })).toBe(input.replace('180', '250'));
  const nested = input.replace('nodeWidth:180', '').replace('  # important', '  # important\n  custom: keep');
  expect(() => FrontmatterStorage.withSettings(nested, { nodeWidth: 250 })).toThrow(/verschachtelte/);
});
