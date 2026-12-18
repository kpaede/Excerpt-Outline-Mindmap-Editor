import { sameLine } from './line-style';
import type { WorkshopSnapshot } from './controller';
import { acceptsContent, type LandscapeCard, type Destination } from './landscape';
import { gloss, toolLabel, type ToolChoice } from './vocabulary';

export type ToolDrag = { type: 'tool'; tool: ToolChoice; from?: string };
export type ToolDrop = ToolDrag & LandscapeCard;
export interface ToolPreview { label: string; plan?: ToolDrop }

export function planTool(snapshot: WorkshopSnapshot, subject: ToolDrag, dest: Destination): ToolPreview {
  const { tool, from } = subject;
  const p = tool.predicate;
  const plan: ToolDrop = { ...subject, destination: dest };
  if (dest.kind === 'free') return from ? { label: 'Auf ein Ziel ziehen' } : { label: toolLabel({ content: tool.content }) + ' als Hauptkarte anlegen', plan };
  const target = snapshot.document.definitions.get(dest.id);
  if (from === dest.id) return { label: 'Anderes Ziel wählen' };
  if (dest.kind === 'member') {
    return target?.properties.definition?.structure ? { label: 'Als Mitglied aufnehmen', plan } : { label: 'Gruppe wählen' };
  }
  if (from && !acceptsContent(snapshot.document.definitions.get(from))) return { label: 'Nur als Gruppenmitglied ablegen' };
  if (dest.kind === 'join') {
    const relation = snapshot.relations.find(r => r.id === dest.id);
    if (!relation || (from && (relation.participants.includes(from) || from === relation.source || from === relation.target))) return { label: 'Bereits beteiligt' };
    if (p && (p.family !== relation.family || (p.subtype && p.subtype !== relation.subtype) || p.direction !== relation.direction || !sameLine(p,relation))) return { label: 'Abweichende Beziehung · „Ohne“ übernimmt die vorhandene Schiene' };
    return { label: 'Gemeinsam · ' + gloss(relation), plan };
  }
  if (!p && !from && dest.kind === 'card') return {
    label:target?.properties.definition?.structure ? 'Als Mitglied aufnehmen' : 'Als Unterkarte einfügen',plan,
  };
  if (!p) return { label: 'Wähle eine Beziehung.' };
  if (dest.kind === 'card' && !acceptsContent(target)) return { label: 'Zur Gruppe über den Mitgliederanschluss hinzufügen' };
  if (dest.kind==='card' && from) {
    const child=snapshot.bindings.childOfPair(from,dest.id);
    const primary=child && !snapshot.bindings.primary.has(child);
    return {label:(primary ? 'Elternbeziehung' : 'Querverbindung')+' · '+gloss(p),plan};
  }
  if (dest.kind === 'relation' && p.family === 'critique') return { label: 'Beziehung kritisieren · ' + gloss(p), plan };
  return { label: (from ? 'Verbinden' : toolLabel(tool)) + ' · ' + gloss(p) + (dest.kind === 'relation' ? ' · Bezug auf Beziehung' : ''), plan };
}
