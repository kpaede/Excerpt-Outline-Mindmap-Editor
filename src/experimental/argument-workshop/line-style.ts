import { t, localizedLabels } from '../../i18n';
export const linePatterns = localizedLabels(() => ({ solid:t("Solid", "Durchgezogen"), dashed:t("Dashed", "Gestrichelt"), dotted:t("Dotted", "Gepunktet") }));
export const lineWeights = localizedLabels(() => ({ thin:t("Thin", "Dünn"), medium:t("Medium", "Mittel"), thick:t("Thick", "Dick"), heavy:t("Very thick", "Sehr dick") }));
export type LinePattern = keyof typeof linePatterns;
export type LineWeight = keyof typeof lineWeights;

export interface LineStyle {
  /** Older Markdown uses "draft" for dashed lines. Preserve it until edited. */
  sketch:boolean;
  pattern?: Exclude<LinePattern,'solid'>;
  weight?: Exclude<LineWeight,'medium'>;
}

export function patternOf(style?:LineStyle): LinePattern {
  return style?.pattern ?? (style?.sketch ? 'dashed' : 'solid');
}
export function lineStyle(pattern:LinePattern, weight:LineWeight):LineStyle {
  return {sketch:false, pattern:pattern==='solid' ? undefined : pattern, weight:weight==='medium' ? undefined : weight};
}
export function sameLine(a:LineStyle,b:LineStyle) {
  return patternOf(a)===patternOf(b) && a.weight===b.weight;
}
export function stroke(style?:LineStyle) {
  const width = {thin:1,medium:1.8,thick:3,heavy:4.5}[style?.weight ?? 'medium'];
  const pattern = patternOf(style);
  const dash = pattern==='dotted' ? '0.35 '+(width+3) : pattern==='dashed' ? '7 5' : '';
  return {width,dash};
}
export function paintLine(path:SVGElement, style?:LineStyle) {
  const {width,dash} = stroke(style);
  path.setAttribute('stroke-width',String(width));
  path.setAttribute('stroke-linecap',patternOf(style)==='dotted' ? 'round':'butt');
  if (dash) path.setAttribute('stroke-dasharray',dash);
  else path.removeAttribute('stroke-dasharray');
}
