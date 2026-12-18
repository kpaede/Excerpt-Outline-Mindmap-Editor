import { t } from '../../i18n';
import { linePatterns, lineWeights, patternOf } from './line-style';
import { insertionTarget, type InsertDrop } from './insert-on-line';
import { wirePreview } from './wire-preview';
import { wireTarget, type WireDrop, type WireEnd } from './rewire';
import { getDropIntent, clearDropPreview, updateDropPreview } from '../../view/overlay-dnd';
import { branchOf, planBranch, type Branch, type BranchDrop } from './card-motion';
import { planTool, type ToolDrag, type ToolDrop, type ToolPreview } from './tool-drop';
import { directionNames, gloss, type ToolChoice } from './vocabulary';
import { Component, setIcon } from 'obsidian';
import type { WorkshopSnapshot } from './controller';
import { type MapLayout, type Point } from './map-layout';
import type { QuickCard } from './quick-add';
import { acceptsBranch } from './grouping';

export type CommentDrop = {type:'comment';item:QuickCard;target:string};

interface DragState {
  pointer: number;
  origin: Point;
  cursor: Point;
  moving?: HTMLElement[];
  subject: ToolDrag | WireEnd | { type: 'branch'; placement:string; branch:Branch } | { type: 'palette'; item: QuickCard };
  handle: HTMLElement;
  active: boolean;
  label: string;
}

/** One gesture path for mouse, touch and pen, with preview and commit sharing the same planner. */
export class WorkshopDrag extends Component {
  private readonly owner: Document;
  private readonly win: Window;
  private state?: DragState;
  private context?: { snapshot: WorkshopSnapshot; layout: MapLayout; surface: HTMLElement };
  private insertLine?:SVGGElement;
  private highlighted?: HTMLElement;
  private hint?: HTMLElement;
  private previewLine?: ReturnType<typeof wirePreview>;
  private frame = 0;
  private mutedClick?: { element: HTMLElement; until: number };

  constructor(private readonly root: HTMLElement, private readonly map: HTMLElement, private readonly status: HTMLElement,
    private readonly commit: (drop: CommentDrop | ToolDrop | BranchDrop | WireDrop | InsertDrop, snapshot: WorkshopSnapshot) => void,
    private readonly choice: () => ToolChoice, private readonly selection:()=>ReadonlySet<string>) {
    super();
    this.owner = root.ownerDocument;
    this.win = this.owner.defaultView!;
  }

  onload(): void {
    this.registerDomEvent(this.root, 'pointerdown', event => {
      const element = event.target as Element | null;
      if (element?.closest('input, textarea, select, a, .clickable-icon, .is-argument-editing, [contenteditable=true]')) return;
      const wire = element?.closest<SVGGElement>('.eome-arg-edge[data-binding=free]');
      if (wire?.dataset.relationId && wire.querySelector('path[data-wire]') && this.context && !element?.closest('a,.eome-rail-port,text,foreignObject')) {
        const end = element?.closest('[data-wire-end=source]') ? 'source' : 'target';
        if (event.button===0) event.preventDefault();
        this.start(event,this.context.surface,{type:'rewire',id:wire.dataset.relationId,end},t("Move connection", "Verbindung verschieben"));
        return;
      }
      const handle = element?.closest<HTMLElement>('[data-card-placement], .eome-arg-outline-title[data-placement]');
      const placement = handle?.dataset.placement ?? handle?.closest<HTMLElement>('[data-card-placement]')?.dataset.cardPlacement;
      if (!handle || !placement || event.button !== 0 || !event.isPrimary || !this.context || this.state) return;
      if (element?.closest('.eome-connect')) {
        const from = this.context.layout.cards.get(placement)?.card.entity;
        if (from) this.start(event,handle,{type:'tool',from,tool:this.choice()},t("Drag to connect", "Verbindung ziehen"));
        return;
      }
      if (handle.dataset.cardPlacement) {
        if (element?.closest('label, button:not(.eome-arg-card-title), .eome-member-port, img, video, audio')) return;
        const selection = this.owner.getSelection();
        if (!element?.closest('.eome-arg-card-header') && (event.altKey || event.pointerType==='touch' ||
          (selection && !selection.isCollapsed && selection.containsNode(handle,true)))) return;
      }
      event.preventDefault();
      const selected = this.selection();
      const branch = branchOf(this.context.snapshot,selected.has(placement) ? selected : [placement]);
      const moving = Array.from(this.context.surface.querySelectorAll<HTMLElement>('[data-card-placement]'))
        .filter(el=>branch.included.has(el.dataset.cardPlacement!));
      this.start(event,handle,{type:'branch',placement,branch},t("Move branch", "Zweig verschieben"),moving);
    });
    this.registerDomEvent(this.win, 'pointermove', this.move, { capture: true, passive: false });
    this.registerDomEvent(this.win, 'pointerup', this.release, true);
    this.registerDomEvent(this.win, 'pointercancel', event => { if (this.state?.pointer === event.pointerId) this.clear(); }, true);
    this.registerDomEvent(this.win, 'blur', () => this.clear());
    this.registerDomEvent(this.owner, 'keydown', event => {
      if (event.key !== 'Escape' || !this.state?.active) return;
      event.preventDefault();
      event.stopPropagation();
      this.mutedClick = { element: this.state.handle, until: this.win.performance.now() + 500 };
      this.clear();
    }, true);
    this.registerDomEvent(this.root, 'click', event => {
      const muted = this.mutedClick;
      if (!muted || this.win.performance.now() > muted.until || !muted.element.contains(event.target as Node)) return;
      event.preventDefault();
      event.stopPropagation();
    }, true);
  }

