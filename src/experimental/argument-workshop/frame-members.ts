import { t } from '../../i18n';
import type { WorkshopDocument, Definition, MemberRole } from './model';
import { roleKeys } from './model';
import type { Structure } from './vocabulary';
import { readWorkshop } from './codec';
import { reviseDefinition } from './operations';

/** Frame membership refers to occurrences so reusing a card doesn't move its other copies. */
export function frameMembers(doc: WorkshopDocument) {
  const roles = new Map<string,string>();
  const members = new Map<string,string[]>(), owners = new Map<string,string>();
  const byLine = new Map(doc.cards.map(c => [c.node.line,c.properties.placement]));
  for (const {properties:p,node} of doc.cards) {
    if (!p.definition?.structure) continue;
    const children = node.children.map(n=>byLine.get(n.line)).filter((id): id is string=>!!id);
    const list = [...new Set([...children,...p.definition.members ?? []])];
    for (const member of list) {
      if (owners.has(member)) throw new Error(t("Two frames claim [", "Zwei Rahmen beanspruchen [") + member + '].');
      owners.set(member,p.placement);
    }
    for (const role of frameRoles(p.definition)) {
      for (const key of p.definition.memberRoles?.[role.key] ?? []) {
        if (list.includes(key)) roles.set(key,[roles.get(key),role.label].filter(Boolean).join(' · '));
      }
    }
    members.set(p.placement,list);
  }
  const ancestors = (id: string) => {
    const chain = new Set<string>();
    while (owners.has(id)) {
      id = owners.get(id)!;
      if (chain.has(id)) throw new Error(t("Cyclic grouping.", "Zyklische Gruppierung."));
      chain.add(id);
    }
    return chain;
  };
  const order = [...members.keys()].map(id => ({id,depth:ancestors(id).size})).sort((a,b)=>b.depth-a.depth);
  return { members,owners,ancestors,order,roles };
}

export function assignMember(source: string, placement: string, group?: string) {
  const doc = readWorkshop(source);
  const frames = frameMembers(doc);
  const old = frames.owners.get(placement);
  const target = group && doc.definitions.get(group);
  if (group && (!target || !target.properties.definition?.structure || target.properties.placement === placement ||
      frames.ancestors(target.properties.placement).has(placement))) throw new Error(t("Invalid nesting.", "Unzulässige Verschachtelung."));
  if (old && target && old === target.properties.placement) return source;
  if (old) {
    const parent = doc.cards.find(c=>c.properties.placement === old)!;
    const list = parent.properties.definition?.members;
    if (!list?.includes(placement)) throw new Error(t("Remove this child from the frame first.", "Nimm diese Unterkarte zuerst aus dem Rahmen."));
    source = reviseDefinition(source,parent.properties.entity,withoutMembers(parent.properties.definition!,new Set([placement])));
  }
  if (target) source = reviseDefinition(source,target.properties.entity,{
    members:[...target.properties.definition?.members ?? [],placement],collapsed:undefined,
  });
  return source;
}


export function frameRoles(definition: Definition): {key:MemberRole;label:string}[] {
  if (definition.structure === 'argument') return [{key:'premise',label:t("Premise", "Prämisse")},{key:'conclusion',label:t("Conclusion", "Konklusion")}];
  if (definition.structure === 'development') return [{key:'initial',label:t("Initial determination", "Ausgangsbestimmung")},
    {key:'moment',label:t("Moment of development", "Entwicklungsmoment")},{key:'result',label:t("Result", "Ergebnis")}];
  return [];
}

export function withoutMembers(frame: Definition, removed: ReadonlySet<string>) {
  const memberRoles = {...frame.memberRoles};
  for (const key of roleKeys) memberRoles[key] = memberRoles[key]?.filter(id=>!removed.has(id));
  return {members:frame.members?.filter(key=>!removed.has(key)),memberRoles};
}

export function toggleRole(source: string, placement: string, key: MemberRole) {
  const doc = readWorkshop(source);
  const owner = frameMembers(doc).owners.get(placement);
  const parent = doc.cards.find(c=>c.properties.placement===owner)?.properties;
  const frame = parent?.definition;
  if (!parent || !frame || !frameRoles(frame).some(role=>role.key === key)) throw new Error(t("This role belongs to another complex.", "Diese Rolle gehört zu einem anderen Komplex."));
  const ids = new Set(frame.memberRoles?.[key]);
  if (ids.has(placement)) ids.delete(placement);
  else ids.add(placement);
  return reviseDefinition(source,parent.entity,{memberRoles:{ ...frame.memberRoles,[key]:[...ids] }});
}

export function changeComplex(source: string, entity: string, structure: Exclude<Structure,'visual'>) {
  const definition = readWorkshop(source).definitions.get(entity)?.properties.definition;
  if (!definition?.structure || definition.structure === 'visual') throw new Error(t("Select a complex.", "Wähle einen Komplex."));
  return reviseDefinition(source,entity,{structure});
}
