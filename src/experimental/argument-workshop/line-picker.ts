import { t } from '../../i18n';
import { linePatterns, lineWeights, lineStyle, paintLine, patternOf,
  type LineStyle, type LinePattern, type LineWeight } from './line-style';

export function linePicker(host:HTMLElement, change:(value:LineStyle)=>void) {
  let pattern:LinePattern='solid';
  let weight:LineWeight='medium';
  function row<T extends string>(label:string, names:Record<T,string>, choose:(key:T)=>void) {
    const row=host.createDiv({cls:'eome-stroke-row',attr:{role:'group','aria-label':label}});
    const buttons = (Object.keys(names) as T[]).map(key=>{
      const button=row.createEl('button',{type:'button',attr:{title:names[key],'aria-label':names[key]}});
      const svg=button.createSvg('svg',{attr:{viewBox:'0 0 42 14','aria-hidden':'true'}});
      const path=svg.createSvg('path',{attr:{d:'M3 7H39',stroke:'currentColor'}});
      button.onclick=()=>choose(key);
      return {key,button,path};
    });
    return (selected:T, style:(key:T)=>LineStyle)=>{
      for (const {key,button,path} of buttons) {
        button.setAttribute('aria-pressed',String(key===selected));
        paintLine(path,style(key));
      }
    };
  }
  const patterns=row(t("Line pattern", "Linienart"),linePatterns,p=>change(lineStyle(p,weight)));
  const weights=row(t("Line weight", "Linienstärke"),lineWeights,w=>change(lineStyle(pattern,w)));
  return (value?:LineStyle)=>{
    host.hidden=!value;
    if (!value) return;
    pattern=patternOf(value);
    weight=value.weight ?? 'medium';
    patterns(pattern,p=>lineStyle(p,'medium'));
    weights(weight,w=>lineStyle('solid',w));
  };
}
