export type Language = 'en' | 'de';
let current: Language = 'en';
const refresh = new Set<() => void>();

export function language(): Language { return current; }
export function t(en: string, de: string): string {
  return current === 'de' ? de : en;
}

export function setLanguage(next: Language): void {
  if (next === current) return;
  current = next;
  for (const update of Array.from(refresh)) update();
}

// Module-level label tables retain their identity across preference changes.
// Only fixed, equal-shaped tables belong here, never note data or DOM elements.
export function localizedLabels<T extends object>(build: () => T): T {
  const values = build();
  refresh.add(() => { Object.assign(values, build()); });
  return values;
}

export function onLanguageChange(update: () => void): () => void {
  refresh.add(update);
  return () => { refresh.delete(update); };
}
