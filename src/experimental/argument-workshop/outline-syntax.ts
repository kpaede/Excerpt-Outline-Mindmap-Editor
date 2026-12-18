import { knownTerm } from './terms';
import { t } from '../../i18n';
import { cardSubtypes } from './card-subtypes';
import { readRelation, relationLines } from './relation-syntax';
import { contentOf, contentKeys, structureKeys, type ContentType, type Structure } from './vocabulary';
import { sourceNames } from './source-types';
import { roleKeys, type MemberRole, type Definition, type Feedback, type Kind, type Link, type LinkKind, type Properties, validateProperties } from './model';

// All newly written nodes and references use square brackets. Accept authored
// Argdown headings and the earlier German fields without rewriting on open.
const name = '[A-Za-z][A-Za-z0-9-]*';
const reference = `(?:\\[(${name})\\]|<(${name})>|\\^(${name}))`;
const named = new RegExp(`^(?:\\[(${name})\\]|<(${name})>)(?:: ?(.*)| +\\^(${name}))$`);
const steps = new RegExp(`^-- (.+) => \\[(${name})\\] -- \\^(${name})(?:: ?(.*))?$`);
const workKinds = { Quelle: 'source', Kommentar: 'comment', Prüfung: 'criterion', Essay: 'essay', Kategorie: 'category' } as const;
const work = new RegExp(`^(${Object.keys(workKinds).join('|')}) \\[(${name})\\]: ?(.*)$`);
const roles = new Map<string, Definition['role']>([
  ['These', 'thesis'], ['Einwand', 'objection'], ['Erwiderung', 'reply'],
  ['thesis', 'thesis'], ['objection', 'objection'], ['reply', 'reply'],
]);
const aliases = new Map(Object.entries({
  Titel: 'title', Rolle: 'role', Art: 'source-type', Verwendet: 'steps', Vorkommen: 'placement',
  Entwurf: 'draft', Position: 'position', Akzeptanz: 'acceptance', Schlussstärke: 'strength',
  Zuverlässigkeit: 'reliability', Belegt: 'evidence', Kommentiert: 'annotation', Prüft: 'assesses', 'Essay zu': 'essay-for',
}));
const relations: Record<LinkKind, string> = {
  support: '+>', attack: '->', undercut: '_>', evidence: 'evidence:',
  annotation: 'annotation:', assesses: 'assesses:', 'essay-for': 'essay-for:',
};
const byMarker = new Map(Object.entries(relations).map(([kind, marker]) => [marker, kind as LinkKind]));

export function isCardHeading(text: string): boolean {
  const first = text.split('\n', 1)[0];
  return named.test(first) || work.test(first) || /^-- .* => /.test(first);
}

function parseRef(value: string): string {
  const match = new RegExp(`^${reference}$`).exec(value);
  if (!match) throw new Error(t('Invalid card reference: ', 'Ungültiger Kartenbezug: ') + `${value}`);
  return match[1] ?? match[2] ?? match[3];
}

function parseLink(entity: string, value: string, kind: LinkKind, links: Link[]): Link {
  const match = new RegExp(`^${reference}(?: +\\^(${name}))?$`).exec(value);
  if (!match) throw new Error(t('Invalid relation target: ', 'Ungültiges Beziehungsziel: ') + `${value}`);
  const target = match[1] ?? match[2] ?? match[3];
  const base = `r-${entity}-${kind}-${target}`;
  let id = match[4] ?? base;
  for (let n = 2; !match[4] && links.some(link => link.id === id); n++) id = `${base}-${n}`;
  return { id, kind, target, ...(match[4] ? { explicitId: true } : {}) };
}

