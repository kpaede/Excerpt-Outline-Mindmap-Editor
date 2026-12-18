import type { Point } from './map-layout';

export type Box = Point & { width: number; height: number };
export const middle = (a: Point, b: Point) => ({x:(a.x+b.x)/2, y:(a.y+b.y)/2});

// Clip a segment to the open interior of an expanded card.
export function intersects(a: Point, b: Point, rect: Box) {
  let lo = 0, hi = 1;
  for (const axis of ['x','y'] as const) {
    const delta = b[axis]-a[axis];
    const start = rect[axis]-a[axis]-5;
    const end = start+(axis === 'x' ? rect.width : rect.height)+10;
    if (!delta) {
      if (start >= 0 || end <= 0) return false;
      continue;
    }
    const p = start/delta, q = end/delta;
    lo = Math.max(lo,Math.min(p,q));
    hi = Math.min(hi,Math.max(p,q));
    if (lo >= hi) return false;
  }
  return true;
}

/** Find a short clear corridor for a link spanning several ranks or free cards.
 * Keep the original route when a dense map offers no clear single detour. */
export function routeAround(points: Point[], boxes: Box[], allowElbows = false) {
  const blocked = (path: Point[], box: Box) => path.some((p,i) => i>0 && intersects(path[i-1],p,box));
  const obstacles = boxes.filter(box=>blocked(points,box));
  if (!obstacles.length) return points;
  const start = points[0], end = points[points.length-1];
  const options: Point[][] = [];
  for (const axis of ['x','y'] as const) {
    const min = Math.min(...obstacles.map(b=>b[axis]))-14;
    const max = Math.max(...obstacles.map(b=>b[axis]+(axis==='x' ? b.width : b.height)))+14;
    for (const value of [min,max]) {
      const via = (p: Point) => ({...p,[axis]:value});
      if (allowElbows) {
        const along = axis === 'x' ? 'y' : 'x';
        const gap = Math.sign(end[along] - start[along]) * Math.min(20,Math.abs(end[along]-start[along])/4);
        const first = {...start,[along]:start[along]+gap};
        const last = {...end,[along]:end[along]-gap};
        options.push([start,first,via(first),via(last),last,end]);
      } else options.push([start,via(start),via(end),end]);
    }
  }
  const length = (path: Point[]) => path.slice(1).reduce((sum,p,i) => sum + Math.hypot(p.x-path[i].x,p.y-path[i].y),0);
  return options.sort((a,b)=>length(a)-length(b)).find(path=>!boxes.some(box=>blocked(path,box))) ?? points;
}

export function glossPosition(preferred: Point, path: Point[], width: number, obstacles: Box[], extent: number) {
  const clear = (p: Point) => p.x >= width/2 && p.x+width/2 <= extent && !obstacles.some(box =>
    box.x < p.x+width/2 && box.x+box.width > p.x-width/2 && box.y < p.y+6 && box.y+box.height > p.y-22);
  if (clear(preferred)) return preferred;
  const candidates = path.slice(1).map((b,i) => ({ a:path[i], b, length:Math.hypot(path[i].x-b.x,path[i].y-b.y) }));
  for (const {a,b} of candidates.sort((a,b)=>b.length-a.length)) {
    const m = middle(a,b);
    for (const position of [m,middle(m,a),middle(m,b)]) if (clear(position)) return position;
  }
  return preferred;
}
