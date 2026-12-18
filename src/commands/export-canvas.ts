import { t } from '../i18n';
import { Notice, normalizePath, type TFile, type WorkspaceLeaf } from 'obsidian';
import type MindmapPlugin from '../main';
import { outlineToJsonCanvas, validateJsonCanvas } from '../domain/json-canvas';
import { flattenOutline, isOutlineCompatible, parseOutline } from '../utils/outline';
import type { MindmapView } from '../view/mindmap-view';

export async function exportMindmapViewToCanvas(
  plugin: MindmapPlugin,
  view: MindmapView
): Promise<void> {
  if (!view.file) {
    new Notice(t("Canvas export needs an open mindmap.", "Öffne für den Canvas-Export eine Mindmap."));
    return;
  }

  const markdown = view.getViewData();
  if (!isOutlineCompatible(markdown)) {
    new Notice(t("This file is not a compatible mindmap outline.", "Diese Datei enthält keine kompatible Mindmap-Gliederung."));
    return;
  }

  const roots = parseOutline(markdown);
  if (flattenOutline(roots).length === 0) {
    new Notice(t("This mindmap has no nodes to export.", "Diese Mindmap enthält keine exportierbaren Knoten."));
    return;
  }

  try {
    const canvas = outlineToJsonCanvas(roots);
    validateJsonCanvas(canvas);
    const canvasPath = await getAvailableCanvasPath(plugin, view.file);
    const canvasFile = await plugin.app.vault.create(canvasPath, `${JSON.stringify(canvas, null, 2)}\n`);
    new Notice(t('Created Canvas: ', 'Canvas erstellt: ') + `${canvasFile.name}`);
    await openCanvasFile(plugin, canvasFile);
  } catch (error) {
    console.error(t("Canvas export failed:", "Canvas-Export fehlgeschlagen:"), error);
    new Notice(t("Canvas export failed.", "Canvas-Export fehlgeschlagen."));
  }
}

async function getAvailableCanvasPath(plugin: MindmapPlugin, sourceFile: TFile): Promise<string> {
  const withoutExtension = sourceFile.path.replace(/\.md$/i, '');
  let candidate = normalizePath(`${withoutExtension}.canvas`);
  let counter = 1;

  while (await plugin.app.vault.adapter.exists(candidate)) {
    candidate = normalizePath(`${withoutExtension} ${counter}.canvas`);
    counter++;
  }

  return candidate;
}

async function openCanvasFile(plugin: MindmapPlugin, file: TFile): Promise<void> {
  const leaf = getWorkspaceLeaf(plugin, true);
  await leaf.setViewState({
    type: 'canvas',
    state: { file: file.path },
    active: true,
  });
  revealLeaf(plugin, leaf);
}

function getWorkspaceLeaf(plugin: MindmapPlugin, split: boolean): WorkspaceLeaf {
  return plugin.app.workspace.getLeaf(split);
}

function revealLeaf(plugin: MindmapPlugin, leaf: WorkspaceLeaf): void {
  void plugin.app.workspace.revealLeaf(leaf);
}
