import type { EdgeStyle } from '../../domain/layout-options';
import { type Box, intersects, routeAround } from './connection-route';
import type { Point, MapLayout, PositionedCard } from './map-layout';

export const centre = (b:Box):Point=>({x:b.x+b.width/2,y:b.y+b.height/2});
type Shape = Pick<MapLayout,'edgeStyle'|'edgeCurve'|'edgeRadius'|'edgeTurn'>;
const xy = (p:Point)=>p.x+' '+p.y;
const toward = (p:Point,q:Point,t:number)=>({x:p.x+(q.x-p.x)*t,y:p.y+(q.y-p.y)*t});

/** SVG display, hit testing and exported lines use the same path. */
export function pathData(route:Point[],shape:Shape) {
  const corner = shape.edgeStyle==='orthogonal' ? shape.edgeRadius : shape.edgeCurve ? 80 : 0;
  if (shape.edgeStyle==='straight' && shape.edgeCurve && route.length===4) {
    const [a,b,c,d]=route;
    const t=shape.edgeCurve/50;
    return 'M '+xy(a)+' C '+xy(toward(a,b,t))+' '+xy(toward(d,c,t))+' '+xy(d);
  }
  if (!corner || route.length<3) return 'M '+route.map(xy).join(' L ');
  let path='M '+xy(route[0]);
  for(let i=1;i<route.length-1;i++){
    const prev=route[i-1],p=route[i],next=route[i+1];
    const left=distance(prev,p),right=distance(p,next);
    const radius=Math.min(corner,left/2,right/2);
    if (!radius) continue;
    path+=' L '+xy(toward(p,prev,radius/left))+' Q '+xy(p)+' '+xy(toward(p,next,radius/right));
  }
  return path+' L '+xy(route[route.length-1]);
}
export function lineRoute(layout:MapLayout,from:Box,to:Box,boxes:Box[],lane=0,
  preferred?:ReturnType<typeof treePorts>,channel=0) {
  const curved=layout.edgeStyle==='straight' && layout.edgeCurve>0;
  const offset=channel+(preferred?.channel ?? 0);
  return cardRoute(from,to,curved ? 'orthogonal' : layout.edgeStyle,boxes,lane,preferred,offset,curved ? 50 : layout.edgeTurn,curved);
}
const distance = (a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const length = (line:Point[])=>line.slice(1).reduce((sum,p,i)=>sum+distance(line[i],p),0);
const clear = (a:Point,b:Point,boxes:Box[])=>!boxes.some(box=>intersects(a,b,box));

/** Keep direct connections straight. A blocked sight line can use diagonal
 * segments around the actual obstruction, never the right-angle renderer. */
function direct(a:Point,b:Point,boxes:Box[]) {
  const blocked = boxes.filter(box=>intersects(a,b,box));
  if (!blocked.length) return [a,b];
  const options:Point[][] = [];
  for (const axis of ['x','y'] as const) {
    const other = axis==='x' ? 'y' : 'x';
    const extent = axis==='x' ? 'width' : 'height';
    const across = axis==='x' ? 'height' : 'width';
    const left = Math.min(...blocked.map(r=>r[axis]))-12;
    const right = Math.max(...blocked.map(r=>r[axis]+r[extent]))+12;
    const near = Math.min(...blocked.map(r=>r[other]))-10;
    const far = Math.max(...blocked.map(r=>r[other]+r[across]))+10;
    if (Math.abs(b[other]-a[other])<1) continue;
    for (const side of [left,right]) {
      const via = (value:number)=>({...a,[axis]:side,[other]:value});
      const p=via(near),q=via(far);
      if (a[other]>b[other]) options.push([a,q,p,b]);
      else options.push([a,p,q,b]);
      options.push([a,p,b],[a,q,b],[a,via((near+far)/2),b]);
    }
  }
  return options.sort((x,y)=>length(x)-length(y)).find(line=>line.slice(1).every((p,i)=>clear(line[i],p,boxes))) ?? [a,b];
}

function dock(box:Box,axis:'x'|'y',sign:number,lane:number) {
  const p = centre(box);
  const cross = axis==='x' ? 'y' : 'x';
  const limit = Math.max(0,(cross==='x'?box.width:box.height)/2-12);
  p[axis] += sign*(axis==='x'?box.width:box.height)/2;
  p[cross] += Math.max(-limit,Math.min(limit,lane));
  return p;
}

type Side = {axis:'x'|'y';sign:number};
const sides:Side[] = [{axis:'x',sign:1},{axis:'x',sign:-1},{axis:'y',sign:1},{axis:'y',sign:-1}];

/** Try the facing side centres before routing around obstacles. A direct
 * line must depart and arrive from outside each endpoint's rectangle. */
export function cardRoute(from:Box,to:Box,style:EdgeStyle,boxes:Box[],lane=0,
  preferred?:{axis:'x'|'y';source:number;target:number}, channel=0,turn=50,curved=false) {
  const candidates:{points:Point[];cost:number}[] = [];
  for (const first of sides) {
    const start = dock(from,first.axis,first.sign,lane+(preferred?.source ?? 0));
    for (const last of sides) {
      const end = dock(to,last.axis,last.sign,lane+(preferred?.target ?? 0));
      const departure = (end[first.axis]-start[first.axis])*first.sign;
      const approach = (start[last.axis]-end[last.axis])*last.sign;
      if ((from.width && departure<=0) || (to.width && approach<=0)) continue;
      const span = distance(start,end);
      let points = [start,end];
      let cost = span;
      if (style==='orthogonal') {
        if (first.axis===last.axis) {
          const axis = first.axis;
          // Keep the central corridor for tree branches. Cross-links can
          // share the gap without painting over the structural connection.
          const limit = Math.max(0,Math.abs(end[axis]-start[axis])/2-14);
          const centre = (start[axis]+end[axis])/2;
          const bend = toward(start,end,turn/100)[axis]+channel;
          const mid = Math.max(centre-limit,Math.min(centre+limit,bend));
          points = [start,{...start,[axis]:mid},{...end,[axis]:mid},end];
        } else points = [start,{...start,[first.axis]:end[first.axis]},end];
        cost = length(points)+points.length*6+(first.axis!==last.axis ? (curved ? 300 : 48) : 0);
      } else {
        const normal = (from.width ? departure : span) + (to.width ? approach : span);
        cost += (2-normal/Math.max(1,span))*35;
      }
      if (preferred) {
        if (first.axis!==preferred.axis) cost+=150;
        if (last.axis!==preferred.axis) cost+=150;
      }
      if (from.width && departure<20) cost+=35;
      if (to.width && approach<20) cost+=35;
      candidates.push({points,cost});
      // Try adjacent clear channels before taking a long detour around a card.
      if (style==='orthogonal' && points.length===4 && departure>40) {
        const axis=first.axis;
        for (const fraction of [.33,.67,.2,.8]) {
          const via=start[axis]+(end[axis]-start[axis])*fraction;
          candidates.push({points:[start,{...start,[axis]:via},{...end,[axis]:via},end],cost:cost+Math.abs(.5-fraction)*12});
        }
      }
    }
  }
  candidates.sort((a,b)=>a.cost-b.cost);
  const free = candidates.find(({points})=>points.slice(1).every((p,i)=>clear(points[i],p,boxes)));
  const path = free?.points ?? candidates[0]?.points;
  if (!path) {
    // A reference between an enclosing frame and a member uses the
    // inside of the frame. Its boundary faces the member from within.
    const a=centre(from),b=centre(to);
    const axis = Math.abs(a.x-b.x)>Math.abs(a.y-b.y) ? 'x':'y';
    const sign = b[axis]>=a[axis] ? 1 : -1;
    const inside = (a:Box,b:Box)=>a.x>=b.x && a.y>=b.y && a.x+a.width<=b.x+b.width && a.y+a.height<=b.y+b.height;
    const start=dock(from,axis,inside(from,to) ? -sign : sign,lane);
    const end=dock(to,axis,inside(to,from) ? sign : -sign,lane);
    return style==='straight' ? [start,end] : [start,{...start,[axis]:end[axis]},end];
  }
  if (style==='straight') return free ? path : direct(path[0],path[path.length-1],boxes);
  const route = free ? path : routeAround(path,boxes,true);
  const compact = route.filter((p,i)=>!i || distance(route[i-1],p)>.01);
  return compact.length>1 ? compact : [path[0],path[path.length-1]];
}

export function pathMiddle(path:Point[]):Point {
  let left = length(path)/2;
  for (let i=1;i<path.length;i++) {
    const a=path[i-1],b=path[i],span=distance(a,b);
    if (span>0 && span>=left) return {x:a.x+(b.x-a.x)*left/span,y:a.y+(b.y-a.y)*left/span};
    left-=span;
  }
  return path[0];
}

// A fan of siblings shares one side, with room for each arrowhead.
export function treePorts(layout:MapLayout,from:PositionedCard,to:PositionedCard) {
  const a=from.card.placement,b=to.card.placement;
  const forward = layout.parents.get(a)===b;
  if (!forward && layout.parents.get(b)!==a) return;
  const child = forward ? from : to, parent = forward ? to : from;
  const axis = layout.horizontal ? 'x' as const : 'y' as const;
  const size = layout.horizontal ? parent.height : parent.width;
  const siblings = layout.children.get(parent.card.placement)!;
  const index = siblings.indexOf(child.card.placement);
  const spread = (index-(siblings.length-1)/2)*Math.min(20,(size-24)/Math.max(1,siblings.length-1));
  // Keep the outside branches closer to the parent so sibling elbows
  // don't share an extended horizontal or vertical run.
  const sign=Math.sign(centre(child)[axis]-centre(parent)[axis]);
  const lane=Math.abs(index-(siblings.length-1)/2);
  const channel=sign*(Math.min(15, (siblings.length-1)*3)-Math.min(30,lane*12));
  return {axis,source:forward ? 0 : spread,target:forward ? spread : 0,channel};
}
