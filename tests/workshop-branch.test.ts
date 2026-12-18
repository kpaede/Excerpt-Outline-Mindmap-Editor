import './german-workshop';
import {expect, it} from 'vitest';
import { blankWorkshop } from '../src/experimental/argument-workshop/codec';
import { workshopSnapshot } from '../src/experimental/argument-workshop/controller';
import { applyBranch, branchOf, planBranch } from '../src/experimental/argument-workshop/card-motion';
import { layoutWorkshop } from '../src/experimental/argument-workshop/map-layout';
import { attach, insertContent, makeStructure, reviseRelation } from '../src/experimental/argument-workshop/landscape';
import { toggleRole } from '../src/experimental/argument-workshop/frame-members';
import { changeWorkshopSettings, directionKey, workshopSettings } from '../src/experimental/argument-workshop/workshop-layout-preference';
import { familyKeys, directionNames, type Direction } from '../src/experimental/argument-workshop/vocabulary';
import type { DropIntent } from '../src/view/overlay-dnd';

const source = blankWorkshop() + [
  '- [root]: Thema',
  '\t- [a]: A','\t  relation: support <- [root] draft ^direct','\t  gloss: ^direct *eigener Name*',
  '\t  relation: illustration -> [d] ^other','\t  comment problem: prüfen',
  '\t\t- [sub]: **Unterkarte**','\t\t  relation: critique -> [a] ^lower',
  '\t- [b]: B','\t\t- [old]: B1',
  '- [d]: D',
].join('\n')+'\n';
const child = {kind:'child',childInsertPosition:'last'} as const;
function plan(s:string,roots:string[],target:string,intent:DropIntent=child) {
  const snapshot = workshopSnapshot(s);
  const branch = branchOf(snapshot,roots);
  const drop = planBranch(snapshot,branch,roots[0],target,intent).plan!;
  return {snapshot,drop};
}
const ids = (s:string)=>workshopSnapshot(s).document.cards.map(c=>c.properties.placement);
it('reparents the whole Markdown branch and preserves independent and internal connections',()=>{
  const {snapshot,drop} = plan(source,['a','sub'],'b');
  expect(drop.branch.roots).toEqual(['a']);
  expect([...drop.branch.included]).toEqual(expect.arrayContaining(['a','sub']));
  expect(planBranch(snapshot,drop.branch,'a','sub',child).plan).toBeUndefined();
  const result = applyBranch(source,snapshot,drop);
  expect(ids(result)).toEqual(['root','b','old','a','sub','d']);
  expect(result).toContain('\n\t\t- [a]: A\n\t\t  relation: support <- [b] draft ^direct');
  expect(result).toContain('\n\t\t\t- [sub]: **Unterkarte**');
  expect(result).not.toMatch(/position:|offset:/);
  const next = workshopSnapshot(result);
  expect(next.threads).toEqual(snapshot.threads);
  expect(next.relations).toEqual(snapshot.relations.map(r=>r.id==='direct'?{...r,target:'b'}:r));
});
it('supports all four EOME insertion positions in document order with CRLF',()=>{
  const s = source.replace(/\n/g,'\r\n');
  for (const [intent,expected] of [
    [{kind:'child',childInsertPosition:'first'},'root b a sub d old'],
    [{kind:'child',childInsertPosition:'last'},'root b old a sub d'],
    [{kind:'sibling',siblingInsertPosition:'before'},'root a sub d b old'],
    [{kind:'sibling',siblingInsertPosition:'after'},'root b old a sub d'],
  ] as const) {
    const {snapshot,drop}=plan(s,['d','a'],'b',intent);
    const result=applyBranch(s,snapshot,drop);
    expect(ids(result).join(' ')).toBe(expected);
    expect(result.replace(/\r\n/g,'')).not.toContain('\n');
  }
});
it('moves only the primary relation and keeps additional claims independent',()=>{
  const s = source.replace('-> [d]','-> [root]').replace('Thema','Thema\n  relation: development -> [a] ^reverse');
  const {snapshot,drop} = plan(s,['a'],'b');
  const result = workshopSnapshot(applyBranch(s,snapshot,drop));
  expect(result.bindings.primary.get('a')).toBe('direct');
  expect(result.relations.find(r=>r.id==='reverse')).toMatchObject({source:'root',target:'a'});
  expect(result.relations.find(r=>r.id==='direct')?.target).toBe('b');
  expect(result.relations.find(r=>r.id==='other')?.target).toBe('root');
});
it('removes the direct relation when promoted to a root and protects references',()=>{
  const promote = (s:string)=>{
    const {snapshot,drop} = plan(s,['a'],'d',{kind:'sibling',siblingInsertPosition:'before'});
    return applyBranch(s,snapshot,drop);
  };
  expect(workshopSnapshot(promote(source)).relations.map(r=>r.id)).toEqual(['other','lower']);
  const referenced = attach(source,'d',{content:'concept',predicate:{family:'critique',direction:'both',sketch:false}},{kind:'relation',id:'direct'});
  expect(()=>promote(referenced)).toThrow(/Elternbeziehung/);
});
it('splits a shared relation only where the parent changes',()=>{
  const joint=attach(source,'b',{content:'statement'},{kind:'join',id:'direct'});
  for (const [member,other] of [['a','b'],['b','a']]) {
    const {snapshot,drop}=plan(joint,[member],'d');
    const result=workshopSnapshot(applyBranch(joint,snapshot,drop));
    expect(result.relations.find(r=>r.id==='direct')).toMatchObject({source:other,target:'root',participants:[]});
    expect(result.relations.find(r=>r.family==='support' && r.source===member)).toMatchObject({target:'d',participants:[],sketch:true});
  }
});
it('moves the branch in and out of a complex automatically without losing internal roles',()=>{
  const s=makeStructure(source,new Set(['b']),'argument','f');
  const {snapshot,drop}=plan(s,['a'],'f');
  const grouped=toggleRole(applyBranch(s,snapshot,drop),'a','premise');
  const move=plan(grouped,['a'],'d');
  expect(move.snapshot.frames.members.get('f')).toEqual(['b','a','sub']);
  const whole=plan(grouped,['f'],'d');
  expect(whole.drop.branch.included).toEqual(new Set(['f','a','sub','b','old']));
  const all=workshopSnapshot(applyBranch(grouped,whole.snapshot,whole.drop));
  expect(all.frames.roles.get('a')).toBe('Prämisse');
  expect(all.frames.members.get('f')).toEqual(move.snapshot.frames.members.get('f'));
  const out=workshopSnapshot(applyBranch(grouped,move.snapshot,move.drop));
  expect(out.frames.members.get('f')).toEqual(['b']);
  expect(out.frames.roles.has('a')).toBe(false);
  expect(out.relations.find(r=>r.id==='lower')?.target).toBe('a');
});
it('keeps new and existing subtrees in the target member’s complex',()=>{
  const s=makeStructure(makeStructure(source,new Set(['b']),'argument','f'),new Set(['a','sub']),'visual','g');
  const {snapshot,drop}=plan(s,['a'],'b');
  const result=applyBranch(s,snapshot,drop);
  const moved=workshopSnapshot(result);
  expect(moved.frames.members.get('g')).toEqual([]);
  expect(moved.frames.members.get('f')).toEqual(['b','a','sub']);
  expect(moved.relations.find(r=>r.id==='direct')?.target).toBe('b');
  const added=insertContent(result,{tool:{content:'statement'},destination:{kind:'card',id:'a'}},'neu');
  expect(workshopSnapshot(added).frames.owners.get('neu')).toBe('f');
});
it('preserves a whole nested complex and its internal roles when moving its ancestor',()=>{
  const grouped=toggleRole(makeStructure(source,new Set(['a','sub']),'argument','group'),'a','premise');
  const {snapshot,drop}=plan(grouped,['root'],'d');
  const result=workshopSnapshot(applyBranch(grouped,snapshot,drop));
  expect(result.frames.members.get('group')).toEqual(['a','sub']);
  expect(result.frames.roles.get('a')).toBe('Prämisse');
  expect(result.relations.filter(r=>r.source!=='root')).toEqual(snapshot.relations);
  expect(result.relations.find(r=>r.source==='root')?.target).toBe('d');
});
it('never re-ranks on extra links or removing the final direct link',()=>{
  const coordinates=(s:string)=>[...layoutWorkshop(workshopSnapshot(s)).cards].map(([key,b])=>[key,b.x,b.y]);
  const s=attach(source,'d',{content:'concept',predicate:{family:'support',direction:'symmetric',sketch:false}},{kind:'card',id:'sub'});
  expect(coordinates(s)).toEqual(coordinates(source));
  const detached=reviseRelation(s,'lower',()=>undefined);
  expect(coordinates(detached)).toEqual(coordinates(source));
  expect(detached).toContain('\n\t\t- [sub]:');
});
it('allows every direction for every family and keeps defaults separate from existing arrows',()=>{
  for (const family of familyKeys) for (const direction of Object.keys(directionNames) as Direction[]) {
    const s = changeWorkshopSettings(source,{[directionKey(family)]:direction});
    expect(workshopSettings(s).directions[family]).toBe(direction);
    expect(workshopSnapshot(s).relations[0].direction).toBe('backward');
    const changed = reviseRelation(s,'direct',r=>({...r,family,direction}));
    expect(workshopSnapshot(changed).relations[0]).toMatchObject({family,direction});
  }
});
