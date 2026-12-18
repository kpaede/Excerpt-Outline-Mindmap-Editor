import { term } from './terms';
import { t } from '../../i18n';
import { linePatterns, lineWeights, patternOf, lineStyle, type LinePattern, type LineWeight } from './line-style';
import { showWorkshopMenu } from './workshop-actions';
import { chooseCardType, familyButton, variantArrow, Variants } from './type-menu';
import { deleteCards } from './delete-cards';
import { assignMember, changeComplex } from './frame-members';
import { Menu, Notice } from 'obsidian';
import { WorkshopDialog, type DialogTarget } from './dialogs';
import type { Card } from './model';
import { documentIdGenerator } from './card-ids';
import { treeKinds } from './grouping';
import { changeContent, leaveRelation, reviseRelation, splitRelation } from './landscape';
import { appendCard, moveCard, reviseDefinition } from './operations';
import { contentKeys, contentOf, contentTypes, familyKeys, gloss, type Family, type ContentType,
  type Direction, type Relation, structures } from './vocabulary';

function run(target: DialogTarget, transform: (s: string) => string, at?: string) {
  void target.save(transform, at).catch((e: unknown) => new Notice(e instanceof Error ? e.message : t("Save failed.", "Speichern fehlgeschlagen.")));
}

export function cardActions(menu: Menu, target: DialogTarget, occurrence: Card, card: Card) {
  const { entity, definition: d } = card.properties;
  if (!d) return;
  const at = occurrence.properties.placement;
  const doc = target.snapshot.document;
  const add = (title: string, icon: string, action: () => void) => menu.addItem(i => i.setTitle(title).setIcon(icon).onClick(action));
  const content = contentOf(d);
  if (d.structure || (content && (d.summary || d.collapsed || card.markdown.length>130))) add(d.collapsed ? t("Expand", "Entfalten") : t("Collapse", "Zusammenfassen"), d.collapsed ? 'expand' : 'shrink',
    () => run(target, s => reviseDefinition(s, entity, { collapsed: d.collapsed ? undefined : true }), at));
  const container = target.snapshot.frames.owners.get(at);
  if (!container && !d.structure) return;
  const parent = treeKinds(doc).parents.get(occurrence.node.line);
  if (container && !parent?.properties.definition?.structure) add(t("Remove from group", "Aus Gruppe nehmen"),'log-out',
    () => run(target, s => assignMember(s,at),at));
  if (parent?.properties.definition?.structure) add(t("Remove from group", "Aus Gruppe nehmen"), 'log-out',
    () => run(target, s => moveCard(s, at, parent.properties.placement, false), at));
  if (d.structure) add(t("Dissolve complex", "Komplex auflösen"), 'ungroup', () => run(target, s => {
    if (target.snapshot.relations.some(r => r.process === entity)) throw new Error(t("Detach the developmental process from the relation first.", "Trenne zuerst den Entwicklungsprozess von der Beziehung."));
    const referenced = target.snapshot.relations.some(r=>r.target===entity || r.participants.includes(entity)) ||
      target.snapshot.graph.edges.some(r=>r.target===entity) || doc.cards.some(c=>c!==card && c.properties.entity===entity);
    if (!referenced && !card.markdown && !d.caption && !d.label && !d.comments?.length && !d.relations?.length &&
        !d.context && !d.summary && !d.citation && !d.links?.length && !d.inferences?.length && !container) {
      return deleteCards(s,new Set([at]));
    }
    let next = s;
    for (const child of [...card.node.children].reverse()) {
      const member = doc.cards.find(c => c.node.line === child.line);
      if (member) next = moveCard(next, member.properties.placement, card.properties.placement, false);
    }
    // Preserve the addressable text, comments and references as an ordinary card.
    return reviseDefinition(next, entity, { structure: undefined, members: undefined, memberRoles:undefined, kind: 'statement', collapsed: undefined });
  }, at));
}

export function showCardType(target:DialogTarget, at:string, anchor:HTMLElement, rename:()=>void, variants=new Variants(), remember?:(type:ContentType,subtype?:string)=>void) {
  const occurrence=target.snapshot.document.cards.find(c=>c.properties.placement===at);
  if (!occurrence) return;
  const entity=occurrence.properties.entity;
  const d=target.snapshot.document.definitions.get(entity)?.properties.definition;
  if (!d) return;
  const content=contentOf(d);
  showWorkshopMenu(anchor,menu=>{
    if (content) {
      menu.setUseNativeMenu(false);
      for (const key of contentKeys) {
        const current=key===content && key!=='argument' ? d.subtype : undefined;
        const pick=variants.get(key,current);
        const fragment=createFragment();
        const label=fragment.createDiv({cls:'eome-variant-label',text:pick ? term(pick) : contentTypes[key]});
        const apply=(value?:string)=>{
          if (remember) remember(key,value);
          else if (key!==content || value!==current) run(target,s=>changeContent(s,entity,key,value),at);
        };
        if (key!=='argument') variantArrow(label,contentTypes[key],()=>{
          menu.hide();
          chooseCardType(anchor,key,{content:key,subtype:pick},apply,()=>{
            if (anchor.isConnected) showCardType(target,at,anchor,rename,variants,remember);
          });
        });
        menu.addItem(i=>i.setTitle(fragment).setChecked(key===content && current===pick).onClick(()=>apply(pick)));
      }
      menu.addSeparator();
    } else if (d.structure && d.structure!=='visual') {
      for (const key of ['complex','argument','development'] as const) menu.addItem(i=>
        i.setTitle(structures[key]).setChecked(key===d.structure).onClick(()=>{
          if (d.structure!==key) run(target,s=>changeComplex(s,entity,key),at);
        }));
    }
    menu.addItem(i=>i.setTitle(t("Edit label", "Bezeichnung bearbeiten")).setIcon('pencil').onClick(rename));
  });
}

