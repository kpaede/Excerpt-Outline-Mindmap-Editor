import './german-workshop';
import { expect,it,vi } from 'vitest';
import { blankWorkshop, readWorkshop, standardOutline } from '../src/experimental/argument-workshop/codec';
import { workshopSnapshot } from '../src/experimental/argument-workshop/controller';
import { layoutWorkshop } from '../src/experimental/argument-workshop/map-layout';
import { arrowGeometry } from '../src/experimental/argument-workshop/arrow-geometry';
import { cardPorts,connectorOffset } from '../src/experimental/argument-workshop/card-ports';
import { landscapeEdges } from '../src/experimental/argument-workshop/landscape-edges';
import { chooseCardType, chooseVariant } from '../src/experimental/argument-workshop/type-menu';
import { contentLabel, subtypes } from '../src/experimental/argument-workshop/vocabulary';
import { lastMenu } from './obsidian-mock';

function borders(lines:string[]) {
  const snapshot=workshopSnapshot(blankWorkshop()+lines.join('\n')+'\n');
  const layout=layoutWorkshop(snapshot);
  const ports=cardPorts(layout);
  const svg={append(){},ownerDocument:{createElementNS:()=>({dataset:{},setAttribute(){},removeAttribute(){},append(){}})}};
  landscapeEdges(svg as unknown as SVGSVGElement,layout,true,undefined,undefined,ports.record);
  return Object.fromEntries([...ports.outgoing].map(([id,value])=>[id,value.family]));
}

it.each([
  ['->',{a:'support',b:'support'}],['<-',{c:'support'}],
  ['<->',{a:'support',b:'support',c:'support'}],['--',{}],
] as const)('follows visible arrows on shared %s connections', (direction,expected)=>{
  expect(borders(['- [a]: A','  kind: argument','  relation: support + [b] '+direction+' [c] ^link',
    '- [b]: B','  kind: argument','- [c]: C','  kind: argument'])).toEqual(expected);
});

it('prioritises outgoing parent relations, then the first outgoing colour in source order',()=>{
  const base=['- [root]: Topic','\t- [a]: A','\t  kind: argument','\t  relation: foundation -> [b] ^first',
    '\t  relation: support -> [b] ^next','\t  relation: critique -> [root] ^parent','- [b]: B'];
  expect(borders(base)).toEqual({a:'critique'});
  base[5]='\t  relation: critique <- [root] ^parent';
  expect(borders(base)).toEqual({a:'foundation'});
});

it('shortens only the paint, not the endpoints or hit area, in either direction',()=>{
  for (const [x,y] of [[100,0],[0,-75],[-70,30],[2,4]]) {
    const route=[{x:0,y:0},{x,y}];
    const {triangles,shaft}=arrowGeometry(route,true,true,4.5);
    expect(triangles.map(t=>t[0])).toEqual([{x:0,y:0},{x,y}]);
    expect(shaft[0]).not.toEqual(route[0]);
    expect(shaft[1]).not.toEqual(route[1]);
    expect((shaft[1].x-shaft[0].x)*x+(shaft[1].y-shaft[0].y)*y).toBeGreaterThan(0);
  }
  expect(connectorOffset(300,[])).toBe(0);
  expect(Math.abs(connectorOffset(300,[140,160])!)).toBeGreaterThanOrEqual(34);
  expect(connectorOffset(100,[15,45,75])).toBeUndefined();
});

it('offers the main type first and selects Argument without a submenu',()=>{
  const anchor={getBoundingClientRect:()=>({left:0,bottom:0})} as HTMLElement;
  const choose=vi.fn();
  chooseVariant(anchor,'Stützung',subtypes.support,'Belegt',true,choose);
  expect(lastMenu?.items.map(i=>i.title)).toEqual(['Stützung',...subtypes.support]);
  lastMenu?.items[0].click?.();
  expect(choose).toHaveBeenCalledWith();
  chooseCardType(anchor,'concept',{content:'statement'},choose);
  expect(lastMenu?.items.filter(i=>i.title==='Begriff')).toHaveLength(1);
  const before=lastMenu;
  chooseCardType(anchor,'argument',{content:'concept'},choose);
  expect(lastMenu).toBe(before);
  expect(choose).toHaveBeenCalledTimes(2);
});

it('leaves old argument annotations intact without showing them as available types',()=>{
  const source=blankWorkshop()+'- [a]: A\n  kind: argument\n  subtype: Immanente Kritik\n';
  const doc=readWorkshop(source);
  expect(contentLabel('argument',doc.cards[0].properties.definition?.subtype)).toBe('Argument');
  expect(standardOutline(doc)).toBe(source);
});
