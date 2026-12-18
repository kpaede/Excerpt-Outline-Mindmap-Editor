import { t, localizedLabels } from '../../i18n';
import { isEnglish } from './card-language';
import { readWorkshop } from './codec';
import type { WorkshopSnapshot } from './controller';
import { strengthRank } from './essay-plan';
import type { Definition } from './model';
import { reviseDefinition } from './operations';

export const ratings = localizedLabels(() => ({
  acceptance: [['accept', t("Accepted", "Akzeptiert")], ['unsure', t("Uncertain", "Unsicher")], ['reject', t("Rejected", "Abgelehnt")]],
  strength: [['strong', t("Strong", "Stark")], ['weak', t("Weak", "Schwach")], ['nil', t("No force", "Ohne Stärke")]],
  reliability: [['solid', t("Reliable", "Zuverlässig")], ['shaky', t("Questionable", "Fraglich")], ['nil', t("Unreliable", "Unzuverlässig")]],
} as const));
export type Facet = keyof typeof ratings;
export interface Hint {
  rule: string;
  title: string;
  message: string;
  entity: string;
  placements: string[];
  ignored: boolean;
}
interface RatingTarget { entity: string; placement: string; facets: Facet[]; definition: Definition }
const cached = new WeakMap<WorkshopSnapshot, ReturnType<typeof inspect>>();
export function workshopChecks(snapshot: WorkshopSnapshot) {
  let result = cached.get(snapshot);
  if (!result) { result = inspect(snapshot); cached.set(snapshot, result); }
  return result;
}