  bindTool(handle: HTMLElement, choice: () => ToolChoice): void {
    this.registerDomEvent(handle, 'mousedown', e => { if (e.button === 0) e.preventDefault(); });
    this.registerDomEvent(handle, 'pointerdown', e => this.start(e, handle, { type: 'tool', tool: choice() }, t("Drag onto a target", "Auf ein Ziel ziehen")));
  }

  bindPalette(handle: HTMLElement, item: QuickCard, allowTouch: boolean): void {
    // Keep an inline editor alive until the drop target has been resolved.
    this.registerDomEvent(handle, 'mousedown', event => {
      if (event.button === 0 && this.map.querySelector('.is-argument-editing')) event.preventDefault();
    });
    this.registerDomEvent(handle, 'pointerdown', event => {
      if (event.pointerType !== 'touch' || allowTouch) this.start(event, handle, { type: 'palette', item }, item.label);
    });
  }

  // Essay writes leave all map geometry intact.
  updateSnapshot(snapshot: WorkshopSnapshot): void {
    if (this.context) this.context = { ...this.context, snapshot };
  }

  setSurface(snapshot: WorkshopSnapshot, layout: MapLayout, surface: HTMLElement): void {
    if (surface !== this.context?.surface) this.clear();
    this.context = { snapshot, layout, surface };
    this.updateConnector(this.choice());
  }

  updateConnector(tool:ToolChoice) {
    const p = tool.predicate;
    const label = p ? [t("Drag to connect", "Verbindung ziehen"),gloss(p),directionNames[p.direction],linePatterns[patternOf(p)],lineWeights[p.weight ?? 'medium']].filter(Boolean).join(' · ')
      : t("Select relation", "Beziehung auswählen");
    this.map.querySelectorAll<HTMLButtonElement>('.eome-connect').forEach(button=>{
      button.title = label;
      button.dataset.preview = p ? gloss(p) + ' ' + ({forward:'→',backward:'←',both:'↔',symmetric:'—'})[p.direction] : '';
      button.setAttribute('aria-label',label);
      button.hidden = !p;
      button.dataset.family = p?.family ?? '';
      const direction = p?.direction ?? '';
      if (button.dataset.direction !== direction) setIcon(button,direction === 'both' ? 'move-horizontal' : direction === 'symmetric' ? 'minus' : 'move-up-right');
      button.dataset.direction = direction;
      button.dataset.pattern = patternOf(p);
    });
  }

  clearSurface(): void {
    this.clear();
    this.context = undefined;
  }

  onunload(): void { this.clear(); }

  private start(event: PointerEvent, handle: HTMLElement, subject: DragState['subject'], label: string, moving?: HTMLElement[]): void {
    if (!this.context || this.state || event.button !== 0 || !event.isPrimary) return;
    this.mutedClick = undefined;
    const point = { x: event.clientX, y: event.clientY };
    this.state = { pointer: event.pointerId, origin: point, cursor: point, subject, handle, active: false, label, moving };
  }

  private readonly move = (event: PointerEvent): void => {
    const state = this.state;
    if (!state || state.pointer !== event.pointerId) return;
    state.cursor = { x: event.clientX, y: event.clientY };
    if (!state.active) {
      if (Math.hypot(state.cursor.x - state.origin.x, state.cursor.y - state.origin.y) < 6) return;
      state.active = true;
      if (state.subject.type === 'branch') {
        if (event.isTrusted) state.handle.setPointerCapture(event.pointerId);
        state.moving?.forEach(el=>el.addClass('is-moving'));
      }
      if (state.subject.type==='rewire') {
        this.root.addClass('is-rewiring');
        const id=state.subject.id;
        this.map.querySelectorAll<SVGGElement>('[data-relation-id]').forEach(g=>{
          if (g.dataset.relationId===id) g.addClass('is-rewiring');
        });
      }
      const subject = state.subject;
      if (subject.type==='rewire' || (subject.type==='tool' && subject.from)) {
        const svg=this.context?.surface.querySelector<SVGSVGElement>(':scope > svg');
        if (svg) this.previewLine=wirePreview(svg,state.origin,subject);
      }
      this.root.addClass('is-argument-dragging');
      if (state.subject.type === 'tool' && state.subject.from) this.root.addClass('is-linking-cards');
      this.hint = this.owner.body.createDiv({ cls: 'eome-arg-drag-hint', attr: { 'aria-hidden': 'true' } });
      this.frame = this.win.requestAnimationFrame(this.scrollAtEdge);
    }
    event.preventDefault();
    this.preview();
  };

