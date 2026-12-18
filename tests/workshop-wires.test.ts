import {expect, it} from 'vitest';
import { blankWorkshop, readWorkshop } from '../src/experimental/argument-workshop/codec';
import { workshopSnapshot } from '../src/experimental/argument-workshop/controller';
import { applyBranch, branchOf, planBranch } from '../src/experimental/argument-workshop/card-motion';
import { attach, makeStructure } from '../src/experimental/argument-workshop/landscape';
import { deleteCards } from '../src/experimental/argument-workshop/delete-cards';
import { layoutWorkshop } from '../src/experimental/argument-workshop/map-layout';
import { wireTarget, rewire } from '../src/experimental/argument-workshop/rewire';
import { pasteExcerpt, readExcerpt } from '../src/experimental/argument-workshop/excerpt-paste';
import { getPrimaryZoteroLink } from '../src/utils/zotero';
import { changeWorkshopSettings, workshopSettings } from '../src/experimental/argument-workshop/workshop-layout-preference';
import { pathData, lineRoute } from '../src/experimental/argument-workshop/card-route';

const sample=blankWorkshop()+[
 '- [root]: Topic','\t- [a]: A','\t  relation: support -> [root] ^direct',
 '\t  relation: critique / Bestreitet <-> [b] draft ^free','\t  gloss: ^free *Widerspruch*',
 '\t\t- [c]: C','\t\t  relation: critique -> ^free ^comment',
 '- [b]: B','- [d]: D',
].join('\n')+'\n';
function move(s:string,key:string,target:string) {
  const snapshot=workshopSnapshot(s);
  const drop=planBranch(snapshot,branchOf(snapshot,[key]),key,target,{kind:'child',childInsertPosition:'last'}).plan!;
  return applyBranch(s,snapshot,drop);
}
const remove=(s:string,id:string)=>deleteCards(s,new Set(),id);

