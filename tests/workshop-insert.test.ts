import './german-workshop';
import { expect,it } from 'vitest';
import { blankWorkshop } from '../src/experimental/argument-workshop/codec';
import { branchOf } from '../src/experimental/argument-workshop/card-motion';
import { copyCards,pasteCards } from '../src/experimental/argument-workshop/card-clipboard';
import { insertOnLine,insertionTarget } from '../src/experimental/argument-workshop/insert-on-line';
import { WorkshopController,workshopSnapshot } from '../src/experimental/argument-workshop/controller';
import { beginCard,finishCard } from '../src/experimental/argument-workshop/card-edit';
import { makeStructure } from '../src/experimental/argument-workshop/landscape';
import { toggleRole } from '../src/experimental/argument-workshop/frame-members';
import { embedBlock } from '../src/embeds/insert-map';
import { mockVault } from './multiline-fixtures';

const source=blankWorkshop()+[
 '- [root]: Thema',
 '\t- [a]: **A**','\t  content: concept','\t  comment problem ^merk:',
 '\t  relation: definition <- [root] draft ^eins','\t  gloss: ^eins Bestimmt',
 '\t\t- [b]: B','\t\t  relation: support -> [a] ^zwei',
 '\t- [c]: C','\t  relation: critique -> [root] ^drei',
 '\t\t- [d]: D','\t\t  relation: critique -> [c] ^vier',
 '- [extra]: Extra','  relation: critique -> ^eins ^ref','  relation: support -> [c] ^quer',
].join('\n')+'\n';
const base=workshopSnapshot(source);
const tool={content:'example'} as const;

it('inserts a branch in the middle and keeps both subtrees, gloss, direction, sketch and references',()=>{
  const move=insertOnLine(source,base,{type:'insert',tool,edge:'eins',placement:'c'});
  const next=workshopSnapshot(move.source);
  expect([...next.bindings.parent]).toEqual([['c','root'],['a','c'],['b','a'],['d','c']]);
  expect(next.relations.filter(r=>r.target==='root')).toHaveLength(1);
  expect(next.relations.find(r=>r.id==='eins')).toMatchObject({source:'a',target:'c'});
  expect(next.relations.filter(r=>r.caption==='Bestimmt' && r.sketch && r.direction==='backward')).toHaveLength(2);
  expect(next.relations.find(r=>r.id==='ref')?.target).toBe('eins');
  expect(next.graph.diagnostics).toEqual([]);
});
it('inserts on a free link without changing existing indentation and refuses cycles',()=>{
  const next=workshopSnapshot(insertOnLine(source,base,{type:'insert',tool,edge:'quer',placement:'b'}).source);
  expect(next.bindings.parent).toEqual(base.bindings.parent);
  expect(next.relations.find(r=>r.id==='quer')).toMatchObject({source:'extra',target:'b'});
  expect(next.relations.some(r=>r.source==='b' && r.target==='c')).toBe(true);
  expect(insertionTarget(base,'zwei',tool,branchOf(base,['root'])).plan).toBeUndefined();
  expect(insertionTarget(base,'eins',tool,branchOf(base,['a'])).plan).toBeUndefined();
});
it('creates an editable empty card between endpoints and cancels in one step',async()=>{
  const v=mockVault(source);
  const controller=new WorkshopController(v.app,v.file);
  controller.load(source);
  const edit=await beginCard(controller,{type:'insert',tool,edge:'eins'});
  expect(edit.display.bindings.parent.get('a')).toBe(edit.entity);
  expect(edit.display.bindings.parent.get(edit.entity)).toBe('root');
  expect(edit.display.document.definitions.get(edit.entity)?.markdown).toBe('');
  await finishCard(controller,edit,'',false);
  expect(v.getText()).toBe(source);
});
it('splits a structural guide without making argumentative assertions',()=>{
  const s=blankWorkshop()+'- [p]: P\n\t- [a]: A\n';
  const insert=insertOnLine(s,workshopSnapshot(s),{type:'insert',tool,edge:'group:a'});
  const next=workshopSnapshot(insert.source);
  expect(next.relations).toHaveLength(0);
  expect(next.bindings.parent.get('a')).toBe(insert.placement);
});
it('copies a subtree once, rekeys internal links and markers and never attaches to its original target',()=>{
  const text=copyCards(base,new Set(['a','b']));
  const pasted=pasteCards(source,'c',text)!;
  const next=workshopSnapshot(pasted.source);
  expect(next.document.cards).toHaveLength(base.document.cards.length+2);
  expect(next.bindings.parent.get(pasted.first)).toBe('c');
  expect(next.document.definitions.get(pasted.first)?.markdown).toBe('**A**');
  expect(next.threads.get(pasted.first)?.[0]).toMatchObject({text:'',verdict:'problem'});
  expect(next.threads.get(pasted.first)?.[0].id).not.toBe('merk');
  expect(next.relations.filter(r=>r.target===pasted.first)).toHaveLength(1);
  expect(next.graph.diagnostics).toHaveLength(0);
  expect(pasteCards(source,'c','Normaler Text')).toBeUndefined();
});
it('copies a complex with independent membership and local roles',()=>{
  const s=toggleRole(makeStructure(source,new Set(['a','b']),'argument','group'),'a','premise');
  const text=copyCards(workshopSnapshot(s),new Set(['group']));
  const paste=pasteCards(s,'extra',text)!;
  const next=workshopSnapshot(paste.source);
  expect(next.frames.members.get(paste.first)).toEqual(['a-2','b-2']);
  expect(next.frames.roles.get('a-2')).toBe('Prämisse');
  expect(next.frames.owners.get('a')).toBe('group');
});
it('inserts a stand-alone fenced embed at a cursor within a paragraph',()=>{
  const block=embedBlock('argument-workshop-eome','Ordner/Map.md','vor','nach');
  expect(block.split('\n')).toEqual(['','\x60\x60\x60argument-workshop-eome','Ordner/Map.md','\x60\x60\x60','']);
});
