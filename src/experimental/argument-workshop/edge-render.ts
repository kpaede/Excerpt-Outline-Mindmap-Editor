import { t } from '../../i18n';
import { arrowGeometry, trianglePoints } from './arrow-geometry';
import type { Port } from './card-ports';
import { lineRoute, treePorts, pathData, pathMiddle } from './card-route';
import { svgElement } from './svg-element';
export { svgElement } from './svg-element';
import { landscapeEdges, markdownGloss, type RenderGloss, type OpenRelation } from './landscape-edges';
import type { MapLayout, Point, PositionedEdge } from './map-layout';

const edgeColors = {
  support: ['--color-green', '#287450'],
  attack: ['--color-red', '#ab433c'],
  critique: ['--color-orange', '#905719'],
  inferential: ['--color-blue', '#386d94'],
  work: ['--color-purple', '#725888'],
} as const;
function edgeFamily(edge: PositionedEdge): keyof typeof edgeColors {
  if (edge.kind === 'support' || edge.kind === 'attack') return edge.kind;
  return edge.kind === 'undercut' ? 'critique' : edge.layer === 'work' ? 'work' : 'inferential';
}
type SelectEdge = (placement: string, edge?: string) => void;

function interactive(doc: Document, svg: SVGSVGElement, select: SelectEdge | undefined,
  placement: string, id: string, path: string, title: string) {
  const group = svgElement(doc, 'g', {});
  svg.append(group);
  if (!select) return group;
  group.setAttribute('class', 'eome-arg-edge');
  group.setAttribute('data-edge', id);
  group.setAttribute('tabindex', '0');
  group.setAttribute('role', 'button');
  group.setAttribute('aria-label', title);
  group.append(svgElement(doc, 'path', { d: path, fill: 'none', stroke: 'transparent', 'stroke-width': 16, class: 'eome-arg-edge-hit' }));
  group.onclick = event => { event.stopPropagation(); select(placement, id); };
  group.onkeydown = event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    event.stopPropagation();
    select(placement, id);
  };
  return group;
}

export function edgeSvg(doc: Document, layout: MapLayout, exporting = false, select?: SelectEdge, open?: OpenRelation, render?:RenderGloss, record?:Port): SVGSVGElement {
  const svg = svgElement(doc, 'svg', { width: layout.width, height: layout.height, viewBox: `0 0 ${layout.width} ${layout.height}` });
  const colorOf = (family: keyof typeof edgeColors) => exporting ? edgeColors[family][1] : `var(${edgeColors[family][0]}, ${edgeColors[family][1]})`;
  const cards = [...layout.cards.values()].filter(c=>!layout.groups.has(c.card.placement));
  const obstacles = Array.from(layout.frameObstacles.values()).reduce((all,boxes)=>all.concat(boxes),[]);
  function connector(from:string,to:string,points:Point[]) {
    const a=layout.cards.get(from), b=layout.cards.get(to);
    if (!a || !b || layout.groups.has(from) || layout.groups.has(to)) {
      const start = {...points[0],width:0,height:0};
      const end = {...points[points.length-1],width:0,height:0};
      return lineRoute(layout,start,end,[]);
    }
    return lineRoute(layout,a,b,[...cards.filter(c=>c!==a && c!==b),...obstacles],0,treePorts(layout,a,b));
  }
  for (const guide of layout.guides) {
    const route = connector(guide.child,guide.parent,guide.points);
    record?.(layout.cards.get(guide.child)!.card.entity,route[0]);
    record?.(layout.cards.get(guide.parent)!.card.entity,route[route.length-1]);
    const path = pathData(route,layout);
    const group = interactive(doc, svg, select, guide.child, 'group:' + guide.child, path, guide.child + t(" · Child of ", " · Unterkarte von ") + guide.parent);
    if (select) {
      const title=svgElement(doc,'title',{});
      title.textContent=t("Outline link · Click and choose a relation on the left", "Gliederung · Klicken und links eine Beziehung wählen");
      group.append(title);
      group.dataset.binding='guide';
    }
    group.append(svgElement(doc, 'path', { d: path, fill: 'none', stroke: exporting ? '#91999e' : 'var(--text-faint)',
      'stroke-width': 1.4, 'stroke-dasharray': '3 4' }));
  }
  for (const edge of layout.edges) {
    const { points, layer } = edge;
    const source = layout.byEntity.get(edge.source)!;
    const stance = edge.kind === 'conclusion' ? layout.cards.get(source)?.card.definition?.stance : undefined;
    const family = edge.reply || stance === 'reply' ? 'critique' : stance ?? edgeFamily(edge);
    const route = connector(source,layout.byEntity.get(edge.target)!,points);
    record?.(edge.source,route[0],edge.id,undefined,colorOf(family));
    record?.(edge.target,route[route.length-1]);
    const labelAt = pathMiddle(route);
    const path = pathData(route,layout);
    const group = interactive(doc, svg, select, source, edge.id, path, edge.source + ' ' + edge.label + ' ' + edge.target);
    const width=layer==='work' ? 1.2 : 1.7;
    const {shaft,triangles}=arrowGeometry(route,false,true,width);
    group.append(svgElement(doc,'path',{d:pathData(shaft,layout),fill:'none',stroke:colorOf(family),
      'stroke-width':width,'stroke-linejoin':'round','stroke-dasharray':layer==='work' ? '4 4':'none'}));
    for (const head of triangles) group.append(svgElement(doc,'polygon',{
      points:trianglePoints(head),fill:colorOf(family),'pointer-events':'none',
    }));
    const link = layout.cards.get(source)?.card.definition?.links?.find(l=>l.id === edge.id);
    if (open && link) group.ondblclick = event => {
      event.stopPropagation();
      open.edit(edge.id,group.querySelector('.eome-edge-caption, text') ?? group);
    };
    if (render && link?.caption) {
      group.addClass('has-caption');
      markdownGloss(group,labelAt,edge.label,render);
      continue;
    }
    const label = svgElement(doc, 'text', { x: labelAt.x, y: labelAt.y, 'text-anchor': 'middle', 'font-size': 12,
      'font-family': 'system-ui, sans-serif', fill: exporting ? '#21313f' : 'var(--text-normal)',
      stroke: exporting ? '#fff' : 'var(--background-primary)', 'stroke-width': 5, 'paint-order': 'stroke' });
    label.textContent = edge.label;
    group.append(label);
  }
  landscapeEdges(svg, layout, exporting, open, render, record);
  return svg;
}