  private readonly release = (event: PointerEvent): void => {
    const state = this.state;
    const context = this.context;
    if (!state || state.pointer !== event.pointerId) return;
    if (!state.active || !context) { this.clear(); return; }
    event.preventDefault();
    this.mutedClick = { element: state.handle, until: this.win.performance.now() + 325 };
    state.cursor = { x: event.clientX, y: event.clientY };
    const result = this.hit();
    this.clear();
    if (result?.result.plan) this.commit(result.result.plan, context.snapshot);
  };

  private hit(): { mark?: HTMLElement; zone: 'center'; result: ToolPreview | {label:string;plan?:BranchDrop|WireDrop|InsertDrop|CommentDrop} } | undefined {
    const state = this.state;
    const context = this.context;
    if (!state || !context) return undefined;
    const { x, y } = state.cursor;
    const hit = this.owner.elementFromPoint(x, y);
    if (!hit || !this.root.contains(hit)) return undefined;
    if (state.subject.type==='rewire') {
      const card=hit.closest<HTMLElement>('[data-card-placement], .eome-arg-outline-title[data-placement]');
      const placement=card?.dataset.cardPlacement ?? card?.dataset.placement;
      const entity=placement ? context.layout.cards.get(placement)?.card.entity : undefined;
      return {zone:'center',mark:card ?? undefined,result:wireTarget(context.snapshot,state.subject,entity)};
    }
    if (state.subject.type === 'branch' || state.subject.type === 'tool') {
      const subject = state.subject;
      const zone = 'center' as const;
      const card = hit.closest<HTMLElement>('[data-card-placement],.eome-arg-outline-title[data-placement]');
      const placement = card?.dataset.cardPlacement ?? card?.dataset.placement;
      const line=hit.closest<SVGElement>('.eome-arg-edge')?.dataset.edge;
      if (line && (subject.type==='branch' || !subject.from)) {
        const tool=subject.type==='tool' ? subject.tool : this.choice();
        return {zone,result:insertionTarget(context.snapshot,line,tool,subject.type==='branch' ? subject.branch : undefined)};
      }
      if (subject.type==='branch') {
        if (!card || !placement) return {zone,result:{label:t("Drag onto a card or frame", "Auf eine Karte oder einen Rahmen ziehen")}};
        const hasChildren = !!context.snapshot.document.cards.find(c=>c.properties.placement===placement)?.node.children.length;
        const intent = getDropIntent({clientX:x,clientY:y},card,{targetHasChildren:hasChildren});
        return {zone,mark:card,result:planBranch(context.snapshot,subject.branch,subject.placement,placement,intent,this.choice())};
      }
      const entity = placement && context.layout.cards.get(placement)?.card.entity;
      const edge = hit.closest<SVGElement>('[data-relation-id]');
      if (edge?.dataset.relationId) return { zone, result: planTool(context.snapshot, subject, {
          kind: hit.closest('.eome-rail-port') ? 'join' : 'relation', id: edge.dataset.relationId,
        }) };
      if (card && entity && placement && !subject.from && !context.snapshot.frames.members.has(placement)) {
        const target = context.snapshot.document.cards.find(c=>c.properties.placement===placement);
        const intent = getDropIntent({clientX:x,clientY:y},card,{targetHasChildren:!!target?.node.children.length});
        const result = planTool(context.snapshot,subject,{kind:'card',id:entity});
        if (result.plan) {
          result.plan.position = {placement,intent};
          result.label = intent.kind==='sibling'
            ? intent.siblingInsertPosition==='before' ? t("Insert before", "Davor einfügen") : t("Insert after", "Dahinter einfügen")
            : intent.childInsertPosition==='first' ? t("As first child", "Als erste Unterkarte") : t("As last child", "Als letzte Unterkarte");
        }
        return {mark:card,zone,result};
      }
      if (card && entity) return { mark: card, zone, result: planTool(context.snapshot, subject, {
        kind: !subject.from && hit.closest('.eome-member-port') ? 'member' : 'card', id: entity,
      }) };
      if (!this.map.contains(hit)) return;
      return { zone, result: planTool(context.snapshot, subject, {kind:'free'}) };
    }
    const mark = hit.closest<HTMLElement>('[data-card-placement], .eome-arg-jump[data-placement]');
    const placement = mark?.dataset.cardPlacement ?? mark?.dataset.placement;
    if (!placement) return;
    const card=context.snapshot.graph.cards.find(c=>c.placement===placement);
    const target=card && context.snapshot.document.definitions.get(card.entity);
    const plan=placement && target && acceptsBranch(context.snapshot.document,target,'comment')
      ? {type:'comment' as const,item:state.subject.item,target:placement} : undefined;
    return {mark:mark ?? undefined,zone:'center',result:{plan,label:plan ? t("Add comment", "Kommentar hinzufügen"):t("Drag onto a card", "Auf eine Karte ziehen")}};
  }

