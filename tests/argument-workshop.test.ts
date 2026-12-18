import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { parseOutline, flattenOutline, isOutlineCompatible } from '../src/utils/outline';
import { serializeOutline } from '../src/domain/outline-format';
import { CommandHistory, type MindmapCommand } from '../src/history/command-history';
import { commitDocument } from '../src/storage/document-writer';
import { WORKSHOP_MARKER, blankWorkshop, finishWorkshop, readWorkshop } from '../src/experimental/argument-workshop/codec';
import { appendCard, copyStatement, editEntity, moveCard, removeLeaf, reuseEntity, reviewEntity, reviseDefinition } from '../src/experimental/argument-workshop/operations';
import { assertedCore, exportReadableMarkdown, projectWorkshop } from '../src/experimental/argument-workshop/projection';
import { exportArgdownSample } from '../src/experimental/argument-workshop/argdown';
import { WorkshopController } from '../src/experimental/argument-workshop/controller';
import { layoutWorkshop } from '../src/experimental/argument-workshop/map-layout';
import { insertQuickCard, quickCards } from '../src/experimental/argument-workshop/quick-add';
import { mockVault, richText } from './multiline-fixtures';

const example = readFileSync(new URL('../docs/argument-workshop/example.md', import.meta.url), 'utf8');
function normalized(source: string) {
  const core = assertedCore(readWorkshop(source));
  return Object.fromEntries(Object.entries(core).map(([key, values]) => [key, [...values].sort((a, b) => a.id.localeCompare(b.id))]));
}
function command(beforeState: string, afterState: string, type: MindmapCommand['type'] = 'edit-node'): MindmapCommand {
  return { type, beforeState, afterState, timestamp: Date.now(), nodeInfo: { line: 0, text: 'Probe', indent: '', marker: '-' } };
}

