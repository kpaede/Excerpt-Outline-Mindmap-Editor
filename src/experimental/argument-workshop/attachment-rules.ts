import { t, localizedLabels } from '../../i18n';
import { kinds, type Kind, type LinkKind, type Definition } from './model';

const claims: Kind[] = ['statement', 'argument'];
const logical: Kind[] = [...claims, 'inference'];

/** The same endpoint constraints apply to Markdown, the palette, moves and the relationship editor. */
export const targets: Record<LinkKind, Kind[]> = {
  support: claims, attack: claims, undercut: ['argument'], evidence: ['statement'],
  annotation: [...kinds], assesses: [...logical, 'source'], 'essay-for': [...logical, 'source'],
};

export function linkKindsFor(kind: Kind): LinkKind[] {
  switch (kind) {
    case 'statement': case 'argument': return ['support', 'attack', 'undercut'];
    case 'source': return ['evidence'];
    case 'note': case 'comment': return ['annotation'];
    case 'criterion': return ['assesses'];
    case 'essay': return ['essay-for'];
    default: return [];
  }
}

export function acceptsRelation(from: Kind, relation: LinkKind, to: Kind): boolean {
  return linkKindsFor(from).includes(relation) && targets[relation].includes(to);
}

export const targetHints: Record<LinkKind, string> = localizedLabels(() => ({
  support: t("Select a statement or an argument.", "Wähle eine Aussage oder ein Argument."),
  attack: t("Select a statement or an argument.", "Wähle eine Aussage oder ein Argument."),
  undercut: t("Select the argument whose inference you wish to challenge.", "Wähle das Argument, dessen Schluss du kritisieren möchtest."),
  evidence: t("Drag the source onto the statement or premise it supports.", "Ziehe die Quelle auf die Aussage oder Prämisse, die sie belegt."),
  annotation: t("Select the card you want to comment on.", "Wähle die Karte, die du kommentieren möchtest."),
  assesses: t("Select a statement, argument, inference or source.", "Wähle eine Aussage, ein Argument, einen Schluss oder eine Quelle."),
  'essay-for': t("Select a statement, argument, inference or source.", "Wähle eine Aussage, ein Argument, einen Schluss oder eine Quelle."),
}));

export function canGroup(child: Kind, parent: Kind): boolean {
  if (parent === 'category' && child === 'statement') return true;
  if (child === 'category') return parent === 'category' || parent === 'statement' || parent === 'argument';
  return (child === 'statement' || child === 'argument') && (parent === 'statement' || parent === 'argument');
}

export function dragRelation(definition: Definition): LinkKind | undefined {
  const links = new Set(definition.links?.map(link => link.kind));
  if (links.size > 1) return;
  if (links.size) return [...links][0];
  if (definition.role === 'thesis') return;
  if (definition.role === 'objection' || definition.role === 'reply') return 'attack';
  return linkKindsFor(definition.kind)[0];
}
