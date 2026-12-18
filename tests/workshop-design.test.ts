import './german-workshop';
import { expect, it } from 'vitest';
import { blankWorkshop } from '../src/experimental/argument-workshop/codec';
import { WorkshopController, workshopSnapshot } from '../src/experimental/argument-workshop/controller';
import { beginMapCard } from '../src/experimental/argument-workshop/card-edit';
import { insertOnLine } from '../src/experimental/argument-workshop/insert-on-line';
import { lineStyle, patternOf, sameLine, stroke } from '../src/experimental/argument-workshop/line-style';
import { readRelation, relationLines } from '../src/experimental/argument-workshop/relation-syntax';
import { parseWorkshopEmbed } from '../src/experimental/argument-workshop/workshop-embed';
import { contentTypes } from '../src/experimental/argument-workshop/vocabulary';
import { mockVault } from './multiline-fixtures';

const source=blankWorkshop()+[
  '- [root]: Thema',
  '\t- [a]: A','\t  relation: definition <- [root] dashed thick ^eins',
  '\t\t- [b]: B','\t\t  relation: support -> [a] ^zwei',
  '\t- [c]: C',
].join('\n')+'\n';

it('keeps content types in the same order in every selector',()=>{
  expect(Object.values(contentTypes)).toEqual(['Aussage','Begriff','Fall / Beispiel','Sachverhalt','Frage / Problem','Argument']);
});

it('fits the entire map by default and supports percentages only in map embeds',()=>{
  for (const [options,percent] of [['',100],['fit',100],['map',100],['75%',75],['map\r\n150%',150]] as const) {
    expect(parseWorkshopEmbed('Ordner/Datei.md\n'+options)).toEqual({reference:'Ordner/Datei.md',mode:'map',percent});
  }
  expect(parseWorkshopEmbed('Datei.md\ncheck')?.mode).toBe('check');
  for (const options of ['0%','-10%','401%','90','map\n50%\ncheck','outline\n50%','map\nabc']) {
    expect(parseWorkshopEmbed('Datei.md\n'+options)).toBeUndefined();
  }
});

it('round trips the twelve line combinations without changing their meaning',()=>{
  const base=readRelation('critique / Widerlegt + [b] <-> [a] ^ref');
  for (const pattern of ['solid','dashed','dotted'] as const) {
    for (const weight of ['thin','medium','thick','heavy'] as const) {
      const expected={...base,...lineStyle(pattern,weight)};
      const value=readRelation(relationLines(expected)[0].slice('relation: '.length));
      expect(value).toEqual(expected);
      expect(patternOf(value)).toBe(pattern);
      expect(stroke(value).width).toBe({thin:1,medium:1.8,thick:3,heavy:4.5}[weight]);
      expect(Boolean(stroke(value).dash)).toBe(pattern!=='solid');
    }
  }
  const old=readRelation('support -> [a] draft ^ref');
  expect(sameLine(old,lineStyle('dashed','medium'))).toBe(true);
  expect(sameLine(old,lineStyle('dashed','heavy'))).toBe(false);
  expect(()=>readRelation('support -> [a] dotted nonsense ^ref')).toThrow();
});

it('carries stroke pattern and weight onto both parts when inserting a card',()=>{
  const result=insertOnLine(source,workshopSnapshot(source),{type:'insert',tool:{content:'question'},edge:'eins'});
  const relations=workshopSnapshot(result.source).relations.filter(r=>r.id!=='zwei');
  expect(relations).toHaveLength(2);
  expect(relations.every(r=>sameLine(r,lineStyle('dashed','thick')) && r.direction==='backward')).toBe(true);
});

const intents=[
  [{kind:'sibling',siblingInsertPosition:'before'},'root','root,example,a,b,c'],
  [{kind:'sibling',siblingInsertPosition:'after'},'root','root,a,b,example,c'],
  [{kind:'child',childInsertPosition:'first'},'a','root,a,example,b,c'],
  [{kind:'child',childInsertPosition:'last'},'a','root,a,b,example,c'],
] as const;
for (const [intent,parent,order] of intents) {
  it('creates a new card in the chosen zone '+JSON.stringify(intent),async()=>{
    const vault=mockVault(source);
    const controller=new WorkshopController(vault.app,vault.file);
    controller.load(source);
    const {display,entity}=await beginMapCard(controller,{
      tool:{content:'example',subtype:'Einzelfall',predicate:{family:'illustration',direction:'both',...lineStyle('dotted','heavy')}},
      position:{placement:'a',intent},destination:{kind:'card',id:'a'},
    });
    expect(display.document.cards.map(c=>c.properties.placement).join(',')).toBe(order);
    expect(display.bindings.parent.get(entity)).toBe(parent);
    expect(display.document.definitions.get(entity)?.properties.definition).toMatchObject({
      subtype:'Einzelfall',relations:[{direction:'both',weight:'heavy',pattern:'dotted',target:parent}],
    });
  });
}