describe('human-readable EOME argument outline', () => {
  it('edits a hand-written workshop with only eome-view in the frontmatter', () => {
    const source = '---\neome-view: workshop\ntitle: Meinung\n---\n- [meinung]: Meine These.\n';
    const edited = editEntity(source, 'meinung', 'Neue These.');
    expect(edited).toBe(source.replace('Meine These.', 'Neue These.'));
    expect(readWorkshop(edited).cards[0].markdown).toBe('Neue These.');
  });
  it('uses the same routed relations in the view and export after a durable move', async () => {
    const vault = mockVault(example);
    const controller = new WorkshopController(vault.app, vault.file);
    expect(await controller.refresh()).toBe(true);
    const initial = controller.snapshot!;
    expect(await controller.mutate(source => moveCard(source, 'schluss-zugang', 'arbeitsmaterial', true), initial)).toBe(true);
    await expect(controller.mutate(source => reviewEntity(source, 'schluss-zugang', true), initial)).rejects.toThrow(/externally/);
    const next = controller.snapshot!;
    const layout = layoutWorkshop(next);
    expect(layout.cards.size).toBe(10);
    expect(next.threads.get('schluss-zugang')?.[0].text).toContain('Übertragbarkeit');
    expect(layout.cards.has('uebertragbarkeit')).toBe(false);
    expect(layout.edges.map(edge => edge.id)).toEqual(next.graph.edges.filter(edge => edge.kind !== 'essay-for').map(edge => edge.id));
    expect(layout.edges.every(edge => edge.points.length > 1 && edge.points.every(point => Number.isFinite(point.x) && Number.isFinite(point.y)))).toBe(true);
    expect(layout.edges.some(edge => edge.kind === 'reconstruction' && edge.target === 'zugang')).toBe(true);
    expect(await controller.restore(false)).toBe(true);
    expect(vault.getText()).toBe(example);
  });
  it('uses the real multiline parser and preserves rich Markdown, roots and children', () => {
    const doc = readWorkshop(example);
    expect(doc.cards).toHaveLength(12);
    expect(doc.roots).toHaveLength(4);
    expect(doc.definitions.get('befragung')!.markdown).toContain('| Berufstätige | Sonntag |');
    expect(doc.definitions.get('befragung')!.markdown).toContain('[[Befragung#Tabelle 2]]');
    expect(doc.definitions.get('uebertragbarkeit')!.node.children).toHaveLength(0);
    expect(finishWorkshop(doc.workingSource, doc)).toBe(example);
    const serialized = '---\neome-outline-format: 2\n---\n' + serializeOutline(doc.roots);
    expect(flattenOutline(parseOutline(serialized)).map(node => node.text)).toEqual(doc.cards.map(card => card.node.text));
  });
  it('demonstrates why attaching JS properties alone cannot persist them', () => {
    const source = '---\neome-outline-format: 2\n---\n- Text';
    const node = parseOutline(source)[0];
    Object.assign(node, { argumentKind: 'statement', durableIdentity: 's-1' });
    const reopened = parseOutline('---\neome-outline-format: 2\n---\n' + serializeOutline([node]))[0];
    expect(reopened).not.toHaveProperty('argumentKind');
    expect(reopened.id).not.toBe(node.id);
  });
  it('accepts standard EOME v2 directly and preserves an explicitly selected workshop format', () => {
    expect(isOutlineCompatible(example)).toBe(true);
    const marked = example.replace('eome-outline-format: 2', WORKSHOP_MARKER);
    expect(() => parseOutline(marked)).toThrow(/Unsupported/);
    expect(normalized(example)).toEqual(normalized(marked));
    expect(editEntity(example, 'bedarf', 'Text')).toContain('eome-outline-format: 2');
    expect(editEntity(marked, 'bedarf', 'Text')).toContain(WORKSHOP_MARKER);
    expect(() => readWorkshop(marked.replace(WORKSHOP_MARKER, 'eome-outline-format: argument-outline-2'))).toThrow();
    expect(() => readWorkshop(example.replace('\n', '\r\n'))).toThrow(/Mixed line endings/);
  });
  it('keeps element identities after a new parse despite different EOME session IDs', () => {
    const first = readWorkshop(example);
    const second = readWorkshop(example);
    expect(first.cards[0].node.id).not.toBe(second.cards[0].node.id);
    expect(second.cards.map(card => card.properties)).toEqual(first.cards.map(card => card.properties));
  });
  it('keeps an Obsidian YAML format property with quotes and a comment after editing', () => {
    const header = '"eome-outline-format": "argument-outline-1" # Argumentations-Outline';
    const quoted = example.replace('eome-outline-format: 2', header);
    const edited = editEntity(quoted, 'bedarf', 'Neuer Bedarf.');
    expect(edited).toContain(header);
    expect(readWorkshop(edited).definitions.get('bedarf')!.markdown).toBe('Neuer Bedarf.');
    expect(() => readWorkshop(quoted.replace(header, header + '\n' + WORKSHOP_MARKER))).toThrow(/duplicate/);
  });
  it('moves an actual EOME subtree without changing the asserted graph or Markdown', () => {
    const moved = moveCard(example, 'schluss-zugang', 'arbeitsmaterial', true);
    const doc = readWorkshop(moved);
    expect(normalized(moved)).toEqual(normalized(example));
    expect(doc.definitions.get('arbeitsmaterial')!.node.children[0].children).toHaveLength(2);
    expect(doc.definitions.get('schluss-zugang')!.properties.definition!.premises).toEqual(['bedarf', 'zugangsregel']);
    expect(doc.definitions.get('essay-zugang')!.markdown).toBe(readWorkshop(example).definitions.get('essay-zugang')!.markdown);
  });
  it('represents co-premises with one inference hub and excludes attached work material', () => {
    const graph = projectWorkshop(example);
    expect(graph.edges.filter(edge => edge.kind === 'premise').map(edge => [edge.source, edge.target])).toEqual([
      ['bedarf', 'schluss-zugang'], ['zugangsregel', 'schluss-zugang'],
    ]);
    expect(graph.edges.filter(edge => edge.kind === 'conclusion').map(edge => edge.target)).toEqual(['sonntag']);
    expect(graph.edges.filter(edge => edge.layer === 'inferential').some(edge => ['befragung', 'uebertragbarkeit', 'regel-pruefen', 'arbeitsmaterial'].includes(edge.source))).toBe(false);
    expect(graph.edges.find(edge => edge.kind === 'evidence')?.target).toBe('bedarf');
    expect(graph.diagnostics).toEqual([]);
  });
  it('distinguishes independent reasons from co-premises', () => {
    let source = reviseDefinition(example, 'schluss-zugang', { premises: ['bedarf'] });
    source = appendCard(source, 'Ein eigenständiger Schluss.', { placement: 'p-independent', entity: 'i-independent',
      definition: { kind: 'inference', label: 'Unabhängig', premises: ['zugangsregel'], conclusion: 'sonntag' } });
    const edges = projectWorkshop(source).edges;
    expect(edges.filter(edge => edge.kind === 'conclusion')).toHaveLength(2);
    expect(edges.filter(edge => edge.kind === 'premise').map(edge => edge.target)).toEqual(['schluss-zugang', 'i-independent']);
  });
  it('keeps multi-step inferences explicit instead of deriving them from hierarchy', () => {
    let source = appendCard(example, 'Zwischenkonklusion.', { placement: 'p-mid', entity: 's-mid', definition: { kind: 'statement', label: 'Zwischenschritt' } });
    source = reviseDefinition(source, 'schluss-zugang', { conclusion: 's-mid' });
    source = appendCard(source, 'Zweiter Schritt.', { placement: 'p-second', entity: 'i-second',
      definition: { kind: 'inference', label: 'Schritt zwei', premises: ['s-mid', 'zugangsregel'], conclusion: 'sonntag' } });
    source = reviseDefinition(source, 'zugang', { inferences: ['schluss-zugang', 'i-second'] });
    const edges = projectWorkshop(source).edges;
    expect(edges.some(edge => edge.source === 'schluss-zugang' && edge.target === 's-mid')).toBe(true);
    expect(edges.some(edge => edge.source === 's-mid' && edge.target === 'i-second')).toBe(true);
    expect(() => exportArgdownSample(source)).toThrow(/Multi-step/);
  });
  it('keeps a problematic inference fully reviewed without changing its assessment', () => {
    const checked = reviewEntity(example, 'schluss-zugang', true);
    const card = readWorkshop(checked).definitions.get('schluss-zugang')!;
    expect(card.node.checkbox).toBe('checked');
    expect(card.properties.definition!.assessment).toEqual({ strength: 'problematisch' });
    expect(normalized(checked)).toEqual(normalized(example));
    expect(readWorkshop(reviewEntity(checked, 'schluss-zugang', false)).definitions.get('schluss-zugang')!.node.checkbox).toBe('unchecked');
    expect(() => reviseDefinition(example, 'schluss-zugang', { assessment: { acceptance: 'ja' } })).toThrow(/facet/);
  });
  it('reuses one entity and edits all its occurrences through its definition', () => {
    const reused = reuseEntity(example, 'bedarf', 'bedarf-again');
    expect(readWorkshop(reused).definitions.size).toBe(readWorkshop(example).definitions.size);
    const changed = editEntity(reused, 'bedarf', richText);
    const occurrences = projectWorkshop(changed).cards.filter(card => card.entity === 'bedarf');
    expect(occurrences).toHaveLength(2);
    expect(occurrences.every(card => card.markdown === richText)).toBe(true);
    expect(readWorkshop(changed).definitions.get('bedarf')!.markdown).toBe(richText);
  });
  it('lets arguments share an inference without duplicating its statements or hub', () => {
    const shared = appendCard(example, 'Ein weiterer Argumentbezug.', { placement: 'p-shared', entity: 'a-shared',
      definition: { kind: 'argument', label: 'Weitere Verwendung', inferences: ['schluss-zugang'] } });
    const core = assertedCore(readWorkshop(shared));
    expect(core.arguments.filter(argument => argument.inferences.includes('schluss-zugang'))).toHaveLength(2);
    expect(core.inferences).toHaveLength(1);
    expect(projectWorkshop(shared).edges.filter(edge => edge.kind === 'premise')).toHaveLength(2);
    expect(() => exportArgdownSample(shared)).toThrow(/Shared or standalone/);
  });
  it('copies a statement into an independent draft with fresh identity', () => {
    const copied = copyStatement(example, 'bedarf', 'bedarf-copy', 'bedarf-copy');
    const changed = editEntity(copied, 'bedarf-copy', 'Andere Aussage.');
    const doc = readWorkshop(changed);
    expect(doc.definitions.get('bedarf')!.markdown).toBe(readWorkshop(example).definitions.get('bedarf')!.markdown);
    expect(doc.definitions.get('bedarf-copy')!.markdown).toBe('Andere Aussage.');
    expect(doc.definitions.get('bedarf-copy')!.properties.draft).toBe(true);
    expect(doc.definitions.get('schluss-zugang')!.properties.definition!.premises).not.toContain('bedarf-copy');
    expect(() => copyStatement(example, 'bedarf', 'bedarf', 'p-new')).toThrow(/fresh/);
    expect(() => copyStatement(example, 'zugang', 'a-copy', 'p-new')).toThrow(/Only statement/);
    const reviewedCopy = readWorkshop(copyStatement(reviewEntity(example, 'sonntag', true), 'sonntag', 's-copy', 'p-copy'));
    expect(reviewedCopy.definitions.get('s-copy')!.node.checkbox).toBe('none');
    expect(reviewedCopy.definitions.get('s-copy')!.properties.definition!.assessment).toEqual({ acceptance: 'offen' });
  });
  it('does not merge duplicate text, and rejects duplicate IDs introduced by raw copy', () => {
    const doc = readWorkshop(example);
    const card = doc.definitions.get('bedarf')!;
    const distinct = appendCard(example, card.markdown, { placement: 'p-equal-text', entity: 's-equal-text', definition: { kind: 'statement', label: 'Bedarf' } });
    expect(readWorkshop(distinct).definitions.has('s-equal-text')).toBe(true);
    expect(() => appendCard(example, card.markdown, card.properties)).toThrow(/Duplicate card placement/);
    expect(() => appendCard(example, card.markdown, { ...card.properties, placement: 'p-other' })).toThrow(/Duplicate card definition/);
    expect(() => readWorkshop(example.replace('+> [sonntag]', '+> [sonntag] ^sonntag'))).toThrow(/card ID/);
  });
  it('preserves unknown data through edit/move and refuses to guess its copy remapping', () => {
    const extended = example.replace('title: Bedarf', 'title: Bedarf\n\t\t\t  Erweiterung Status: vorgemerkt');
    const moved = moveCard(editEntity(extended, 'bedarf', richText), 'bedarf', 'arbeitsmaterial', true);
    expect(readWorkshop(moved).definitions.get('bedarf')!.properties.outlineExtensions).toEqual(['Erweiterung Status: vorgemerkt']);
    expect(() => copyStatement(moved, 'bedarf', 's-copy', 'p-copy')).toThrow(/remapping/);
    expect(() => readWorkshop(example.replace('[befragung]', 'Unbekannt [befragung]'))).toThrow(/Unknown card heading/);
    expect(() => readWorkshop(example.replace('+> [sonntag]', '== [sonntag]'))).toThrow(/Unsupported relation notation/);
  });
  it('retains essay text as an orphan when its argument is removed', () => {
    let source = example;
    const children = readWorkshop(source).definitions.get('zugang')!.node.children;
    const placements = children.map(child => readWorkshop(source).cards.find(card => card.node.line === child.line)!.properties.placement);
    for (const placement of placements) source = moveCard(source, placement, 'arbeitsmaterial', true);
    source = removeLeaf(source, 'zugang');
    expect(projectWorkshop(source).orphanTexts).toContain('essay-zugang');
    expect(readWorkshop(source).definitions.get('essay-zugang')!.markdown).toBe(readWorkshop(example).definitions.get('essay-zugang')!.markdown);
    expect(projectWorkshop(source).diagnostics.some(item => item.entity === 'essay-zugang')).toBe(true);
  });
  it('saves an unassigned draft and its separate coordinates across reopening', async () => {
    const vault = mockVault(example);
    const source = appendCard(example, 'Neue Idee\n\n![[Skizze.svg]]', { entity: 's-free', placement: 'p-free', draft: true,
      definition: { kind: 'statement', label: 'Neue Idee' }, position: { x: -40, y: 120 } });
    await commitDocument(vault.app, vault.file, example, source);
    const reopened = readWorkshop(await vault.app.vault.read(vault.file));
    expect(reopened.definitions.get('s-free')!.markdown).toContain('![[Skizze.svg]]');
    expect(reopened.definitions.get('s-free')!.properties.position).toEqual({ x: -40, y: 120 });
    expect(reopened.roots.at(-1)?.children).toEqual([]);
  });
  it.each(['\n', '\r\n'])('uses real guarded commits and history for move/edit/check/reuse/copy (%j)', async newline => {
    const initial = example.replace(/\n/g, newline);
    const vault = mockVault(initial);
    const history = new CommandHistory(vault.app);
    const states = [initial];
    const changes = [
      (s: string) => moveCard(s, 'schluss-zugang', 'arbeitsmaterial', true),
      (s: string) => editEntity(s, 'befragung', richText),
      (s: string) => reviewEntity(s, 'schluss-zugang', true),
      (s: string) => reuseEntity(s, 'bedarf', 'p-again'),
      (s: string) => copyStatement(s, 'bedarf', 's-copy', 'p-copy'),
    ];
    for (const change of changes) {
      const before = vault.getText();
      const after = change(before);
      await commitDocument(vault.app, vault.file, before, after);
      history.executeCommand(command(before, after));
      states.push(after);
    }
    for (let i = states.length - 2; i >= 0; i--) {
      expect(await history.undo(vault.file)).toBe(states[i]);
      expect(readWorkshop(vault.getText()).source).toBe(states[i]);
    }
    for (const state of states.slice(1)) expect(await history.redo(vault.file)).toBe(state);
    expect(readWorkshop(vault.getText()).definitions.get('befragung')!.markdown).toBe(richText);
  });
  it('rejects competing document snapshots instead of overwriting newer work', async () => {
    const vault = mockVault(example);
    const map = editEntity(example, 'bedarf', 'Kartenänderung.');
    const essay = editEntity(example, 'essay-zugang', 'Neuer Essayabsatz.');
    await commitDocument(vault.app, vault.file, example, essay);
    await expect(commitDocument(vault.app, vault.file, example, map)).rejects.toThrow(/externally/);
    expect(vault.getText()).toBe(essay);
    const history = new CommandHistory(vault.app);
    history.executeCommand(command(example, essay));
    vault.external(essay + '\nExterner Absatz.');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try { expect(await history.undo(vault.file)).toBeNull(); } finally { log.mockRestore(); }
    expect(history.canUndo()).toBe(true);
  });
  it('exports the same directed labels and review/assessment distinction in readable Markdown', () => {
    const checked = reviewEntity(example, 'schluss-zugang', true);
    const text = exportReadableMarkdown(checked);
    for (const edge of projectWorkshop(checked).edges) expect(text).toContain(`${edge.source} → ${edge.target}: ${edge.label}`);
    expect(text).toContain('problematisch');
    expect(text).toContain('Review: complete');
    expect(text).toContain('Source type: Statistic');
  });
  it('matches an explicitly bounded native Argdown fixture and reports omitted work data', () => {
    const sample = exportArgdownSample(example);
    const expected = readFileSync(new URL('../docs/argument-workshop/example.argdown', import.meta.url), 'utf8');
    expect(sample.text).toBe(expected);
    expect(sample.omissions).toHaveLength(4);
    expect(sample.text).not.toContain('befragung');
    expect(() => exportArgdownSample(editEntity(example, 'bedarf', richText))).toThrow(/plain inline subset/);
  });
  it('models RFC undercuts of arguments, and rejects inference-target interpretation', () => {
    const undercut = reviseDefinition(example, 'personal', { links: [{ id: 'r-undercut', kind: 'undercut', target: 'zugang' }] });
    expect(projectWorkshop(undercut).edges.find(edge => edge.kind === 'undercut')!.target).toBe('zugang');
    expect(() => exportArgdownSample(undercut)).toThrow(/meaning differs/);
    const wrong = reviseDefinition(example, 'personal', { links: [{ id: 'r-undercut', kind: 'undercut', target: 'schluss-zugang' }] });
    expect(() => projectWorkshop(wrong)).toThrow(/Invalid target kind/);
  });
  it('preserves prose that resembles outline properties and relations after the separator', () => {
    const prose = 'Text\nTitel: gehört zum Markdown\n+> [nur-text]\n<!-- normaler Kommentar -->\n\n- interne Liste';
    const source = appendCard(example, prose, {
      placement: 'bemerkung', entity: 'bemerkung', definition: { kind: 'comment', label: 'Bemerkung' },
    });
    const card = readWorkshop(source).definitions.get('bemerkung')!;
    expect(card.properties.definition!.label).toBe('Bemerkung');
    expect(card.properties.definition!.links).toBeUndefined();
    expect(card.markdown).toBe(prose);
  });
  it('writes direct human-readable syntax when adding a reason and a co-premise', () => {
    const reason = insertQuickCard(example, quickCards.reason, 'Zusätzliche Nachfrage.',
      { entity: 'nachfrage', placement: 'nachfrage', link: 'r-new' }, 'sonntag');
    expect(reason).toContain('- [nachfrage]: Zusätzliche Nachfrage.\n\t  +> [sonntag]');
    const added = insertQuickCard(reason, quickCards.premise, 'Sonntags fährt der Bus.',
      { entity: 'bus', placement: 'bus', link: 'r-bus' }, 'schluss-zugang');
    expect(added).toContain('inference: [bedarf] + [zugangsregel] + [bus] => [sonntag]');
    expect(added).not.toContain('<!--');
    expect(projectWorkshop(added).edges.find(edge => edge.source === 'bus')?.target).toBe('schluss-zugang');
    expect(readWorkshop(blankWorkshop()).cards).toEqual([]);
  });
});
