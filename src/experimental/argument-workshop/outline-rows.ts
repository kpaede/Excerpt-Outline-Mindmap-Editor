import { term } from './terms';
import { t } from '../../i18n';
import { gloss, type Family } from './vocabulary';
import { categoryOwner } from './grouping';
import { sourceLabel } from './source-types';
import type { WorkshopSnapshot } from './controller';
import type { MapCard } from './map-layout';
import type { ProjectedEdge } from './projection';
import { cardDetails, cardTitle } from './map-render';

export function orderedArguments(snapshot: WorkshopSnapshot, groups = false): { card: MapCard; depth: number }[] {
  const defs = snapshot.document.definitions;
  const cards = new Map(snapshot.graph.cards.filter(card => defs.get(card.entity)?.properties.placement === card.placement)
    .map(card => [card.entity, card]));
  const included = ['statement', 'argument', 'inference'];
  if (groups) included.push('category');
  const logical = [...cards.values()].filter(card => !card.draft && !card.definition?.members?.length && included.includes(card.definition?.kind ?? ''));
  const incoming = new Map<string, string[]>();
  const linked = new Set<string>();
  const children = new Set<string>();
  const add = (target: string, source: string) => {
    children.add(source);
    const list = incoming.get(target) ?? [];
    list.push(source); incoming.set(target, list);
  };
  const byLine = new Map(snapshot.document.cards.map(card => [card.node.line, card]));
  const grouped = new Set<string>();
  if (groups) for (const { properties, node } of snapshot.document.cards) {
    if (properties.definition?.kind !== 'category') continue;
    for (const child of node.children) {
      const entry = byLine.get(child.line)?.properties;
      if (entry?.definition) grouped.add(entry.entity);
    }
  }
  for (const edge of snapshot.graph.edges) {
    if (edge.layer === 'work' || grouped.has(edge.source)) continue;
    add(edge.target, edge.source);
    linked.add(edge.source);
  }

  for (const { properties, node } of snapshot.document.cards) {
    if (!properties.definition || !included.includes(properties.definition.kind)) continue;
    for (const child of node.children) {
      const entry = byLine.get(child.line)?.properties;
      if (entry?.definition && included.includes(entry.definition.kind) && !linked.has(entry.entity)) add(properties.entity, entry.entity);
    }
  }
  // Structural and explicit children share the same Markdown ordering. For a
  // separately declared set of premises, keep the order of the inference.
  for (const [parent, ids] of incoming) {
    const owner = defs.get(parent);
    if (!owner || (owner.properties.definition?.kind === 'inference' && !owner.node.children.length)) continue;
    ids.sort((a, b) => defs.get(a)!.node.line - defs.get(b)!.node.line);
  }
  const ordered: { card: MapCard; depth: number }[] = [];
  const visited = new Set<string>();
  const walk = (card: MapCard, depth: number) => {
    const stack = [{ card, depth }];
    while (stack.length) {
      const current = stack.pop()!;
      if (visited.has(current.card.entity) || current.card.draft) continue;
      visited.add(current.card.entity);
      ordered.push(current);
      const children = (incoming.get(current.card.entity) ?? []).map(id => cards.get(id)).filter((child): child is MapCard => !!child);
      for (const child of children.reverse()) stack.push({ card: child, depth: current.depth + 1 });
    }
  };
  for (const card of logical) if (!groups && card.definition?.role === 'thesis' && !children.has(card.entity)) walk(card, 0);
  for (const card of logical) if (!children.has(card.entity)) walk(card, 0);
  for (const card of logical) walk(card, 0);
  return ordered;
}

export interface OutlineRow {
  card: MapCard;
  depth: number;
  number: string;
  role: string;
  title: string;
  relation?: ProjectedEdge['kind'];
  family?: Family;
  other: { label: string; placement: string }[];
}

