import type { WorkshopSnapshot } from './controller';
import { categoryOwner } from './grouping';
import type { JointGroup } from './joint-layout';
import type { PositionedCard } from './map-layout';

type Size = Pick<PositionedCard, 'width' | 'height'>;

/** Group direct answers to one claim spatially, without inventing a second
 * path through the folder. Plain topic trees retain their dotted branches. */
export function packCategories(snapshot: WorkshopSnapshot, sizes: Map<string, Size>, horizontal: boolean,
  groups: Map<string, JointGroup>, owners: Map<string, string>, expanded?: string) {
  const folders = new Set<string>();
  const doc = snapshot.document;
  const byLine = new Map(doc.cards.map(c => [c.node.line, c]));
  const nested = [...doc.definitions.values()].filter(c => c.properties.definition?.kind === 'category').reverse();
  for (const folder of nested) {
    const id = folder.properties.placement;
    const target = categoryOwner(doc, folder)?.properties.entity;
    const structure = folder.properties.definition?.structure;
    if (folder.properties.definition?.members?.length) continue;
    if ((!target && !structure) || folder.properties.draft || !sizes.has(id)) continue;
    const members: string[] = [];
    let linked = !!structure;
    for (const node of folder.node.children) {
      const child = byLine.get(node.line)?.properties;
      if (!child || !sizes.has(child.placement) || (child.draft && !structure) || owners.has(child.placement)) continue;
      const d = child.definition;
      if (folders.has(child.placement) || d?.conclusion === target || d?.links?.some(link => link.target === target)) linked = true;
      members.push(child.placement);
    }
    if (!linked || !members.length) continue;
    const header = expanded === id ? 154 : sizes.get(id)!.height + 4;
    const offsets = new Map<string, { x: number; y: number }>();
    const gap = structure ? (horizontal ? 72 : 136) : 20;
    let width = 0, height = 0;
    for (const member of members) {
      const size = groups.get(member) ?? sizes.get(member)!;
      offsets.set(member, { x: 12 + (horizontal ? 0 : width), y: header + (horizontal ? height : 0) });
      width = horizontal ? Math.max(width, size.width) : width + size.width + gap;
      height = horizontal ? height + size.height + gap : Math.max(height, size.height);
      owners.set(member, id);
    }
    groups.set(id, { members, offsets, header, width: Math.max(sizes.get(id)!.width, width + (horizontal ? 24 : 24-gap)), height: height + header + (horizontal ? 12-gap : 12) });
    folders.add(id);
  }
  return folders;
}

/** Start the arrow above its own card, clear of the folder title. */
export function folderPorts(frame: PositionedCard, from: PositionedCard, to: PositionedCard, horizontal: boolean) {
  const clamp = (n: number, min: number, size: number) => Math.min(min + size - 16, Math.max(min + 16, n));
  if (horizontal) {
    const right = to.x > frame.x;
    const y = from.y + from.height / 2;
    return [{ x: frame.x + (right ? frame.width : 0), y }, { x: to.x + (right ? 0 : to.width), y: clamp(y, to.y, to.height) }];
  }
  const below = to.y > frame.y;
  const x = from.x + from.width / 2;
  return [{ x, y: frame.y + (below ? frame.height : 0) }, { x: clamp(x, to.x, to.width), y: to.y + (below ? 0 : to.height) }];
}
