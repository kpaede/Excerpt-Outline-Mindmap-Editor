import { t } from '../../i18n';
import type { ContentType, Structure, Relation } from './vocabulary';
/** Durable data for the optional argument workshop profile. */
import type { OutlineNode } from '../../utils/outline';

export const kinds = ['statement', 'argument', 'inference', 'source', 'comment', 'criterion', 'essay', 'category', 'note'] as const;
export type Kind = typeof kinds[number];
export const linkKinds = ['support', 'attack', 'undercut', 'evidence', 'annotation', 'assesses', 'essay-for'] as const;
export type LinkKind = typeof linkKinds[number];
export interface Link {
  id: string;
  kind: LinkKind;
  caption?: string;
  target: string;
  [key: string]: unknown;
}
export interface Feedback { id?: string; done?: boolean; text: string; verdict?: 'positive' | 'needs-work' | 'problem' }
export type MemberRole = 'premise' | 'conclusion' | 'initial' | 'moment' | 'result';
export const roleKeys: MemberRole[] = ['premise','conclusion','initial','moment','result'];
export interface Definition {
  content?: ContentType;
  caption?: string;
  subtype?: string;
  classifications?: string[];
  structure?: Structure;
  members?: string[];
  memberRoles?: Partial<Record<MemberRole,string[]>>;
  relations?: Relation[];
  summary?: string;
  citation?: string;
  context?: string;
  collapsed?: boolean;
  width?: number;
  comments?: Feedback[];
  essayPart?: 'introduction' | 'conclusion';
  ignoredChecks?: string[];
  kind: Kind;
  label: string;
  role?: 'thesis' | 'objection' | 'reply';
  stance?: 'support' | 'attack' | 'reply';
  premises?: string[];
  conclusion?: string;
  inferences?: string[];
  links?: Link[];
  sourceType?: string;
  assessment?: { acceptance?: string; strength?: string; reliability?: string };
  [key: string]: unknown;
}
export interface Properties {
  placement: string;
  entity: string;
  definition?: Definition;
  draft?: boolean;
  /** View data, deliberately distinct from the semantic definition. */
  offset?: { x: number; y: number };
  position?: { x: number; y: number };
  [key: string]: unknown;
}
export interface Card {
  node: OutlineNode;
  markdown: string;
  properties: Properties;
}
export interface WorkshopDocument {
  source: string;
  workingSource: string;
  implicitFormat: boolean;
  roots: OutlineNode[];
  cards: Card[];
  definitions: Map<string, Card>;
}

export function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function id(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z][a-z0-9-]*$/i.test(value);
}
function ids(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(id) && new Set(value).size === value.length;
}

export function validateProperties(value: unknown): asserts value is Properties {
  if (!record(value) || !id(value.placement) || !id(value.entity)) throw new Error(t("Invalid durable identity.", "Ungültige dauerhafte Kennung."));
  if (value.draft !== undefined && typeof value.draft !== 'boolean') throw new Error(t("Invalid draft flag.", "Ungültige Entwurfsmarkierung."));
  if (value.offset !== undefined && (value.position !== undefined || !record(value.offset) ||
    !Number.isSafeInteger(value.offset.x) || !Number.isSafeInteger(value.offset.y))) throw new Error(t("Invalid move.", "Ungültige Verschiebung."));
  if (value.position !== undefined && (!record(value.position) ||
    typeof value.position.x !== 'number' || !Number.isFinite(value.position.x) ||
    typeof value.position.y !== 'number' || !Number.isFinite(value.position.y))) throw new Error(t("Invalid position.", "Ungültige Position."));
  if (value.definition === undefined) return;
  const d = value.definition;
  if (!record(d) || !kinds.includes(d.kind as Kind) || typeof d.label !== 'string') throw new Error(t("Unknown element kind or invalid label; read only.", "Unbekannter Elementtyp oder ungültige Beschriftung. Nur Lesen möglich."));
  if (d.kind === 'inference') {
    if (!ids(d.premises) || !d.premises.length || !id(d.conclusion)) throw new Error(t("Inference needs explicit premises and conclusion.", "Ein Schluss braucht explizite Prämissen und eine Konklusion."));
  } else if (d.premises !== undefined || d.conclusion !== undefined) throw new Error(t("Only inferences have premises/conclusion.", "Nur Schlüsse haben Prämissen und eine Konklusion."));
  if (d.essayPart !== undefined && (d.kind !== 'essay' || (d.essayPart !== 'introduction' && d.essayPart !== 'conclusion'))) throw new Error(t("Invalid essay section.", "Ungültiger Essayabschnitt."));
  if (d.ignoredChecks !== undefined && !ids(d.ignoredChecks)) throw new Error(t("Invalid review rules.", "Ungültige Prüfregeln."));
  if (d.comments !== undefined && (!Array.isArray(d.comments) || d.comments.some(entry => !record(entry) ||
      (entry.id !== undefined && !id(entry.id)) || (entry.done !== undefined && typeof entry.done !== 'boolean') ||
      typeof entry.text !== 'string' || (!entry.text.trim() && !entry.id) || entry.text.includes('\r') ||
      (entry.verdict !== undefined && entry.verdict !== 'positive' && entry.verdict !== 'needs-work' && entry.verdict !== 'problem')))) {
    throw new Error(t("Invalid comment.", "Ungültiger Kommentar."));
  }
  if (d.stance !== undefined && (d.kind !== 'inference' || typeof d.stance !== 'string' || !['support', 'attack', 'reply'].includes(d.stance))) throw new Error(t("Invalid inference role.", "Ungültige Schlussrolle."));
  if (d.inferences !== undefined && (d.kind !== 'argument' || !ids(d.inferences))) throw new Error(t("Invalid argument reconstruction.", "Ungültige Argumentrekonstruktion."));
  if (d.role !== undefined && (d.kind !== 'statement' || typeof d.role !== 'string' || !['thesis', 'objection', 'reply'].includes(d.role))) throw new Error(t("Invalid statement role.", "Ungültige Aussagenrolle."));
  if (d.sourceType !== undefined && (d.kind !== 'source' || typeof d.sourceType !== 'string')) throw new Error(t("Invalid source type.", "Ungültige Quellenart."));
  if (d.assessment !== undefined) {
    if (!record(d.assessment)) throw new Error(t("Invalid assessment.", "Ungültige Bewertung."));
    for (const [facet, result] of Object.entries(d.assessment)) {
      const expected = { acceptance: 'statement', strength: 'inference', reliability: 'source' }[facet];
      const branch = facet === 'strength' && (d.kind === 'statement' || d.kind === 'argument');
      if ((!branch && expected !== d.kind) || typeof result !== 'string') throw new Error(t("Assessment facet does not match element kind.", "Bewertungsdimension passt nicht zum Elementtyp."));
    }
  }
  if (d.links !== undefined) {
    if (!Array.isArray(d.links)) throw new Error(t("Invalid links.", "Ungültige Verweise."));
    for (const link of d.links) {
      if (!record(link) || !id(link.id) || !id(link.target) || !linkKinds.includes(link.kind as LinkKind)) throw new Error(t("Unknown or invalid relation; read only.", "Unbekannte oder ungültige Beziehung. Nur Lesen möglich."));
    }
  }
}
