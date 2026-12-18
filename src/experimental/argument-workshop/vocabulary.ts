import type { LineStyle } from './line-style';
import type { Definition } from './model';

export const contentTypes = {
  statement: 'Aussage', concept: 'Begriff', example: 'Fall / Beispiel',
  circumstance: 'Sachverhalt', question: 'Frage / Problem', argument: 'Argument',
};
export type ContentType = keyof typeof contentTypes;
export const structures = {
  visual: 'Visueller Rahmen', complex: 'Komplex', argument: 'Argumentationskomplex', development: 'Entwicklungskomplex',
};
export type Structure = keyof typeof structures;
export const families = {
  support: 'Stützung', critique: 'Kritik', definition: 'Bestimmung', foundation: 'Fundierung',
  illustration: 'Erschließung', tension: 'Spannung', development: 'Entwicklung',
};
export type Family = keyof typeof families;
export const subtypes: Record<Family, string[]> = {
  support: ['Begründet', 'Untermauert', 'Plausibilisiert', 'Belegt', 'Bestätigt', 'Impliziert', 'Rechtfertigt'],
  critique: ['Spricht gegen', 'Bestreitet', 'Widerlegt', 'Untergräbt', 'Schlusskritik', 'Problematisiert', 'Relativiert', 'Entkräftet'],
  definition: ['Bestimmt', 'Definiert', 'Präzisiert', 'Differenziert', 'Grenzt ab', 'Expliziert', 'Spezifiziert', 'Verallgemeinert', 'Ist Begriffsmoment von', 'Negativbestimmung'],
  foundation: ['Fundiert', 'Konstituiert', 'Ermöglicht', 'Ist notwendige Bedingung für', 'Ist hinreichende Bedingung für', 'Verursacht', 'Bringt hervor', 'Realisiert', 'Manifestiert', 'Reproduziert'],
  illustration: ['Veranschaulicht', 'Exemplifiziert', 'Konkretisiert', 'Ist Grenzfall für', 'Ist Paradigma für', 'Interpretiert', 'Kontextualisiert', 'Ist analog zu', 'Ist symptomatisch für'],
  tension: ['Steht in Spannung zu', 'Steht im Gegensatz zu', 'Widerspricht logisch', 'Bildet inneren Widerspruch mit', 'Bildet Antinomie mit', 'Setzt wechselseitig voraus'],
  development: ['Entwickelt weiter', 'Durcharbeitet', 'Revidiert', 'Bestimmt negiert', 'Hebt auf', 'Vermittelt', 'Geht über in', 'Schlägt um in'],
};
export type Direction = 'forward' | 'backward' | 'both' | 'symmetric';
export const directionNames: Record<Direction,string> = {
  forward:'Zum Ziel', backward:'Vom Ziel', both:'Beidseitig', symmetric:'Ohne Pfeil',
};
export type DirectionSettings = Partial<Record<Family,Direction>>;
export interface Predicate extends LineStyle {
  family: Family;
  subtype?: string;
  direction: Direction;
}
export interface Relation extends Predicate {
  id: string;
  target: string;
  onRelation?: boolean;
  participants: string[];
  caption?: string;
  explanation?: string;
  process?: string;
}
export interface ToolChoice { content: ContentType; subtype?: string; predicate?: Predicate }
export const familyKeys = Object.keys(families) as Family[];
export const contentKeys = Object.keys(contentTypes) as ContentType[];
export const structureKeys = Object.keys(structures) as Structure[];
export function defaultDirection(family: Family, subtype?: string): Direction {
  if (family === 'tension' || subtype === 'Ist analog zu') return 'symmetric';
  return subtype === 'Geht über in' || subtype === 'Schlägt um in' ? 'backward' : 'forward';
}
export function contentOf(d: Definition): ContentType | undefined {
  return d.kind === 'argument' ? 'argument' : d.kind === 'statement' ? d.content ?? 'statement' : undefined;
}
export function creationDefinition(content: ContentType, subtype?: string): Definition {
  return content === 'argument' ? { kind: 'argument', label: '' }
    : { kind: 'statement', label: '', subtype, content: content === 'statement' ? undefined : content };
}
export function gloss(p: Predicate & {caption?: string}): string { return p.caption || p.subtype || families[p.family]; }
export function toolLabel(choice: ToolChoice): string {
  const { content, predicate } = choice;
  if (content === 'argument' && predicate?.family === 'critique') return 'Gegenargument';
  if (content === 'example' && predicate?.family === 'critique') return 'Gegenbeispiel';
  return contentTypes[content];
}

export function contentLabel(content: ContentType, subtype?: string) {
  return content==='argument' ? contentTypes.argument : subtype || contentTypes[content];
}
