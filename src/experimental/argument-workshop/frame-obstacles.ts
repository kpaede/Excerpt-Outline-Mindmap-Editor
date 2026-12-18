import type { Box } from './connection-route';
import type { MapLayout } from './map-layout';

/** Reserve actual text and controls. The empty part of a frame header is a clear path. */
export function measureFrameText(layout:MapLayout, elements:Map<string,HTMLElement>) {
  for (const [id] of layout.groups) {
    const frame = layout.cards.get(id);
    const el = elements.get(id);
    if (!el || !frame) continue;
    const rect = el.getBoundingClientRect();
    const scale = rect.width / frame.width;
    if (!scale) continue;
    const boxes:Box[] = [];
    function add(bounds:DOMRect) {
      if (!bounds.width || !bounds.height) return;
      boxes.push({x:frame!.x+(bounds.left-rect.left)/scale,y:frame!.y+(bounds.top-rect.top)/scale,
        width:bounds.width/scale,height:bounds.height/scale});
    }
    const controls = el.querySelectorAll('.eome-arg-card-header > *, .eome-arg-inline-input, .eome-arg-joint-description :is(img,video,iframe,table)');
    controls.forEach(child=>add(child.getBoundingClientRect()));
    const description = el.querySelector('.eome-arg-joint-description');
    if (description && !el.hasClass('is-argument-editing')) {
      const walker = el.ownerDocument.createTreeWalker(description,NodeFilter.SHOW_TEXT);
      const range = el.ownerDocument.createRange();
      while (walker.nextNode()) {
        if (!walker.currentNode.textContent?.trim()) continue;
        range.selectNodeContents(walker.currentNode);
        for (const line of Array.from(range.getClientRects())) add(line);
      }
    }
    layout.frameObstacles.set(id,boxes);
  }
}
