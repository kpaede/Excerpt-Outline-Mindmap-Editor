import type { Component } from 'obsidian';
import type { PanelMode } from './text-panel';

type EmbedOptions = { reference:string; mode:'map'|PanelMode; percent:number };

export function parseWorkshopEmbed(source:string): EmbedOptions | undefined {
  const [reference,...options] = source.trim().split(/\r?\n/).map(line=>line.trim());
  if (!reference) return;
  const mode = options[0] ?? 'map';
  if (mode==='outline' || mode==='essay' || mode==='check') {
    if (options.length===1) return {reference,mode,percent:100};
    return;
  }
  if (mode==='map') options.shift();
  if (options.length>1) return;
  const scale = options[0] ?? 'fit';
  if (scale==='fit') return {reference,mode:'map',percent:100};
  if (!/^\d{1,3}%$/.test(scale)) return;
  const percent=Number(scale.slice(0,-1));
  if (percent>=1 && percent<=400) return {reference,mode:'map',percent};
}

/** Fit using unscaled layout dimensions. Resizing the note never reflows card text. */
export function fitWorkshopEmbed(host:HTMLElement, surface:HTMLElement, component:Component, percent:number) {
  const stage = host.createDiv({cls:'eome-arg-embed-stage'});
  stage.append(surface);
  let frame=0;
  let previous='';
  const measure=()=>{
    frame=0;
    const available=host.clientWidth;
    const width=surface.offsetWidth;
    const height=surface.offsetHeight;
    const key=[available,width,height].join('/');
    if (!available || !width || !height || previous===key) return;
    previous=key;
    const target=Math.max(1,Math.floor(Math.min(available,width)*percent/100));
    const scale=target/width;
    stage.setCssStyles({width:target+'px',height:Math.ceil(height*scale)+'px'});
    surface.setCssProps({'--eome-embed-scale':String(scale)});
  };
  measure();
  const observer=new ResizeObserver(()=>{
    if (!frame) frame=host.win.requestAnimationFrame(measure);
  });
  observer.observe(host);
  observer.observe(surface);
  component.register(()=>{observer.disconnect();host.win.cancelAnimationFrame(frame);});
}
