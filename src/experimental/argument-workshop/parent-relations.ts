import { t } from '../../i18n';
import { relationshipIndex } from './relationship-index';
import { encodeNodeContent } from '../../domain/outline-format';
import { documentIdGenerator } from './card-ids';
import { finishWorkshop, readWorkshop } from './codec';
import { treeKinds } from './grouping';
import type { Link, WorkshopDocument } from './model';
import { encodeArgumentCard } from './outline-syntax';
import type { Relation } from './vocabulary';

/** Retarget only pairs which were parent and child before the move.
 * For shared relations the original ID stays with the stationary participants. */
export function reparentRelations(source:string, before:WorkshopDocument, roots:readonly string[]) {
  const doc = readWorkshop(source);
  const oldParents = treeKinds(before).parents;
  const parents = treeKinds(doc).parents;
  const oldCards = new Map(before.cards.map(c=>[c.properties.placement,c]));
  const moved = new Map<string,string>();
  let next:string | undefined;
  for (const card of doc.cards) {
    const p = card.properties;
    if (!p.definition || !roots.includes(p.placement)) continue;
    const prev = oldParents.get(oldCards.get(p.placement)!.node.line)?.properties.entity;
    const parent = parents.get(card.node.line)?.properties;
    if (prev && prev !== parent?.entity) {
      moved.set(p.entity,prev);
      // All inserted roots share a single parent after one EOME drop.
      next = parent?.definition?.structure === 'visual' ? undefined : parent?.entity;
    }
  }
  if (!moved.size) return source;
  const {primary} = relationshipIndex(before);
  const generate = documentIdGenerator(doc);
  const changed = new Set<string>();
  const removed = new Set<string>();
  const relations = new Map<string,Relation[]>();
  const links = new Map<string,Link[]>();
  for (const key of doc.definitions.keys()) {
    relations.set(key,[]);
    links.set(key,[]);
  }
  for (const [entity,card] of doc.definitions) {
    const d = card.properties.definition!;
    for (const r of d.relations ?? []) {
      const sources = [entity,...r.participants];
      const follows = (key:string)=>moved.get(key)===r.target && primary.get(key)===r.id;
      const old = primary.get(r.target)===r.id ? moved.get(r.target) : undefined;
      if (r.onRelation || !sources.some(key=>follows(key) || old===key)) {
        relations.get(entity)!.push(r);
        continue;
      }
      changed.add(entity);
      const moving = sources.filter(follows);
      const fixed = sources.filter(key=>!moving.includes(key));
      const remaining = [...new Set(fixed.map(key=>key===old ? next : key)
        .filter((key):key is string=>!!key && key!==r.target))];
      if (remaining.length) {
        const [host,...participants] = remaining;
        changed.add(host);
        relations.get(host)!.push({...r,participants});
      }
      const transferred = moving.filter(key=>key!==next);
      if (next && transferred.length) {
        const [host,...participants] = transferred;
        changed.add(host);
        const id = remaining.length ? generate('r-' + host + '-' + next,'relation') : r.id;
        relations.get(host)!.unshift({...r,id,participants,target:next});
      } else if (!remaining.length) removed.add(r.id);
    }
    for (const link of d.links ?? []) {
      const forward = moved.get(entity)===link.target && primary.get(entity)===link.id;
      const reverse = moved.get(link.target)===entity && primary.get(link.target)===link.id;
      if (!forward && !reverse) {
        links.get(entity)!.push(link);
        continue;
      }
      changed.add(entity);
      const host = reverse ? next : entity;
      const target = forward ? next : link.target;
      if (!host || !target || host===target) { removed.add(link.id); continue; }
      changed.add(host);
      links.get(host)!.push({...link,target,explicitId:true});
    }
  }
  // Apply all transfers bottom-up, so no intermediate note contains duplicate IDs.
  const newline = doc.workingSource.includes('\r\n') ? '\r\n' : '\n';
  const lines = doc.workingSource.split(newline);
  for (const card of [...doc.definitions.values()].reverse()) {
    const {entity,definition} = card.properties;
    if (relations.get(entity)!.some(r=>r.onRelation && removed.has(r.target)) ||
        links.get(entity)!.some(l=>removed.has(l.target))) {
      throw new Error(t("Other cards refer to the parent relation. Select another parent.", "Andere Karten beziehen sich auf die Elternbeziehung. Wähle eine neue Elternkarte."));
    }
    if (!changed.has(entity)) continue;
    const updated = {...definition!,relations:relations.get(entity),links:links.get(entity)};
    const content = encodeArgumentCard(card.markdown,{...card.properties,definition:updated});
    const {line,ownEnd,checkbox,indent} = card.node;
    lines.splice(line,ownEnd! - line,...encodeNodeContent(content,checkbox,indent));
  }
  return finishWorkshop(lines.join(newline),doc);
}
