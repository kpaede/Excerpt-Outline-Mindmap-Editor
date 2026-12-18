import { term } from './terms';
import { t, localizedLabels } from '../../i18n';
import { acceptsBranch } from './grouping';
import { cardPorts, connectorOffset } from './card-ports';
import { appendZoteroBadge } from '../../view/node-overlay-controls';
import { measureFrameText } from './frame-obstacles';
import { frameRoles } from './frame-members';
import type { MemberRole } from './model';
import { edgeSvg, svgElement } from './edge-render';
import { openPriority, priority, priorityLabels } from './comments';
import { contentLabel, contentOf, contentTypes, structures } from './vocabulary';
import type { CardField } from './inline-caption';
import type { OpenRelation } from './landscape-edges';
import type { MapLayout } from './map-layout';
import { sourceLabel } from './source-types';
import { MarkdownRenderer, setIcon, type App, Component, type TFile } from 'obsidian';
import { layoutWorkshop, type MapCard } from './map-layout';
import type { WorkshopSnapshot } from './controller';
import type { Kind } from './model';
import { openInternalLink } from '../../utils/outline';

export const kindLabels: Record<Kind, string> = localizedLabels(() => ({
  statement: t("Statement", "Aussage"), argument: 'Argument', inference: t("Inference", "Schluss"), source: t("Source", "Quelle"),
  comment: t("Comment", "Kommentar"), criterion: t("Review criterion", "Prüfkriterium"), essay: 'Essay', category: t("Category", "Kategorie"), note: t("Note", "Notiz"),
}));
const roles = localizedLabels(() => ({ thesis: t("Thesis", "These"), objection: t("Objection", "Einwand"), reply: t("Reply", "Erwiderung") }));
const facets = localizedLabels(() => ({ acceptance: t("Acceptance", "Akzeptanz"), strength: t("Inferential strength", "Schlussstärke"), reliability: t("Reliability", "Zuverlässigkeit") }));

export function cardTitle(card: MapCard): string {
  return card.definition?.label || card.markdown.split('\n')[0].trim() || (card.definition?.premises ? card.definition.premises.length + t(" premises", " Prämissen") : card.definition ? kindLabels[card.definition.kind] : t("Missing reference", "Fehlender Bezug"));
}

export function iconButton(parent: HTMLElement, label: string, icon: string, action: (button: HTMLButtonElement) => void): HTMLButtonElement {
  const button = parent.createEl('button', { cls: 'clickable-icon', attr: { type: 'button', 'aria-label': label, title: label } });
  setIcon(button, icon);
  button.onclick = () => action(button);
  return button;
}

export function defaultHeading(card:MapCard,joint:boolean): string {
  const d = card.definition;
  const type = d && contentOf(d);
  return d?.structure ? structures[d.structure] : type ? contentLabel(type,d?.subtype)
    : joint ? t("Argument complex", "Argumentationskomplex") : d ? kindLabels[d.kind] : t("Missing reference", "Fehlender Bezug");
}

export function cardDetails(card: MapCard, includeCaption = true): string {
  const d = card.definition;
  if (!d) return t("Missing reference", "Fehlender Bezug");
  const content = contentOf(d);
  const kind = d.structure ? structures[d.structure] : content && d.content ? contentTypes[content] : d.stance ? ({ support: t("Reason", "Grund"), attack: t("Objection", "Einwand"), reply: t("Reply", "Erwiderung") })[d.stance]
    : d.kind === 'statement' && d.links?.[0]?.kind === 'support' ? t("Reason", "Grund")
    : d.kind === 'statement' && d.links?.[0]?.kind === 'undercut' ? t("Undercutting objection", "Schlusskritik") : kindLabels[d.kind];
  return [(includeCaption && d.caption) || (d.kind!=='argument' && d.subtype && term(d.subtype)) || (d.role ? roles[d.role] : kind), d.sourceType && sourceLabel(d.sourceType), card.draft ? t("Draft", "Freier Entwurf") : '',
    ...Object.entries(d.assessment ?? {}).map(([key, value]) => `${facets[key as keyof typeof facets]}: ${value}`)].filter(Boolean).join(' · ');
}

