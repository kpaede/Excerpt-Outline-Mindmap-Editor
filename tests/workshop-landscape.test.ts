import { deleteCards } from '../src/experimental/argument-workshop/delete-cards';
import { glossPosition, routeAround } from '../src/experimental/argument-workshop/connection-route';
import { expect, it } from 'vitest';
import { blankWorkshop, readWorkshop, standardOutline } from '../src/experimental/argument-workshop/codec';
import { workshopSnapshot, WorkshopController } from '../src/experimental/argument-workshop/controller';
import { attach, insertContent, jointSelection, leaveRelation, makeStructure, reviseRelation, splitRelation } from '../src/experimental/argument-workshop/landscape';
import { addComment, updateComment, openPriority } from '../src/experimental/argument-workshop/comments';
import { layoutWorkshop } from '../src/experimental/argument-workshop/map-layout';
import { outlineRows } from '../src/experimental/argument-workshop/outline-rows';
import { contentKeys, familyKeys, subtypes, type ToolChoice, defaultDirection } from '../src/experimental/argument-workshop/vocabulary';
import { changePlacement, editEntity, reviseDefinition } from '../src/experimental/argument-workshop/operations';
import { planTool } from '../src/experimental/argument-workshop/tool-drop';
import { mockVault } from './multiline-fixtures';

const base = blankWorkshop() + '- [a]: A\n- [b]: B\n- [c]: C\n';
const tool: ToolChoice = { content:'argument', predicate:{ family:'critique', subtype:'Bestreitet', direction:'forward', sketch:false } };
const connect = (s: string, from: string, to: string) => attach(s, from, tool, { kind:'card', id:to });
it('retains the independent settings of all seven families and 58 optional glosses', () => {
  expect(familyKeys).toHaveLength(7);
  expect(Object.values(subtypes).flat()).toHaveLength(58);
  for (const family of familyKeys) for (const subtype of [undefined,...subtypes[family]]) {
    const predicate = { family, subtype, direction:defaultDirection(family,subtype), sketch:false };
    const source = attach(base,'b',{ content:'example', predicate },{ kind:'card',id:'a' });
    const parsed = workshopSnapshot(source);
    expect(parsed.relations[0]).toMatchObject({ ...predicate, source:'b', target:'a' });
    expect(standardOutline(parsed.document)).toBe(source);
  }
});
it('keeps content, multiple targets, direction and critique of a relation independent', () => {
  let s = base;
  for (const id of ['a','b']) s = insertContent(s,{ tool, destination:{kind:'card',id} },'against-'+id);
  s = attach(s,'against-a',{content:'concept',predicate:{family:'support',direction:'both',sketch:true}},{kind:'card',id:'b'});
  const first = workshopSnapshot(s).relations[0];
  s = attach(s,'c',tool,{kind:'relation',id:first.id});
  expect(() => reviseRelation(s,first.id,()=>undefined)).toThrow();
  const next = workshopSnapshot(reviseRelation(s,first.id,r=>({...r, direction:'backward', explanation:'Begründung'})));
  expect(next.relations).toHaveLength(4);
  expect(next.relations.at(-1)).toMatchObject({ target:first.id, onRelation:true });
  expect(next.document.definitions.get('against-a')?.properties.definition?.kind).toBe('argument');
  expect(layoutWorkshop(next).cards.size).toBe(5);
  expect(outlineRows(next).find(r=>r.card.entity==='against-a')?.other).toHaveLength(2);
});
it('disambiguates co-participation, critique of a link and a new root', () => {
  const snapshot = workshopSnapshot(connect(base,'a','b'));
  const r = snapshot.relations[0];
  const subject = {type:'tool',tool,from:'c'} as const;
  expect(planTool(snapshot,subject,{kind:'join',id:r.id}).plan).toBeDefined();
  expect(planTool(snapshot,{...subject,tool:{content:'example',predicate:{family:'illustration',direction:'forward',sketch:false}}},{kind:'join',id:r.id}).plan).toBeUndefined();
  const s = attach(snapshot.source,'c',tool,{kind:'join',id:r.id});
  expect(workshopSnapshot(s).relations).toEqual([{...r,participants:['c']}]);
  expect(workshopSnapshot(splitRelation(s,r.id)).relations.map(link=>link.source)).toEqual(['a','c']);
  const free = insertContent(base,{tool,destination:{kind:'free'}},'test');
  expect(workshopSnapshot(free).relations).toHaveLength(0);
  expect(layoutWorkshop(workshopSnapshot(free)).cards.get('test')!.y).toBeGreaterThanOrEqual(300);
});
it('maintains nested membership without changing targets, even in collapsed and positioned groups', () => {
  const s = connect(base,'c','a');
  const grouped = makeStructure(s,new Set(['a','b']),'complex','g');
  const nested = makeStructure(grouped,new Set(['g']),'visual','wrapper');
  const pinned = changePlacement(nested,'wrapper',{position:{x:120,y:450}});
  expect(layoutWorkshop(workshopSnapshot(pinned)).owners.get('a')).toBe('g');
  const collapsed = workshopSnapshot(reviseDefinition(pinned,'g',{collapsed:true}));
  expect(collapsed.relations).toEqual(workshopSnapshot(s).relations);
  const layout = layoutWorkshop(collapsed);
  expect(layout.byEntity.get('a')).toBe('g');
  expect(layout.cards.size).toBe(3);
  expect(() => connect(grouped,'g','g')).toThrow();
  expect(() => connect(nested,'c','wrapper')).toThrow();
});
it('retains long Markdown, context, citations and separate open priorities across all content types', () => {
  const text = 'Beispiel '.repeat(510) + '\n\n[[Gedanke]]';
  for (const content of contentKeys) {
    let source = insertContent(base,{tool:{content},destination:{kind:'free'}},'x');
    source = editEntity(source,'x',text);
    source = reviseDefinition(source,'x',{context:'Ort',citation:'[[Buch]]',summary:'Kurz',width:400});
    source = addComment(source,'x',{text:'Problem',verdict:'problem'});
    source = addComment(source,'x',{text:'Mehr',verdict:'needs-work'});
    const before = workshopSnapshot(source);
    expect(openPriority(before.threads.get('x')!)).toBe(3);
    const changed = updateComment(source,'x',0,{text:'Problem'},{done:true});
    const after = workshopSnapshot(reviseDefinition(changed,'x',{collapsed:true}));
    expect(after.document.definitions.get('x')?.markdown).toBe(text);
    expect(after.document.definitions.get('x')?.properties.definition).toMatchObject({context:'Ort',citation:'[[Buch]]',summary:'Kurz',width:400});
    expect(openPriority(after.threads.get('x')!)).toBe(2);
    expect(layoutWorkshop(before).cards.get('x')!.height).toBeGreaterThan(1000);
    expect(layoutWorkshop(after).cards.get('x')!.height).toBeLessThan(200);
  }
});
it('undoes and redoes card and relationship together',async()=>{
  const vault = mockVault(base);
  const controller = new WorkshopController(vault.app,vault.file);
  controller.load(base);
  await controller.mutate(s=>insertContent(s,{tool,destination:{kind:'card',id:'a'}},'x'));
  const saved = vault.getText();
  await controller.restore(false);
  expect(vault.getText()).toBe(base);
  await controller.restore(true);
  expect(vault.getText()).toBe(saved);
  expect(readWorkshop(saved).definitions.get('x')!.properties.definition?.relations?.[0].target).toBe('a');
});
it.each([40,300])('layouts %i connected cards without losing a node',count=>{
  const data = Array.from({length:count},(_,i)=>'- [n'+i+']: Text '+i+(i ? '\n  relation: support -> [n'+Math.floor((i-1)/4)+'] ^r'+i : '')+'\n').join('');
  const layout = layoutWorkshop(workshopSnapshot(blankWorkshop()+data));
  expect(layout.cards.size).toBe(count);
  expect(layout.relations.length).toBe(count-1);
  expect(Number.isFinite(layout.height+layout.width)).toBe(true);
});

