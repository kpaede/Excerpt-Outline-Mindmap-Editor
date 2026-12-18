import { t } from '../../i18n';
import { applyBranch, branchOf, planBranch, type Branch } from './card-motion';
import { readWorkshop } from './codec';
import { documentIdGenerator } from './card-ids';
import { workshopSnapshot, type WorkshopSnapshot } from './controller';
import { acceptsContent, reviseRelation } from './landscape';
import { appendCard, moveCard, reviseDefinition } from './operations';
import { creationDefinition, type ToolChoice } from './vocabulary';

export type InsertDrop={type:'insert';edge:string;placement?:string;tool:ToolChoice};

export function insertionTarget(snapshot:WorkshopSnapshot,edge:string,tool:ToolChoice,branch?:Branch) {
  const {document,bindings}=snapshot;
  const r=snapshot.relations.find(item=>item.id===edge);
  const guide=edge.startsWith('group:') && document.cards.find(c=>c.properties.placement===edge.slice(6));
  const child=guide ? guide.properties.entity : r && !r.onRelation ? bindings.childOfPair(r.source,r.target) : undefined;
  const treeChild=child && (guide || bindings.primary.get(child)===edge) ? document.definitions.get(child) : undefined;
  const error=(label:string)=>({label,plan:undefined,treeChild:undefined});
  if (!r && !treeChild) return error(t("Cannot insert a card here", "Hier lässt sich keine Karte einschieben"));
  if (r?.participants.length && bindings.bound.has(edge)) return error(t("Split the shared relation first", "Gemeinsame Beziehung zuerst aufteilen"));
  const placement=branch?.roots[0];
  if (branch) {
    const card=document.cards.find(c=>c.properties.placement===placement);
    if (branch.roots.length!==1 || !card?.properties.definition || !acceptsContent(card) || card.properties.definition.structure)
      return error(t("Select one content card", "Eine einzelne Inhaltskarte wählen"));
    const entity=card.properties.entity;
    if (r && (r.source===entity || (!r.onRelation && r.target===entity) || r.participants.includes(entity)))
      return error(t("Card already connected", "Karte bereits verbunden"));
    if (treeChild) {
      if (branch.included.has(treeChild.properties.placement) || bindings.parent.get(child!)===entity)
        return error(t("Target is inside this branch", "Ziel liegt im eigenen Zweig"));
      const old=bindings.primary.get(entity);
      if (old && (!snapshot.relations.some(x=>x.id===old && !x.participants.length) ||
        snapshot.relations.some(x=>x.onRelation && x.target===old))) return error(t("Other items refer to the existing relation", "Bisherige Beziehung hat weitere Bezüge"));
    }
  }
  const plan:InsertDrop={type:'insert',edge,placement,tool};
  return {label:t("Insert card here", "Karte dazwischenschieben"),plan,treeChild};
}

/** One undo step. Keep the original relation ID on its source side, so
 * explicit critiques stay attached. Cross-links never reorder the outline. */
export function insertOnLine(source:string,snapshot:WorkshopSnapshot,drop:InsertDrop) {
  const {edge,tool,placement}=drop;
  const branch=placement ? branchOf(snapshot,[placement]) : undefined;
  const {plan,label,treeChild}=insertionTarget(snapshot,edge,tool,branch);
  if (!plan) throw new Error(label);
  const ids=documentIdGenerator(snapshot.document);
  const card=snapshot.document.cards.find(c=>c.properties.placement===placement);
  const entity=card?.properties.entity ?? ids(tool.content,'karte');
  const at=placement ?? entity;
  let next=source;
  if (!card) next=appendCard(next,'',{entity,placement:at,definition:creationDefinition(tool.content,tool.subtype)});
  if (treeChild) {
    const old=snapshot.bindings.primary.get(entity);
    if (old) next=reviseRelation(next,old,()=>undefined);
    const current=workshopSnapshot(next);
    const child=treeChild.properties.placement;
    const move=planBranch(current,branchOf(current,[at]),at,child,{kind:'sibling',siblingInsertPosition:'before'},{content:tool.content});
    if (!move.plan) throw new Error(move.label);
    next=applyBranch(next,current,move.plan);
    next=moveCard(next,child,at,true,false,'first');
  }
  const r=snapshot.relations.find(item=>item.id===edge);
  if (r) {
    next=reviseRelation(next,edge,item=>({...item,target:entity,onRelation:false}));
    const d=readWorkshop(next).definitions.get(entity)!.properties.definition!;
    const {family,subtype,caption,direction,sketch,pattern,weight,target,onRelation}=r;
    next=reviseDefinition(next,entity,{relations:[{
      id:ids('r-'+entity+'-'+target,'relation'),participants:[],family,subtype,caption,direction,sketch,pattern,weight,target,onRelation,
    },...d.relations ?? []]});
  }
  return {source:next,placement:at};
}
