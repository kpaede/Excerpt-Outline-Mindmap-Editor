import { expect, it } from 'vitest';
import { blankWorkshop } from '../src/experimental/argument-workshop/codec';
import { workshopSnapshot, WorkshopController } from '../src/experimental/argument-workshop/controller';
import { deleteCards, deletionScope } from '../src/experimental/argument-workshop/delete-cards';
import { changeWorkshopSettings } from '../src/experimental/argument-workshop/workshop-layout-preference';
import { attach, changeContent, insertContent, makeStructure } from '../src/experimental/argument-workshop/landscape';
import { insertSibling } from '../src/experimental/argument-workshop/sibling-card';
import { layoutWorkshop } from '../src/experimental/argument-workshop/map-layout';
import { cardRoute } from '../src/experimental/argument-workshop/card-route';
import { intersects } from '../src/experimental/argument-workshop/connection-route';
import { mockVault } from './multiline-fixtures';

const demo=blankWorkshop()+"- [root]: Senf ist cool\n\t- [a]: Sachverhalt A\n\t  content: circumstance\n\t  relation: critique -> [root] ^eins\n\t\t- [c]: Aussage C\n\t\t  relation: support -> [a] ^zwei\n\t\t\t- [e]: Ausarbeitung E\n\t\t\t  relation: support -> [c] ^elink\n\t\t\t  relation: critique -> [f] ^quer\n\t\t\t- [g]: Ausarbeitung G\n\t- [b]: Sachverhalt B\n\t  content: circumstance\n\t  relation: foundation -> [root] ^drei\n\t\t- [d]: Aussage D\n\t\t  relation: support -> [b] ^vier\n\t\t- [f]: Aussage F\n\t\t  relation: tension -- [a] draft ^flink\n- [group]: Text im Komplex\n  kind: category\n  members: [c], [e], [g]\n  structure: development\n";
const simple=blankWorkshop()+"- [root]: Senf ist cool\n\t- [a]: Unterkarte A\n\t  relation: support <- [root] draft ^eins\n\t\t- [c]: Begriff C\n\t\t  content: concept\n\t\t  relation: definition -> [a] ^zwei\n\t- [b]: Unterkarte B\n\t  relation: critique -> [root] ^drei\n";
const remove=(source:string,...ids:string[])=>workshopSnapshot(deleteCards(source,new Set(ids)));
const tool=workshopSnapshot(simple).settings.keyboard;

