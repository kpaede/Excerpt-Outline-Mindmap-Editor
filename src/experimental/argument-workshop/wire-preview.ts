import { paintLine } from './line-style';
import type { Point } from './map-layout';
import type { WireEnd } from './rewire';
import type { ToolDrag } from './tool-drop';
import { svgElement } from './svg-element';

/** Keep the fixed end in map coordinates as the viewport pans beneath a drag. */
export function wirePreview(svg:SVGSVGElement, origin:Point, subject:WireEnd | ToolDrag) {
  const local=(point:Point)=>{
    const matrix=svg.getScreenCTM();
    if (!matrix) return;
    const p=svg.createSVGPoint();
    p.x=point.x;
    p.y=point.y;
    return p.matrixTransform(matrix.inverse());
  };
  let fixed=local(origin);
  let family:string|undefined=subject.type==='tool' ? subject.tool.predicate?.family : undefined;
  let original:SVGPathElement|undefined;
  if (subject.type==='rewire') {
    const group=Array.from(svg.querySelectorAll<SVGGElement>('[data-relation-id]')).find(el=>el.dataset.relationId===subject.id);
    const path=group?.querySelector<SVGPathElement>('path[data-wire]');
    if (!group || !path) return;
    fixed=path.getPointAtLength(subject.end==='source' ? path.getTotalLength() : 0);
    family=group.dataset.family;
    original=group.querySelector<SVGPathElement>('path[data-wire] + path[data-weight]') ?? undefined;
  }
  if (!fixed) return;
  const line=svgElement(svg.ownerDocument,'line',{
    x1:fixed.x,y1:fixed.y,'pointer-events':'none','aria-hidden':'true',
    'data-family':family ?? '',stroke:'var(--eome-family,var(--interactive-accent))',
    'stroke-width':2,'vector-effect':'non-scaling-stroke',
  });
  if (subject.type==='tool') paintLine(line,subject.tool.predicate);
  if (original) for (const attr of ['stroke-width','stroke-dasharray','stroke-linecap']) {
    const value=original.getAttribute(attr);
    if (value) line.setAttribute(attr,value);
  }
  svg.append(line);
  return {
    update(point:Point) {
      const cursor=local(point);
      if (!cursor) return;
      line.setAttribute('x2',String(cursor.x));
      line.setAttribute('y2',String(cursor.y));
    },
    clear() { line.remove(); },
  };
}
