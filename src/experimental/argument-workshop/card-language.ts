import { language as interfaceLanguage } from '../../i18n';
import { sourceNames } from './source-types';
import { parseNoteProperties } from '../../integration/note-view-preference';

const labels = new Map(Object.entries({
  Karte: 'card', Kopie: 'copy', Verweis: 'reference', These: 'thesis', Aussage: 'statement', Grund: 'reason', Einwand: 'objection', Erwiderung: 'reply',
  Schlusskritik: 'undercut', Prämisse: 'premise', 'Freier Entwurf': 'draft', Argument: 'argument',
  Notiz: 'note', Kategorie: 'category', Prüfpunkt: 'criterion', Kommentar: 'comment', Essayabsatz: 'paragraph',
  Schluss: 'inference',
  'Erste Prämisse': 'First premise', 'Zweite Prämisse': 'Second premise', Konklusion: 'Conclusion',
  'Gemeinsamer Schluss': 'Joint inference',
}));
/** Only generated words depend on the document language. Never translate user text. */
export function isEnglish(source: string): boolean {
  const properties = parseNoteProperties(source);
  const language = properties?.['eome-language'] ?? properties?.lang ?? properties?.language;
  return typeof language === 'string' ? /^en(?:$|[-_])/i.test(language) : interfaceLanguage()==='en';
}

export function generatedWords(source: string): (label: string) => string {
  const english = isEnglish(source);
  return label => english ? labels.get(label) ?? sourceNames.get(label) ?? label : label;
}
