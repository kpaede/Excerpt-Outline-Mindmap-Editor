import './german-workshop';
import { lastMenu } from './obsidian-mock';
import { showCardType } from '../src/experimental/argument-workshop/landscape-menu';
import { adjacentCard, revealOffset } from '../src/experimental/argument-workshop/card-navigation';
import { describe, expect, it, vi } from 'vitest';
import { beginCard, childCard, finishCard } from '../src/experimental/argument-workshop/card-edit';
import { blankWorkshop, readWorkshop } from '../src/experimental/argument-workshop/codec';
import { WorkshopController } from '../src/experimental/argument-workshop/controller';
import { quickCards, sources } from '../src/experimental/argument-workshop/quick-add';
import { mockVault } from './multiline-fixtures';

const thesis = blankWorkshop() + '- [these]: Eine These.\n  Rolle: These\n';

function setup(source: string) {
  const vault = mockVault(source);
  const confirm = vi.fn(async () => true);
  const controller = new WorkshopController(vault.app, vault.file, confirm);
  controller.load(source);
  return { ...vault, controller, confirm };
}

describe('editing workshop cards on the map', () => {
  for (const original of ['', blankWorkshop(), '---\neome-view: workshop\n---\n']) {
    it('saves an empty thesis before typing and accepts multiline Markdown in ' + JSON.stringify(original), async () => {
      const { controller, getText, confirm } = setup(original);
      const edit = await beginCard(controller, { item: quickCards.thesis });
      expect(readWorkshop(getText()).cards[0].markdown).toBe('');
      expect(getText()).toContain('- [these]:\n  role: thesis');
      const text = 'These\n\n- [[Link]]\n- **Beispiel**';
      await finishCard(controller, edit, text, true);
      expect(readWorkshop(getText()).cards[0].markdown).toBe(text);
      expect(confirm).not.toHaveBeenCalled();
      await controller.restore(false);
      expect(readWorkshop(getText()).cards[0].markdown).toBe('');
      await controller.restore(false);
      expect(getText()).toBe(original);
    });
  }

  for (const item of [quickCards.reason, quickCards.objection, quickCards.essay, sources.find(source => source.sourceType === 'publication')!]) {
    it('cancels the entire new ' + item.label + ' including its link', async () => {
      const { controller, getText } = setup(thesis);
      const edit = await beginCard(controller, { item, at: 'these' });
      expect(edit.display.graph.edges).toMatchObject([{ kind: item.link, target: 'these' }]);
      expect(readWorkshop(getText()).definitions.get(edit.entity)?.markdown).toBe('');
      await finishCard(controller, edit, 'Verwerfen', false);
      expect(getText()).toBe(thesis);
    });
  }

  it('restores a previously parked target on Escape', async () => {
    const source = blankWorkshop() + '- [idee]: Text\n  Entwurf: ja\n  Position: 20, 90\n';
    const { controller, getText } = setup(source);
    const edit = await beginCard(controller, { item: quickCards.reason, at: 'idee' });
    expect(getText()).not.toContain('Position:');
    await finishCard(controller, edit, '', false);
    expect(getText()).toBe(source);
  });

  it('cancels a new co-premise without leaving an orphaned reference', async () => {
    const { controller, getText } = setup(thesis + '- [grund]: Text\n');
    const step = await beginCard(controller, { conclusion: 'these', premises: ['grund'] });
    await finishCard(controller, step, 'Schluss', true);
    const original = getText();
    expect(childCard(controller.snapshot!, step.entity)).toBe(quickCards.premise);
    const premise = await beginCard(controller, { item: quickCards.premise, at: step.entity });
    expect(getText()).toContain('[grund] + [praemisse] => [these]');
    await finishCard(controller, premise, '', false);
    expect(getText()).toBe(original);
  });

  it('defers conversion of an existing ordinary note until its first text is ready', async () => {
    const { controller, getText, confirm } = setup('- Meine These');
    const request = { item: quickCards.reason, at: 'meine-these' };
    const first = await beginCard(controller, request);
    expect(first.display.graph.cards).toHaveLength(2);
    expect(getText()).toBe('- Meine These');
    await finishCard(controller, first, 'Verwerfen', false);
    expect(confirm).not.toHaveBeenCalled();
    const second = await beginCard(controller, request);
    await finishCard(controller, second, 'Begründung', true);
    expect(confirm).toHaveBeenCalledWith('- Meine These', getText());
    expect(getText()).toContain('- [grund]: Begründung\n\t  +> [meine-these]');
    await controller.restore(false);
    expect(getText()).toBe('- Meine These');
  });

  it('does not capture an unresolved reference or overwrite a concurrent change', async () => {
    const { controller, getText, external } = setup(thesis + '  +> [grund]\n');
    const edit = await beginCard(controller, { item: quickCards.reason, at: 'these' });
    expect(edit.entity).toBe('grund-2');
    external('Anderer Text');
    await expect(finishCard(controller, edit, 'Mein Entwurf', true)).rejects.toThrow(/extern geändert/);
    expect(getText()).toBe('Anderer Text');
  });
});

it('cancels the local edit without rolling back another writer’s changes', async () => {
  const { controller, getText, external } = setup(thesis);
  const edit = await beginCard(controller, { item: quickCards.reason, at: 'these' });
  const externalText = getText().replace('[grund]:', '[grund]: Anderer Text');
  external(externalText);
  await finishCard(controller, edit, 'Verwerfen', false);
  expect(getText()).toBe(externalText);
  expect(controller.snapshot?.source).toBe(externalText);
  expect(controller.canUndo()).toBe(false);
});

