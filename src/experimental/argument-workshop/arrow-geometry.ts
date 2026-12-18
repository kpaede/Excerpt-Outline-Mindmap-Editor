import type { Point } from './map-layout';

/** Keep the full route for hit tests. Only the painted shaft stops inside
 * the head, so even round dots cannot stick out beyond the triangle. */
export function arrowGeometry(route:Point[], start:boolean, end:boolean, width:number) {
  const shaft=route.slice();
  const triangles:Point[][]=[];
  const last=route.length-1;
  function head(index:number,step:number) {
    const tip=route[index];
    let j=index+step;
    while (route[j] && tip.x===route[j].x && tip.y===route[j].y) j+=step;
    if (!route[j]) return;
    const dx=route[j].x-tip.x, dy=route[j].y-tip.y;
    const span=Math.hypot(dx,dy);
    const length=Math.min(8+1.5*width,span*(start && end && route.length===2 ? .46 : .9));
    const x=dx*length/span, y=dy*length/span;
    const base={x:tip.x+x,y:tip.y+y};
    triangles.push([tip,{x:base.x-y*.47,y:base.y+x*.47},{x:base.x+y*.47,y:base.y-x*.47}]);
    for (let i=index;i!==j;i+=step) shaft[i]={x:tip.x+x*.82,y:tip.y+y*.82};
  }
  if (start) head(0,1);
  if (end) head(last,-1);
  return {shaft,triangles};
}

export function trianglePoints(points:Point[]) {
  return points.map(p=>p.x+','+p.y).join(' ');
}
