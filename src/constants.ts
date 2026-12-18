import { localizedLabels, t } from './i18n';

export const VIEW_TYPE_MINDMAP = 'mindmap-view';
export const ICON_MINDMAP = 'flow-chart';

export const VIEW_TYPE_ARGUMENT_WORKSHOP = 'eome-argument-workshop';
export const WORKSHOP_FORMAT = 'argument-outline-1';
export const viewLabels = localizedLabels(()=>({
  mindmap: t('Open as mindmap (EOME)','Als Mindmap öffnen (EOME)'),
  workshop: t('Open in argument workshop','In Argumentationswerkstatt öffnen'),
}));
