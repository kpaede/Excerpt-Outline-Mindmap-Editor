import { additive, intersectCards } from './card-selection';
import { Component } from 'obsidian';
import type { MapLayout } from './map-layout';

const svgNs = 'http://www.w3.org/2000/svg';

export class WorkshopViewport extends Component {
  private readonly svg: SVGSVGElement;
  private readonly frame: SVGRectElement;
  private dimensions?: { surface: HTMLElement; layout: MapLayout };
  private pan?: { id: number; x: number; y: number; left: number; top: number };
  private box?: { id: number; x: number; y: number; extend: boolean; el: HTMLElement };
  private miniPointer?: number;
  private blankClick = false;
  private space=false;
  constructor(private readonly viewport: HTMLElement, private readonly minimap: HTMLButtonElement, private readonly deselect: () => void,
    private readonly select: (placements: string[], extend: boolean) => void) {
    super();
    const doc = viewport.ownerDocument;
    this.svg = doc.createElementNS(svgNs, 'svg');
    this.svg.setAttribute('aria-hidden', 'true');
    this.frame = doc.createElementNS(svgNs, 'rect');
    this.frame.setAttribute('class', 'eome-arg-mini-frame');
    minimap.append(this.svg);
  }

  onload(): void {
    this.registerDomEvent(this.viewport, 'scroll', () => this.update(), { passive: true });
    this.registerDomEvent(this.minimap, 'pointerdown', event => {
      if (event.button !== 0) return;
      this.miniPointer = event.pointerId;
      this.minimap.setPointerCapture(event.pointerId);
      this.locate(event);
    });
    this.registerDomEvent(this.minimap, 'pointermove', event => {
      if (event.pointerId === this.miniPointer) this.locate(event);
    });
    this.registerDomEvent(this.minimap, 'lostpointercapture', () => { this.miniPointer = undefined; });
    this.registerDomEvent(this.minimap, 'click', event => {
      if (event.detail === 0) this.home();
    });
    const releaseSpace=()=>{this.space=false; this.viewport.removeClass('is-grab-ready');};
    this.registerDomEvent(this.viewport,'keydown',event=>{
      if (event.code!=='Space' || event.target!==this.viewport || event.metaKey || event.ctrlKey) return;
      this.space=true;
      this.viewport.addClass('is-grab-ready');
      event.preventDefault();
    });
    this.registerDomEvent(this.viewport.win,'keyup',event=>{ if(event.code==='Space') releaseSpace(); });
    this.registerDomEvent(this.viewport.win,'blur',releaseSpace);
    this.registerDomEvent(this.viewport,'auxclick',event=>{if(event.button===1)event.preventDefault();});
    this.registerDomEvent(this.viewport, 'pointerdown', event => {
      const target = event.target as Element | null;
      const blank = !target?.closest('[data-card-placement], button, a, input, textarea, .eome-arg-edge');
      this.blankClick = blank && event.button === 0;
      const pan=event.button===1 || (event.button===0 && (event.altKey && blank || this.space));
      if ((!blank && !pan) || event.pointerType==='touch' || (event.button!==1 && event.button!==0) ||
          target?.closest('input,textarea,select,.cm-editor,a,iframe,video,audio,[contenteditable=true]')) return;
      if (this.box || this.pan) return;
      if (event.isTrusted) this.viewport.setPointerCapture(event.pointerId);
      if (!pan) {
        const el = this.viewport.parentElement!.createDiv({ cls: 'mindmap-selection-box' });
        this.box = { id: event.pointerId, x: event.clientX, y: event.clientY, extend: additive(event), el };
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      this.viewport.focus({preventScroll:true});
      this.pan = { id: event.pointerId, x: event.clientX, y: event.clientY, left: this.viewport.scrollLeft, top: this.viewport.scrollTop };
      this.viewport.addClass('is-panning');
    },true);
    this.registerDomEvent(this.viewport, 'pointermove', event => {
      if (this.box?.id === event.pointerId) { this.drawBox(event); return; }
      if (!this.pan || event.pointerId !== this.pan.id) return;
      if (Math.hypot(event.clientX - this.pan.x, event.clientY - this.pan.y) >= 5) this.blankClick = false;
      this.viewport.scrollTo(this.pan.left + this.pan.x - event.clientX, this.pan.top + this.pan.y - event.clientY);
    });
    this.registerDomEvent(this.viewport, 'click', event => {
      if (!this.blankClick && event.detail !== 0) return;
      this.blankClick = false;
      if ((event.target as Element).closest('[data-card-placement], button, a, input, textarea, .eome-arg-edge')) return;
      this.deselect();
    });
    this.registerDomEvent(this.viewport, 'pointerup', event => {
      if (this.pan?.id===event.pointerId) { this.finishGesture(); return; }
      const box = this.box;
      if (!box || box.id !== event.pointerId) return;
      this.drawBox(event);
      if (!this.blankClick) {
        const bounds = box.el.getBoundingClientRect();
        const cards = Array.from(this.viewport.querySelectorAll<HTMLElement>('[data-card-placement]'), card => {
          // A joint frame surrounds its premises. Only its own header counts as a hit.
          const target = card.hasClass('is-joint') ? card.querySelector('.eome-arg-card-header') ?? card : card;
          return [card.dataset.cardPlacement!, target.getBoundingClientRect()] as [string, DOMRect];
        });
        this.select(intersectCards(bounds, cards), box.extend);
      }
      this.finishGesture();
    });
    this.registerDomEvent(this.viewport, 'lostpointercapture', () => this.finishGesture());
    this.registerDomEvent(this.viewport, 'pointercancel', () => this.finishGesture());
    this.registerDomEvent(this.viewport.win, 'blur', () => this.finishGesture());
    this.registerDomEvent(this.viewport.ownerDocument, 'keydown', event => {
      if (event.key !== 'Escape' || !this.box) return;
      event.preventDefault();
      event.stopPropagation();
      this.blankClick = false;
      this.finishGesture();
    }, true);
  }

  private drawBox(event: PointerEvent): void {
    const box = this.box!;
    if (this.blankClick && Math.hypot(event.clientX - box.x, event.clientY - box.y) < 4) return;
    this.blankClick = false;
    const frame = box.el.parentElement!.getBoundingClientRect();
    const area = this.viewport.getBoundingClientRect();
    const x = Math.max(area.left, Math.min(event.clientX, area.right));
    const y = Math.max(area.top, Math.min(event.clientY, area.bottom));
    box.el.setCssStyles({ display: 'block', left: Math.min(x, box.x) - frame.left + 'px',
      top: Math.min(y, box.y) - frame.top + 'px', width: Math.abs(x - box.x) + 'px', height: Math.abs(y - box.y) + 'px' });
  }

  private finishGesture(): void {
    this.box?.el.remove();
    this.box = undefined;
    this.pan = undefined;
    this.viewport.removeClass('is-panning');
  }

  onunload(): void { this.finishGesture(); }

  setSurface(surface: HTMLElement, layout: MapLayout): void {
    const initial=!this.dimensions;
    this.dimensions = { surface, layout };
    if (initial) this.home();
    const doc = this.viewport.ownerDocument;
    const nodes = doc.createElementNS(svgNs, 'g');
    this.svg.setAttribute('viewBox', `0 0 ${layout.width} ${layout.height}`);
    this.svg.setAttribute('preserveAspectRatio', 'none');
    for (const { card, x, y, width, height } of layout.cards.values()) {
      const rect = doc.createElementNS(svgNs, 'rect');
      rect.setAttribute('x', String(x));
      rect.setAttribute('y', String(y));
      rect.setAttribute('width', String(width));
      rect.setAttribute('height', String(height));
      rect.setAttribute('rx', '10');
      const kind = card.definition?.stance ?? card.definition?.links?.[0]?.kind;
      const role = card.definition?.role;
      const fill = card.draft || kind === 'reply' || role === 'reply' || kind === 'undercut' ? 'var(--color-orange)'
        : role === 'objection' || kind === 'attack' ? 'var(--color-red)'
        : kind === 'support' ? 'var(--color-green)' : 'var(--interactive-accent)';
      rect.setAttribute('fill', fill);
      nodes.append(rect);
    }
    this.svg.replaceChildren(nodes, this.frame);
    this.update();
  }

  home():void {
    const view=this.viewport;
    const rect=this.dimensions?.surface.getBoundingClientRect();
    if (!rect) return;
    const bounds=view.getBoundingClientRect();
    view.scrollBy({left:rect.left-bounds.left-Math.max(0,(view.clientWidth-rect.width)/2),
      top:rect.top-bounds.top,behavior:'instant'});
  }

  clear(): void { this.dimensions = undefined; this.minimap.hidden = true; }

  update(): void {
    const dims = this.dimensions;
    const view = this.viewport;
    if (!dims?.layout.cards.size) { this.minimap.hidden=true; return; }
    const rect=dims.surface.getBoundingClientRect();
    const area=view.getBoundingClientRect();
    const x=area.left-rect.left,y=area.top-rect.top;
    this.minimap.hidden = x<=1 && y<=1 && rect.right<=area.right+1 && rect.bottom<=area.bottom+1;
    if (this.minimap.hidden) return;
    const scale = rect.width / dims.layout.width;
    if (!(scale > 0)) return;
    this.frame.setAttribute('x', String(x / scale));
    this.frame.setAttribute('y', String(y / scale));
    this.frame.setAttribute('width', String(view.clientWidth / scale));
    this.frame.setAttribute('height', String(view.clientHeight / scale));
  }

  private locate(event: PointerEvent): void {
    const dims = this.dimensions;
    if (!dims) return;
    const bounds = this.svg.getBoundingClientRect();
    const surface = dims.surface.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width * surface.width;
    const y = (event.clientY - bounds.top) / bounds.height * surface.height;
    const area=this.viewport.getBoundingClientRect();
    this.viewport.scrollBy(surface.left-area.left+x-this.viewport.clientWidth/2,surface.top-area.top+y-this.viewport.clientHeight/2);
  }
}
