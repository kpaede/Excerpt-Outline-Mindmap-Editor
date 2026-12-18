import { t, localizedLabels } from '../../i18n';
import type { workshopSettings, changeWorkshopSettings } from './workshop-layout-preference';

const styles = localizedLabels(() => ([
  ['direct',t("Straight", "Direkt"),'M4 23 L48 5'],
  ['curve',t("Curved", "Kurve"),'M4 23 C4 2 48 26 48 5'],
  ['square','90°','M4 23 V14 H48 V5'],
  ['round',t("Rounded", "Gerundet"),'M4 23 Q4 14 13 14 H39 Q48 14 48 5'],
] as const));

export function connectionControls(host:HTMLElement, options:ReturnType<typeof workshopSettings>,
  save:(patch:Parameters<typeof changeWorkshopSettings>[1])=>Promise<void>) {
  const block = host.createDiv({cls:'eome-line-options'});
  block.createDiv({cls:'setting-item-name',text:t("Connection lines", "Verbindungslinien")});
  const row = block.createDiv({attr:{role:'group','aria-label':t("Line style", "Linienstil")}});
  const parameters = block.createDiv();
  let selected = options.edgeStyle==='orthogonal' ? (options.edgeRadius ? 'round':'square')
    : options.edgeCurve ? 'curve':'direct';
  let curve = options.edgeCurve || 55;
  let radius = options.edgeRadius || 16;
  let turn = options.edgeTurn;
  const buttons = styles.map(([kind,label,path])=>{
    const button=row.createEl('button',{type:'button'});
    button.createSvg('svg',{attr:{viewBox:'0 0 52 28','aria-hidden':'true'}})
      .createSvg('path',{attr:{d:path,stroke:'currentColor',fill:'none','stroke-width':2}});
    button.createSpan({text:label});
    button.onclick=()=>{
      if (selected===kind) return;
      selected=kind;
      refresh();
      void save(kind==='square' || kind==='round'
        ? {edgeStyle:'orthogonal',edgeRadius:kind==='round' ? radius : 0}
        : {edgeStyle:'straight',edgeCurve:kind==='curve' ? curve : 0});
    };
    return button;
  });
  function slider(name:string,value:number,min:number,max:number,unit:string,commit:(n:number)=>void) {
    const label=parameters.createEl('label');
    label.createSpan({text:name});
    const range=label.createEl('input',{type:'range',attr:{min,max,'aria-label':name}});
    range.value=String(value);
    const display=label.createSpan({text:value+unit});
    range.oninput=()=>display.setText(range.value+unit);
    range.onchange=()=>commit(Number(range.value));
  }
  function refresh() {
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(styles[i][0]===selected)));
    parameters.empty();
    if (selected==='curve') slider(t("Curvature", "Krümmung"),curve,1,100,' %',value=>{curve=value;void save({edgeCurve:value});});
    if (selected==='square' || selected==='round') slider(t("Bend position", "Knickposition"),turn,10,90,' %',value=>{turn=value;void save({edgeTurn:value});});
    if (selected==='round') slider(t("Corner radius", "Eckenradius"),radius,1,80,' px',value=>{radius=value;void save({edgeRadius:value});});
  }
  refresh();
}