it('moves selection along the visible axes even when the map has branches', () => {
  const positions = new Map([['these', { x: 220, y: 20 }], ['grund', { x: 220, y: 200 }],
    ['einwand', { x: 420, y: 200 }], ['quelle', { x: 215, y: 380 }]]);
  expect(adjacentCard(positions, 'these', 'ArrowDown')).toBe('grund');
  expect(adjacentCard(positions, 'grund', 'ArrowRight')).toBe('einwand');
  expect(adjacentCard(positions, 'einwand', 'ArrowUp')).toBe('these');
  expect(adjacentCard(positions, 'grund', 'ArrowDown')).toBe('quelle');
  expect(adjacentCard(positions, 'grund', 'ArrowLeft')).toBeUndefined();
});

it('applies the title shortcut directly and only opens subtypes with its arrow', () => {
  const arrows = new Map<string,HTMLButtonElement>();
  const anchor = { isConnected:true, getBoundingClientRect: () => ({ left: 10, bottom: 20 }) } as HTMLElement;
  vi.stubGlobal('createFragment',()=>({
      createDiv({text}:{text:string}) {
        return {createEl:()=>{
          const b={} as HTMLButtonElement;
          arrows.set(text,b);
          return b;
        }};
      },
    }));
  try {
  const {app,file,controller}=setup(thesis);
  const target={app,file,snapshot:controller.snapshot!,save:vi.fn(async()=>{})};
  showCardType(target,'these',anchor,vi.fn());
  expect([...arrows.keys()]).toEqual(['Aussage','Begriff','Fall / Beispiel','Sachverhalt','Frage / Problem']);
  const menu=lastMenu;
  menu?.items[1].click?.();
  expect(lastMenu).toBe(menu);
  expect(target.save).toHaveBeenCalledOnce();
  target.save.mockClear();
  arrows.get('Aussage')!.onclick!({preventDefault:vi.fn(),stopPropagation:vi.fn()} as unknown as MouseEvent);
  expect(lastMenu).not.toBe(menu);
  expect(lastMenu?.items[0].title).toBe('Alle Kartentypen');
  lastMenu?.items[0].click?.();
  expect(lastMenu?.items).toHaveLength(7);
  expect(target.save).not.toHaveBeenCalled();
  arrows.get('Aussage')!.onclick!({preventDefault:vi.fn(),stopPropagation:vi.fn()} as unknown as MouseEvent);
  expect(lastMenu?.items[1].title).toBe('Aussage');
  lastMenu?.items.find(i=>i.title==='These')?.click?.();
  expect(target.save).toHaveBeenCalledOnce();
  const changed=target.save.mock.calls[0][0](thesis);
  expect(readWorkshop(changed).definitions.get('these')?.properties.definition?.subtype).toBe('These');
  } finally { vi.unstubAllGlobals(); }
});

describe('inserting beside an existing card', () => {
  it('creates a blank sibling on either side while retaining the anchor subtree and using the keyboard defaults', async () => {
    const source = thesis + '\t- [a]: Einwand\n\t  Rolle: Einwand\n\t  -> [these]\n\t\t- [b]: Detail\n';
    for (const before of [true, false]) {
      const { controller, getText } = setup(source);
      const edit = await beginCard(controller, { siblingOf: 'a', before });
      const doc = readWorkshop(getText());
      expect(doc.cards.map(c => c.properties.entity)).toEqual(before ? ['these', edit.entity, 'a', 'b'] : ['these', 'a', 'b', edit.entity]);
      expect(doc.definitions.get(edit.entity)).toMatchObject({ markdown: '', properties: { definition: {
        relations: [{ family: 'support', target: 'these', direction:'forward', sketch:false }],
      } } });
      await finishCard(controller, edit, '', false);
      expect(getText()).toBe(source);
    }
  });

  it('updates the premise list in order as part of the insertion', async () => {
    const source = thesis + '\t- -- [a] + [b] => [these] -- ^s: Regel\n\t\t- [a]: A\n\t\t- [b]: B\n';
    const { controller, getText } = setup(source);
    const edit = await beginCard(controller, { siblingOf: 'b', before: true });
    expect(getText()).toContain('[a] + [praemisse] + [b] => [these]');
    expect(getText()).toContain('\t\t- [praemisse]:\n\t\t- [b]');
    await finishCard(controller, edit, '', false);
    expect(getText()).toBe(source);
  });

  it('does not duplicate a thesis, shared reference or ambiguous links', async () => {
    const { controller } = setup(thesis + '- [a]: Text\n  +> [these]\n  -> [b]\n- [b]: B\n- [a] ^zweimal\n');
    for (const siblingOf of ['these', 'a', 'zweimal']) {
      const edit = await beginCard(controller, { siblingOf, before: false });
      const def = edit.display.document.definitions.get(edit.entity)!.properties.definition!;
      expect(def.kind).toBe('statement');
      expect(def.role).toBeUndefined();
      expect(def.links?.length ?? 0).toBe(0);
    }
  });
});

it('keeps visible selections still, shows clipped edges and aligns oversized cards at the start', () => {
  expect(revealOffset(75, 120, 400)).toBe(0);
  expect(revealOffset(-15, 120, 400)).toBe(-31);
  expect(revealOffset(310, 120, 400)).toBe(46);
  expect(revealOffset(100, 430, 400)).toBe(84);
});
