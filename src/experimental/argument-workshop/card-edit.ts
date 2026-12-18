import { t } from '../../i18n';
import {insertOnLine,type InsertDrop} from './insert-on-line';
import { insertContent, type LandscapeCard } from './landscape';
import { DocumentConflictError } from '../../storage/document-writer';
import { entityIdGenerator } from './card-ids';
import { needsOutlinePreview, workshopSnapshot, type WorkshopController, type WorkshopSnapshot } from './controller';
import { appendCard, assignDrafts, editEntity, moveCard } from './operations';
import { insertQuickCard, quickCards, type QuickCard } from './quick-add';
import { generatedWords } from './card-language';
import { insertSibling } from './sibling-card';
import type { Point } from './map-layout';

export type MapCardRequest = InsertDrop | LandscapeCard | { siblingOf:string; before:boolean };
export type NewCard = MapCardRequest | { item: QuickCard; at?: string; point?: Point }
  | { premises: string[]; conclusion: string };

export interface CardEdit {
  base: WorkshopSnapshot;
  display: WorkshopSnapshot;
  placement: string;
  entity: string;
  created: boolean;
}

export async function beginMapCard(controller:WorkshopController,request:MapCardRequest):Promise<CardEdit> {
  const base = controller.snapshot;
  if (!base) throw new DocumentConflictError();
  let id: string;
  let next = base.document.source;
  const nextId = entityIdGenerator(base);
  if ('edge' in request) {
    const result=insertOnLine(next,base,request);
    next=result.source;
    id=result.placement;
  } else if ('tool' in request && request.position?.intent.kind==='sibling') {
    const {placement,intent} = request.position;
    ({id, source:next} = insertSibling(base,placement,intent.siblingInsertPosition==='before',request.tool,nextId(request.tool.content,'card')));
  } else if ('tool' in request) {
    id = nextId(request.tool.content, 'card');
    next = insertContent(next, request, id);
  } else {
    ({ id, source: next } = insertSibling(base, request.siblingOf, request.before));
  }
  return recordCreation(controller,base,next,id);
}

// Legacy outline inputs are independent of the interactive palette.
export async function beginCard(controller: WorkshopController, request: NewCard): Promise<CardEdit> {
  if (!('item' in request) && !('premises' in request)) return beginMapCard(controller,request);
  const base = controller.snapshot;
  if (!base) throw new DocumentConflictError();
  let id: string;
  let next = base.document.source;
  const word = generatedWords(next);
  const nextId = entityIdGenerator(base);
  if ('item' in request) {
    const { item, at, point } = request;
    if (item.kind === 'comment') throw new Error(t("Comments belong to the selected card.", "Kommentare gehören zur ausgewählten Karte."));
    id = nextId(word(item.label), 'karte');
    next = insertQuickCard(next, item, '', { entity: id, placement: id, link: nextId('bezug-' + id, 'bezug') }, at, point);
  } else {
    id = nextId(word('Schluss'), 'karte');
    const { premises, conclusion } = request;
    if (!premises.length || premises.includes(conclusion) || [...premises, conclusion].some(entity =>
      base.document.definitions.get(entity)?.properties.definition?.kind !== 'statement')) {
      throw new Error(t("Select at least one premise and a different statement as the conclusion.", "Wähle mindestens eine Prämisse und eine andere Aussage als Konklusion."));
    }
    next = appendCard(next, '', { placement: id, entity: id, definition: { kind: 'inference', label: '', premises, conclusion } });
    next = assignDrafts(next, [...premises, conclusion]);
    next = moveCard(next, id, base.document.definitions.get(conclusion)!.properties.placement, true);
  }
  return recordCreation(controller,base,next,id);
}

async function recordCreation(controller:WorkshopController,base:WorkshopSnapshot,next:string,id:string):Promise<CardEdit> {
  // Existing plain Markdown stays untouched until the first edit is reviewed.
  if (needsOutlinePreview(base)) return { base, display: workshopSnapshot(next), placement: id, entity: id, created: true };
  await controller.mutate(() => next, base);
  const saved = controller.snapshot!;
  return { base: saved, display: saved, placement: id, entity: id, created: true };
}

export async function finishCard(controller: WorkshopController, edit: CardEdit, text: string, save: boolean): Promise<void> {
  const provisional = edit.base !== edit.display;
  if (!save) {
    // Undo the complete insertion, including new premise references or draft assignments.
    if (edit.created && !provisional && edit.base === controller.snapshot) {
      // If the file changed during editing, Escape discards only the local text.
      if (await controller.refresh() || edit.base !== controller.snapshot) return;
      if (!await controller.restore(false)) throw new DocumentConflictError();
    }
    return;
  }
  const initial = edit.display.document.definitions.get(edit.entity)?.markdown;
  if (!provisional && initial === text) return;
  await controller.mutate(() => editEntity(edit.display.document.source, edit.entity, text), edit.base);
}

export function childCard(snapshot: WorkshopSnapshot, placement: string): QuickCard | undefined {
  const entity = snapshot.graph.cards.find(card => card.placement === placement);
  switch (entity?.definition?.kind) {
    case 'statement': case 'argument': return quickCards.reason;
    case 'inference': return quickCards.premise;
    case 'category': return quickCards.statement;
    case 'note': case 'source': return quickCards.comment;
    default: return undefined;
  }
}
