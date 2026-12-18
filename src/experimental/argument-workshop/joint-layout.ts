import type { WorkshopSnapshot } from './controller';
import type { Card } from './model';
import type { PositionedCard } from './map-layout';

type Size = { width: number; height: number };
export interface JointGroup extends Size {
  members: string[];
  header: number;
  offsets: Map<string, { x: number; y: number }>;
}

function membershipCounts(snapshot: WorkshopSnapshot) {
  const memberships = new Map<string, number>();
  for (const edge of snapshot.graph.edges) {
    if (edge.kind === 'premise') memberships.set(edge.source, (memberships.get(edge.source) ?? 0) + 1);
  }
  return memberships;
}

export function jointMembers(snapshot: WorkshopSnapshot, card: Card, memberships = membershipCounts(snapshot)): string[] | undefined {
  const d = card.properties.definition;
  if (!d?.premises || d.premises.length < 2 || card.properties.draft) return;
  if (!d.stance && (card.markdown || d.label || d.assessment)) return;
  if (d.kind !== 'inference' || d.premises.includes(d.conclusion!) ||
      snapshot.document.definitions.get(d.conclusion!)?.properties.definition?.kind !== 'statement') return;
  const members: string[] = [];
  for (const id of d.premises) {
    const item = snapshot.document.definitions.get(id);
    if (!item || item.properties.definition?.kind !== 'statement' || item.properties.draft || memberships.get(id) !== 1 || item.properties.definition?.links?.length) break;
    members.push(item.properties.placement);
  }
  if (members.length !== d.premises.length) return;
  return members;
}

/** Pack a simple joint inference as one layout node, while keeping each
 * premise individually editable and addressable by evidence and objections. */
export function jointGroups(snapshot: WorkshopSnapshot, sizes: Map<string, Size>, horizontal: boolean, expanded?: string) {
  const groups = new Map<string, JointGroup>();
  const owners = new Map<string, string>();
  const memberships = membershipCounts(snapshot);
  for (const card of snapshot.document.definitions.values()) {
    const members = jointMembers(snapshot, card, memberships);
    if (!members || !sizes.has(card.properties.placement) || members.some(id => !sizes.has(id))) continue;
    const d = card.properties.definition!;
    const extra = d.label || d.assessment || card.node.checkbox === 'checked' ? 26 : 0;
    const header = card.properties.placement === expanded ? 154
      : card.markdown ? sizes.get(card.properties.placement)!.height + 4 : 40 + extra;
    const offsets = new Map<string, { x: number; y: number }>();
    let width = 0, height = 0;
    for (const id of members) {
      const size = sizes.get(id)!;
      offsets.set(id, { x: 10 + (horizontal ? 0 : width), y: header + (horizontal ? height : 0) });
      width = horizontal ? Math.max(width, size.width) : width + size.width + 20;
      height = horizontal ? height + size.height + 20 : Math.max(height, size.height);
      owners.set(id, card.properties.placement);
    }
    groups.set(card.properties.placement, { members, header, offsets, width: width + (horizontal ? 20 : 0), height: height + header + (horizontal ? -10 : 10) });
  }
  return { groups, owners };
}

export function endpoint(from: PositionedCard, to: PositionedCard) {
  const x = from.x + from.width / 2, y = from.y + from.height / 2;
  const dx = to.x + to.width / 2 - x, dy = to.y + to.height / 2 - y;
  const scale = dx || dy ? Math.min(from.width / 2 / Math.abs(dx), from.height / 2 / Math.abs(dy)) : 0;
  return { x: x + dx * scale, y: y + dy * scale };
}
