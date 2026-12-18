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
  if (!record(value) || !id(value.placement) || !id(value.entity)) throw new Error('Invalid durable identity.');
  if (value.draft !== undefined && typeof value.draft !== 'boolean') throw new Error('Invalid draft flag.');
  if (value.offset !== undefined && (value.position !== undefined || !record(value.offset) ||
    !Number.isSafeInteger(value.offset.x) || !Number.isSafeInteger(value.offset.y))) throw new Error('Ungültige Verschiebung.');
  if (value.position !== undefined && (!record(value.position) ||
    typeof value.position.x !== 'number' || !Number.isFinite(value.position.x) ||
    typeof value.position.y !== 'number' || !Number.isFinite(value.position.y))) throw new Error('Invalid position.');
  if (value.definition === undefined) return;
  const d = value.definition;
  if (!record(d) || !kinds.includes(d.kind as Kind) || typeof d.label !== 'string') throw new Error('Unknown element kind or invalid label; read only.');
  if (d.kind === 'inference') {
    if (!ids(d.premises) || !d.premises.length || !id(d.conclusion)) throw new Error('Inference needs explicit premises and conclusion.');
  } else if (d.premises !== undefined || d.conclusion !== undefined) throw new Error('Only inferences have premises/conclusion.');
  if (d.essayPart !== undefined && (d.kind !== 'essay' || (d.essayPart !== 'introduction' && d.essayPart !== 'conclusion'))) throw new Error('Ungültiger Essayabschnitt.');
  if (d.ignoredChecks !== undefined && !ids(d.ignoredChecks)) throw new Error('Ungültige Prüfregeln.');
  if (d.comments !== undefined && (!Array.isArray(d.comments) || d.comments.some(entry => !record(entry) ||
      (entry.id !== undefined && !id(entry.id)) || (entry.done !== undefined && typeof entry.done !== 'boolean') ||
      typeof entry.text !== 'string' || (!entry.text.trim() && !entry.id) || entry.text.includes('\r') ||
      (entry.verdict !== undefined && entry.verdict !== 'positive' && entry.verdict !== 'needs-work' && entry.verdict !== 'problem')))) {
    throw new Error('Ungültiger Kommentar.');
  }
  if (d.stance !== undefined && (d.kind !== 'inference' || typeof d.stance !== 'string' || !['support', 'attack', 'reply'].includes(d.stance))) throw new Error('Ungültige Schlussrolle.');
  if (d.inferences !== undefined && (d.kind !== 'argument' || !ids(d.inferences))) throw new Error('Invalid argument reconstruction.');
  if (d.role !== undefined && (d.kind !== 'statement' || typeof d.role !== 'string' || !['thesis', 'objection', 'reply'].includes(d.role))) throw new Error('Invalid statement role.');
  if (d.sourceType !== undefined && (d.kind !== 'source' || typeof d.sourceType !== 'string')) throw new Error('Invalid source type.');
  if (d.assessment !== undefined) {
    if (!record(d.assessment)) throw new Error('Invalid assessment.');
    for (const [facet, result] of Object.entries(d.assessment)) {
      const expected = { acceptance: 'statement', strength: 'inference', reliability: 'source' }[facet];
      const branch = facet === 'strength' && (d.kind === 'statement' || d.kind === 'argument');
      if ((!branch && expected !== d.kind) || typeof result !== 'string') throw new Error('Assessment facet does not match element kind.');
    }
  }
  if (d.links !== undefined) {
    if (!Array.isArray(d.links)) throw new Error('Invalid links.');
    for (const link of d.links) {
      if (!record(link) || !id(link.id) || !id(link.target) || !linkKinds.includes(link.kind as LinkKind)) throw new Error('Unknown or invalid relation; read only.');
    }
  }
}