export function decodeArgumentCard(text: string): { markdown: string; properties: Properties } {
  const [heading, ...lines] = text.split('\n');
  const logical = named.exec(heading);
  const step = steps.exec(heading);
  const material = work.exec(heading);
  if (logical?.[4]) {
    const position = lines.length === 1 && /^(position|offset): (-?\d+), (-?\d+)$/.exec(lines[0]);
    if (lines.length && !position) throw new Error(t("A reference has no card text of its own.", "Ein Verweisvorkommen hat keinen eigenen Kartentext."));
    const entity = logical[1] ?? logical[2];
    return { markdown: `↪ ${entity}`, properties: { entity, placement: logical[4], ...(position ? {[position[1]]:{x:+position[2],y:+position[3]}} : {}) } };
  }
  const entity = logical?.[1] ?? logical?.[2] ?? step?.[3] ?? material?.[2];
  if (!entity) throw new Error(t('Unknown card heading: ', 'Unbekannter Kartenanfang: ') + `${heading.slice(0, 100)}`);
  const kind: Kind = logical?.[1] ? 'statement' : logical?.[2] ? 'argument' : step ? 'inference' : workKinds[material![1] as keyof typeof workKinds];
  const definition: Definition = { kind, label: '' };
  const properties: Properties = { entity, placement: entity, definition };
  if (step) {
    definition.premises = step[1].split(' + ').map(parseRef);
    definition.conclusion = step[2];
  }
  const links: Link[] = [];
  const extensions: string[] = [];
  const seen = new Set<string>(kind === 'statement' ? [] : step ? ['kind', 'inference'] : ['kind']);
  const firstText = logical?.[3] ?? step?.[4] ?? material?.[3] ?? '';
  let cursor = 0;
  fields: for (; cursor < lines.length; cursor++) {
    const line = lines[cursor].replace(/\s+$/, '');
    if (!line) { cursor++; break; }
    if (/^(?:Erweiterung|extension) [\p{L}\p{N}-]+: /u.test(line)) { extensions.push(lines[cursor]); continue; }
    const feedback = /^comment(?: (positive|needs-work|problem))?( done)?(?: \^([a-zA-Z][a-zA-Z0-9-]*))?:(?: (.+))?$/.exec(line);
    if (feedback) {
      // Preserve a Markdown hard break at the end of the first comment line.
      const parts = [feedback[4] ? feedback[4] + lines[cursor].slice(line.length) : ''];
      while (lines[cursor + 1]?.startsWith('  ')) parts.push(lines[++cursor].slice(2));
      (definition.comments ??= []).push({ text: parts.join('\n'), ...(feedback[3] ? { id: feedback[3] } : {}), ...(feedback[2] ? { done: true } : {}), verdict: feedback[1] as Feedback['verdict'] });
      continue;
    }
    const field = /^([^:]+):[ \t]*(.*)$/.exec(line);
    const key = field && (aliases.get(field[1]) ?? field[1]);
    const arrow = /^(\+>|->|_>)(?:\s+|$)(.*)$/.exec(line);
    const relation = byMarker.get(arrow?.[1] ?? key + ':');
    if (relation) {
      links.push(parseLink(entity, arrow?.[2] ?? field![2], relation, links));
      continue;
    }
    if (/^(?:<\+|<-|<_|><|==)(?:\s|$)/.test(line)) throw new Error(t('Unsupported relation notation: ', 'Beziehung in dieser Schreibweise noch nicht unterstützt: ') + `${line}`);
    if (!field || !key) break;
    const value = field[2];
    if (key.startsWith('member-role ')) {
      const role = key.slice(12) as MemberRole;
      if (!roleKeys.includes(role) || definition.memberRoles?.[role]) throw new Error(t("Unknown or duplicate member role.", "Unbekannte oder doppelte Mitgliedsrolle."));
      (definition.memberRoles ??= {})[role] = [...new Set(value.split(/,\s*/).map(parseRef))];
      continue;
    }
    if (key === 'relation') {
      (definition.relations ??= []).push(readRelation(value));
      continue;
    }
    if (key === 'gloss' || key === 'explain' || key === 'process') {
      const match = /^\^([a-zA-Z][\w-]*) (.+)$/.exec(value);
      const r = match && definition.relations?.find(item => item.id === match[1]);
      if (key === 'gloss' && match) {
        const subject = r ?? links.find(link => link.id === match[1]);
        if (!subject || subject.caption) throw new Error(t("Ambiguous label reference · ", "Unklarer Bezug der Beschriftung · ") + value);
        subject.caption = match[2];
        continue;
      }
      if (!r || !match) throw new Error(t("Missing relation · ", "Beziehung fehlt · ") + value);
      if (key === 'process') r.process = parseRef(match[2]);
      else r.explanation = match[2];
      continue;
    }
    if (seen.has(key)) throw new Error(t('Duplicate card property: ', 'Doppelte Karteneigenschaft: ') + `${key}`);
    seen.add(key);
    switch (key) {
      case 'kind': definition.kind = value as Kind; break;
      case 'content':
        if (!contentKeys.includes(value as ContentType)) throw new Error(t("Unknown card type · ", "Unbekannter Kartentyp · ") + value);
        definition.content = value as ContentType; break;
      case 'subtype': definition.subtype = value; break;
      case 'classifications': definition.classifications = value.split(/,\s*/); break;
      case 'members': definition.members = value ? value.split(/,\s*/).map(parseRef) : []; break;
      case 'structure':
        if (!structureKeys.includes(value as Structure)) throw new Error(t("Unknown group · ", "Unbekannte Gruppe · ") + value);
        definition.structure = value as Structure; break;
      case 'caption': case 'summary': case 'citation': case 'context': definition[key] = value; break;
      case 'collapsed':
        if (value !== 'true' && value !== 'false') throw new Error(t("Invalid display state.", "Ungültiger Darstellungszustand."));
        definition.collapsed = value === 'true'; break;
      case 'width':
        if (!/^\d+$/.test(value) || +value < 100 || +value > 1600) throw new Error(t("Invalid width.", "Ungültige Breite."));
        definition.width = +value; break;
      case 'title': definition.label = value; break;
      case 'role':
        if (!roles.has(value)) throw new Error(t('Unknown role: ', 'Unbekannte Rolle: ') + `${value}`);
        definition.role = roles.get(value);
        break;
      case 'essay-part': definition.essayPart = value as Definition['essayPart']; break;
      case 'ignore-check': definition.ignoredChecks = value.split(/,\s*/); break;
      case 'stance': definition.stance = value as Definition['stance']; break;
      case 'source-type': definition.sourceType = sourceNames.get(value) ?? value; break;
      case 'steps': definition.inferences = value ? value.split(/,\s*/).map(parseRef) : []; break;
      case 'inference': {
        const pair = value.split(/\s*=>\s*/);
        if (pair.length !== 2) throw new Error(t("Expected [a] + [b] => [c].", "Erwartet [a] + [b] => [c]."));
        definition.premises = pair[0].split(/\s*\+\s*/).map(parseRef);
        definition.conclusion = parseRef(pair[1]);
        break;
      }
      case 'placement': properties.placement = parseRef(value); break;
      case 'draft':
        if (!['true', 'ja'].includes(value)) throw new Error(t("Expected “draft: true”.", "Erwartet „draft: true“."));
        properties.draft = true;
        break;
      case 'offset': case 'position': {
        const pair = /^(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?),\s*(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)$/i.exec(value);
        if (!pair) throw new Error(t("Position requires two coordinates.", "Position erwartet zwei Koordinaten."));
        properties[key] = { x: Number(pair[1]), y: Number(pair[2]) };
        break;
      }
      case 'acceptance': case 'strength': case 'reliability':
        definition.assessment = { ...definition.assessment, [key]: value };
        break;
      default: break fields;
    }
  }
  if (definition.subtype !== undefined || definition.classifications) {
    const type = contentOf(definition);
    const values = [...definition.classifications ?? []];
    if (definition.subtype !== undefined) values.push(definition.subtype);
    // Keep historical argument annotations intact when an unrelated field changes.
    if (!type || (type!=='argument' && values.some(value => !knownTerm(cardSubtypes[type],value)))) throw new Error(t("Unknown card subtype.", "Unbekannter Kartenuntertyp."));
  }
  if ((definition.members || definition.memberRoles) && !definition.structure) throw new Error(t("Members require a frame.", "Mitglieder benötigen einen Rahmen."));
  if (links.length) definition.links = links;
  if (extensions.length) properties.outlineExtensions = extensions;
  validateProperties(properties);
  return { markdown: [firstText, ...lines.slice(cursor)].join('\n'), properties };
}

