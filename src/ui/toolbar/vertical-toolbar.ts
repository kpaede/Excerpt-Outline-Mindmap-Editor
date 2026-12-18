// src/ui/toolbar/vertical-toolbar.ts

import { FloatingToolbar } from './floating-toolbar';
import type { MindmapView } from '../../view/mindmap-view';
import { LayoutOptionsMenu } from '../menus/layout-options-menu';
import { classicNodeWidth, NodeOptionsMenu, NodeOptions } from '../menus/node-options-menu';
import { refreshCheckboxPresentation } from '../../view/node-overlay-controls';
import { GeneralSettingsMenu } from '../menus/general-settings-menu';
import { ZoomOptionsMenu } from '../menus/zoom-options-menu';

export class VerticalToolbar {
  private toolbar: FloatingToolbar;
  private view: MindmapView;
  private currentNodeMenu: NodeOptionsMenu | null = null;
  private currentLayoutMenu: LayoutOptionsMenu | null = null;
  private currentGeneralMenu: GeneralSettingsMenu | null = null;
  private currentZoomMenu: ZoomOptionsMenu | null = null;
  private nodeOptions: NodeOptions = {
    nodeWidth: classicNodeWidth
  };

  constructor(view: MindmapView) {
    this.view = view;
    this.toolbar = new FloatingToolbar(view.wrapper, {
      undo: () => void view.executeUndo(),
      redo: () => void view.executeRedo(),
      fit: () => view.fitToView(),
      zoom: anchor => this.openZoomOptions(anchor),
      layout: anchor => this.openLayoutOptions(anchor),
      node: anchor => this.openNodeOptions(anchor),
      general: anchor => this.openGeneralSettings(anchor),
    }, view.layoutOptions.zoomFactor);
  }

  private openGeneralSettings(buttonEl: HTMLElement) {
    this.closeZoomOptions();

    if (this.currentGeneralMenu) {
      this.currentGeneralMenu.close();
      this.currentGeneralMenu = null;
    }

    this.currentGeneralMenu = new GeneralSettingsMenu(
      buttonEl,
      this.view.generalSettings,
      (newSettings) => {
        this.view.generalSettings = { ...newSettings };
        refreshCheckboxPresentation(this.view);
      },
      this.view
    );
  }

  private openLayoutOptions(buttonEl: HTMLElement) {
    this.closeZoomOptions();

    // Close existing menu if open
    if (this.currentLayoutMenu) {
      this.currentLayoutMenu.close();
      this.currentLayoutMenu = null;
    }

    // Create new menu
    this.currentLayoutMenu = new LayoutOptionsMenu(
      buttonEl,
      this.view
    );
  }

  private openNodeOptions(buttonEl: HTMLElement) {
    this.closeZoomOptions();

    // Close existing menu if open
    if (this.currentNodeMenu) {
      this.currentNodeMenu.close();
      this.currentNodeMenu = null;
    }

    // Create new menu with view reference for frontmatter access
    this.currentNodeMenu = new NodeOptionsMenu(
      buttonEl,
      this.nodeOptions,
      (newOptions) => {
        this.nodeOptions = { ...newOptions };
        void this.view.updateRenderingOptions(this.nodeOptions);
      },
      this.view // Pass view reference
    );
  }

  private openZoomOptions(buttonEl: HTMLElement) {
    if (this.currentZoomMenu) {
      if (this.currentZoomMenu.isOpen()) {
        this.currentZoomMenu.close();
        this.currentZoomMenu = null;
        return;
      }
      this.currentZoomMenu = null;
    }

    if (this.currentLayoutMenu) {
      this.currentLayoutMenu.close();
      this.currentLayoutMenu = null;
    }
    if (this.currentNodeMenu) {
      this.currentNodeMenu.close();
      this.currentNodeMenu = null;
    }
    if (this.currentGeneralMenu) {
      this.currentGeneralMenu.close();
      this.currentGeneralMenu = null;
    }

    this.currentZoomMenu = new ZoomOptionsMenu(buttonEl, this.view);
  }

  private closeZoomOptions(): void {
    if (!this.currentZoomMenu) return;

    this.currentZoomMenu.close();
    this.currentZoomMenu = null;
  }

  public closeMenus(): void {
    if (this.currentLayoutMenu) {
      this.currentLayoutMenu.close();
      this.currentLayoutMenu = null;
    }
    if (this.currentNodeMenu) {
      this.currentNodeMenu.close();
      this.currentNodeMenu = null;
    }
    if (this.currentGeneralMenu) {
      this.currentGeneralMenu.close();
      this.currentGeneralMenu = null;
    }
    this.closeZoomOptions();
  }

  public setZoomFactor(zoomFactor: number): void { this.toolbar.setZoomFactor(zoomFactor); }
  public setOutlineStats(nodes: number, depth: number): void { this.toolbar.setOutlineStats(nodes, depth); }
  public updateUndoRedoButtons(): void {
    this.toolbar.setHistory(this.view.commandHistory.canUndo(), this.view.commandHistory.canRedo());
  }

  public getNodeOptions(): NodeOptions {
    return { ...this.nodeOptions };
  }

  public setNodeOptions(options: NodeOptions) {
    this.nodeOptions = { ...options };
  }
}
