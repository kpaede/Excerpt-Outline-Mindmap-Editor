import type { WorkshopDocument } from './model';
import type { WorkshopSnapshot } from './controller';

export function entityIdGenerator(snapshot: WorkshopSnapshot): (text: string, fallback: string) => string {
  return documentIdGenerator(snapshot.document);
}

export function documentIdGenerator(document: WorkshopDocument) {
  const used = new Set<string>();
  for (const card of document.cards) {
    used.add(card.properties.placement);
    used.add(card.properties.entity);
    const definition = card.properties.definition;
    for (const id of definition?.members ?? []) used.add(id);
    for (const entry of definition?.comments ?? []) if (entry.id) used.add(entry.id);
    for (const link of definition?.links ?? []) { used.add(link.id); used.add(link.target); }
    for (const r of definition?.relations ?? []) {
      used.add(r.id); used.add(r.target);
      for (const id of r.participants) used.add(id);
      if (r.process) used.add(r.process);
    }
    for (const id of definition?.premises ?? []) used.add(id);
    for (const id of definition?.inferences ?? []) used.add(id);
    if (definition?.conclusion) used.add(definition.conclusion);
  }
  return uniqueCardId(used);
}

export function uniqueCardId(used = new Set<string>()): (text: string, fallback: string) => string {
  const next = new Map<string, number>();
  return (text, fallback) => {
    const key = text.split('\n')[0].toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+/, '')
      .split('-').filter(Boolean).slice(0, 5).join('-') || fallback;
    let id = key;
    let n = next.get(key) ?? 2;
    while (used.has(id)) id = `${key}-${n++}`;
    next.set(key, n);
    used.add(id);
    return id;
  };
}
