import type { Point, MapLayout } from './map-layout';
import type { Family } from './vocabulary';

export type Port = (entity:string, point:Point, edge?:string, family?:Family, color?:string)=>void;

/** Collect only endpoints that were actually drawn. A reversed arrow leaves the
 * nominal target. A shared connection has one endpoint per contributing card. */
export function cardPorts(layout:MapLayout) {
  const order=new Map(layout.relations.map((r,i)=>[r.id,i]));
  const outgoing=new Map<string,{family?:Family;color?:string;rank:number}>();
  const occupied=new Map<string,number[]>();
  const record:Port=(entity,point,edge,family,color)=>{
    const placement=layout.byEntity.get(entity);
    const card=placement && layout.cards.get(placement);
    if (!card || card.card.entity!==entity) return;
    if (Math.abs(point.y-card.y-card.height)<1) {
      const row=occupied.get(entity) ?? [];
      row.push(point.x-card.x);
      occupied.set(entity,row);
    }
    if (card.card.definition?.kind!=='argument' || !edge) return;
    // References to other relations can make the SVG paint order differ from Markdown.
    const rank=layout.bindings.primary.get(entity)===edge ? -1 : order.get(edge) ?? order.size;
    if (rank<(outgoing.get(entity)?.rank ?? Infinity)) outgoing.set(entity,{family,color,rank});
  };
  return {record,outgoing,occupied};
}

/** Use the closest clear spot on the bottom edge for the hover control. */
export function connectorOffset(width:number, ports:number[]) {
  const centre=width/2;
  for (let delta=0;delta<=centre-16;delta+=4) {
    for (const x of [centre+delta,centre-delta]) {
      if (ports.every(port=>Math.abs(x-port)>=24)) return x-centre;
    }
  }
  return undefined;
}
