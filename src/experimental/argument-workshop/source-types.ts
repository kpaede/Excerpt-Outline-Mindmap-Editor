export const sourceTypes = [
  ['source', 'Quelle', 'file-text'], ['assumption', 'Eigene Annahme', 'user-check'], ['assertion', 'Behauptung', 'message-square-warning'],
  ['definition', 'Definition', 'book-marked'], ['case-study', 'Fallstudie', 'file-search'], ['common-belief', 'Allgemeine Ansicht', 'users'],
  ['data', 'Daten', 'table'], ['event', 'Ereignis', 'calendar'], ['example', 'Beispiel', 'lightbulb'],
  ['expert-opinion', 'Expertenurteil', 'graduation-cap'], ['law', 'Gesetz', 'scale'], ['media', 'Medien', 'monitor-play'],
  ['personal-experience', 'Erfahrung', 'heart'], ['publication', 'Publikation', 'book-open'], ['quote', 'Zitat', 'quote'],
  ['statistic', 'Statistik', 'chart-column'], ['web', 'Webquelle', 'globe'],
] as const;

export const sourceNames = new Map<string, string>(sourceTypes.map(([code, label]) => [label, code]));
export function sourceLabel(value: string): string {
  return sourceTypes.find(([code]) => code === value)?.[1] ?? value;
}
export function sourceIcon(value?: string): string {
  return sourceTypes.find(([code]) => code === value)?.[2] ?? 'file-text';
}