/** One row per placement. The spanning tree explains one edge, extra targets stay navigable. */
export function outlineRows(snapshot: WorkshopSnapshot): OutlineRow[] {
  const { graph, document } = snapshot;
  const canonical = new Map(graph.cards.filter(card => document.definitions.get(card.entity)?.properties.placement === card.placement)
    .map(card => [card.entity, card]));
  const outgoing = new Map<string, ProjectedEdge[]>();
  const attached = new Map<string, MapCard[]>();
  for (const edge of graph.edges) {
    const list = outgoing.get(edge.source) ?? [];
    list.push(edge);
    outgoing.set(edge.source, list);
    const child = canonical.get(edge.source);
    if (child && edge.layer === 'work' && child.definition?.kind !== 'essay') {
      const children = attached.get(edge.target) ?? [];
      children.push(child);
      attached.set(edge.target, children);
    }
  }
  const byRelation = new Map(snapshot.relations.map(r => [r.id, r]));
  const participants = new Map<string, WorkshopSnapshot['relations']>();
  for (const r of snapshot.relations) for (const member of [r.source, ...r.participants]) {
    const list = participants.get(member) ?? [];
    list.push(r);
    participants.set(member, list);
  }
  const rows: OutlineRow[] = [];
  const seen = new Set<string>();
  let parked = 0;
  const add = (card: MapCard, depth: number, number: string, parent?: string) => {
    if (seen.has(card.placement)) return;
    seen.add(card.placement);
    const reference = canonical.get(card.entity) !== card;
    const links = reference ? [] : outgoing.get(card.entity) ?? [];
    const folder = parent ? document.definitions.get(parent) : undefined;
    const owner = folder?.properties.definition?.kind === 'category' ? categoryOwner(document, folder)?.properties.entity : undefined;
    const primary = links.find(edge => edge.target === parent || (owner && edge.target === owner));
    const other = links.filter(edge => edge !== primary).map(edge => {
      const target = canonical.get(edge.target)!;
      return { placement: target.placement, label: edge.label + ' → ' + cardTitle(target) };
    });
    const relations = reference ? [] : participants.get(card.entity) ?? [];
    for (const r of relations) {
      const parent = r.onRelation && byRelation.get(r.target);
      const target = canonical.get(parent ? parent.source : r.target);
      if (!target) continue;
      const arrow = { forward: '→', backward: '←', both: '↔', symmetric: '—' }[r.direction];
      other.push({ placement: target.placement, label: (r.participants.length ? t("Jointly · ", "Gemeinsam · ") : '') +
        gloss(r) + ' ' + arrow + ' ' + (parent ? t("Relation “", "Beziehung „") + gloss(parent) + '“' : cardTitle(target)) });
    }
    const kind = primary?.kind;
    const role = card.draft ? t("Draft", "Entwurf") : reference && card.definition ? t("Reference", "Verweis")
      : kind === 'premise' ? t("Premise", "Prämisse") : kind === 'attack' && !card.definition?.role ? t("Objection", "Einwand")
      : kind === 'support' && card.definition?.kind === 'statement' ? t("Reason", "Grund")
      : sourceLabel(card.definition?.sourceType ?? '') || cardDetails(card).split(' · ')[0];
    const title = card.markdown.split('\n')[0].trim() || card.definition?.label ||
      (card.definition?.members?.length ? card.definition.members.length + t(" cards", " Karten") : card.definition?.premises ? cardTitle(card) : '…');
    const stance = card.definition?.stance;
    const subtype = card.definition?.kind==='argument' ? undefined : card.definition?.subtype;
    const memberRole = snapshot.frames.roles.get(card.placement);
    rows.push({ card, depth, number: card.draft ? 'P' + ++parked : number, role: [card.definition?.caption || (subtype ? term(subtype) : role),memberRole].filter(Boolean).join(' · '), title, family: relations[0]?.family,
      relation: stance === 'reply' ? 'attack' : stance ?? kind, other });
    if (!reference) {
      for (const child of attached.get(card.entity) ?? []) add(child, depth + 1, '', card.entity);
    }
  };
  const ordered = orderedArguments(snapshot, true);
  const singleRoot = ordered.filter(item => item.depth === 0).length === 1;
  const path: number[] = [];
  const parents: string[] = [];
  for (const { card, depth } of ordered) {
    path.length = depth + 1;
    path[depth] = (path[depth] ?? 0) + 1;
    add(card, depth, path.slice(singleRoot ? 1 : 0).join('.'), parents[depth - 1]);
    parents[depth] = card.entity;
  }
  for (const card of graph.cards) {
    if (card.definition?.kind !== 'essay') add(card, 0, '');
  }
  return rows;
}

export interface OutlineOptions { numbers: boolean; labels: boolean; indent: boolean; colour: boolean }

export function outlineText(rows: OutlineRow[], options: OutlineOptions): string {
  return rows.map(({ card, depth, number, role, title, other }) => {
    const prefix = options.indent ? '\t'.repeat(depth) : '';
    const name = [options.numbers && number, options.labels && role, card.markdown || title].filter(Boolean).join(' ');
    return prefix + name.replace(/\n/g, '\n' + prefix + '  ') + other.map(link => '\n' + prefix + '  ' + link.label).join('');
  }).join('\n');
}
