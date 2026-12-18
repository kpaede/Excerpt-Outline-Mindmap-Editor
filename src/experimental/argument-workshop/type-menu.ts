import { term } from './terms';
import { t } from '../../i18n';
import { cardSubtypes } from './card-subtypes';
import { contentTypes, type ContentType, families, subtypes, type Family } from './vocabulary';
import { showWorkshopMenu } from './workshop-actions';

/** The first item always resets the classification to the base type. */
export function chooseVariant(anchor:HTMLElement, name:string, variants:string[], current:string|undefined,
  active:boolean, choose:(variant?:string)=>void, back?:()=>void) {
  if (current) current = term(current);
  if (!variants.length) { choose(); return; }
  showWorkshopMenu(anchor,menu=>{
    menu.setUseNativeMenu(false);
    if (back) {
      menu.addItem(item=>item.setTitle(t("All card types", "Alle Kartentypen")).setIcon('arrow-left').onClick(back));
      menu.addSeparator();
    }
    menu.addItem(item=>item.setTitle(name).setChecked(active && (!current || current===name)).onClick(()=>choose()));
    menu.addSeparator();
    for (const variant of variants.map(word=>term(word))) {
      if (variant===name) continue;
      menu.addItem(item=>item.setTitle(variant).setChecked(active && current===variant).onClick(()=>choose(variant)));
    }
  });
}

export function chooseCardType(anchor:HTMLElement, type:ContentType, current:{content:ContentType;subtype?:string},
  choose:(variant?:string)=>void, back?:()=>void) {
  chooseVariant(anchor,contentTypes[type],cardSubtypes[type],current.subtype,current.content===type,choose,back);
}

/** Only explicit picks change the shortcuts. Inspecting an existing card must
 * never replace another choice in this view. The empty string means base. */
export class Variants {
  private picks=new Map<string,string>();
  set(key:string,value?:string) { this.picks.set(key,value ?? ''); }
  get(key:string, fallback?:string) { return (this.picks.get(key) ?? fallback) || undefined; }
}

export function variantArrow(host:HTMLElement|DocumentFragment, name:string, open:(el:HTMLElement)=>void) {
  const b=host.createEl('button',{type:'button',cls:'eome-variant-arrow',
    attr:{'aria-label':name+t(" · Subtypes", " · Untertypen"),'aria-haspopup':'menu'}});
  b.onmousedown=e=>{ e.stopPropagation(); e.preventDefault(); };
  b.onclick=e=>{e.preventDefault();e.stopPropagation();open(b);};
  return b;
}

export function typeButton(host:HTMLElement, name:string, apply:()=>void, expand?:(el:HTMLElement)=>void) {
  const row=host.createDiv({cls:'eome-type-choice'});
  const main=row.createEl('button',{type:'button',text:name});
  main.onclick=apply;
  const arrow=expand && variantArrow(row,name,expand);
  return {main,update(active:boolean, subtype?:string,disabled=false) {
    if (subtype) subtype=term(subtype);
    main.setText(subtype || name);
    row.toggleClass('is-active',active);
    row.toggleClass('is-long',!!subtype && subtype.length>13);
    main.title=subtype ? name+' · '+subtype : name;
    main.setAttribute('aria-pressed',String(active));
    main.disabled=disabled;
    if (arrow) arrow.disabled=disabled;
  }};
}

export function familyButton(grid:HTMLElement, family:Family, pick:()=>string|undefined, apply:(value?:string)=>void) {
  const item=typeButton(grid,families[family],()=>apply(pick()),
    anchor=>chooseVariant(anchor,families[family],subtypes[family],pick(),true,apply));
  item.main.dataset.family=family;
  item.main.parentElement!.dataset.family=family;
  return item;
}
