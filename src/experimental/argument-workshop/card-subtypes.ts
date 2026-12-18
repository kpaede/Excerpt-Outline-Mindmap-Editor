import type { ContentType } from './vocabulary';

export const cardSubtypes: Record<ContentType, string[]> = {
  statement: [
    'Behauptung', 'These', 'Arbeitsthese',
    'Annahme', 'Hypothese', 'Deskriptive Aussage',
    'Ontologische Aussage', 'Epistemische Aussage', 'Normative Aussage',
    'Evaluatives Urteil', 'Ästhetisches Urteil', 'Interpretative Aussage',
    'Phänomenologische Aussage', 'Metatheoretische Aussage', 'Methodologische Aussage',
    'Prinzip',
  ],
  concept: [
    'Begriff', 'Grundbegriff', 'Kategorie',
    'Begriffsbestimmung', 'Definition', 'Begriffsmerkmal',
    'Begriffsmoment', 'Begriffsunterscheidung', 'Gegenbegriff',
    'Grenzbegriff', 'Relationsbegriff', 'Strukturbegriff',
    'Prozessbegriff', 'Formbegriff', 'Reflexionsbegriff',
    'Heuristischer Begriff', 'Metapher', 'Begriffskomplex',
  ],
  example: [
    'Einzelfall', 'Werkbeispiel', 'Werkgruppe',
    'Historischer Fall', 'Gesellschaftlicher Fall', 'Alltagssituation',
    'Erfahrung', 'Phänomen', 'Gedankenexperiment',
    'Hypothetischer Fall', 'Kontrafaktischer Fall', 'Idealisierter Fall',
    'Modellfall', 'Vergleichsfall', 'Minimalpaar',
    'Dokumentierter Fall',
  ],
  circumstance: [
    'Zustand', 'Ereignis', 'Handlung',
    'Prozess', 'Verhältnis', 'Struktur',
    'Mechanismus', 'Bedingung', 'Konstellation',
    'Praxis', 'Institution', 'Historische Entwicklung',
    'Gesellschaftliches Verhältnis', 'Empirischer Befund', 'Beobachtung',
  ],
  question: [
    'Fragestellung', 'Grundfrage', 'Teilfrage',
    'Begriffsfrage', 'Geltungsfrage', 'Begründungsfrage',
    'Möglichkeitsfrage', 'Ontologische Frage', 'Erkenntnisfrage',
    'Normative Frage', 'Interpretationsfrage', 'Methodologische Frage',
    'Problemstellung', 'Aporie', 'Paradox',
    'Antinomie', 'Dilemma', 'Offene Anschlussfrage',
  ],
  argument: [],
};