it('removes direct and indirect references while preserving the texts and promoting children',()=>{
  let s=attach(simple,'b',tool,{kind:'relation',id:'eins'});
  const criticism=workshopSnapshot(s).relations.find(r=>r.onRelation)!;
  s=attach(s,'c',tool,{kind:'relation',id:criticism.id});
  const result=remove(s,'a');
  expect(result.relations.map(r=>r.id)).toEqual(['zwei','drei']);
  expect(result.relations[0].target).toBe('root');
  expect(result.document.definitions.get('c')!.markdown).toBe('Begriff C');
  expect(result.graph.diagnostics).toEqual([]);
  const edgeOnly=workshopSnapshot(deleteCards(s,new Set(),'eins'));
  expect(edgeOnly.document.cards).toHaveLength(4);
  expect(edgeOnly.relations.map(r=>r.id)).toEqual(['zwei','drei']);
});
it('deletes a joint host without destroying other contributions or critiques',()=>{
  const joint=attach(simple,'b',tool,{kind:'join',id:'eins'});
  const s=attach(joint,'c',tool,{kind:'relation',id:'eins'});
  const result=remove(s,'a');
  expect(result.relations.find(r=>r.id==='eins')).toMatchObject({source:'b',target:'root',participants:[]});
  expect(result.relations.some(r=>r.onRelation && r.target==='eins')).toBe(true);
});
it('treats a frame and its members separately, including hidden descendants',()=>{
  const grouped=makeStructure(simple,new Set(['a']),'argument','group')+'  collapsed: true\n';
  const branch=deletionScope(workshopSnapshot(grouped),new Set(['group']));
  expect(branch).toEqual(new Set(['group','a','c']));
  expect(remove(grouped,'group').relations).toEqual(workshopSnapshot(simple).relations);
  expect(remove(grouped,...branch).relations.map(r=>r.id)).toEqual(['drei']);
});
it('changes type and subtype in place, keeping links, comments and text',()=>{
  const s=simple.replace('Unterkarte A','Unterkarte A\n\t  classifications: These\n\t  comment: Weiterdenken');
  const next=workshopSnapshot(changeContent(changeContent(s,'a','concept'),'a','concept','Grundbegriff'));
  expect(next.document.definitions.get('a')!.properties.definition).toMatchObject({content:'concept',subtype:'Grundbegriff'});
  expect(next.relations).toEqual(workshopSnapshot(s).relations);
  expect(next.threads).toEqual(workshopSnapshot(s).threads);
});
it('uses one default for keyboard siblings and children and leaves roots unlinked',()=>{
  const s=changeWorkshopSettings(simple,{keyboardCard:'example',keyboardRelation:'critique','line-critique':'both'});
  const snap=workshopSnapshot(s);
  const added=insertSibling(snap,'b',true);
  const child=insertContent(s,{tool:snap.settings.keyboard,destination:{kind:'card',id:'root'}},'neu');
  for(const [text,id] of [[added.source,added.id],[child,'neu']]){
    const definition=workshopSnapshot(text).document.definitions.get(id)!.properties.definition!;
    expect(definition).toMatchObject({content:'example',relations:[{family:'critique',direction:'both',target:'root',sketch:false}]});
  }
  expect(workshopSnapshot(insertSibling(snap,'root',false).source).relations).toEqual(snap.relations);
});
it('keeps zoom across undo without inserting zoom operations into the edit history',async()=>{
  const vault=mockVault(simple);
  const controller=new WorkshopController(vault.app,vault.file);
  controller.load(simple);
  await controller.mutate(s=>deleteCards(s,new Set(['a','c'])));
  await controller.updateSettings({zoomFactor:1.55});
  expect(await controller.restore(false)).toBe(true);
  expect(vault.getText()).toBe(changeWorkshopSettings(simple,{zoomFactor:1.55}));
  expect(controller.canUndo()).toBe(false);
  expect(await controller.restore(true)).toBe(true);
  expect(controller.snapshot!.document.cards).toHaveLength(2);
});
it.each(['TB','BT','LR','RL'] as const)('reserves the complete frame footprint for %s',rankDir=>{
  const map=layoutWorkshop(workshopSnapshot(changeWorkshopSettings(demo,{nodeWidth:239,rankDir})),undefined,new Map([['group',115]]));
  const frame=map.cards.get('group')!;
  for(const id of ['root','a','b','d','f']){
    const b=map.cards.get(id)!;
    expect(b.x+b.width<=frame.x || b.x>=frame.x+frame.width || b.y+b.height<=frame.y || b.y>=frame.y+frame.height,id).toBe(true);
  }
  for(const id of ['c','e','g']) {
    const b=map.cards.get(id)!;
    expect(b.x>=frame.x && b.x+b.width<=frame.x+frame.width && b.y>=frame.y+115 && b.y+b.height<=frame.y+frame.height).toBe(true);
  }
});
it('reserves the middle corridor for hierarchy lines in orthogonal mode',()=>{
  const a={x:850,y:400,width:240,height:96},b={x:250,y:218,width:240,height:96};
  const link=cardRoute(a,b,'orthogonal',[],16,undefined,16);
  const primary=cardRoute(a,{...b,x:670},'orthogonal',[],0,{axis:'y',source:0,target:0});
  expect(link[1].y).not.toBe(primary[1].y);
  expect(link[0].x).not.toBe(primary[0].x);
});
it('chooses a clear pair of centred ports and keeps every orthogonal segment axis-aligned',()=>{
  const a={x:40,y:665,width:239,height:96},b={x:867,y:400,width:239,height:96};
  const boxes=[{...a,x:329},{...b,x:604}];
  const direct=cardRoute(a,b,'straight',boxes);
  expect(direct).toEqual([{x:159.5,y:665},{x:986.5,y:496}]);
  for(const box of boxes) expect(intersects(direct[0],direct[1],box)).toBe(false);
  for(const lane of [-17,0,17]){
    const route=cardRoute(a,b,'orthogonal',boxes,lane);
    for(let i=1;i<route.length;i++) expect(route[i].x===route[i-1].x || route[i].y===route[i-1].y).toBe(true);
  }
});
