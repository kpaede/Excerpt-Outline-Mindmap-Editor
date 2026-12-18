import { t } from '../../i18n';
import { type Component, setIcon } from 'obsidian';

type Pane = 'palette' | 'side';

/** Sizes belong to this workspace tab, never to the Markdown outline. */
export function workshopPanels(owner: Component, columns: HTMLElement, map: HTMLElement,
  palette: HTMLElement, heading: HTMLElement, side: HTMLElement, tabs: HTMLElement,
  resize: () => void, closeSide: () => void) {
  const win = columns.win;
  let frame = 0;
  const schedule = () => {
    if (!frame) frame = win.requestAnimationFrame(() => { frame = 0; resize(); });
  };
  const observer = new ResizeObserver(schedule);
  observer.observe(map);
  owner.register(() => { observer.disconnect(); win.cancelAnimationFrame(frame); });

  function setup(key: Pane, pane: HTMLElement, header: HTMLElement) {
    const left = key === 'palette';
    const name = left ? t("Building blocks", "Bausteine") : t("Outline, essay and check", "Gliederung, Essay und Prüfung");
    const toggle = header.createEl('button',{cls:'clickable-icon eome-pane-toggle',type:'button'});
    const grip = columns.createDiv({cls:'eome-pane-grip',attr:{
      role:'separator', tabindex:'0', 'aria-label':name + t(" · Resize", " skalieren"),
    }});
    columns.insertBefore(grip,left ? map : pane);
    const stacked = () => columns.clientWidth <= 620;
    const size = (el:HTMLElement) => stacked() ? el.offsetHeight : el.offsetWidth;
    const minimum = () => stacked() ? 105 : left ? 198 : 226;
    const maximum = () => Math.max(minimum(),size(pane)+size(map)-(stacked()?110:Math.max(145,Math.min(260,columns.clientWidth-450))));
    const property = () => stacked() ? '--pane-height' : '--pane-width';
    function measure() {
      grip.setAttribute('aria-orientation',stacked()?'horizontal':'vertical');
      grip.setAttribute('aria-valuemin',String(minimum()));
      grip.setAttribute('aria-valuemax',String(maximum()));
      grip.setAttribute('aria-valuenow',String(size(pane)));
    }
    const bounds = new ResizeObserver(measure);
    bounds.observe(pane);
    bounds.observe(map);
    owner.register(()=>bounds.disconnect());
    function expand(open:boolean) {
      if (!open && !left) closeSide();
      pane.toggleClass('is-pane-closed',!open);
      grip.hidden = !open;
      toggle.title = name + (open ? t(" · Hide", " ausblenden") : t(" · Show", " einblenden"));
      toggle.setAttribute('aria-label',toggle.title);
      toggle.setAttribute('aria-expanded',String(open));
      setIcon(toggle,'panel-'+(left?'left':'right')+(open?'-close':'-open'));
      schedule();
    }
    toggle.onclick=()=>expand(pane.hasClass('is-pane-closed'));
    expand(!left || columns.clientWidth>=810);
    const setSize = (value:number) => {
      const px = Math.max(minimum(),Math.min(maximum(),Math.round(value)));
      pane.setCssProps({[property()]:px+'px'});
    };
    const position = (e:PointerEvent) => stacked()? e.clientY : e.clientX;
    let drag: { pointer:number; start:number; initial:number }|undefined;
    owner.registerDomEvent(grip,'pointerdown',event=>{
      if (event.button!==0 || !event.isPrimary) return;
      event.preventDefault();
      grip.setPointerCapture(event.pointerId);
      drag={pointer:event.pointerId,start:position(event),initial:size(pane)};
      grip.addClass('is-resizing');
    });
    owner.registerDomEvent(grip,'pointermove',event=>{
      if (drag?.pointer!==event.pointerId) return;
      setSize(drag.initial+(left?1:-1)*(position(event)-drag.start));
    });
    owner.registerDomEvent(grip,'lostpointercapture',()=>{
      drag=undefined;
      grip.removeClass('is-resizing');
    });
    owner.registerDomEvent(grip,'dblclick',()=>pane.style.removeProperty(property()));
    owner.registerDomEvent(grip,'keydown',event=>{
      const keys = stacked()? ['ArrowUp','ArrowDown']:['ArrowLeft','ArrowRight'];
      if (!keys.includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      setSize(size(pane)+(event.key===keys[1]?1:-1)*(left?1:-1)*(event.shiftKey?40:10));
    });
    return () => { if (pane.hasClass('is-pane-closed')) expand(true); };
  }
  setup('palette',palette,heading);
  return setup('side',side,tabs);
}
