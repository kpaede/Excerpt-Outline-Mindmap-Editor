import './german-workshop';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { workshopSnapshot } from '../src/experimental/argument-workshop/controller';
import { appendCard } from '../src/experimental/argument-workshop/operations';
import { applyWorkshopDrop, planWorkshopDrop, type WorkshopDrop } from '../src/experimental/argument-workshop/workshop-drop';
import { sources } from '../src/experimental/argument-workshop/quick-add';
import { layoutWorkshop } from '../src/experimental/argument-workshop/map-layout';
import { changeWorkshopSettings } from '../src/experimental/argument-workshop/workshop-layout-preference';

const source = readFileSync(new URL('../docs/argument-workshop/example.md', import.meta.url), 'utf8');
const snapshot = workshopSnapshot(source);
const item = (placement: string) => ({ type: 'card' as const, placement });

function commit(plan: WorkshopDrop | undefined, document = snapshot) {
  if (!plan || plan.type === 'create') throw new Error('Expected a valid move.');
  return workshopSnapshot(applyWorkshopDrop(document.document.source, document, plan, () => 'bezug-neu'));
}

describe('argument workshop drop zones', () => {
  it('plans a source from the palette only on a statement', () => {
    const palette = { type: 'palette' as const, item: sources[0] };
    expect(planWorkshopDrop(snapshot, palette, 'schluss-zugang', 'center').plan).toBeUndefined();
    expect(planWorkshopDrop(snapshot, palette, 'bedarf', 'center').plan).toMatchObject({ type: 'create', target: 'bedarf' });
  });

  it('moves an existing evidence relation only when the preview explicitly says it will', () => {
    const preview = planWorkshopDrop(snapshot, item('befragung'), 'zugangsregel', 'center');
    expect(preview.label).toContain('umhängen');
    const edited = commit(preview.plan);
    expect(edited.graph.edges.filter(edge => edge.kind === 'evidence')).toMatchObject([{ source: 'befragung', target: 'zugangsregel' }]);
    expect(edited.graph.edges.filter(edge => edge.kind === 'premise')).toEqual(snapshot.graph.edges.filter(edge => edge.kind === 'premise'));
    expect(edited.document.definitions.get('befragung')?.markdown).toBe(snapshot.document.definitions.get('befragung')?.markdown);
  });

  it('drops a free statement into a conclusion as a co-premise without a modifier key', () => {
    const preview = planWorkshopDrop(snapshot, item('pilotmonat'), 'schluss-zugang', 'center');
    expect(preview.plan?.type).toBe('premise');
    const edited = commit(preview.plan);
    expect(edited.graph.cards.find(card => card.placement === 'pilotmonat')?.draft).toBe(false);
    expect(edited.document.definitions.get('schluss-zugang')?.properties.definition?.premises).toEqual(['bedarf', 'zugangsregel', 'pilotmonat']);
    expect(planWorkshopDrop(edited, item('pilotmonat'), 'schluss-zugang', 'center').plan).toBeUndefined();
  });

  it('reorders siblings at the edge without changing the relation graph', () => {
    const preview = planWorkshopDrop(snapshot, item('zugangsregel'), 'bedarf', 'before');
    const edited = commit(preview.plan);
    expect(edited.document.definitions.get('schluss-zugang')?.node.children[0].text).toContain('[zugangsregel]');
    expect(edited.graph.edges).toEqual(snapshot.graph.edges);
    expect(planWorkshopDrop(snapshot, item('zugang'), 'bedarf', 'before').plan).toBeUndefined();
  });

  it('parks an unconnected leaf at the chosen coordinates and rejects unassigning a linked premise', () => {
    const document = workshopSnapshot(appendCard(source, 'Neue Idee.', { placement: 'idee', entity: 'idee', definition: { kind: 'statement', label: '' } }));
    const location = { x: 104.5, y: -20 };
    const edited = commit(planWorkshopDrop(document, item('idee'), undefined, 'center', location).plan, document);
    expect(edited.document.definitions.get('idee')?.properties).toMatchObject({ draft: true, position: location });
    expect(planWorkshopDrop(snapshot, item('bedarf'), undefined, 'center', location).plan).toBeUndefined();
  });

  it('keeps the direction in Markdown and uses it to position the same graph', () => {
    const vertical = layoutWorkshop(snapshot);
    const horizontalSource = changeWorkshopSettings(source, { rankDir: 'LR' });
    const horizontalSnapshot = workshopSnapshot(horizontalSource);
    const horizontal = layoutWorkshop(horizontalSnapshot);
    expect(vertical.cards.get('sonntag')!.y).toBeLessThan(vertical.cards.get('bedarf')!.y);
    expect(horizontal.cards.get('sonntag')!.x).toBeLessThan(horizontal.cards.get('bedarf')!.x);
    expect(horizontalSnapshot.graph.edges).toEqual(snapshot.graph.edges);
    expect(horizontalSource).toContain('excerpt-outline-mindmap: rankDir:LR');
  });
});

