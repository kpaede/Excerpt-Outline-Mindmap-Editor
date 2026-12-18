import { t } from '../../i18n';
import { assignMember } from './frame-members';
import { generatedWords } from './card-language';
import { entityIdGenerator } from './card-ids';
import type { WorkshopSnapshot } from './controller';
import { treeKinds } from './grouping';
import { acceptsContent, attach } from './landscape';
import { appendCard, moveCard, reviseDefinition } from './operations';
import { contentTypes, creationDefinition } from './vocabulary';

export function insertSibling(snapshot: WorkshopSnapshot, placement: string, before: boolean, tool = snapshot.settings.keyboard, newId?:string) {
  const { document, frames } = snapshot;
  const anchor = document.cards.find(card => card.properties.placement === placement);
  if (!anchor) throw new Error(t("The selected card is missing.", "Die ausgewählte Karte fehlt."));
  const parent = treeKinds(document).parents.get(anchor.node.line);
  const step = parent?.properties.definition;
  const premises = step?.kind==='inference' ? step.premises : undefined;
  const index = premises?.indexOf(anchor.properties.entity) ?? -1;
  // A legacy inference explicitly lists its premises and accepts statements only.
  const content = index>=0 ? 'statement' : tool.content;
  const name = index>=0 ? t("Premise", "Prämisse") : contentTypes[content];
  const id = newId ?? entityIdGenerator(snapshot)(generatedWords(document.source)(name),'karte');
  let source = appendCard(document.source,'',{placement:id,entity:id,definition:creationDefinition(content,index>=0 ? undefined : tool.subtype)});
  if (parent && premises && index>=0) {
    const ordered = [...premises];
    ordered.splice(index + (before ? 0 : 1),0,id);
    source = reviseDefinition(source,parent.properties.entity,{premises:ordered});
  } else if (parent && tool.predicate && acceptsContent(parent) && !step?.structure) {
    source = attach(source,id,tool,{kind:'card',id:parent.properties.entity});
  }
  source = moveCard(source,id,placement,false,before);
  const owner = frames.owners.get(placement);
  const group = owner && document.cards.find(c=>c.properties.placement===owner);
  if (group) source = assignMember(source,id,group.properties.entity);
  return {id,source};
}
