import type dagre from 'dagre';
type Graph = InstanceType<typeof dagre.graphlib.Graph>;
import type { Point } from './map-layout';

/** Pack disconnected EOME trees in document order. */
export function arrangeTrees(layout: Graph, ids: string[], links: { source: string; target: string; key: string }[],
  horizontal: boolean, gap: number): void {
  const neighbors = new Map(ids.map(id => [id, [] as string[]]));
  for (const { source, target } of links) {
    neighbors.get(source)!.push(target);
    neighbors.get(target)!.push(source);
  }
  const offsets = new Map<string, Point>();
  let cursor = horizontal ? 22 : 36;
  for (const root of ids) {
    if (offsets.has(root)) continue;
    const offset = { x: 0, y: 0 };
    const pending = [root];
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    while (pending.length) {
      const id = pending.pop()!;
      if (offsets.has(id)) continue;
      offsets.set(id, offset);
      const n = layout.node(id);
      left = Math.min(left, n.x - n.width / 2);
      top = Math.min(top, n.y - n.height / 2);
      right = Math.max(right, n.x + n.width / 2);
      bottom = Math.max(bottom, n.y + n.height / 2);
      for (const other of neighbors.get(id)!) pending.push(other);
    }
    offset.x = (horizontal ? cursor : 22) - left;
    offset.y = (horizontal ? 36 : cursor) - top;
    cursor += (horizontal ? right - left : bottom - top) + gap;
  }
  for (const [id, offset] of offsets) {
    const node = layout.node(id);
    node.x += offset.x;
    node.y += offset.y;
  }
  for (const { source, target, key } of links) {
    const edge = layout.edge(source, target, key);
    const offset = offsets.get(source)!;
    for (const point of edge.points) { point.x += offset.x; point.y += offset.y; }
    if (edge.x !== undefined) edge.x += offset.x;
    if (edge.y !== undefined) edge.y += offset.y;
  }
}