export function renderWorkshopMarkdown(app: App, file: TFile, component: Component, host: HTMLElement, markdown: string): void {
  component.registerDomEvent(host, 'click', event => {
    const target = event.target as Element | null;
    const link = target?.closest('a.internal-link');
    const href = link?.getAttribute('data-href') ?? link?.getAttribute('href');
    if (!href || !link || !host.contains(link)) return;
    event.preventDefault();
    event.stopPropagation();
    void openInternalLink(app, href, file.path);
  });
  void MarkdownRenderer.render(app, markdown, host, file.path, component).catch(() => { host.textContent = markdown; });
}

export function inlineRenderer(app:App,file:TFile,component:Component) {
  return (host:HTMLElement, text:string) => {
    if (!/[*_~`[#<>!=\\$\n]/.test(text)) { host.setText(text); return; }
    host.addClass('eome-inline-markdown');
    renderWorkshopMarkdown(app,file,component,host,text);
  };
}

export function updateBadge(badge: HTMLElement, snapshot: WorkshopSnapshot, entity: string) {
  const thread = snapshot.threads.get(entity) ?? [];
  badge.empty();
  badge.toggleClass('is-add-comment', !thread.length);
  if (!thread.length) {
    badge.title = t("Add comment", "Kommentar hinzufügen");
    badge.setAttribute('aria-label',badge.title);
    delete badge.dataset.verdict;
    setIcon(badge,'message-square-plus');
    return;
  }
  const rank = openPriority(thread);
  const open = thread.filter(c => !c.done).length;
  const title = thread.length + (thread.length === 1 ? t(" comment", " Kommentar") : t(" comments", " Kommentare")) +
    (open ? ' · ' + open + t(" open · ", " offen · ") + priorityLabels[rank] : t(" · all resolved", " · alle erledigt"));
  badge.title = title;
  badge.setAttribute('aria-label',title);
  badge.dataset.verdict = priority[rank] ?? '';
  setIcon(badge,'message-square');
  badge.appendText(String(thread.length));
}

export interface MapInteractions {
  select: (placement: string, edge?: string) => void;
  editText(entity: string, placement: string): void;
  add(placement: string, anchor: HTMLElement, event:MouseEvent): void;
  comments(placement: string): void;
  typeMenu(placement:string,anchor:HTMLElement):void;
  field(entity:string,key:CardField,anchor:Element,fallback:string): void;
  relation: OpenRelation;
  resize(layout: MapLayout, surface: HTMLElement): void;
  role(placement: string, key: MemberRole): void;
  expand(entity: string, placement: string): void;
}

function renderCardHeading(header:HTMLElement,app:App,file:TFile,component:Component,snapshot:WorkshopSnapshot,card:MapCard,joint:boolean) {
  const title = header.createEl('strong');
  inlineRenderer(app,file,component)(title,card.definition?.caption || defaultHeading(card,joint));
  const role = snapshot.frames.roles.get(card.placement);
  if (role) header.createSpan({cls:'eome-member-role',text:role});
  if (snapshot.threads.get(card.entity)?.length) {
    updateBadge(header.createSpan({cls:'eome-arg-comment-count'}),snapshot,card.entity);
  }
}

export function renderEssayCard(parent:HTMLElement,app:App,file:TFile,component:Component,snapshot:WorkshopSnapshot,
  card:MapCard,original:HTMLElement|undefined,reveal:()=>void) {
  const box = parent.createDiv({cls:'eome-arg-card eome-essay-card',attr:{
    'data-kind':card.definition?.kind ?? 'missing','data-placement':card.placement,role:'button',tabindex:'0',
  }});
  const type = card.definition && contentOf(card.definition);
  if (type) box.dataset.content = type;
  const border = original?.style.getPropertyValue('--eome-argument-border');
  if (border) box.setCssProps({'--eome-argument-border':border});
  const header = box.createDiv({cls:'eome-arg-card-header'});
  renderCardHeading(header,app,file,component,snapshot,card,false);
  const d = card.definition;
  if (d) appendZoteroBadge(header,{text:[card.markdown,d.citation,d.context,d.label,d.summary].filter(Boolean).join('\n')});
  renderCardBody(box,app,file,component,card,false);
  box.onclick = event => {
    if (!(event.target as Element).closest('a,input,button,video,audio')) reveal();
  };
  box.onkeydown = event => {
    if (event.target!==box || !['Enter',' '].includes(event.key)) return;
    event.preventDefault();
    reveal();
  };
}

function renderCardBody(box:HTMLElement,app:App,file:TFile,component:Component,card:MapCard,joint:boolean,
  actions?:MapInteractions,expanded?:string) {
  const d = card.definition;
  const id = card.placement;
  const heading = d?.caption || defaultHeading(card,joint);
  const field = (host:HTMLElement,key:CardField,value:string,defaultText='') => {
    host.addClass('eome-inline-markdown');
    renderWorkshopMarkdown(app,file,component,host,value);
    if (actions) host.ondblclick = e => {
      if ((e.target as Element).closest('a, input')) return;
      e.stopPropagation();
      e.preventDefault();
      actions.field(card.entity,key,host,defaultText);
    };
  };
  const info = cardDetails(card,false).split(' · ');
  const details = info.slice(d?.kind === 'source' && d.sourceType ? 2 : 1).join(' · ');
  if (actions) box.onclick = event => {
    if (!(event.target as Element).closest('button, input, select, a, textarea, .eome-arg-inline-input, .eome-arg-card-body')) actions.select(id);
  };
  if (joint && !details && !d?.label && !card.markdown && !d?.citation && !d?.context) return;
  const content = joint ? box.createDiv({ cls: 'eome-arg-joint-description' }) : box;
  if (d?.context) field(content.createDiv({cls:'eome-arg-card-details'}),'context',d.context);
  if (d?.label && d.label !== heading) field(content.createDiv({cls:'eome-arg-card-details'}),'label',d.label);
  if (details) content.createDiv({ cls: 'eome-arg-card-details', text: details });
  if (d?.collapsed && id !== expanded) {
    const preview = content.createDiv({cls:'eome-arg-preview'});
    if (d.summary) field(preview,'summary',d.summary);
    else renderWorkshopMarkdown(app,file,component,preview,card.markdown.slice(0,130));
    if (!actions) return;
    const more = content.createEl('button', { cls:'eome-expand', text:d.structure ? t("Show members", "Mitglieder anzeigen") : t("Show full text", "Volltext anzeigen") });
    if (actions) more.onclick = () => actions.expand(card.entity,id);
    return;
  }
  const body = content.createDiv({ cls: 'markdown-rendered eome-arg-card-body' });
  if (actions) body.onclick = event => {
    if (!(event.target as Element | null)?.closest('a, input, button')) actions.select(id);
  };
  if (actions && card.definition) body.ondblclick = event => {
    if (!(event.target as Element | null)?.closest('a, input')) actions.editText(card.entity, id);
  };
  if (card.markdown) {
    // Plain paragraphs do not need a Markdown renderer or per-card link listeners.
    if (/^[\p{L}\p{N}][\p{L}\p{N} ,.!?–—„“”’'()%-]*$/u.test(card.markdown)) body.createEl('p',{text:card.markdown});
    else renderWorkshopMarkdown(app, file, component, body, card.markdown);
  }
  else if (actions && card.definition && !joint) {
    body.addClass('is-argument-empty');
    body.setText(t("Enter text…", "Text eingeben …"));
  }
  if (d?.citation) field(content.createDiv({ cls:'eome-citation' }),'citation',d.citation);
  if (d?.inferences?.length) content.createDiv({ cls:'eome-arg-card-details', text:t("Reconstruction · ", "Rekonstruktion · ") + d.inferences.join(', ') });
}

export function renderWorkshopMap(host: HTMLElement, app: App, file: TFile, component: Component,
  snapshot: WorkshopSnapshot, actions?: MapInteractions, expanded?: string) {
  let layout = layoutWorkshop(snapshot, expanded);
  const owner = host.ownerDocument;
  const surface = host.createDiv({ cls: 'eome-arg-surface' });
  surface.setCssStyles({ width: `${layout.width}px`, height: `${layout.height}px` });
  let edges: Component | undefined;
  const drawEdges = () => {
    if (edges) component.removeChild(edges);
    const child = edges = component.addChild(new Component());
    const ports=cardPorts(layout);
    const svg=edgeSvg(owner,layout,false,actions?.select,actions?.relation,
      (host,text)=>renderWorkshopMarkdown(app,file,child,host,text),ports.record);
    for (const [id,box] of elements) {
      const node=layout.cards.get(id);
      if (!node) continue;
      const entity=node.card.entity;
      if (node.card.definition?.kind==='argument') {
        const border=ports.outgoing.get(entity);
        if (border?.family) box.dataset.family=border.family;
        else delete box.dataset.family;
        box.setCssProps({'--eome-argument-border':border?.color ?? 'var(--card-rule)'});
      }
      if (!actions) continue;
      const offset=connectorOffset(node.width,ports.occupied.get(entity) ?? []);
      box.setCssProps({'--eome-connect-offset':(offset ?? 0)+'px'});
      box.toggleClass('is-connector-inset',offset===undefined);
    }
    return svg;
  };
  const elements = new Map<string, HTMLElement>();
  let menuTimer:number|undefined;
  const cancelMenu = () => host.win.clearTimeout(menuTimer);
  component.register(cancelMenu);
  const definitions = new Map(snapshot.document.cards.map(c=>[c.properties.placement,c.properties.definition]));
  for (const [id, { card, x, y, width, height }] of layout.cards) {
    const box = surface.createDiv({ cls: `eome-arg-card${card.draft ? ' is-draft' : ''}`, attr: {
      'data-card-placement': id, 'data-kind': card.definition?.kind ?? 'missing',
    } });
    const d = card.definition;
    const folder = layout.folders.has(id);
    const joint = layout.groups.has(id);
    const premise = layout.owners.has(id) && !layout.folders.has(layout.owners.get(id)!);
    if (folder) box.addClass('is-folder');
    const type = d && contentOf(d);
    const fallback = defaultHeading(card,joint);
    const heading = d?.caption || fallback;
    if (type) box.dataset.content = type;
    if (d?.structure) box.dataset.structure = d.structure;
    if (joint) box.addClass('is-joint');
    if (premise) box.addClass('is-premise');
    box.setCssStyles({ left: `${x}px`, top: `${y}px`, width: `${width}px`, height: joint ? `${height}px` : 'auto' });
    elements.set(id, box);
    const header = box.createDiv({ cls: 'eome-arg-card-header' });
    const memberRole = snapshot.frames.roles.get(id);
    if (memberRole) box.dataset.frameRole = memberRole;
    if (actions) {
      const select = header.createEl('button', { cls: 'eome-arg-card-title', attr: {
        'aria-label': heading + ' · ' + cardTitle(card), 'aria-pressed': 'false', title: heading,
      } });
      if (d?.caption) inlineRenderer(app,file,component)(select,heading);
      else select.setText(heading);
      if (d) {
        const rename = () => actions.field(card.entity,'caption',select,fallback);
        select.ondblclick = e => {
          if ((e.target as Element).closest('a')) return;
          e.preventDefault();
          e.stopPropagation();
          cancelMenu();
          rename();
        };
        header.ondblclick = e => {
          if ((e.target as Element).closest('button,select,input,a')) return;
          e.stopPropagation();
          cancelMenu();
          rename();
        };
      }
      if (type || d?.structure) select.setAttribute('aria-haspopup','menu');
      select.onclick = e => {
        if ((e.target as Element).closest('a')) return;
        cancelMenu();
        actions.select(id);
        if (!type && (!d?.structure || d.structure==='visual')) return;
        const open = () => {
          if (select.isConnected && select.getAttribute('aria-pressed')==='true' && !surface.querySelector('.eome-caption-input'))
            actions.typeMenu(id,select);
        };
        if (!e.detail) open();
        else if (e.detail===1) menuTimer=host.win.setTimeout(open,350);
      };
      const container = definitions.get(snapshot.frames.owners.get(id) ?? '');
      const roles = container && frameRoles(container);
      if (roles?.length) {
        const picker = header.createEl('select',{cls:'eome-role-picker',attr:{'aria-label':t("Role in complex", "Rolle im Komplex")}});
        picker.createEl('option',{text:memberRole || t("Role…", "Rolle …"),value:''}).disabled = true;
        for (const {key,label} of roles) {
          const active = container?.memberRoles?.[key]?.includes(id);
          picker.createEl('option',{text:(active ? '− ' : '+ ') + label,value:key});
        }
        picker.value = '';
        picker.onchange = () => {
          const role = roles.find(r=>r.key===picker.value);
          picker.value = '';
          if (role) actions.role(id,role.key);
        };
      }
      if (d) {
        appendZoteroBadge(header,{text:[card.markdown,d.citation,d.context,d.label,d.summary].filter(Boolean).join('\n')});
      }
      const target = snapshot.document.definitions.get(card.entity);
      if (target && acceptsBranch(snapshot.document,target,'comment')) {
        const badge = header.createEl('button',{type:'button',cls:'clickable-icon eome-arg-comment-count'});
        badge.onclick = () => actions.comments(id);
        updateBadge(badge,snapshot,card.entity);
      }
      if (type || (d?.structure && d.structure !== 'visual') || d?.kind === 'inference') {
        const connector = box.createEl('button', { type:'button', cls:'eome-connect',
          attr: { title:t("Drag to connect", "Verbindung ziehen"), 'aria-label':t("Drag to connect", "Verbindung ziehen") } });
        setIcon(connector, 'move-up-right');
        connector.onclick = () => actions.select(id);
      }
      if (d?.structure) {
        const port = box.createDiv({ cls:'eome-member-port', attr:{title:t("Add member", "Mitglied aufnehmen")} });
        setIcon(port,'plus');
      }
      if (d) box.ondblclick = e => {
        if ((e.target as Element).closest('button, a, input, select, textarea, label, .eome-arg-card-header, .eome-arg-inline-input, .eome-arg-card-body')) return;
        actions.editText(card.entity,id);
      };
      box.oncontextmenu = event => {
        if ((event.target as Element | null)?.closest('a, input, textarea, select, .eome-arg-inline-input')) return;
        event.preventDefault();
        event.stopPropagation();
        actions.add(id, header,event);
      };
    } else {
      renderCardHeading(header,app,file,component,snapshot,card,joint);
    }
    renderCardBody(box,app,file,component,card,joint,actions,expanded);
  }
  surface.prepend(drawEdges());
  if (typeof ResizeObserver !== 'undefined') {
    const measured = new Map<string, number>();
    let firstMeasurement = true;
    const pending = new Set<HTMLElement>();
    let frame = 0;
    let lastScale = 1;
    let passes = 0;
    let last = 0;
    const measure = (now:number) => {
      frame = 0;
      // Guard against feedback from the same layout, not successive zoom gestures.
      const scale=surface.getBoundingClientRect().width/surface.offsetWidth;
      if (now-last>250 || Math.abs(scale-lastScale)>.001) passes=0;
      lastScale=scale;
      last=now;
      const boxes = Array.from(pending);
      pending.clear();
      if (++passes>5) return;
      if (!surface.isConnected) return;
      let changed = false;
      for (const box of boxes) {
        const id = box.dataset.cardPlacement!;
        if (box.hasClass('is-argument-editing')) continue;
        const group = layout.groups.get(id);
        const description = box.querySelector<HTMLElement>('.eome-arg-joint-description');
        const last = description ?? box.querySelector<HTMLElement>('.eome-arg-card-header')!;
        const height = group ? Math.max(48,last.offsetTop + last.offsetHeight + (description ? 34 : 6)) : box.offsetHeight;
        if (!height || Math.abs(height - (measured.get(id) ?? group?.header ?? layout.cards.get(id)!.height)) < (group ? 2 : 1)) continue;
        measured.set(id,height);
        changed = true;
      }
      if (!changed && !(firstMeasurement && layout.groups.size)) return;
      firstMeasurement=false;
      if (changed) layout = layoutWorkshop(snapshot, expanded, measured);
      surface.setCssStyles({ width: layout.width+'px', height: layout.height+'px' });
      for (const [id,n] of layout.cards) {
        const box = elements.get(id)!;
        box.setCssStyles({ left:n.x+'px', top:n.y+'px', width:n.width+'px', height:layout.groups.has(id) ? n.height+'px' : 'auto' });
      }
      measureFrameText(layout,elements);
      surface.querySelector(':scope > svg')?.replaceWith(drawEdges());
      actions?.resize(layout,surface);
    };
    const observer = new ResizeObserver(entries => {
      for (const entry of entries) {
        const box=entry.target.closest<HTMLElement>('[data-card-placement]');
        if (box && !box.hasClass('is-argument-editing')) pending.add(box);
      }
      if (!frame && pending.size) frame=host.win.requestAnimationFrame(measure);
    });
    for (const box of elements.values()) {
      // Fractional zoom can change the rounded border without resizing the text.
      if (!box.hasClass('is-joint')) observer.observe(box,{box:'border-box'});
      else for (const part of Array.from(box.querySelectorAll('.eome-arg-card-header,.eome-arg-joint-description'))) observer.observe(part);
    }
    component.register(() => { observer.disconnect(); host.win.cancelAnimationFrame(frame); });
  }
  return { elements, layout, surface };
}

export function exportWorkshopSvg(doc: Document, snapshot: WorkshopSnapshot): string {
  const layout = layoutWorkshop(snapshot);
  const ports=cardPorts(layout);
  const svg = edgeSvg(doc, layout, true, undefined,undefined,undefined,ports.record);
  svg.insertBefore(svgElement(doc, 'rect', { width: layout.width, height: layout.height, fill: '#fff' }), svg.firstChild);
  for (const { card, x, y, width, height } of layout.cards.values()) {
    const type=card.definition && contentOf(card.definition);
    const accent=ports.outgoing.get(card.entity)?.color;
    svg.append(svgElement(doc, 'rect', { x, y, width, height, rx: type==='argument'||type==='statement' ? 4 : 9,
      fill: layout.groups.has(card.placement) ? 'none' : card.draft ? '#fffaf0' : '#f5f8fa', stroke: accent ?? '#778899' }));
    if (type==='statement') svg.append(svgElement(doc,'line',{x1:x+1.5,x2:x+1.5,y1:y+2,y2:y+height-2,'stroke-width':3,stroke:'#778899'}));
    const group = layout.groups.get(card.placement);
    const lines = group ? [cardDetails(card), card.definition?.label, card.markdown].filter((line): line is string => !!line) : [cardTitle(card), cardDetails(card), ...card.markdown.split('\n').filter(Boolean).slice(0, 5)];
    let row = 0;
    for (const line of lines) {
      for (const part of line.match(/.{1,31}(?:\s|$)|.{1,31}/gu) ?? []) {
        if (row >= Math.floor(((group?.header ?? height) - 16) / 16)) break;
        const label = svgElement(doc, 'text', { x: x + 12, y: y + 22 + row * 16, 'font-size': row === 0 ? 13 : 11,
          'font-family': 'system-ui, sans-serif', fill: '#21313f' });
        label.textContent = part.trim();
        svg.append(label);
        row++;
      }
    }
  }
  return new XMLSerializer().serializeToString(svg);
}
