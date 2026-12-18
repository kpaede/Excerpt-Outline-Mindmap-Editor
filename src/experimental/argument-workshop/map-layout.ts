import type { Box } from './connection-route';
import { frameLayout } from './frame-layout';
import { packCategories, folderPorts } from './category-layout';
import { jointGroups, endpoint } from './joint-layout';
import { arrangeTrees } from './tree-arrangement';
import dagre from 'dagre';
import type { WorkshopSnapshot } from './controller';
import type { ProjectedEdge } from './projection';


export const cardHeight = 96;

export type MapCard = WorkshopSnapshot['graph']['cards'][number];
export interface Point { x: number; y: number }
export interface PositionedCard extends Point { card: MapCard; width: number; height: number }
export interface PositionedEdge extends ProjectedEdge { reply?: boolean; points: Point[]; labelAt: Point }
export type MapLayout = ReturnType<typeof layoutWorkshop>;



function cardSize(card: MapCard, cardWidth: number): Pick<PositionedCard, 'width' | 'height'> {
  cardWidth = card.definition?.width ?? cardWidth;
  if (card.definition?.collapsed) return { width: cardWidth, height: 126 };
  if (!card.markdown) return { width: cardWidth, height: cardHeight };
  const rows = card.markdown.split('\n').reduce((total, line) => total + Math.max(1, Math.ceil(line.length / Math.max(8, (cardWidth - 28) / 7))), 0);
  const details = card.definition?.label || card.draft || card.definition?.sourceType ||
    Object.keys(card.definition?.assessment ?? {}).length ? 24 : 0;
  const category = card.definition?.kind === 'category';
  return { width: cardWidth, height: Math.max(category ? 68 : cardHeight, rows * 21 + (category ? 54 : 65) + details) };
}

// Dagre intersects the direct line with the box. A right-angle connector
// needs a port on the facing side to keep its arrowhead outside the card.
function orthogonalPorts(points: Point[], from: PositionedCard, to: PositionedCard, horizontal: boolean) {
  function port(card: PositionedCard, other: PositionedCard, point: Point): Point {
    const inset = (n: number, start: number, size: number) => Math.max(start + 12, Math.min(start + size - 12, n));
    return horizontal
      ? { x: card.x + (other.x > card.x ? card.width : 0), y: inset(point.y, card.y, card.height) }
      : { x: inset(point.x, card.x, card.width), y: card.y + (other.y > card.y ? card.height : 0) };
  }
  points[0] = port(from, to, points[0]);
  points[points.length - 1] = port(to, from, points[points.length - 1]);
}

