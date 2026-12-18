import './german-workshop';
import { expect, it } from 'vitest';
import { blankWorkshop, readWorkshop, standardOutline } from '../src/experimental/argument-workshop/codec';
import { workshopSnapshot } from '../src/experimental/argument-workshop/controller';
import { attach, insertContent, makeStructure } from '../src/experimental/argument-workshop/landscape';
import { layoutWorkshop } from '../src/experimental/argument-workshop/map-layout';
import { outlineRows } from '../src/experimental/argument-workshop/outline-rows';
import { contentKeys, structureKeys } from '../src/experimental/argument-workshop/vocabulary';
import { cardSubtypes } from '../src/experimental/argument-workshop/card-subtypes';
import { reviseDefinition } from '../src/experimental/argument-workshop/operations';
import { assignMember, changeComplex, toggleRole } from '../src/experimental/argument-workshop/frame-members';
import { deleteCards } from '../src/experimental/argument-workshop/delete-cards';

const base = blankWorkshop() + '- [a]: A\n\t- [b]: B\n\t  relation: support -> [a] ^one\n\t  comment problem ^note: Hallo\n\t- [c]: C\n\t  relation: critique -> [a] ^two\n- [d]: D\n  position: 1080, 110\n';

it('roundtrips all selectable subtypes without turning roles into content',()=>{
  let count = 0;
  for (const content of contentKeys) for (const subtype of cardSubtypes[content]) {
    const source = insertContent(base,{tool:{content,subtype},destination:{kind:'free'}},'x');
    const doc = readWorkshop(source);
    expect(doc.definitions.get('x')?.properties.definition?.subtype).toBe(subtype);
    expect(standardOutline(doc)).toBe(source);
    count++;
  }
  expect(cardSubtypes.argument).toEqual([]);
  expect(count).toBe(83);
});
it.each(structureKeys)('preserves coordinates, title, tree and links with a %s frame',type=>{
  const before = workshopSnapshot(base);
  const old = layoutWorkshop(before);
  const grouped = makeStructure(base,new Set(['b','d']),type,'frame');
  expect(grouped.startsWith(base)).toBe(true);
  const after = workshopSnapshot(grouped);
  expect(after.relations).toEqual(before.relations);
  expect(outlineRows(after).slice(0,4)).toEqual(outlineRows(before));
  const map = layoutWorkshop(after);
  for (const [id,card] of old.cards) expect(map.cards.get(id)).toEqual(card);
  expect(map.groups.get('frame')?.members).toEqual(['b','d']);
  expect(layoutWorkshop(workshopSnapshot(assignMember(grouped,'b'))).owners.has('b')).toBe(false);
  const next = reviseDefinition(grouped,'b',{subtype:'Arbeitsthese',classifications:['Ontologische Aussage']});
  expect(reviseDefinition(next,'b',{subtype:undefined,classifications:[]})).toBe(grouped);
  expect(readWorkshop(deleteCards(grouped,new Set(['d']))).definitions.get('frame')?.properties.definition?.members).toEqual(['b']);
});
it('prevents a nested frame from containing itself',()=>{
  const inner = makeStructure(base,new Set(['a','b']),'complex','inner');
  const outer = makeStructure(inner,new Set(['inner','c']),'visual','outer');
  expect(()=>assignMember(outer,'outer','inner')).toThrow();
});

it('keeps roles local, optional and independent of links when a complex changes kind',()=>{
  const tool = {content:'concept',predicate:{family:'support',direction:'forward',sketch:false}} as const;
  const grouped = makeStructure(base,new Set(['a','b','c']),'complex','g');
  const whole = attach(grouped,'d',tool,{kind:'card',id:'g'});
  const internal = attach(whole,'d',tool,{kind:'card',id:'a'});
  const onLink = attach(internal,'d',tool,{kind:'relation',id:'one'});
  const before = workshopSnapshot(onLink);
  expect(before.frames.roles.size).toBe(0);
  expect(before.relations.filter(r=>r.source==='d').map(r=>r.target)).toEqual(['g','a','one']);
  let s = changeComplex(onLink,'g','argument');
  s = toggleRole(toggleRole(toggleRole(s,'a','conclusion'),'b','premise'),'c','premise');
  expect(workshopSnapshot(s).frames.roles.get('b')).toBe('Prämisse');
  expect(workshopSnapshot(s).frames.roles.get('c')).toBe('Prämisse');
  s = changeComplex(s,'g','development');
  expect(workshopSnapshot(s).frames.roles.size).toBe(0);
  s = toggleRole(toggleRole(toggleRole(s,'a','initial'),'b','moment'),'c','result');
  const dev = workshopSnapshot(s);
  expect(dev.frames.roles.get('a')).toBe('Ausgangsbestimmung');
  expect(dev.frames.roles.get('b')).toBe('Entwicklungsmoment');
  expect(dev.frames.roles.get('c')).toBe('Ergebnis');
  expect(dev.relations).toEqual(before.relations);
  for (const id of ['a','b','c','d']) expect(dev.document.definitions.get(id)?.properties).toEqual(before.document.definitions.get(id)?.properties);
  expect(layoutWorkshop(dev).byEntity.get('g')).toBe('g');
  expect(layoutWorkshop(dev).byEntity.get('a')).toBe('a');
  const back = changeComplex(s,'g','argument');
  expect(workshopSnapshot(back).frames.roles.get('a')).toBe('Konklusion');
  const without = assignMember(back,'a');
  expect(without).not.toContain('member-role conclusion');
  expect(without).not.toContain('member-role initial');
  expect(workshopSnapshot(without).relations).toEqual(before.relations);
});