function inspect(snapshot: WorkshopSnapshot) {
  const doc = snapshot.document;
  const defs = doc.definitions;
  const english = isEnglish(doc.source);
  const hints: Hint[] = [];
  const targets: RatingTarget[] = [];
  const add = (entity: string, rule: string, title: string, message: string, placements?: string[]) => {
    const card = defs.get(entity)!;
    hints.push({ entity, rule, title, message, placements: placements ?? [card.properties.placement],
      ignored: !!card.properties.definition?.ignoredChecks?.includes(rule) });
  };
  const supported = new Set<string>();
  const attacked = new Set<string>();
  const premises = new Set<string>();
  const branches = new Set<string>();
  const rejected = (id: string) => /^(reject(ed)?|abgelehnt|nein)$/i.test(defs.get(id)?.properties.definition?.assessment?.acceptance?.trim() ?? '');
  const accepted = (id: string) => /^(accept(ed)?|akzeptiert|ja)$/i.test(defs.get(id)?.properties.definition?.assessment?.acceptance?.trim() ?? '');
  for (const r of snapshot.relations) {
    if (r.onRelation || r.direction === 'symmetric' || (r.family !== 'support' && r.family !== 'critique')) continue;
    const set = r.family === 'support' ? supported : attacked;
    if (r.direction !== 'backward') set.add(r.target);
    if (r.direction !== 'forward') for (const member of [r.source, ...r.participants]) set.add(member);
  }
  for (const edge of snapshot.graph.edges) {
    const source = defs.get(edge.source);
    const target = defs.get(edge.target);
    if (!source || !target || source.properties.draft || target.properties.draft) continue;
    const d = source.properties.definition!;
    if (edge.kind === 'evidence') {
      supported.add(edge.target);
      if (/^(solid|zuverlässig)$/i.test(d.assessment?.reliability ?? '') && rejected(edge.target)) {
        add(edge.source, 'source-rating', t("Review assessments", "Bewertungen prüfen"), t("The source is rated reliable, but the statement it supports is rejected.", "Die Quelle gilt als zuverlässig, die belegte Aussage ist abgelehnt."));
      }
    }
    if (edge.kind === 'premise') premises.add(edge.source);
    if (edge.kind !== 'conclusion' && edge.layer !== 'dialectical') continue;
    const attack = edge.kind === 'attack' || edge.kind === 'undercut' || d.stance === 'attack' || d.stance === 'reply';
    (attack ? attacked : supported).add(edge.target);
    branches.add(edge.source);
  }
  for (const [id, card] of defs) {
    const { placement, definition: d, draft } = card.properties;
    if (!d || d.kind === 'essay' || d.kind === 'comment' || d.kind === 'note' || d.kind === 'criterion') continue;
    if (draft) { add(id, 'parked', t("Draft", "Freier Entwurf"), t("Assign the card to a branch.", "Ordne die Karte einem Zweig zu.")); continue; }
    if (d.kind === 'category') continue;
    const facets: Facet[] = [];
    if (d.kind === 'statement' && (!d.content || d.content === 'statement')) {
      facets.push('acceptance');
      const plain = card.markdown.replace(/"[^"]*"|„[^“]*“|“[^”]*”|«[^»]*»|‚[^‘]*‘|‘[^’]*’|\x60[^\x60]*\x60/g, ' ').trim();
      if (/\?[\s*_]*$/.test(plain)) add(id, 'question', t("Question", "Frage"), t("Formulate a statement that can be accepted or rejected.", "Formuliere eine Aussage, die man annehmen oder ablehnen kann."));
      if ((english ? /\b(and|or)\b/i : /\b(und|oder)\b/i).test(plain)) {
        add(id, 'multiple', t("Two statements?", "Zwei Aussagen?"), t("Can these parts be assessed independently? If so, separate them.", "Lassen sich die Teile unabhängig beurteilen? Dann trenne sie."));
      }
      if (premises.has(id) && !supported.has(id)) add(id, 'unsupported', t("Missing justification", "Begründung fehlt"), t("A reason or a source could support this premise.", "Ein Grund oder eine Quelle könnte diese Prämisse stützen."));
    }
    if (d.kind === 'source') facets.push('reliability');
    if (branches.has(id) || d.kind === 'inference' || d.kind === 'argument') {
      facets.push('strength');
      const ids = d.premises ?? (d.kind === 'statement' ? [id] : []);
      const rank = strengthRank(d.assessment?.strength);
      if (ids.length && rank === 0 && ids.every(rejected)) add(id, 'strength-rejected', t("Review assessments", "Bewertungen prüfen"), t("The inference is rated strong, but all premises are rejected.", "Der Schluss gilt als stark, alle Prämissen sind abgelehnt."));
      if (ids.length && rank === 3 && ids.every(accepted) && !attacked.has(id) && !ids.some(p => attacked.has(p))) {
        add(id, 'strength-accepted', t("Review assessments", "Bewertungen prüfen"), t("All premises are accepted. Why does the inference fail in the absence of objections?", "Alle Prämissen sind akzeptiert. Warum trägt der Schluss trotz fehlender Einwände nicht?"));
      }
    }
    if (facets.length) targets.push({ entity: id, placement, facets, definition: d });
  }
  if (targets.some(t => t.facets.some(f => t.definition.assessment?.[f]?.trim()))) {
    const incomplete = targets.filter(t => t.facets.some(f => !t.definition.assessment?.[f]?.trim()));
    const n = incomplete.reduce((count, t) => count + t.facets.filter(f => !t.definition.assessment?.[f]?.trim()).length, 0);
    if (n) add(targets[0].entity, 'unrated', t("Incomplete assessment", "Bewertung unvollständig"), n === 1 ? t("One rating is missing.", "Eine Bewertung fehlt.") : n + t(" ratings are missing.", " Bewertungen fehlen."), incomplete.map(t => t.placement));
  }
  const open = new Set(snapshot.graph.diagnostics.map(item=>item.entity));
  const entities = new Map(doc.cards.map(card=>[card.properties.placement,card.properties.entity]));
  for (const hint of hints) {
    if (!hint.ignored) for (const at of hint.placements) open.add(entities.get(at) ?? hint.entity);
  }
  for (const [entity,entries] of snapshot.threads) {
    if (entries.some(entry=>!entry.done)) open.add(entity);
  }
  return { hints, targets, openCards:open.size, count: snapshot.graph.diagnostics.length + hints.filter(h => !h.ignored).length };
}

export function ignoreHint(source: string, hint: Hint, ignore: boolean): string {
  const ignored = new Set(readWorkshop(source).definitions.get(hint.entity)?.properties.definition?.ignoredChecks);
  if (ignore) ignored.add(hint.rule);
  else ignored.delete(hint.rule);
  return reviseDefinition(source, hint.entity, { ignoredChecks: [...ignored] });
}
