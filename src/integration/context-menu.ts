import { Menu, TFile, type WorkspaceLeaf } from 'obsidian';
import type MindmapPlugin from '../main';
import { OPEN_MINDMAP_LABEL, VIEW_TYPE_ARGUMENT_WORKSHOP, VIEW_TYPE_MINDMAP, WORKSHOP_LABEL } from '../constants';
import { findFileLeaf } from './view-mode-controller';

export function addToggleMindmapMenuItem(
  menu: Menu,
  plugin: MindmapPlugin,
  file: TFile,
  sourceLeaf?: WorkspaceLeaf
) {
  const targetLeaf = findFileLeaf(plugin.app, file, sourceLeaf);

  const type = targetLeaf?.getViewState().type;
  if (targetLeaf && (type === VIEW_TYPE_MINDMAP || type === VIEW_TYPE_ARGUMENT_WORKSHOP)) {
    menu.addItem((item) => {
      item
        .setTitle('Open in editor')
        .setIcon('edit')
        .onClick(async () => {
          await plugin.openMarkdownReplacingLeaf(file, targetLeaf);
        });
    });
  } else {
    menu.addItem((item) => {
      item
        .setTitle(OPEN_MINDMAP_LABEL)
        .setIcon('flow-chart')
        .onClick(async () => {
          await plugin.openMindmapReplacingLeaf(file, targetLeaf ?? undefined);
        });
    });
  }
  if (type !== VIEW_TYPE_ARGUMENT_WORKSHOP) {
    menu.addItem(item => item.setTitle(WORKSHOP_LABEL).setIcon('git-fork')
      .onClick(() => plugin.openWorkshopReplacingLeaf(file, targetLeaf ?? undefined)));
  }
}

export function addEditorMindmapMenuItem(menu: Menu, plugin: MindmapPlugin, file: TFile, leaf: WorkspaceLeaf): void {
  menu.addItem(item => item.setTitle(OPEN_MINDMAP_LABEL)
    .onClick(() => void plugin.openMindmapReplacingLeaf(file, leaf)));
  menu.addItem(item => item.setTitle(WORKSHOP_LABEL)
    .onClick(() => void plugin.openWorkshopReplacingLeaf(file, leaf)));
}