export function layoutWorkshop(snapshot: WorkshopSnapshot, expanded?: string, measured?: ReadonlyMap<string, number>) {
  const { document, settings } = snapshot;
  const hidden = new Map<string, string>();
  let frame: { end: number; placement: string } | undefined;
  for (const { properties: p, node } of document.cards) {
    if (frame && node.line <= frame.end) hidden.set(p.placement, frame.placement);
    else if (p.definition?.structure && !p.definition.members?.length && p.definition.collapsed && p.placement !== expanded) {
      frame = { end: node.endLine, placement: p.placement };
    }
  }
  const graph = {
    cards: snapshot.graph.cards.filter(card => card.definition?.kind !== 'essay' && !hidden.has(card.placement)),
    edges: snapshot.graph.edges.filter(edge => edge.kind !== 'essay-for'),
  };
  const { nodeWidth: cardWidth, spacingFactor, rankDir, edgeStyle } = settings;
  const horizontal = rankDir === 'LR' || rankDir === 'RL';
  const sizes = new Map(graph.cards.map(card => [card.placement, cardSize(card, cardWidth)]));
  for (const [id, size] of sizes) {
    const height = measured?.get(id);
    if (height) size.height = height;
  }
  const { groups, owners } = jointGroups(snapshot, sizes, horizontal, expanded);
  const folders = packCategories(snapshot, sizes, horizontal, groups, owners, expanded);
  const owner = (id: string) => {
    while (owners.has(id)) id = owners.get(id)!;
    return id;
  };
  const byEntity = new Map(Array.from(document.definitions, ([id, card]) => [id, card.properties.placement]));
  for (const [entity, placement] of byEntity) byEntity.set(entity, hidden.get(placement) ?? placement);
  const visible = new Set(graph.cards.map(c=>c.placement));
  const overlays = new Set(graph.cards.filter(c=>c.definition?.members?.some(key=>visible.has(key))).map(c=>c.placement));
  const automatic = graph.cards.filter(card => !overlays.has(card.placement) && !owners.has(card.placement));
  const layout = new dagre.graphlib.Graph({ multigraph: true });
  // EOME ranks run from the root to the children, argumentative arrows point back.
  const rankdir = ({ TB: 'BT', BT: 'TB', LR: 'RL', RL: 'LR' } as const)[rankDir];
  layout.setGraph({ rankdir, ranksep: settings.rankSep * spacingFactor, nodesep: settings.nodeSep * spacingFactor,
    edgesep: settings.edgeSep, ranker: settings.ranker, ...(settings.align ? { align: settings.align } : {}), marginx: 32, marginy: 68 });
  const routes: { source: string; target: string; key: string }[] = [];
  layout.setDefaultEdgeLabel(() => ({}));
  for (const id of overlays) sizes.delete(id);
  for (const card of automatic) layout.setNode(card.placement, { ...groups.get(card.placement) ?? sizes.get(card.placement)! });
  const edges: { edge: ProjectedEdge & { reply?: boolean }; source: string; target: string }[] = [];
  for (const edge of graph.edges) {
    const source = byEntity.get(edge.source);
    const target = byEntity.get(edge.target);
    if (source && target && sizes.has(source) && sizes.has(target) && owner(source) !== owner(target)) {
      const reply = edge.kind === 'attack' && document.definitions.get(edge.source)?.properties.definition?.role === 'reply';
      edges.push({ edge: { ...edge, reply }, source, target });
    }
  }
  const parents = new Map<string,string>();
  const children = new Map<string,string[]>();
  const branches: { child: string; parent: string; key: string }[] = [];
  const outgoing = new Set<string>();
  const relations = snapshot.relations ?? [];
  // Only the Markdown tree determines ranks. Explicit connections are
  // drawn afterwards, including links between roots or to another link.
  const connected = new Set<string>();
  for (const r of relations) {
    if (r.onRelation) continue;
    const target = byEntity.get(r.target);
    for (const from of [r.source,...r.participants]) {
      const source = byEntity.get(from);
      if (source && target) {
        connected.add(source + ':' + target);
        connected.add(target + ':' + source);
      }
    }
  }
  for (const { source, target, edge } of edges) {
    routes.push({ source: owner(source), target: owner(target), key: edge.id });
    layout.setEdge(owner(source), owner(target), { width: edge.label.length * 7 + 12, height: 18, labelpos: 'c' }, edge.id);
    outgoing.add(source);
    if (folders.has(owner(source))) outgoing.add(owner(source));
  }
  const byLine = new Map(document.cards.filter(card => sizes.has(card.properties.placement)).map(card => [card.node.line, card.properties.placement]));
  for (const { node, properties } of document.cards) {
    if (!sizes.has(properties.placement)) continue;
    for (const child of node.children) {
      const placement = byLine.get(child.line);
      if (placement) {
        parents.set(placement,properties.placement);
        const siblings=children.get(properties.placement) ?? [];
        siblings.push(placement);
        children.set(properties.placement,siblings);
      }
      if (!placement ||
        (outgoing.has(placement) && properties.definition?.kind !== 'category')) continue;
      if (owner(placement) === owner(properties.placement)) continue;
      const key = `${properties.placement}:${placement}`;
      // Structural branches establish the reading order but assert no relation.
      routes.push({ source: owner(placement), target: owner(properties.placement), key });
      layout.setEdge(owner(placement), owner(properties.placement), {weight:1,height:36,width:18,labelpos:"c"},key);
      if (connected.has(key)) continue;
      branches.push({ child: placement, parent: properties.placement, key });
    }
  }
  const placed = new Map<string, PositionedCard>();
  if (automatic.length) {
    dagre.layout(layout);
    arrangeTrees(layout, automatic.map(card => card.placement), routes, settings.headingTreeLayout === 'horizontal', 30 + settings.nodeSep * spacingFactor);
    for (const card of automatic) {
      const { x, y, width, height } = layout.node(card.placement);
      placed.set(card.placement, { card, x: x - width / 2, y: y - height / 2, width, height });
    }
  }
  const cardsById = new Map(graph.cards.map(card => [card.placement, card]));
  let minX = -18, minY = 0, maxX = cardWidth + 44, maxY = 300;
  for (const card of placed.values()) {
    minX = Math.min(minX, card.x - 22);
    minY = Math.min(minY, card.y - 24);
    maxX = Math.max(maxX, card.x + card.width + 22);
    maxY = Math.max(maxY, card.y + card.height + 36);
  }
  for (const { edge, source, target } of edges) {
    const routed = layout.edge(owner(source), owner(target), edge.id);
    for (const point of routed.points) {
      minX = Math.min(minX, point.x - 24);
      minY = Math.min(minY, point.y - 24);
      maxX = Math.max(maxX, point.x + 24);
      maxY = Math.max(maxY, point.y + 24);
    }
  }
  const moved = new Set<string>();
  const pending = [...placed.keys()];
  while (pending.length) {
    const id = pending.pop()!;
    const group = groups.get(id);
    if (!group) continue;
    const origin = placed.get(id)!;
    for (const member of group.members) {
      const offset = group.offsets.get(member)!;
      const { width, height } = groups.get(member) ?? sizes.get(member)!;
      placed.set(member, {card:cardsById.get(member)!,width,height,x:origin.x + offset.x,y:origin.y + offset.y});
      pending.push(member);
    }
  }
  const routeOwners = new Map([...placed.keys()].map(id=>[id,owner(id)]));

  const positionedFrames = snapshot.frames.order.filter(({id})=>overlays.has(id));
  if (positionedFrames.length) frameLayout(snapshot,placed,groups,owners,folders,hidden,byEntity,moved,expanded,measured);
  if (positionedFrames.length) {
    for (const {id} of positionedFrames) {
      const frame = placed.get(id);
      if (!frame) continue;
      minX = Math.min(minX,frame.x-28);
      minY = Math.min(minY,frame.y-4);
      maxX = Math.max(maxX,frame.x+frame.width+28);
      maxY = Math.max(maxY,frame.y+frame.height+4);
    }
  }
  for (const id of moved) {
    const item = placed.get(id);
    if (!item) continue;
    minX = Math.min(minX,item.x-12);
    maxX = Math.max(maxX,item.x+item.width+12);
    minY = Math.min(minY,item.y-12);
    maxY = Math.max(maxY,item.y+item.height+12);
  }
  for (const item of placed.values()) { item.x -= minX; item.y -= minY; }
  const positionedEdges: PositionedEdge[] = [];
  for (const { edge, source, target } of edges) {
    const from = placed.get(byEntity.get(edge.source) ?? source);
    const to = placed.get(byEntity.get(edge.target) ?? target);
    if (!from || !to || from === to) continue;
    if (!moved.has(source) && !moved.has(target) && routeOwners.get(source) === source && routeOwners.get(target) === target && from.card.placement === source && to.card.placement === target) {
      const routed = layout.edge(source, target, edge.id);
      const middle = routed.points[Math.floor(routed.points.length / 2)];
      positionedEdges.push({ ...edge, points: routed.points.map(point => ({ x: point.x - minX, y: point.y - minY })),
        labelAt: { x: (routed.x ?? middle.x) - minX, y: (routed.y ?? middle.y) - minY + 4 } });
      continue;
    }
    const [start, end] = folders.has(owner(source)) && !overlays.has(owner(source)) && placed.has(owner(source)) && owners.has(source)
      ? folderPorts(placed.get(owner(source))!, from, to, horizontal)
      : [endpoint(from, to), endpoint(to, from)];
    positionedEdges.push({ ...edge, points: [start, end], labelAt: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 - 7 } });
  }
  const guides = branches.filter(({child,parent})=>placed.has(child) && placed.has(parent)).map(({ child, parent, key }) => {
    if (moved.has(child) || moved.has(parent)) {
      const a = placed.get(child)!, b = placed.get(parent)!;
      return { child,parent,points:[endpoint(a,b),endpoint(b,a)] };
    }
    const points = layout.edge(routeOwners.get(child)!, routeOwners.get(parent)!, key).points.map(point => ({ x: point.x - minX, y: point.y - minY }));
    return { child, parent, points };
  });
  if (edgeStyle === 'orthogonal') {
    for (const edge of positionedEdges) {
      const id = byEntity.get(edge.source)!;
      if (owners.has(id) && folders.has(owner(id))) continue;
      orthogonalPorts(edge.points, placed.get(id)!, placed.get(byEntity.get(edge.target)!)!, horizontal);
    }
    for (const guide of guides) orthogonalPorts(guide.points, placed.get(guide.child)!, placed.get(guide.parent)!, horizontal);
  }
  return { cards: placed, bindings:snapshot.bindings, edgeRadius: settings.edgeRadius, edgeCurve:settings.edgeCurve, edgeTurn:settings.edgeTurn, parents, children, frameObstacles:new Map<string,Box[]>(), relations, hidden, edges: positionedEdges, guides, groups, owners, folders, byEntity, cardWidth, horizontal, edgeStyle,
    width: Math.ceil(maxX - minX), height: Math.ceil(maxY - minY), origin: { x: minX, y: minY } };
}
