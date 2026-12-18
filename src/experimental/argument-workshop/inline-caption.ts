import type { Component } from 'obsidian';

/** Single-line Markdown fields have a separate, optional name in the outline. */
export type CardField = 'caption' | 'context' | 'citation' | 'summary' | 'label';

export function editCaption(surface: HTMLElement, anchor: Element, resources: Component, name: string,
  initial: string, commit: (value: string) => void) {
  if (!anchor.isConnected || surface.querySelector('.eome-caption-input')) return;
  const outer = surface.getBoundingClientRect();
  const rect = anchor.getBoundingClientRect();
  const scale = outer.width / surface.offsetWidth || 1;
  const title=anchor.matches('.eome-arg-card-title');
  const width = title ? rect.width/scale : Math.min(surface.offsetWidth, Math.max(168,Math.min(420,rect.width/scale + 16)));
  const x = (rect.left + rect.width/2 - outer.left)/scale;
  const y = (rect.top + rect.height/2 - outer.top)/scale;
  const input = surface.createEl('input',{cls:'eome-caption-input',type:'text',attr:{'aria-label':name}});
  input.setCssStyles({width:width+'px',left:Math.max(0,Math.min(surface.offsetWidth-width,x-width/2))+'px',
    top:Math.max(0,y-16)+'px'});
  input.value = initial;
  let closed = false;
  function finish(save:boolean, focus:boolean) {
    if (closed) return;
    closed = true;
    const value = input.value.trim();
    input.remove();
    if (focus) surface.parentElement?.focus({preventScroll:true});
    if (save && initial !== value) commit(value);
  }
  input.onblur = () => finish(true,false);
  input.onkeydown = event => {
    event.stopPropagation();
    if (event.isComposing || (event.key !== 'Escape' && event.key !== 'Enter')) return;
    event.preventDefault();
    finish(event.key === 'Enter',true);
  };
  input.ondblclick = e=>e.stopPropagation();
  resources.register(()=>finish(false,false));
  input.focus({preventScroll:true});
  input.select();
}
