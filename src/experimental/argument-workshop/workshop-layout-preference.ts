import { contentKeys, defaultDirection, type ToolChoice, type ContentType, directionNames, familyKeys, type Direction, type DirectionSettings, type Family } from './vocabulary';
import type { GeneralSettings } from '../../ui/menus/general-settings-menu';
import { createDefaultLayoutOptions, normalizeEdgeStyle, type LayoutOptions } from '../../domain/layout-options';
import { frontmatterEnd } from '../../domain/outline-format';
import { FrontmatterStorage, type ExcerptOutlineMindmapData } from '../../storage/frontmatter-storage';
import { parseNoteProperties } from '../../integration/note-view-preference';

export const workshopNodeWidth = 360;
const clamp = (n: unknown, min: number, max: number, fallback: number) =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;

export function workshopSettings(source: string) {
  const values = FrontmatterStorage.readSettings(source);
  const options = createDefaultLayoutOptions();
  const legacy = source.includes('eome-argument-layout') && parseNoteProperties(source)?.['eome-argument-layout'];
  const rank = values.rankDir;
  if (rank && ['TB', 'BT', 'LR', 'RL'].includes(rank)) options.rankDir = rank;
  else if (legacy === 'horizontal') options.rankDir = 'RL';
  if (values.align === 'UL' || values.align === 'UR') options.align = values.align;
  if (values.ranker === 'tight-tree' || values.ranker === 'longest-path') options.ranker = values.ranker;
  options.edgeStyle = normalizeEdgeStyle(values.edgeStyle);
  if (values.headingTreeLayout === 'horizontal') options.headingTreeLayout = 'horizontal';
  options.nodeWidth = clamp(values.nodeWidth, 100, 600, workshopNodeWidth);
  options.nodeSep = clamp(values.nodeSep, 0, 300, options.nodeSep);
  options.rankSep = clamp(values.rankSep, 0, 300, options.rankSep);
  options.edgeSep = clamp(values.edgeSep, 0, 300, options.edgeSep);
  options.spacingFactor = clamp(values.spacingFactor, .5, 3, 1);
  if (values.zoomFactor) options.zoomFactor = clamp(values.zoomFactor, .1, 4, 1);
  const general: GeneralSettings = {
    keyboardNavigation: values.keyboardNavigation === 'spatial' ? 'spatial' : 'hierarchical',
    showCheckboxesOnHover: values.showCheckboxesOnHover === true,
    inheritParentListTypeForChildren: values.inheritParentListTypeForChildren === true,
    nodeEditingMode: values.nodeEditingMode === 'single-line' ? 'single-line' : 'multiline',
  };
  const outline = {
    numbers: values.outlineNumbers !== false,
    labels: values.outlineLabels !== false,
    indent: values.outlineIndent !== false,
    colour: values.outlineColour !== false,
  };
  const directions:DirectionSettings = {};
  for (const family of familyKeys) {
    const value = (values as DirectionFields)[directionKey(family)];
    if (value && Object.prototype.hasOwnProperty.call(directionNames,value)) directions[family] = value;
  }
  const content = contentKeys.find(key=>key===values.keyboardCard) ?? 'statement';
  const family = values.keyboardRelation==='none' ? undefined : familyKeys.find(key=>key===values.keyboardRelation) ?? 'support';
  const keyboard:ToolChoice = {content,predicate:family ? {
    family,direction:directions[family] ?? defaultDirection(family),sketch:false,
  } : undefined};
  const edgeCurve = clamp(values.edgeCurve,0,100,0);
  const edgeRadius = clamp(values.edgeRadius,0,80,0);
  const edgeTurn = clamp(values.edgeTurn,10,90,50);
  return { ...options, edgeCurve, edgeRadius, edgeTurn, general, outline, directions, keyboard };
}

type DirectionFields = Partial<Record<`line-${Family}`,Direction>>;
export const directionKey = (family:Family) => (`line-${family}` as const);
type Changes = {keyboardCard?:ContentType;keyboardRelation?:Family|'none'} & DirectionFields & Partial<LayoutOptions> & Partial<GeneralSettings> & Pick<ExcerptOutlineMindmapData,
  'edgeCurve' | 'edgeRadius' | 'edgeTurn' | 'nodeWidth' | 'outlineNumbers' | 'outlineLabels' | 'outlineIndent' | 'outlineColour'>;
export function changeWorkshopSettings(source: string, changes: Changes | 'reset'): string {
  const props = parseNoteProperties(source);
  const data: ExcerptOutlineMindmapData = FrontmatterStorage.readSettings(source);
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const lines = source.split(/\r?\n/);
  const end = frontmatterEnd(lines);
  const marker = 'excerpt-outline-mindmap';
  if (changes === 'reset') {
    for (const key of ['rankDir', 'align', 'nodeSep', 'edgeSep', 'rankSep', 'marginx', 'marginy', 'acyclicer',
      'ranker', 'spacingFactor', 'headingTreeLayout', 'edgeStyle', 'edgeCurve', 'edgeRadius', 'edgeTurn'] as const) delete data[key];
  } else Object.assign(data, changes);
  if (changes === 'reset' || changes.rankDir) {
    for (let i = end - 2; i > 0; i--) {
      if (/^(?:eome-argument-layout|"eome-argument-layout"|'eome-argument-layout')\s*:/.test(lines[i])) lines.splice(i, 1);
    }
  }
  // The classic settings field doubles as a view marker. Keep ordinary notes in Markdown.
  const hadMarker = !!props && Object.prototype.hasOwnProperty.call(props, marker);
  if (!hadMarker && !props?.['eome-view'] && Object.values(data).some(value => value !== undefined)) {
    if (end) lines.splice(1, 0, 'eome-view: markdown');
    else lines.unshift('---', 'eome-view: markdown', '---');
  }
  return FrontmatterStorage.withSettings(lines.join(newline), data, hadMarker);
}
