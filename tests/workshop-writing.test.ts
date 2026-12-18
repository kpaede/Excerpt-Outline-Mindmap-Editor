
import { describe, expect, it } from 'vitest';
import { blankWorkshop, standardOutline } from '../src/experimental/argument-workshop/codec';
import { workshopSnapshot, WorkshopController } from '../src/experimental/argument-workshop/controller';
import { essayMarkdown, essayPlan, writeParagraph } from '../src/experimental/argument-workshop/essay-plan';
import { ignoreHint, workshopChecks } from '../src/experimental/argument-workshop/checks';
import { layoutWorkshop } from '../src/experimental/argument-workshop/map-layout';
import { outlineRows } from '../src/experimental/argument-workshop/outline-rows';
import { changePlacement, removeLeaf, reviseDefinition } from '../src/experimental/argument-workshop/operations';
import { insertQuickCard, quickCards } from '../src/experimental/argument-workshop/quick-add';
import { mockVault } from './multiline-fixtures';

const base = blankWorkshop() + '- [claim]: Die Bibliothek sollte sonntags öffnen.\n  role: thesis\n';
const reason = base + '- [a]: Berufstätige haben Zeit.\n  +> [claim]\n';
const map = reason + [
  '- [b]: Kosten', '  strength: strong', '  -> [claim]',
  '- [r]: Ehrenamt', '  role: reply', '  -> [b]',
  '- [q]: Befragung', '  kind: source', '  evidence: [r]',
  '- [c]: Akzeptanz', '  strength: strong', '  +> [claim]',
  '- [d]: Sonstiges', '  strength: nil', '  +> [claim]',
  '- [e]: Auslastung', '  strength: weak', '  +> [claim]',
  '- [park]: Unfertig', '  draft: true',
  '- [memo]: Notiz', '  kind: note', '  annotation: [r]',
].join('\n') + '\n';
const plan = (source: string) => essayPlan(workshopSnapshot(source));
const write = (source: string, key: string, text: string) => writeParagraph(source, plan(source).fields.find(f => f.key === key)!, text);
const checks = (source: string) => workshopChecks(workshopSnapshot(source));
const rules = (source: string) => checks(source).hints.map(h => h.rule);

describe('essay plan', () => {
  it('orders whole branches by rating and stance and keeps sources with rebuttals', () => {
    expect(plan(map).fields.map(f => f.key)).toEqual(['claim:introduction', 'c:body', 'b:body', 'r:body', 'q:body',
      'a:body', 'e:body', 'd:body', 'claim:conclusion']);
    expect(plan(map).sections).toHaveLength(7);
  });
  it('writes separate claim fields and multiline evidence without adding map nodes or outline rows', () => {
    const source = write(write(write(map, 'claim:conclusion', 'Fazit'), 'q:body', 'Zitat\n\n**Beleg**'), 'claim:introduction', 'Anfang');
    const snapshot = workshopSnapshot(source);
    expect(essayMarkdown(snapshot)).toBe('Anfang\n\nZitat\n\n**Beleg**\n\nFazit');
    expect(standardOutline(snapshot.document)).toBe(source);
    expect(snapshot.graph.diagnostics).toEqual([]);
    expect([...layoutWorkshop(snapshot).cards.keys()]).toEqual([...layoutWorkshop(workshopSnapshot(map)).cards.keys()]);
    expect(outlineRows(snapshot)).toEqual(outlineRows(workshopSnapshot(map)));
    expect(write(write(base, 'claim:introduction', 'A'), 'claim:introduction', '')).toBe(base);
  });
  it('keeps text outside the export while parked or unassigned and recovers after reassignment', () => {
    const source = write(reason, 'a:body', 'Text');
    const parked = changePlacement(source, 'a', { draft: true });
    expect(plan(parked).unplaced[0].markdown).toBe('Text');
    expect(essayMarkdown(workshopSnapshot(parked))).toBe('');
    expect(essayMarkdown(workshopSnapshot(changePlacement(parked, 'a', { draft: false })))).toBe('Text');
    expect(plan(removeLeaf(source, 'a')).unplaced[0].markdown).toBe('Text');
    expect(plan(write(base, 'claim:introduction', 'Alt').replace('  role: thesis\n', '  role: thesis\n\t- [cat]: Titel\n\t  kind: category\n')).sections[0].fields[0].paragraph?.markdown).toBe('Alt');
  });
  it('keeps undo boundaries per field and refuses a stale draft', async () => {
    const vault = mockVault(base);
    const controller = new WorkshopController(vault.app, vault.file);
    controller.load(base);
    await controller.mutate(s => write(s, 'claim:introduction', 'A'));
    const field = plan(vault.getText()).fields[0];
    await controller.mutate(s => write(s, 'claim:introduction', 'B'));
    expect(() => writeParagraph(vault.getText(), field, 'C')).toThrow();
    await controller.restore(false);
    expect(essayMarkdown(controller.snapshot!)).toBe('A');
    await controller.restore(false);
    expect(vault.getText()).toBe(base);
  });
});

