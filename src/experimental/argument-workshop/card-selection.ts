export type Bounds = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;

export function intersectCards(area: Bounds, cards: Iterable<[string, Bounds]>): string[] {
  const hits: string[] = [];
  for (const [id, rect] of cards) {
    if (area.left < rect.right && area.right > rect.left && area.top < rect.bottom && area.bottom > rect.top) hits.push(id);
  }
  return hits;
}

export function extendedSelection(current: Iterable<string>, additions: Iterable<string>, toggle = false): Set<string> {
  const result = new Set(current);
  for (const id of additions) {
    if (toggle && result.has(id)) result.delete(id);
    else result.add(id);
  }
  return result;
}

export const additive = (event: MouseEvent) => event.ctrlKey || event.metaKey || event.shiftKey;
