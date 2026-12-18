import type { WorkshopDocument } from './model';
import { treeKinds } from './grouping';

/** The list decides parentage. At most one explicit line occupies each
 * parent slot. Recompute from Markdown after every edit, including undo.
 * Child-owned lines take precedence over a reverse or shared declaration. */
export function relationshipIndex(doc:WorkshopDocument) {
  const parent = new Map<string,string>();
  const {parents} = treeKinds(doc);
  for (const [entity,card] of doc.definitions) {
    const above = parents.get(card.node.line)?.properties;
    if (above?.definition && above.entity!==entity) parent.set(entity,above.entity);
  }
  const primary = new Map<string,string>();
  const priority = new Map<string,number>();
  function consider(from:string,to:string,id:string,weight:number) {
    const child = parent.get(from)===to ? from : parent.get(to)===from ? to : undefined;
    if (!child) return;
    const score = weight + (child===from ? 2 : 0);
    if ((priority.get(child) ?? -1)>=score) return;
    primary.set(child,id);
    priority.set(child,score);
  }
  for (const [entity,card] of doc.definitions) {
    const d=card.properties.definition!;
    for (const r of d.relations ?? []) {
      if (r.onRelation) continue;
      consider(entity,r.target,r.id,1);
      for (const p of r.participants) consider(p,r.target,r.id,0);
    }
    for (const link of d.links ?? []) consider(entity,link.target,link.id,1);
  }
  const bound=new Set(primary.values());
  function childOfPair(a:string,b:string) {
    return parent.get(a)===b ? a : parent.get(b)===a ? b : undefined;
  }
  return {parent,primary,bound,childOfPair};
}