it('turns a draft into a reason and reattaches the existing support on the next drop', () => {
  const first = planWorkshopDrop(snapshot, item('pilotmonat'), 'sonntag', 'center');
  expect(first.label).toContain('Grund');
  const assigned = commit(first.plan);
  expect(assigned.graph.cards.find(card => card.entity === 'pilotmonat')?.draft).toBe(false);
  const next = planWorkshopDrop(assigned, item('pilotmonat'), 'bedarf', 'center');
  expect(next.label).toContain('umhängen');
  const changed = commit(next.plan, assigned);
  expect(changed.graph.edges.filter(edge => edge.source === 'pilotmonat')).toMatchObject([{ kind: 'support', target: 'bedarf' }]);
  expect(planWorkshopDrop(changed, item('pilotmonat'), 'bedarf', 'center').plan).toBeUndefined();
});

it('lays out ordinary children below their parent with a guide but no logical relation', () => {
  const plain = workshopSnapshot('- Thema\n  - Idee');
  const layout = layoutWorkshop(plain);
  expect(layout.cards.get('thema')!.y).toBeLessThan(layout.cards.get('idee')!.y);
  expect(layout.guides).toHaveLength(1);
  expect(layout.edges).toEqual([]);
  expect(plain.graph.edges).toEqual([]);
});

it('ignores task status for sizing and does not draw a competing hierarchy line after a drop', () => {
  const snapshot = workshopSnapshot('- [x] [these]: Bibliothek auch sonntags öffnen\n\t- [a]: Gegenargument\n\t- [b]: Antwort\n\t  -> [a]\n');
  const layout = layoutWorkshop(snapshot);
  expect(layout.cards.get('these')!.height).toBe(layout.cards.get('a')!.height);
  expect(layout.guides).toHaveLength(1);
  expect(layout.edges).toMatchObject([{ source: 'b', target: 'a', kind: 'attack' }]);
});

it('orders old drafts by the outline regardless of their stored coordinates', () => {
  const base = workshopSnapshot('---\neome-view: workshop\n---\n- [these]: Text\n');
  const layout = layoutWorkshop(base);
  const first = layout.cards.get('these')!;
  for (const x of [-176, 184]) {
    const updated = workshopSnapshot(appendCard(base.source, '', {
      placement: 'neue-idee', entity: 'neue-idee', draft: true, position: { x, y: 440 },
      definition: { kind: 'statement', label: '' },
    }));
    const next = layoutWorkshop(updated);
    expect(next.cards.get('these')!.x).toBe(first.x);
    expect(next.cards.get('neue-idee')!.x).toBe(first.x);
    expect(next.cards.get('neue-idee')!.y).toBeGreaterThan(first.y+first.height);
  }
});

it('moves the nested Markdown branch with a retargeted reason and rejects its descendants', () => {
  const snapshot = workshopSnapshot('---\neome-view: workshop\n---\n- [a]: A\n\t- [b]: B\n\t  +> [a]\n\t\t- [c]: C\n\t\t  -> [b]\n- [d]: D\n');
  expect(planWorkshopDrop(snapshot, item('b'), 'c', 'center').plan).toBeUndefined();
  const drop = planWorkshopDrop(snapshot, item('b'), 'd', 'center');
  expect(drop.label).toContain('mit Unterkarten');
  const moved = commit(drop.plan, snapshot);
  expect(moved.source).toContain('- [a]: A\n- [d]: D\n\t- [b]: B\n\t  +> [d]\n\t\t- [c]: C\n\t\t  -> [b]');
});

it('preserves independent grouping and nests an assigned draft under its new target', () => {
  const regrouped = commit(planWorkshopDrop(snapshot, item('befragung'), 'zugangsregel', 'center').plan);
  expect(regrouped.document.definitions.get('zugang')!.node.children).toContain(regrouped.document.definitions.get('befragung')!.node);
  for (const id of ['sonntag', 'schluss-zugang']) {
    const changed = commit(planWorkshopDrop(snapshot, item('pilotmonat'), id, 'center').plan);
    expect(changed.document.definitions.get(id)!.node.children).toContain(changed.document.definitions.get('pilotmonat')!.node);
  }
});

it('prevents a draft overlapping another card without changing its saved coordinates', () => {
  const snapshot = workshopSnapshot('---\neome-view: workshop\n---\n- [a]: Text\n- [b]: Idee\n  Entwurf: ja\n  Position: 22, 36\n- [c]: Noch eine\n  Entwurf: ja\n  Position: 22, 36\n');
  const layout = layoutWorkshop(snapshot);
  const [a, b, c] = [...layout.cards.values()];
  expect(b.y).toBeGreaterThan(a.y + a.height);
  expect(c.y).toBeGreaterThan(b.y + b.height);
  expect(c.card.position).toEqual({ x: 22, y: 36 });
});
