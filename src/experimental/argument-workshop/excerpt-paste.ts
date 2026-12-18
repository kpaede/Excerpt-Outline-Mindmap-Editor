import { t } from '../../i18n';
import { Component, htmlToMarkdown } from 'obsidian';
import { multilinePasteLines } from '../../domain/mindmap-file';
import { encodeNodeContent } from '../../domain/outline-format';
import { parseOutline, type OutlineNode } from '../../utils/outline';
import { getPrimaryZoteroLink } from '../../utils/zotero';
import { readWorkshop, finishWorkshop } from './codec';
import { documentIdGenerator } from './card-ids';
import { encodeArgumentCard } from './outline-syntax';
import { acceptsContent } from './landscape';
import { creationDefinition } from './vocabulary';
import { frameMembers } from './frame-members';
import { reviseDefinition } from './operations';
import { workshopSettings } from './workshop-layout-preference';

function excerptNodes(text:string) {
  const clean=text.replace(/\r\n?/g,'\n').replace(/\n+$/,'');
  if (!clean.trim()) throw new Error(t("No text on the clipboard.", "Die Zwischenablage enthält keinen Text."));
  const header = '---\neome-outline-format: 2\n---\n';
  try {
    return parseOutline(header+multilinePasteLines(clean,'').join('\n'));
  } catch {
    // A quotation can itself start with a dash or include a mixed list.
    return parseOutline(header+encodeNodeContent(clean,'none','').join('\n'));
  }
}

export function pasteExcerpt(source:string,placement:string,text:string) {
  const doc = readWorkshop(source);
  const target=doc.cards.find(c=>c.properties.placement===placement);
  if (!target) throw new Error(t("The target card is missing.", "Die Zielkarte fehlt."));
  const {keyboard}=workshopSettings(source);
  const ids=documentIdGenerator(doc);
  const added:string[]=[];
  const lines:string[]=[];
  const frames=frameMembers(doc);
  const owner=target.properties.definition?.structure ? placement : frames.owners.get(placement);
  const group=owner && doc.cards.find(c=>c.properties.placement===owner);
  const newline=source.includes('\r\n')?'\r\n':'\n';
  const insert=(node:OutlineNode,parent:string|undefined,indent:string)=>{
    const entity=ids('exzerpt','exzerpt');
    added.push(entity);
    const definition=creationDefinition(keyboard.content);
    if (parent && keyboard.predicate) definition.relations=[{...keyboard.predicate,
      id:ids('r-'+entity+'-'+parent,'relation'),participants:[],target:parent}];
    const content=encodeArgumentCard(node.text,{entity,placement:entity,definition});
    lines.push(...encodeNodeContent(content,node.checkbox,indent));
    for (const child of node.children) insert(child,entity,indent+'\t');
  };
  const framed=target.properties.definition?.structure && target.properties.definition.members?.length;
  const parent=target.properties.definition && acceptsContent(target) && !target.properties.definition.structure
    ? target.properties.entity : undefined;
  for (const node of excerptNodes(text)) insert(node,parent,framed ? target.node.indent : target.node.indent+'\t');
  const body=doc.workingSource.split(newline);
  body.splice(target.node.endLine+1,0,...lines);
  let next=finishWorkshop(body.join(newline),doc);
  if (group) {
    const d=group.properties.definition!;
    const updated=readWorkshop(next);
    const after=updated.definitions.get(group.properties.entity)!;
    const children=new Set(after.node.children.map(n=>n.line));
    const implicit=new Set(updated.cards.filter(c=>children.has(c.node.line)).map(c=>c.properties.placement));
    next=reviseDefinition(next,group.properties.entity,{
      members:[...d.members ?? [],...added.filter(id=>!implicit.has(id))],collapsed:undefined,
    });
  }
  return {source:next,first:added[0]};
}

function excerptText(plain:string,html:string) {
  if (html && (!plain || (/zotero:\/\//i.test(html) && !getPrimaryZoteroLink(plain)))) {
    const converted=htmlToMarkdown(html);
    if (converted.trim() && (!plain || getPrimaryZoteroLink(converted))) return converted;
  }
  return plain;
}

/** Called only in response to an explicit paste button / menu action. */
export async function readExcerpt(clipboard:Clipboard) {
  if (typeof clipboard.read==='function') {
    try {
      for (const item of await clipboard.read()) {
        const get=async (type:string)=>item.types.includes(type) ? (await item.getType(type)).text() : '';
        const text=excerptText(await get('text/markdown') || await get('text/plain'),await get('text/html'));
        if (text.trim()) return text;
      }
    } catch { /* Some platforms expose only readText for this gesture. */ }
  }
  return clipboard.readText();
}

export function registerExcerptPaste(controls:Component,map:HTMLElement,selection:()=>string|undefined,
  paste:(placement:string,text:string)=>void) {
  const editable='input,textarea,select,.cm-editor,[contenteditable=true]';
  const content=(data:DataTransfer)=>excerptText(data.getData('text/markdown') || data.getData('text/plain'),data.getData('text/html'));
  controls.registerDomEvent(map,'paste',event=>{
    const at=selection();
    if (!at || !event.clipboardData || (event.target as Element).closest(editable)) return;
    event.preventDefault();
    event.stopPropagation();
    paste(at,content(event.clipboardData));
  });
  const receiver=(event:DragEvent)=>{
    const target=event.target as Element;
    const data=event.dataTransfer;
    if (!data || data.types.includes('Files') || !data.types.some(t=>t==='text/plain'||t==='text/html'||t==='text/markdown') || target.closest(editable)) return;
    return target.closest<HTMLElement>('[data-card-placement]');
  };
  let marked:HTMLElement|undefined;
  const clear=()=>{marked?.removeClass('is-excerpt-target');marked=undefined;};
  controls.registerDomEvent(map,'dragover',event=>{
    const card=receiver(event);
    if (marked!==card) clear();
    if (!card) return;
    event.preventDefault();
    event.stopPropagation();
    marked=card;
    card.addClass('is-excerpt-target');
    event.dataTransfer!.dropEffect='copy';
  });
  controls.registerDomEvent(map,'dragleave',event=>{
    if (marked && !marked.contains(event.relatedTarget as Node|null)) clear();
  });
  controls.registerDomEvent(map,'drop',event=>{
    clear();
    const at=receiver(event)?.dataset.cardPlacement;
    if (!at) return;
    event.preventDefault();
    event.stopPropagation();
    paste(at,content(event.dataTransfer!));
  });
  controls.register(clear);
}