it('promotes a parallel link after deleting the former parent line, then moves that link on the next drop',()=>{
  const first=move(sample,'a','b');
  expect(workshopSnapshot(first).bindings.primary.get('a')).toBe('direct');
  const second=remove(first,'direct');
  const snapshot=workshopSnapshot(second);
  expect(snapshot.bindings.primary.get('a')).toBe('free');
  expect(layoutWorkshop(snapshot).guides.some(c=>c.child==='a')).toBe(false);
  expect(wireTarget(snapshot,{type:'rewire',id:'free',end:'target'},'d').plan).toBeUndefined();
  const after=workshopSnapshot(move(second,'a','d'));
  expect(after.relations.find(r=>r.id==='free')).toMatchObject({target:'d',caption:'*Widerspruch*',sketch:true,direction:'both'});
  expect(after.relations.find(r=>r.id==='comment')?.target).toBe('free');
  expect(after.bindings.parent.get('c')).toBe('a');
});
it('restores a dotted branch on its own parent without reordering or creating duplicate lines',()=>{
  const gap=remove(sample,'direct');
  expect(layoutWorkshop(workshopSnapshot(gap)).guides.some(g=>g.child==='a')).toBe(true);
  const restored=move(gap,'a','root');
  const snapshot=workshopSnapshot(move(restored,'a','root'));
  expect(snapshot.relations.filter(r=>r.target==='root')).toHaveLength(1);
  expect(snapshot.bindings.primary.has('a')).toBe(true);
  expect(snapshot.bindings.parent.get('c')).toBe('a');
});
it('adopts an existing cross-link on a new parent and never invents an extra one',()=>{
  const gap=remove(sample,'direct');
  const adopted=workshopSnapshot(move(gap,'a','b'));
  expect(adopted.bindings.primary.get('a')).toBe('free');
  expect(adopted.relations.filter(r=>r.target==='b')).toHaveLength(1);
  const reverse=attach(gap,'root',adopted.settings.keyboard,{kind:'card',id:'a'});
  expect(workshopSnapshot(reverse).bindings.primary.has('a')).toBe(true);
  expect(workshopSnapshot(move(reverse,'a','d')).relations.find(r=>r.target==='a')?.source).toBe('d');
});
it('preserves a reverse parent line and references when only the intermediate card is removed',()=>{
  const text=blankWorkshop()+[
    '- [top]: Top','\t- [mid]: Mitte','\t  relation: definition -> [child] ^parent',
    '\t  relation: critique -> [child] ^parallel','\t\t- [child]: Kind',
    '- [other]: Andere','  relation: critique -> ^parent ^ref',
  ].join('\n')+'\n';
  const after=workshopSnapshot(deleteCards(text,new Set(['mid'])));
  expect(after.bindings.primary.get('child')).toBe('parent');
  expect(after.relations.find(r=>r.id==='parent')).toMatchObject({source:'top',target:'child'});
  expect(after.relations.find(r=>r.id==='parallel')).toBeUndefined();
  expect(after.relations.find(r=>r.id==='ref')?.target).toBe('parent');
});
it('retargets both ends independently, keeping Markdown hierarchy, references and stable IDs',()=>{
  const snapshot=workshopSnapshot(sample);
  const wire={type:'rewire',end:'target',id:'free'} as const;
  expect(wireTarget(snapshot,wire,'a').plan).toBeUndefined();
  expect(wireTarget(snapshot,wire,'b').plan).toBeUndefined();
  const changed=rewire(sample,snapshot,{...wire,entity:'d'});
  const moved=workshopSnapshot(rewire(changed,workshopSnapshot(changed),{...wire,end:'source',entity:'b'}));
  expect(moved.bindings.parent).toEqual(snapshot.bindings.parent);
  expect(moved.relations.find(r=>r.id==='free')).toEqual({...snapshot.relations[1],source:'b',target:'d'});
  expect(moved.relations.find(r=>r.id==='comment')?.target).toBe('free');
});
it('handles clipboard prose, Markdown, Zotero links and selected target groups without editing the target',async()=>{
  const quoted='> **Seite 4**\n\n[Quelle](zotero://select/library/items/ABC) [PDF](zotero://open-pdf/library/items/ABC?page=4)';
  const fake={readText:async()=>quoted} as Clipboard;
  const s=makeStructure(sample,new Set(['a']),'argument','group').replace(/\n/g,'\r\n');
  const result=pasteExcerpt(s,'a',await readExcerpt(fake));
  const snap=workshopSnapshot(result.source);
  expect(snap.frames.owners.get(result.first)).toBe('group');
  expect(snap.document.definitions.get(result.first)?.markdown).toBe(quoted);
  expect(snap.document.definitions.get('a')?.markdown).toBe('A');
  expect(snap.bindings.parent.get(result.first)).toBe('a');
  expect(result.source.replace(/\r\n/g,'')).not.toContain('\n');
  expect(getPrimaryZoteroLink(quoted)).toBe('zotero://open-pdf/library/items/ABC?page=4');
  expect(getPrimaryZoteroLink('zotero://select/library/items/ABC')).toBe('zotero://select/library/items/ABC');
  expect(()=>pasteExcerpt(s,'a','  ')).toThrow();
});
it('prefers explicit Markdown and falls back to text when the rich clipboard has no supported item',async()=>{
  const clipboard={
    read:async()=>[{types:['text/plain','text/markdown'],getType:async(type:string)=>new Blob([type==='text/markdown'?'**Text**':'Text'])}],
    readText:async()=>'Fallback',
  };
  expect(await readExcerpt(clipboard as unknown as Clipboard)).toBe('**Text**');
  clipboard.read=async()=>[];
  expect(await readExcerpt(clipboard as unknown as Clipboard)).toBe('Fallback');
});
it('keeps pasted EOME list depth, checkboxes and continuation lines',()=>{
  const pasted=pasteExcerpt(sample,'b','- [x] A\n  detail\n\t- B\n- C');
  const doc=readWorkshop(pasted.source);
  expect(doc.definitions.get('b')?.node.children).toHaveLength(2);
  const a=doc.definitions.get(pasted.first)!;
  expect(a.node.checkbox).toBe('checked');
  expect(a.markdown).toBe('A\ndetail');
  expect(a.node.children).toHaveLength(1);
});
it('uses one per-note style for all paths and resets curvature, radius and turn with the layout',()=>{
  const a={x:0,y:0,width:150,height:90},b={x:100,y:260,width:150,height:90};
  for (const [options,command] of [
    [{edgeStyle:'straight'},'L'],[{edgeStyle:'straight',edgeCurve:50},'C'],
    [{edgeStyle:'orthogonal',edgeTurn:40},'L'],[{edgeStyle:'orthogonal',edgeRadius:22},'Q'],
  ] as const) {
    const s=changeWorkshopSettings(sample,options);
    const layout=layoutWorkshop(workshopSnapshot(s));
    const route=lineRoute(layout,a,b,[]);
    const path=pathData(route,layout);
    expect(path).toContain(command);
    if(layout.edgeTurn===40) expect(route[1].y).toBe(158);
    expect(workshopSettings(changeWorkshopSettings(s,'reset'))).toMatchObject({edgeStyle:'straight',edgeCurve:0,edgeTurn:50,edgeRadius:0});
  }
});