const ref = (id: string) => `[${id}]`;
export function encodeArgumentCard(markdown: string, properties: Properties): string {
  validateProperties(properties);
  const { entity, placement, definition: d } = properties;
  const location = properties.offset ? 'offset: ' + properties.offset.x + ', ' + properties.offset.y
    : properties.position ? 'position: ' + properties.position.x + ', ' + properties.position.y : '';
  if (!d) return `${ref(entity)} ^${placement}` + (location ? '\n' + location : '');
  const [first, ...body] = markdown.replace(/\r\n/g, '\n').split('\n');
  const fields: string[] = [];
  if (d.kind !== 'statement') fields.push('kind: ' + d.kind);
  if (d.kind === 'inference') fields.push(`inference: ${d.premises!.map(ref).join(' + ')} => ${ref(d.conclusion!)}`);
  if (d.content) fields.push('content: ' + d.content);
  if (d.subtype) fields.push('subtype: ' + d.subtype);
  if (d.classifications?.length) fields.push('classifications: ' + d.classifications.join(', '));
  if (d.members?.length) fields.push('members: ' + d.members.map(ref).join(', '));
  for (const role of roleKeys) {
    const ids = d.memberRoles?.[role];
    if (ids?.length) fields.push('member-role ' + role + ': ' + ids.map(ref).join(', '));
  }
  if (d.structure) fields.push('structure: ' + d.structure);
  for (const key of ['caption', 'summary', 'context', 'citation', 'width', 'collapsed'] as const) {
    if (d[key]) fields.push(key + ': ' + d[key]);
  }
  for (const relation of d.relations ?? []) fields.push(...relationLines(relation));
  if (d.label) fields.push('title: ' + d.label);
  if (placement !== entity) fields.push('placement: ' + ref(placement));
  if (d.essayPart) fields.push('essay-part: ' + d.essayPart);
  if (d.ignoredChecks?.length) fields.push('ignore-check: ' + d.ignoredChecks.join(', '));
  if (d.stance) fields.push('stance: ' + d.stance);
  if (d.role) fields.push('role: ' + d.role);
  if (d.sourceType) fields.push('source-type: ' + d.sourceType);
  if (d.inferences?.length) fields.push('steps: ' + d.inferences.map(ref).join(', '));
  for (const facet of ['acceptance', 'strength', 'reliability'] as const) {
    const value = d.assessment?.[facet];
    if (value !== undefined) fields.push(facet + ': ' + value);
  }
  for (const link of d.links ?? []) {
    fields.push(`${relations[link.kind]} ${ref(link.target)}${link.explicitId === true ? ` ^${link.id}` : ''}`);
    if (link.caption) fields.push('gloss: ^' + link.id + ' ' + link.caption);
  }
  for (const comment of d.comments ?? []) {
    const [text, ...rest] = comment.text.split('\n');
    fields.push('comment' + (comment.verdict ? ' ' + comment.verdict : '') + (comment.done ? ' done' : '') + (comment.id ? ' ^' + comment.id : '') + ':' + (text ? ' ' + text : ''), ...rest.map(line => '  ' + line));
  }
  if (properties.draft) fields.push('draft: true');
  if (location) fields.push(location);
  if (Array.isArray(properties.outlineExtensions)) {
    for (const line of properties.outlineExtensions) {
      if (typeof line !== 'string' || !/^(?:Erweiterung|extension) [\p{L}\p{N}-]+: [^\r\n]*$/u.test(line)) throw new Error(t("Invalid extension line.", "Ungültige Erweiterungszeile."));
      fields.push(line);
    }
  }
  if (fields.some(line => /[\r\n]/.test(line))) throw new Error(t("Properties must fit on one line.", "Eigenschaften müssen einzeilig sein."));
  return [`${ref(entity)}:${first ? ' ' + first : ''}`, ...fields, ...(body.length ? ['', ...body] : [])].join('\n');
}
