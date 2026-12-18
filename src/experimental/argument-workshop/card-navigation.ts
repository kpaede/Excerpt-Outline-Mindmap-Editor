import type { Point } from './map-layout';

const axes: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 },
};

/** Prefer cards directly ahead but allow diagonals in a branching graph. */
export function adjacentCard(centres: Map<string, Point>, from: string, key: string): string | undefined {
  const axis = axes[key];
  const here = centres.get(from);
  if (!axis || !here) return;
  let best = Infinity;
  let result: string | undefined;
  for (const [id, point] of centres) {
    const dx = point.x - here.x;
    const dy = point.y - here.y;
    const forward = dx * axis.x + dy * axis.y;
    const offset = Math.abs(dx * axis.y - dy * axis.x);
    if (forward < 1 || offset > forward * 2) continue;
    const score = Math.hypot(forward, offset) + offset;
    if (score < best) { result = id; best = score; }
  }
  return result;
}

export function navigateCards(cards: Map<string, HTMLElement>, selected: string, key: string): string | undefined {
  const centres = new Map<string, Point>();
  for (const [id, element] of cards) {
    const r = element.getBoundingClientRect();
    centres.set(id, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
  }
  return adjacentCard(centres, selected, key);
}

/** Keep visible cards still. Only pan the distance needed to expose an edge. */
export function revealOffset(start: number, size: number, viewport: number): number {
  const margin = 16;
  if (size + margin * 2 >= viewport) return start - margin;
  if (start < margin) return start - margin;
  if (start + size + margin > viewport) return start + size + margin - viewport;
  return 0;
}