describe('nonblocking checks', () => {
  it('checks unsupported members of a shared premise group', () => {
    const joint = insertQuickCard(reason, quickCards.premise, 'Sonntags öffnet die Bibliothek.', { entity: 'second', placement: 'second', link: 'unused' }, 'a');
    expect(checks(joint).hints.filter(h => h.rule === 'unsupported')).toHaveLength(2);
  });
  it('moves a branch rating to the shared inference and leaves acceptance on its premise', () => {
    const rated = reviseDefinition(reason, 'a', { assessment: { strength: 'strong', acceptance: 'accept' } });
    const joint = insertQuickCard(rated, quickCards.premise, 'Weitere Prämisse', { entity: 'second', placement: 'second', link: 'unused' }, 'a');
    const result = plan(joint);
    expect(result.sections[1].rank).toBe(0);
    expect(result.sections[1].fields.map(f => f.key)).toEqual(['a:body', 'second:body']);
    expect(result.sections[1].fields[0].row.card.definition?.assessment).toEqual({ acceptance: 'accept' });
  });
  it('handles quoted text, questions, objections and parked notes', () => {
    const s = reason + '- [b]: „Zeit und Geld“?\n  -> [a]\n- [n]: Warum und wieso?\n  kind: note\n  draft: true\n- [p]: Was oder wer?\n  draft: true\n';
    expect(rules(s)).not.toContain('multiple');
    expect(rules(s).filter(rule => rule === 'question')).toHaveLength(1);
    expect(rules(s).filter(rule => rule === 'parked')).toHaveLength(1);
    expect(rules(s)).not.toContain('unsupported');
    expect(rules(base.replace('eome-view:', 'lang: en-GB\neome-view:').replace('Bibliothek', 'Books and journals'))).toContain('multiple');
  });
  it('only prompts for missing ratings after a first rating and identifies contradictions', () => {
    expect(rules(reason)).not.toContain('unrated');
    const s = reviseDefinition(reason, 'a', { assessment: { strength: 'strong', acceptance: 'reject' } }) +
      '- [q]: Zahlen\n  kind: source\n  evidence: [a]\n  reliability: solid\n';
    expect(rules(s)).toEqual(expect.arrayContaining(['source-rating', 'strength-rejected', 'unrated']));
    expect(rules(s)).not.toContain('unsupported');
    expect(rules(s.replace('strong', 'nil').replace('reject', 'accept'))).toContain('strength-accepted');
  });
  it('persists ignored hints in Markdown and restores their count without changing content', () => {
    const question = reason.replace('Zeit.', 'Zeit?');
    const hint = checks(question).hints[0];
    const changed = ignoreHint(question, hint, true);
    expect(checks(changed).count).toBe(checks(question).count - 1);
    expect(checks(changed).hints[0].ignored).toBe(true);
    expect(ignoreHint(changed, hint, false)).toBe(question);
  });
});

it('counts distinct open cards across checks, text comments and colour-only markers',()=>{
  const text=blankWorkshop() + [
    '- [a]: Offen?', '  comment problem ^first: Prüfen', '  comment positive ^other:',
    '- [b]: Text', '  comment needs-work ^mark:',
    '- [c]: Fertig', '  comment done ^closed: Erledigt',
    '- [d]: Frage?',
  ].join('\n')+'\n';
  expect(checks(text).openCards).toBe(3);
  const hint=checks(text).hints.find(item=>item.entity==='d')!;
  expect(checks(ignoreHint(text,hint,true)).openCards).toBe(2);
  expect(checks(text.replace('needs-work ^mark','needs-work done ^mark')).openCards).toBe(2);
});