it('groups only selected cards and keeps new criticisms outside a collapsed group',()=>{
  const nested = insertContent(base,{tool,destination:{kind:'card',id:'a'}},'against');
  const grouped = makeStructure(nested,new Set(['a','b']),'complex','g');
  const collapsed = reviseDefinition(grouped,'g',{collapsed:true});
  const changed = insertContent(collapsed,{tool,destination:{kind:'card',id:'g'}},'external');
  const layout = layoutWorkshop(workshopSnapshot(changed));
  expect(layout.cards.has('against')).toBe(true);
  expect(layout.cards.has('external')).toBe(true);
  expect(layout.cards.has('a')).toBe(false);
  expect(layout.cards.has('b')).toBe(false);
  const expanded = insertContent(changed,{tool,destination:{kind:'member',id:'g'}},'new');
  expect(layoutWorkshop(workshopSnapshot(expanded)).owners.get('new')).toBe('g');
  expect(workshopSnapshot(expanded).relations).toHaveLength(2);
});
it('merges matching claims only, with protection from orphan references',()=>{
  const s = connect(connect(base,'a','c'),'b','c');
  const links = workshopSnapshot(s).relations;
  const merge = jointSelection(links,new Set(['a','b']))!;
  const merged = merge(s);
  expect(workshopSnapshot(merged).relations).toHaveLength(1);
  expect(workshopSnapshot(deleteCards(merged,new Set(['b']))).relations).toMatchObject([{source:'a',target:'c',participants:[]}]);
  expect(workshopSnapshot(deleteCards(merged,new Set(['c']))).relations).toEqual([]);
  expect(workshopSnapshot(deleteCards(merged,new Set(['a','b','c']))).relations).toHaveLength(0);
  expect(jointSelection([{...links[0],sketch:true},links[1]],new Set(['a','b']))).toBeUndefined();
});
it('routes around an intervening card and keeps the gloss readable',()=>{
  const rect = {x:100,y:100,width:160,height:80};
  const direct = [{x:180,y:40},{x:180,y:140},{x:180,y:270}];
  const route = routeAround(direct,[rect]);
  expect(route).toHaveLength(4);
  const label = glossPosition(direct[1],route,130,[rect],400);
  expect(label.y < 100 || label.y > 180).toBe(true);
});
it('preserves independent opposite and cyclic references across auto layout',()=>{
  const s = connect(connect(connect(connect(base,'a','b'),'b','a'),'b','c'),'c','a');
  expect(layoutWorkshop(workshopSnapshot(s)).relations).toHaveLength(4);
});

it('transfers the original rail ID when the first participant leaves',()=>{
  const s = connect(base,'a','b');
  const id = workshopSnapshot(s).relations[0].id;
  const rail = attach(s,'c',tool,{kind:'join',id});
  const linked = insertContent(rail,{tool,destination:{kind:'relation',id}},'observer');
  const changed = workshopSnapshot(leaveRelation(linked,id,'a'));
  expect(changed.relations.find(r=>r.id===id)).toMatchObject({source:'c',target:'b',participants:[]});
  expect(changed.relations.find(r=>r.source==='observer')).toMatchObject({target:id,onRelation:true});
  expect(changed.graph.diagnostics).toHaveLength(0);
});
