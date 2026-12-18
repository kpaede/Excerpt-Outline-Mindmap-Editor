import { knownTerm } from './terms';
import { t } from '../../i18n';
import { familyKeys, subtypes, type Family, type Direction, type Relation } from './vocabulary';

const arrows: Record<Direction, string> = { forward: '->', backward: '<-', both: '<->', symmetric: '--' };
const directions = Object.keys(arrows) as Direction[];
const pattern = /^([a-z]+)(?: \/ ([^+^<>]+?))?((?: \+ \[[a-zA-Z][\w-]*\])*) (->|<-|<->|--) (\[[a-zA-Z][\w-]*\]|\^[a-zA-Z][\w-]*)(?: (draft|dashed|dotted))?(?: (thin|thick|heavy))? \^([a-zA-Z][\w-]*)$/;

export function readRelation(value: string): Relation {
  const match = pattern.exec(value);
  if (!match) throw new Error(t("Incomplete relation · ", "Unvollständige Relation · ") + value);
  const [, code, subtype, rest, arrow, target, style, thickness, id] = match;
  const family = code as Family;
  if (!familyKeys.includes(family) || (subtype && !knownTerm(subtypes[family],subtype))) {
    throw new Error(t("Unknown relation · ", "Unbekannte Relation · ") + value);
  }
  const participants = (rest.match(/\[[^\]]+\]/g) ?? []).map(ref => ref.slice(1, -1));
  if (new Set(participants).size !== participants.length) throw new Error(t("Duplicate participation · ", "Doppelte Teilnahme · ") + id);
  const onRelation = target.startsWith('^');
  return { family, subtype, direction: directions.find(d => arrows[d] === arrow)!, participants,
    id, target: onRelation ? target.slice(1) : target.slice(1,-1), onRelation, sketch: style==='draft',
    pattern: style==='dashed'||style==='dotted' ? style : undefined,
    weight: thickness==='thin'||thickness==='thick'||thickness==='heavy' ? thickness : undefined };
}

export function relationLines(r: Relation): string[] {
  const sources = r.participants.map(id => ' + [' + id + ']').join('');
  const target = r.onRelation ? '^' + r.target : '[' + r.target + ']';
  const lines = ['relation: ' + r.family + (r.subtype ? ' / ' + r.subtype : '') + sources +
    ' ' + arrows[r.direction] + ' ' + target + (r.pattern ? ' '+r.pattern : r.sketch ? ' draft' : '') + (r.weight ? ' '+r.weight : '') + ' ^' + r.id];
  if (r.caption) lines.push('gloss: ^' + r.id + ' ' + r.caption);
  if (r.explanation) lines.push('explain: ^' + r.id + ' ' + r.explanation);
  if (r.process) lines.push('process: ^' + r.id + ' [' + r.process + ']');
  return lines;
}
