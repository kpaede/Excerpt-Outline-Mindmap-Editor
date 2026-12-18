import { t } from '../../i18n';
import type { WorkshopSnapshot } from './controller';
import { acceptsContent } from './landscape';
import { reviseDefinition } from './operations';
import type { Relation } from './vocabulary';

export type WireEnd = {type:'rewire';id:string;end:'source'|'target'};
export type WireDrop = WireEnd & {entity:string};

export function wireTarget(snapshot:WorkshopSnapshot, wire:WireEnd, entity?:string) {
  const r = snapshot.relations.find(item=>item.id===wire.id);
  if (!r || snapshot.bindings.bound.has(wire.id)) return {label:t("Move the branch with the card", "Zweig an der Karte verschieben")};
  if (!entity || !acceptsContent(snapshot.document.definitions.get(entity))) return {label:t("Drag onto a content card or complex", "Auf eine Inhaltskarte oder einen Komplex ziehen")};
  if (entity===r.source || entity===r.target || r.participants.includes(entity)) return {label:t("Choose another card", "Andere Karte wählen")};
  const a=wire.end==='source' ? entity : r.source;
  const b=wire.end==='target' ? entity : r.target;
  const child = snapshot.bindings.childOfPair(a,b);
  const label = child && !snapshot.bindings.primary.has(child) ? t("Connect as parent relation", "Als Elternbeziehung verbinden")
    : wire.end==='source' ? t("Change source card", "Ausgangskarte wechseln") : t("Change target card", "Zielkarte wechseln");
  return {label,plan:{...wire,entity}};
}

/** Transfer the declaration with its ID so critiques of the relation survive. */
export function rewire(source:string,snapshot:WorkshopSnapshot,drop:WireDrop) {
  const check=wireTarget(snapshot,drop,drop.entity);
  if (!check.plan) throw new Error(check.label);
  const r = snapshot.relations.find(item=>item.id===drop.id)!;
  const old = snapshot.document.definitions.get(r.source)!.properties.definition!.relations!;
  if (drop.end==='target') return reviseDefinition(source,r.source,{relations:old.map(item=>
    item.id===r.id ? {...item,target:drop.entity,onRelation:false} : item)});
  const dest=snapshot.document.definitions.get(drop.entity)!.properties.definition!;
  const transfer:Relation=old.find(item=>item.id===drop.id)!;
  const detached=reviseDefinition(source,r.source,{relations:old.filter(item=>item.id!==r.id)});
  return reviseDefinition(detached,drop.entity,{relations:[...dest.relations ?? [],transfer]});
}
