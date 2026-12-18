import { t, localizedLabels } from '../../i18n';
import { addComment } from './comments';
import { acceptsBranch, categoryOwner, groupingHint } from './grouping';
import { documentIdGenerator } from './card-ids';
import { premiseTarget, addPremise } from './premise-target';
import { canGroup, targets, targetHints } from './attachment-rules';
import { sourceTypes } from './source-types';
import { type Definition, type Feedback, type Kind, type LinkKind, type WorkshopDocument } from './model';
import { appendCard, assignDrafts, moveCard } from './operations';
import { readWorkshop } from './codec';
import type { Point } from './map-layout';

export interface QuickCard {
  label: string;
  icon: string;
  kind: Kind;
  role?: Definition['role'];
  link?: LinkKind;
  sourceType?: string;
  verdict?: Feedback['verdict'];
}


export const quickCards = localizedLabels(() => ({
  statement: { label: t("Statement", "Aussage"), icon: 'square', kind: 'statement' },
  essay: { label: t("Essay paragraph", "Essayabsatz"), icon: 'file-text', kind: 'essay', link: 'essay-for' },
  thesis: { label: t("Thesis", "These"), icon: 'flag', kind: 'statement', role: 'thesis' },
  reason: { label: t("Reason", "Grund"), icon: 'arrow-up-right', kind: 'statement', link: 'support' },
  objection: { label: t("Objection", "Einwand"), icon: 'circle-minus', kind: 'statement', role: 'objection', link: 'attack' },
  reply: { label: t("Reply", "Erwiderung"), icon: 'reply', kind: 'statement', role: 'reply', link: 'attack' },
  critique: { label: t("Undercutting objection", "Schlusskritik"), icon: 'unlink', kind: 'statement', link: 'undercut' },
  premise: { label: t("Premise", "Prämisse"), icon: 'list-plus', kind: 'statement' },
  draft: { label: t("Draft", "Freier Entwurf"), icon: 'sticky-note', kind: 'statement' },
  argument: { label: 'Argument', icon: 'git-fork', kind: 'argument' },
  note: { label: t("Note", "Notiz"), icon: 'sticky-note', kind: 'note', link: 'annotation' },
  category: { label: t("Category", "Kategorie"), icon: 'folder', kind: 'category' },
  criterion: { label: t("Review item", "Prüfpunkt"), icon: 'list-checks', kind: 'criterion', link: 'assesses' },
  comment: { label: t("Comment", "Kommentar"), icon: 'message-square', kind: 'comment', link: 'annotation' },
} satisfies Record<string, QuickCard>));

export const sources: QuickCard[] = localizedLabels(()=>sourceTypes.map(([type, label, icon]) => ({
  label, icon, sourceType: type === 'source' ? undefined : type, kind: 'source' as const, link: 'evidence' as const,
})));

export const comments: QuickCard[] = localizedLabels(() => ([
  quickCards.comment,
  { ...quickCards.comment, label: t("Green comment", "Grüner Kommentar"), verdict: 'positive' },
  { ...quickCards.comment, label: t("Orange comment", "Oranger Kommentar"), verdict: 'needs-work' },
  { ...quickCards.comment, label: t("Red comment", "Roter Kommentar"), verdict: 'problem' },
]));

export function quickTarget(doc: WorkshopDocument, item: QuickCard, at?: string) {
  const placement = doc.cards.find(card => card.properties.placement === at);
  const container = placement && doc.definitions.get(placement.properties.entity);
  const followsFolder = container?.properties.definition?.kind === 'category' && (item.link === 'support' || item.link === 'attack');
  const target = followsFolder ? categoryOwner(doc, container) : container;
  const kind = target?.properties.definition?.kind;
  if (!target || !placement || !kind || item === quickCards.draft || item === quickCards.thesis) return;
  if (!acceptsBranch(doc, target, item.kind)) return;
  if (item === quickCards.statement && kind !== 'category') return;
  const premise = item === quickCards.premise ? premiseTarget(doc, target) : undefined;
  const accepted = item.link ? targets[item.link].includes(kind)
    : item === quickCards.premise ? !!premise : canGroup(item.kind, kind);
  return accepted ? { target, placement, premise } : undefined;
}

export interface QuickIds { entity: string; placement: string; link: string }

export function insertQuickCard(source: string, item: QuickCard, markdown: string,
  ids: QuickIds, at?: string, point?: Point): string {
  const doc = readWorkshop(source);
  const match = quickTarget(doc, item, at);
  if (item.kind === 'comment') {
    if (!match) throw new Error(targetHints.annotation);
    return addComment(source, match.target.properties.entity, { text: markdown, verdict: item.verdict });
  }
  if (item.kind === 'category' && !match && at) throw new Error(groupingHint());
  if (item === quickCards.statement && at && !match) throw new Error(t("Create a statement in an empty area or a category.", "Lege eine Aussage auf der freien Fläche oder in einer Kategorie an."));
  if (item === quickCards.premise && !match) throw new Error(t("Select an inference, one of its premises, or a single reason for a statement.", "Wähle einen Schluss, eine seiner Prämissen oder einen einzelnen Grund für eine Aussage."));
  const park = !!point && !at && item !== quickCards.thesis && item !== quickCards.statement && item !== quickCards.category;
  if (item.link && !match && (!park || item === quickCards.critique)) throw new Error(targetHints[item.link]);
  if (at && !match && !item.link && item !== quickCards.thesis && item !== quickCards.draft) {
    throw new Error(t("Select a statement, argument or category to place the card.", "Wähle eine Aussage, ein Argument oder eine Kategorie zum Einordnen."));
  }
  const about = match?.target.properties.entity;
  const draft = item === quickCards.draft || park;
  const definition: Definition = {
    kind: item.kind, label: '',
    ...(item.role ? { role: item.role } : {}),
    ...(item.sourceType ? { sourceType: item.sourceType } : {}),
    ...(item.link && about ? { links: [{ id: ids.link, kind: item.link, target: about }] } : {}),
  };
  const position = draft ? point ?? { x: 30, y: 430 + doc.cards.filter(card => card.properties.draft).length * 174 } : undefined;
  let next = appendCard(source, markdown, { placement: ids.placement, entity: ids.entity, definition, draft, position });
  if (!match || !about) return next;
  if (match.premise) return addPremise(next, match.premise, ids.entity, documentIdGenerator(readWorkshop(next)));
  if (item.link === 'support' || item.link === 'attack' || item.link === 'undercut' ||
      (!item.link && match.target.properties.draft)) next = assignDrafts(next, [about]);
  return moveCard(next, ids.placement, match.placement.properties.placement, true);
}
