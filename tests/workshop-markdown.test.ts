import './german-workshop';
import { describe, it, expect, vi } from 'vitest';
import { WorkshopController, workshopSnapshot } from '../src/experimental/argument-workshop/controller';
import { editEntity, reviewEntity } from '../src/experimental/argument-workshop/operations';
import { preferredView, parseNoteProperties } from '../src/integration/note-view-preference';
import { parseOutline } from '../src/utils/outline';
import { mockVault, richText } from './multiline-fixtures';

describe('opening ordinary Markdown as an argument workshop', () => {
  const ordinary = '---\r\ntitle: Tagung\r\neome-view: mindmap\r\ntags:\r\n  - Test\r\n---\r\n# Ideen\r\n* Gründe\r\n  * [x] Gründe\r\n';
  it('projects a classic outline without writing, inventing support, or losing checkbox state', async () => {
    const vault = mockVault(ordinary);
    const controller = new WorkshopController(vault.app, vault.file);
    await controller.refresh();
    const snapshot = controller.snapshot!;
    expect(vault.getText()).toBe(ordinary);
    expect(snapshot.source).toBe(ordinary);
    expect(snapshot.document.roots[0].children).toHaveLength(1);
    expect(snapshot.graph.edges).toEqual([]);
    expect(snapshot.graph.cards.map(card => [card.entity, card.reviewed])).toEqual([['gruende', false], ['gruende-2', true]]);
    expect(controller.canUndo()).toBe(false);
    expect(await controller.refresh()).toBe(false);
  });

  it('shows the full first edit, preserves existing view preferences and supports exact undo/redo', async () => {
    const vault = mockVault(ordinary);
    const confirm = vi.fn(async () => true);
    const controller = new WorkshopController(vault.app, vault.file, confirm);
    await controller.refresh();
    await controller.mutate(text => editEntity(text, 'gruende', 'Ein Grund.'));
    const saved = vault.getText();
    expect(confirm).toHaveBeenCalledWith(ordinary, saved);
    expect(saved).toContain('title: Tagung\r\neome-view: mindmap\r\ntags:\r\n  - Test');
    expect(saved).toContain('# Ideen\r\n- [gruende]: Ein Grund.\r\n\t- [x] [gruende-2]: Gründe');
    expect(parseOutline(saved)[0].children).toHaveLength(1);
    expect(preferredView(parseNoteProperties(saved))).toBe('mindmap-view');
    await controller.restore(false);
    expect(vault.getText()).toBe(ordinary);
    await controller.restore(true);
    expect(vault.getText()).toBe(saved);
    await controller.mutate(text => reviewEntity(text, 'gruende', true));
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('does not save on cancel or overwrite a concurrent edit during the preview', async () => {
    const vault = mockVault('- Test');
    const confirm = vi.fn(async () => false);
    const controller = new WorkshopController(vault.app, vault.file, confirm);
    await controller.refresh();
    const change = (text: string) => reviewEntity(text, 'test', true);
    await expect(controller.mutate(change)).rejects.toThrow(/unverändert/);
    expect(vault.getText()).toBe('- Test');
    confirm.mockImplementation(async () => { vault.external('Anderer Text'); return true; });
    await expect(controller.mutate(change)).rejects.toThrow(/extern geändert/);
    expect(vault.getText()).toBe('Anderer Text');
    expect(controller.canUndo()).toBe(false);
  });

  it('keeps prose, nested lists, tables, links and fences intact inside one card', () => {
    const snapshot = workshopSnapshot(richText);
    expect(snapshot.graph.cards).toHaveLength(1);
    expect(snapshot.graph.cards[0].markdown).toBe(richText);
    expect(preferredView(parseNoteProperties(snapshot.document.source))).toBe('markdown');
    expect(workshopSnapshot('').graph.cards).toHaveLength(0);
  });

  it('recognises typed lists without a marker and ordinary lists with the workshop preference', () => {
    const typed = '- [a]: Ja\n- [b]: Nein\n  -> [a]\n';
    expect(workshopSnapshot(typed).graph.edges).toMatchObject([{ kind: 'attack', source: 'b', target: 'a' }]);
    for (const extra of ['', 'eome-outline-format: 2\n']) {
      const header = '---\neome-view: workshop\n' + extra + '---\n';
      expect(workshopSnapshot(header + '- Text').graph.cards[0].markdown).toBe('Text');
      expect(workshopSnapshot(header + typed).document.source).toBe(header + typed);
      expect(preferredView(parseNoteProperties(header))).toBe('eome-argument-workshop');
    }
    expect(() => workshopSnapshot('---\neome-outline-format: 5\n---\n- Test')).toThrow(/Nicht unterstütztes/);
    expect(() => workshopSnapshot(typed.replace('-> [a]', '-> Fehler'))).toThrow(/Zeile/);
  });
});

it('keeps hand-written cards alongside untyped entries and protects missing references', () => {
  const snapshot = workshopSnapshot('---\neome-outline-format: 2\n---\n- [a]: Ja\n  +> [b]\n- B\n  Weiter\n- A\n');
  expect(snapshot.graph.cards.map(card => card.entity)).toEqual(['a', 'b-2', 'a-2']);
  expect(snapshot.graph.cards[1].markdown).toBe('B\nWeiter');
  expect(snapshot.graph.diagnostics).toHaveLength(1);
  expect(snapshot.graph.edges).toEqual([]);
});
