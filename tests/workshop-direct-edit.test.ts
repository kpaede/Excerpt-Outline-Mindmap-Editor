import './german-workshop';
import { expect, it } from 'vitest';
import { blankWorkshop, standardOutline } from '../src/experimental/argument-workshop/codec';
import { workshopSnapshot } from '../src/experimental/argument-workshop/controller';
import { makeStructure, reviseRelation } from '../src/experimental/argument-workshop/landscape';
import { layoutWorkshop } from '../src/experimental/argument-workshop/map-layout';
import { changePlacement, reviseDefinition } from '../src/experimental/argument-workshop/operations';
import { outlineRows } from '../src/experimental/argument-workshop/outline-rows';
import { contentLabel, gloss } from '../src/experimental/argument-workshop/vocabulary';
import { writeDraft } from '../src/experimental/argument-workshop/comments';

const base = blankWorkshop() + '- [claim]: A\n  subtype: These\n\t- [a]: B\n\t  relation: critique / Bestreitet -> [claim] ^one\n\t- [b]: C\n\t  relation: support -> [claim] ^two\n';
const layout = (text:string) => layoutWorkshop(workshopSnapshot(text));

it('displays a single short name and stores Markdown independently of types and references',()=>{
  expect(contentLabel('statement','These')).toBe('These');
  expect(outlineRows(workshopSnapshot(base))[0].role).toBe('These');
  const card = reviseDefinition(base,'claim',{caption:'**Nullaussage**'});
  const renamed = reviseRelation(card,'one',r=>({...r,caption:'*Pseudokritik*'}));
  const result = workshopSnapshot(renamed);
  expect(standardOutline(result.document)).toBe(renamed);
  expect(outlineRows(result)[0].role).toBe('**Nullaussage**');
  expect(gloss(result.relations[0])).toBe('*Pseudokritik*');
  expect(result.relations[0]).toEqual({...workshopSnapshot(base).relations[0],caption:'*Pseudokritik*'});
  expect(reviseRelation(reviseDefinition(renamed,'claim',{caption:undefined}),'one',r=>({...r,caption:undefined}))).toBe(base);
});

it('keeps captions on short Argdown links and rejects unknown references',()=>{
  const text = blankWorkshop()+'- [a]: A\n- [b]: B\n  +> [a]\n  gloss: ^r-b-support-a **Ein Grund**\n';
  const snapshot = workshopSnapshot(text);
  expect(snapshot.graph.edges[0].label).toBe('**Ein Grund**');
  expect(standardOutline(snapshot.document)).toBe(text);
  expect(()=>workshopSnapshot(text.replace('^r-b-support-a','^other'))).toThrow();
});

it('reads old offsets without letting them override the outline',()=>{
  const old = changePlacement(base,'a',{offset:{x:35,y:65}});
  expect(layout(old).cards.get('a')?.x).toEqual(layout(base).cards.get('a')?.x);
  expect(layout(old).cards.get('a')?.y).toEqual(layout(base).cards.get('a')?.y);
  expect(changePlacement(old,'a',{position:undefined})).toBe(base);
  const copy = changePlacement(base+'- [claim] ^copy\n','copy',{offset:{x:-77,y:12}});
  expect(standardOutline(workshopSnapshot(copy).document)).toBe(copy);
});

it('keeps a measured multi-paragraph frame header clear of the previous row and its members',()=>{
  const grouped = makeStructure(base,new Set(['a','b']),'argument','group');
  const snapshot = workshopSnapshot(grouped);
  const map = layoutWorkshop(snapshot,undefined,new Map([['group',280]]));
  const group = map.cards.get('group')!, parent = map.cards.get('claim')!;
  expect(group.y).toBeGreaterThan(parent.y+parent.height);
  expect(Math.min(map.cards.get('a')!.y,map.cards.get('b')!.y)).toBeGreaterThanOrEqual(group.y+280);
  expect(map.height).toBeGreaterThan(group.y+group.height);
});

it('edits the chosen comment even when two comments have no id and preserves completion',()=>{
  const text = base + '- [note]: D\n  comment: First\n  comment positive done: Second\n';
  const old = workshopSnapshot(text).threads.get('note')![1];
  const next = writeDraft(text,'note',{...old,id:'comment-note',text:'**Second**'},old,1);
  expect(workshopSnapshot(next).threads.get('note')).toEqual([{text:'First'},{...old,id:'comment-note',text:'**Second**'}]);
});
