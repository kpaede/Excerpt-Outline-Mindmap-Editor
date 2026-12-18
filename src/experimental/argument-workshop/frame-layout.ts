import type { WorkshopSnapshot } from './controller';
import type { PositionedCard } from './map-layout';
import type { JointGroup } from './joint-layout';

/** Draw frames only after the cards have their final coordinates. A frame
 * must never replace its members in the ranking or repack their subtrees. */
export function frameLayout(snapshot: WorkshopSnapshot, placed: Map<string,PositionedCard>,
  groups: Map<string,JointGroup>, owners: Map<string,string>, folders: Set<string>,
  hidden: Map<string,string>, byEntity: Map<string,string>, moved: Set<string>,
  expanded?: string, measured?: ReadonlyMap<string,number>) {
  const { frames, settings } = snapshot;
  // Compare the original first member rows, since a long caption may now
  // start above the preceding row. Only propagate a displacement in columns
  // where it would otherwise introduce an overlap.
  const shift = (key:string,dx:number,dy:number) => {
    const stack = [key];
    while (stack.length) {
      const current = stack.pop()!;
      const box = placed.get(current);
      if (!box) continue;
      box.x += dx;
      box.y += dy;
      moved.add(current);
      const nested = groups.get(current);
      if (nested) stack.push(...nested.members);
    }
  };
  // Keep the rank axis intact when an unrelated box protrudes through a
  // frame's side. Displace a whole nested frame as one box, including its text.
  const separate = (boxes:PositionedCard[]) => {
    const horizontal = settings.rankDir==='LR' || settings.rankDir==='RL';
    const axis = horizontal ? 'y' : 'x';
    const size = horizontal ? 'height' : 'width';
    const cross = horizontal ? 'x' : 'y';
    const extent = horizontal ? 'width' : 'height';
    const order = [...boxes].sort((a,b)=>a[axis]+a[size]/2-b[axis]-b[size]/2);
    for (let i=1;i<order.length;i++) {
      const current = order[i];
      let at = current[axis];
      for (let j=0;j<i;j++) {
        const previous = order[j];
        if (previous[cross]+previous[extent] <= current[cross] ||
            current[cross]+current[extent] <= previous[cross] ||
            previous[axis] >= at+current[size]) continue;
        if (at < previous[axis]+previous[size]+12) at = previous[axis]+previous[size]+24;
      }
      const delta = at-current[axis];
      if (delta) shift(current.card.placement,horizontal ? 0 : delta,horizontal ? delta : 0);
    }
  };
  const makeRoom = (boxes:PositionedCard[]) => {
    if (!boxes.some(b=>b.card.definition?.structure)) return;
    const rows = boxes.map(box=>{
      const group = groups.get(box.card.placement);
      const header = box.card.definition?.members?.length ? group?.header ?? 0 : 0;
      return {box,top:box.y+header,bottom:box.y+box.height,header};
    }).sort((a,b)=>a.top-b.top);
    const displaced = new Set<PositionedCard>();
    for (const [i,row] of rows.entries()) {
      const {box,header} = row;
      let y = box.y;
      for (let j=0;j<i;j++) {
        const prev = rows[j];
        if ((header <= 48 && !displaced.has(prev.box)) || prev.bottom > row.top ||
          prev.box.x >= box.x + box.width || prev.box.x + prev.box.width <= box.x) continue;
        y = Math.max(y,prev.box.y+prev.box.height+(header ? 54 : 14));
      }
      if (y > box.y) {
        displaced.add(box);
        shift(box.card.placement,0,y-box.y);
      }
    }
    separate(boxes);
  };
  const cards = new Map(snapshot.graph.cards.map(card=>[card.placement,card]));
  for (const {id} of frames.order) {
    const card = cards.get(id);
    const d = card?.definition;
    if (!card || !d?.members?.length || hidden.has(id)) continue;
    const members = frames.members.get(id)!.filter(key=>placed.has(key));
    const boxes = members.map(key=>placed.get(key)!);
    if (!boxes.length) continue;
    const collapsed = d.collapsed && id !== expanded;
    const header = measured?.get(id) ?? (expanded === id ? 154 : card.markdown ? 84 : 48);
    if (!collapsed) makeRoom(boxes);
    const left = Math.min(...boxes.map(b=>b.x)) - 12;
    const top = Math.min(...boxes.map(b=>b.y)) - header;
    const right = Math.max(...boxes.map(b=>b.x+b.width)) + 12;
    const bottom = Math.max(...boxes.map(b=>b.y+b.height)) + 12;
    const frame = { card, x:left, y:top, width:right-left, height:bottom-top };
    placed.set(id,frame);
    if (collapsed) {
      frame.width = d.width ?? settings.nodeWidth;
      frame.height = 126;
      const stack = [...members];
      while (stack.length) {
        const key = stack.pop()!;
        hidden.set(key,id);
        placed.delete(key);
        const nested = groups.get(key);
        if (nested) stack.push(...nested.members);
      }
    } else {
      const offsets = new Map<string,{ x:number; y:number }>();
      for (const member of boxes) {
        const key = member.card.placement;
        owners.set(key,id);
        offsets.set(key,{ x:member.x-frame.x, y:member.y-frame.y });
      }
      groups.set(id,{ members,offsets,header,width:frame.width,height:frame.height });
      folders.add(id);
    }
  }
  makeRoom([...placed.values()].filter(b=>!owners.has(b.card.placement)));
  for (const [entity,placement] of byEntity) {
    let at = placement;
    while (hidden.has(at)) at = hidden.get(at)!;
    byEntity.set(entity,at);
  }
}