interface RelationShortcuts { variants:Variants; rememberRelation(family:Family,subtype?:string):void }

function editRelation(target: DialogTarget, r: Relation, shortcuts:RelationShortcuts) {
  const dialog = new WorkshopDialog({...target,save:async (transform,placement)=>{
    await target.save(transform,placement);
    if (family!==r.family || subtype!==r.subtype) shortcuts.rememberRelation(family,subtype);
  }}, t("Edit relation", "Beziehung bearbeiten"));
  const grid = dialog.contentEl.createDiv({cls:'eome-tool-grid'});
  dialog.contentEl.prepend(grid);
  const local = new Variants();
  let family = r.family;
  let subtype = r.subtype;
  local.set(family,subtype);
  const pick = (key:Family) => local.get(key,shortcuts.variants.get(key));
  const buttons = familyKeys.map(key=>familyButton(grid,key,()=>pick(key),value=>{
    family = key;
    subtype = value;
    local.set(key,value);
    refresh();
  }));
  function refresh() {
    buttons.forEach((button,index)=>{
      const key = familyKeys[index];
      button.update(key===family,pick(key),!!r.process && key!=='development');
    });
  }
  refresh();
  const direction = dialog.choice(t("Direction", "Richtung"), [['forward', t("To target →", "Zum Ziel →")], ['backward', t("From target ←", "Vom Ziel ←")],
    ['both', t("Bidirectional ↔", "Wechselseitig ↔")], ['symmetric', t("No arrow —", "Ohne Pfeil —")]], r.direction);
  const explanation = dialog.text(t("Explanation", "Erläuterung"), r.explanation ?? '');
  const pattern = dialog.choice(t("Line pattern", "Linienart"), Object.entries(linePatterns), patternOf(r));
  const weight = dialog.choice(t("Line weight", "Linienstärke"), Object.entries(lineWeights), r.weight ?? 'medium');
  dialog.action(t("Apply", "Übernehmen"), s => reviseRelation(s, r.id, old => {
    const dir = direction() as Direction;
    if (r.process && family !== 'development') throw new Error(t("Detach the developmental process first.", "Löse zuerst den Entwicklungsprozess."));
    return { ...old, family, subtype, direction: dir, explanation: explanation().trim() || undefined, ...lineStyle(pattern() as LinePattern,weight() as LineWeight) };
  }));
  dialog.open();
}

export function showRelation(target: DialogTarget, id: string, x: number, y: number, owner: Document, focus: (id: string) => void, shortcuts:RelationShortcuts) {
  const r = target.snapshot.relations.find(rel => rel.id === id);
  if (!r) return;
  const menu = new Menu();
  const doc = target.snapshot.document;
  const add = (title: string, action: () => void) => menu.addItem(i => i.setTitle(title).onClick(action));
  const change = (fn: (value: Relation) => Relation | undefined) => run(target, s => reviseRelation(s, id, fn));
  add(gloss(r) + t(" · Edit…", " bearbeiten …"), () => editRelation(target, r, shortcuts));
  if (r.direction === 'forward' || r.direction === 'backward') add(t("Reverse direction", "Richtung umkehren"), () => change(old =>
    ({ ...old, direction: old.direction === 'forward' ? 'backward' : 'forward' })));
  if (r.family === 'development') {
    const process = r.process && doc.definitions.get(r.process);
    if (process) {
      add(t("Go to developmental process", "Zum Entwicklungsprozess"), () => focus(process.properties.placement));
      add(t("Detach process", "Prozess abtrennen"), () => change(old => ({ ...old, process: undefined })));
    } else add(t("Create developmental process", "Entwicklungsprozess anlegen"), () => {
      const key = documentIdGenerator(doc)('process', 'group');
      run(target, s => reviseRelation(appendCard(s, '', { placement: key, entity: key,
        definition: { kind: 'category', structure: 'development', label: '' } }), id, old => ({ ...old, process: key })), key);
    });
  }
  if (r.participants.length) {
    menu.addSeparator();
    for (const member of [r.source,...r.participants]) add(t("Remove · ", "Herausnehmen · ") + (doc.definitions.get(member)?.markdown || member).slice(0,40),
      () => run(target, source => leaveRelation(source,id,member)));
    add(t("Split into individual relations", "In einzelne Beziehungen aufteilen"), () => run(target, s => splitRelation(s, id)));
  }
  menu.addSeparator();
  add(t("Disconnect", "Verbindung lösen"), () => run(target,s=>deleteCards(s,new Set(),id)));
  menu.showAtPosition({ x, y }, owner);
}