  private preview(): void {
    const state = this.state;
    const hint = this.hint;
    if (!state || !hint) return;
    this.previewLine?.update(state.cursor);
    const hit = this.hit();
    const allowed = !!hit?.result.plan;
    const edge=hit?.result.plan?.type==='insert' ? hit.result.plan.edge : undefined;
    if (edge!==this.insertLine?.dataset.edge) {
      this.insertLine?.removeClass('is-insert-target');
      this.insertLine=edge ? Array.from(this.map.querySelectorAll<SVGGElement>('.eome-arg-edge')).find(el=>el.dataset.edge===edge) : undefined;
      this.insertLine?.addClass('is-insert-target');
    }
    if (this.highlighted !== hit?.mark) this.removeHighlight();
    if (hit?.mark) {
      this.highlighted = hit.mark;
      const plan = hit.result.plan;
      const anchor = plan?.type==='tool' ? plan.position?.placement
        : plan?.type==='branch' && !plan.frameOnly && !plan.restoreOnly ? plan.target : undefined;
      if (anchor) {
        hit.mark.addClass('mm-tgt');
        const target = this.context?.snapshot.document.cards.find(c=>c.properties.placement === anchor);
        updateDropPreview({clientX:state.cursor.x,clientY:state.cursor.y},hit.mark,{targetHasChildren:!!target?.node.children.length});
      } else hit.mark.dataset.argumentDrop = allowed ? hit.zone : 'invalid';
    }
    hint.setText(hit?.result.label ?? state.label);
    hint.toggleClass('is-invalid', !!hit && !allowed);
    const x = Math.min(state.cursor.x + 14, this.win.innerWidth - hint.offsetWidth - 8);
    const y = Math.min(state.cursor.y + 16, this.win.innerHeight - hint.offsetHeight - 8);
    hint.setCssStyles({ left: `${Math.max(4, x)}px`, top: `${Math.max(4, y)}px` });
    if (this.status.textContent !== hint.textContent) this.status.textContent = hint.textContent;
  }

  private readonly scrollAtEdge = (): void => {
    const state = this.state;
    if (!state?.active) return;
    const bounds = this.map.getBoundingClientRect();
    const { x, y } = state.cursor;
    if (x >= bounds.left && x < bounds.right && y >= bounds.top && y < bounds.bottom) {
      const step = (value: number, min: number, max: number) => value < min + 40 ? -(min + 40 - value) / 3
        : value > max - 40 ? (value - max + 40) / 3 : 0;
      const oldX = this.map.scrollLeft;
      const oldY = this.map.scrollTop;
      this.map.scrollLeft += step(x, bounds.left, bounds.right);
      this.map.scrollTop += step(y, bounds.top, bounds.bottom);
      if (oldX !== this.map.scrollLeft || oldY !== this.map.scrollTop) this.preview();
    }
    this.frame = this.win.requestAnimationFrame(this.scrollAtEdge);
  };

  private removeHighlight(): void {
    if (this.highlighted) {
      delete this.highlighted.dataset.argumentDrop;
      this.highlighted.removeClass('mm-tgt');
      clearDropPreview(this.highlighted);
    }
    this.highlighted = undefined;
  }

  private clear(): void {
    if (this.frame) this.win.cancelAnimationFrame(this.frame);
    this.frame = 0;
    if (this.state?.active) for (const el of this.state.moving ?? []) {
      el.removeClass('is-moving');
    }
    this.state?.handle.removeClass('mm-src');
    this.state = undefined;
    this.insertLine?.removeClass('is-insert-target');
    this.insertLine=undefined;
    this.previewLine?.clear();
    this.previewLine=undefined;
    this.hint?.remove();
    this.hint = undefined;
    this.removeHighlight();
    this.root.removeClass('is-argument-dragging','is-linking-cards','is-rewiring');
    this.map.querySelectorAll('.eome-arg-edge.is-rewiring').forEach(el=>el.removeClass('is-rewiring'));
    this.status.textContent = '';
  }
}
