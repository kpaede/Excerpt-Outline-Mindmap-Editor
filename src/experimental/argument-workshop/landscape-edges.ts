import { t } from '../../i18n';
import { arrowGeometry, trianglePoints } from './arrow-geometry';
import type { Port } from './card-ports';
import { paintLine, linePatterns, lineWeights, patternOf, stroke } from './line-style';
import { lineRoute, treePorts, pathData, pathMiddle, centre as center } from './card-route';
import { glossPosition } from './connection-route';
import type { MapLayout, Point, PositionedCard } from './map-layout';
import type { Connection } from './landscape';
import { svgElement } from './svg-element';
import { families, gloss, type Family } from './vocabulary';

export interface OpenRelation {
  select(id:string): void;
  menu(id:string, x:number, y:number): void;
  edit(id:string, anchor:Element): void;
}
export type RenderGloss = (host:HTMLElement, value:string) => void;

export function markdownGloss(group:SVGGElement, at:Point, text:string, render:RenderGloss) {
  const width = Math.max(100,Math.min(400,text.length * 10 + 32));
  const label = svgElement(group.ownerDocument,'foreignObject',{
    x:at.x-width/2,y:at.y-15,width,height:30,class:'eome-full-gloss',
  });
  const host = createDiv({cls:'eome-edge-caption markdown-rendered'});
  label.append(host);
  group.append(label);
  render(host,text);
}
const colors: Record<Family, [string,string]> = {
  support: ['green','#267953'], critique: ['red','#ad3937'], definition: ['blue','#345fa5'],
  foundation: ['purple','#754599'], illustration: ['yellow','#8D7B5D'], tension: ['orange','#A17D43'], development: ['orange','#A17D43'],
};
type Rect = Point & { width: number; height: number };
const avg = (a: Point, b: Point) => ({ x: (a.x+b.x)/2, y: (a.y+b.y)/2 });
const dot = (p: Point) => ({ ...p, width: 0, height: 0 });
const at = (p: Point) => p.x + ' ' + p.y;
export function landscapeEdges(svg: SVGSVGElement, layout: MapLayout, exporting: boolean, open?: OpenRelation, render?:RenderGloss, record?:Port) {
  const doc = svg.ownerDocument;
  const node = (entity: string) => layout.cards.get(layout.byEntity.get(entity) ?? '');
  const anchors = new Map<string, Rect>();
  const pairs = new Map<string, Connection[]>();
  const key = (r: Connection) => [node(r.source)?.card.placement, r.onRelation ? '^'+r.target : node(r.target)?.card.placement].sort().join(':');
  for (const r of layout.relations) {
    const k = key(r);
    const list = pairs.get(k) ?? [];
    list.push(r);
    pairs.set(k, list);
  }
  const obstacles = [...layout.cards.values()].filter(n => !layout.groups.has(n.card.placement));
  const headers:PositionedCard[] = [];
  for (const [id,group] of layout.groups) {
    const frame = layout.cards.get(id);
    if (!frame) continue;
    const measured = layout.frameObstacles.get(id);
    if (measured) for (const rect of measured) headers.push({...rect,card:frame.card});
    else headers.push({...frame,height:group.header-(group.header>70 ? 32 : 9)});
  }
  const byId = new Map(layout.relations.map(r => [r.id, r]));
  const visited = new Set<string>();
  function draw(r: Connection) {
    if (visited.has(r.id)) return;
    visited.add(r.id);
    const parent = r.onRelation && byId.get(r.target);
    if (parent) draw(parent);
    const to = r.onRelation ? anchors.get(r.target) : node(r.target);
    if (!to) return;
    const ids = [r.source, ...r.participants];
    const sources = [...new Set(ids.map(node).filter((n): n is PositionedCard => !!n && n !== to))];
    if (!sources.length) {
      if (ids.some(id => node(id) === to)) anchors.set(r.id, to);
      return;
    }
    const internal = [...ids, ...r.onRelation ? [] : [r.target]].some(id => node(id)?.card.entity !== id)
      || (r.onRelation && to.width > 0);
    const siblings = pairs.get(key(r))!;
    const lane = (siblings.indexOf(r) - (siblings.length - 1) / 2) * 35;
    const centres = sources.map(center);
    const origin = { x: centres.reduce((v,c) => v+c.x,0)/sources.length, y: centres.reduce((v,c) => v+c.y,0)/sources.length };
    const joint = sources.length > 1;
    const spread = lane * .55;
    const blocked = obstacles.filter(n => n !== to && !sources.includes(n));
    const textAreas = headers.filter(h=>h.card !== node(r.target)?.card && !sources.some(s=>s.card === h.card));
    const avoid = [...blocked,...textAreas];
    const parentCard = !joint && !r.onRelation && node(r.target);
    const ports = parentCard ? treePorts(layout,sources[0],parentCard) : undefined;
    const cross = parentCard && !ports && layout.edgeStyle==='orthogonal' &&
      [sources[0],parentCard].some(c=>layout.parents.has(c.card.placement) || layout.children.has(c.card.placement));
    const offset = cross && !spread ? 16 : spread;
    const trunk = lineRoute(layout,joint ? dot(origin) : sources[0],to,avoid,offset,ports,offset);
    const rail = pathMiddle(trunk);
    const route = joint ? lineRoute(layout,dot(rail),to,avoid,spread) : trunk;
    const label = pathMiddle(route);

    const [theme, fallback] = colors[r.family];
    const color = exporting ? fallback : 'var(--eome-family, var(--color-' + theme + ', ' + fallback + '))';
    const group = svgElement(doc, 'g', { 'data-relation-id': r.id, 'data-edge': r.id, 'data-family': r.family });
    svg.append(group);
    const name = gloss(r) + (internal ? t(" · internal", " · intern") : '') + (r.process ? t(" · Process", " · Prozess") : '');
    const caption = glossPosition(label,route,name.length * 7 + 10,[...obstacles,...headers],layout.width);
    anchors.set(r.id, dot(caption));
    const bound=layout.bindings.bound.has(r.id);
    group.dataset.binding = bound ? 'parent':'free';
    const tip = svgElement(doc,'title',{});
    tip.textContent = [bound ? t("Parent relation", "Elternbeziehung") : t("Cross-link", "Querverbindung"),name, linePatterns[patternOf(r)], lineWeights[r.weight ?? 'medium'], r.explanation].filter(Boolean).join(' · ');
    group.append(tip);
    const width=stroke(r).width;
    function line(points:Point[], begin:boolean, end:boolean) {
      const {shaft,triangles}=arrowGeometry(points,begin,end,width);
      const hit=open && svgElement(doc,'path',{class:'eome-arg-edge-hit', d:pathData(points,layout),
        stroke:'transparent','stroke-width':16,fill:'none'});
      if (hit) group.append(hit);
      const el=svgElement(doc,'path',{d:pathData(shaft,layout),stroke:color,fill:'none','stroke-linejoin':'round'});
      paintLine(el,r);
      if (!exporting) {
        el.dataset.weight=r.weight ?? 'medium';
        el.dataset.pattern=patternOf(r);
      }
      group.append(el);
      for (const head of triangles) group.append(svgElement(doc,'polygon',{
        points:trianglePoints(head),fill:color,'pointer-events':'none',
      }));
      return hit ?? el;
    }
    const back = r.direction === 'backward' || r.direction === 'both';
    const forward = r.direction === 'forward' || r.direction === 'both';
    if (!r.onRelation) record?.(r.target,route[route.length-1],back ? r.id : undefined,r.family,color);
    for (const box of sources) {
      const part=joint ? lineRoute(layout,box,dot(rail),avoid) : route;
      record?.(box.card.entity,part[0],forward ? r.id : undefined,r.family,color);
      if (joint) line(part,back,false);
    }
    const main=line(route, !joint && back, forward);
    if (r.process) {
      const process = node(r.process);
      if (process) line(lineRoute(layout,dot(label),process,avoid.filter(b=>b!==process)),false,false);
    }
    function annotate(text: string, cls: string) {
      const el = svgElement(doc,'text',{ x:caption.x, y:caption.y-5, class:cls, 'text-anchor':'middle', 'font-size':13,
        fill:exporting ? '#26313c' : 'var(--text-normal)', stroke:exporting ? '#fff' : 'var(--background-primary)',
        'stroke-width':5, 'paint-order':'stroke' });
      el.textContent = text;
      group.append(el);
    }
    if (render && r.caption) markdownGloss(group,{x:caption.x,y:caption.y-10},name,render);
    else annotate(name,'eome-full-gloss');
    if (!exporting && !r.caption) annotate(families[r.family],'eome-short-gloss');
    if (joint || open) group.append(svgElement(doc,'circle',{ cx:rail.x, cy:rail.y, r:joint ? 4 : 0, fill:color }));
    if (!open) return;
    group.setAttribute('class',r.caption ? 'eome-arg-edge has-caption' : 'eome-arg-edge');
    group.setAttribute('aria-label',tip.textContent);
    group.setAttribute('role','button');
    group.setAttribute('tabindex','0');
    const segments = route.slice(1).map((end,i) => ({ start:route[i], end, span: Math.hypot(route[i].x-end.x,route[i].y-end.y) }));
    const first = segments.find(part => part.span >= 32) ?? segments[0];
    const joinAt = avg(first.start,first.end);
    const portAt = joint ? rail : Math.hypot(joinAt.x-caption.x, joinAt.y-caption.y) < 19 ? avg(first.start,joinAt) : joinAt;
    const shaped = layout.edgeStyle==='straight' ? layout.edgeCurve : layout.edgeRadius;
    const length = ((!bound && !internal) || shaped) && typeof main.getTotalLength==='function' ? main.getTotalLength() : 0;
    const port = !joint && length && shaped ? main.getPointAtLength(length*.30) : portAt;
    const plus = svgElement(doc,'g',{ class:'eome-rail-port', transform:'translate('+at(port)+')' });
    plus.append(svgElement(doc,'circle',{ r:10, fill:'var(--background-primary)', stroke:color, 'stroke-width':2 }),
      svgElement(doc,'path',{ d:'M-5 0 H5 M0 -5 V5', stroke:color, 'stroke-width':2 }));
    group.append(plus);
    if (!bound && !internal) {
      // SVG geometry also works for curved lines. Keep the handles clear of
      // the actual cards, which are rendered above the connector layer.
      if (length) {
        main.dataset.wire='true';
        const inset=Math.min(24,length*.28);
        for (const end of ['source','target'] as const) {
          if (joint && end==='source') continue;
          const point=main.getPointAtLength(end==='source' ? inset : length-inset);
          const handle=svgElement(doc,'circle',{class:'eome-wire-end','data-wire-end':end,
            cx:point.x,cy:point.y,r:6,fill:'var(--background-primary)',stroke:color,'stroke-width':2});
          const title=svgElement(doc,'title',{});
          title.textContent=end==='source' ? t("Change source card", "Ausgangskarte wechseln") : t("Change target card", "Zielkarte wechseln");
          handle.append(title);
          group.append(handle);
        }
      }
    }
    group.onclick = event => {
      if ((event.target as Element).closest('a')) return;
      event.stopPropagation();
      open.select(r.id);
    };
    group.ondblclick = event => {
      if ((event.target as Element).closest('a')) return;
      event.stopPropagation();
      event.preventDefault();
      open.edit(r.id,group.querySelector('.eome-edge-caption, .eome-full-gloss, .eome-short-gloss') ?? group);
    };
    group.oncontextmenu = event => {
      event.stopPropagation();
      event.preventDefault();
      open.select(r.id);
      open.menu(r.id, event.clientX, event.clientY);
    };
    group.onkeydown = e => {
      if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'F2' && e.key !== 'ContextMenu') return;
      e.stopPropagation();
      e.preventDefault();
      const bounds = group.getBoundingClientRect();
      open.select(r.id);
      if (e.key === 'F2') open.edit(r.id,group.querySelector('.eome-full-gloss') ?? group);
      if (e.key === 'ContextMenu') open.menu(r.id,bounds.left + bounds.width/2,bounds.top + bounds.height/2);
    };
  }
  for (const r of layout.relations) draw(r);
}
