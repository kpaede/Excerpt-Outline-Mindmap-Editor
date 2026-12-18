import { t } from '../i18n';
import { Menu } from 'obsidian';
import type { OutlineNode } from '../utils/outline';
import type { MindmapView } from './mindmap-view';
export function showNodeContextMenu(
  view: MindmapView,
  event: MouseEvent,
  explicitNodeLine?: number
): void {
  event.preventDefault();
  event.stopPropagation();
  if (view.isDirectNodeDragActive()) return;

  const contextLine = explicitNodeLine ?? contextLineFromEvent(event);
  const contextNode = Number.isNaN(contextLine) ? null : view.getNodeByLine(contextLine);

  if (contextNode && !view.selectedNodeLines.has(contextNode.line)) {
    view.selectNode(contextNode.line);
  } else {
    view.wrapper?.focus();
  }

  const selectedNodes = getSelectedNodesForContext(view, contextNode);
  const copyCount = selectedNodes.length;
  const targetNode = contextNode ?? (view.selectedNodeLines.size === 1 ? selectedNodes[0] : null);
  const selectionIsBullets = copyCount > 0 && selectedNodes.every((node) => node.checkbox === 'none');
  const selectionIsTasks = copyCount > 0 && selectedNodes.every((node) => node.checkbox !== 'none');
  const menu = new Menu();

  if (targetNode) {
    menu.addItem((item) => {
      item
        .setTitle(t("Edit", "Bearbeiten"))
        .setIcon('edit-3')
        .onClick(() => void view.enterEditModeForNodeByLine(targetNode.line));
    });

    if (copyCount > 0) menu.addSeparator();
  }

  if (copyCount > 0) {
    menu.addItem((item) => {
      item
        .setTitle(copyCount > 1 ? t(`Copy ${copyCount} nodes`, `${copyCount} Knoten kopieren`) : t("Copy", "Kopieren"))
        .setIcon('copy')
        .onClick(() => void view.copyNodesToClipboard(selectedNodes));
    });

    menu.addItem((item) => {
      item
        .setTitle(copyCount > 1 ? t(`Cut ${copyCount} nodes`, `${copyCount} Knoten ausschneiden`) : t("Cut", "Ausschneiden"))
        .setIcon('scissors')
        .onClick(() => void view.cutNodesToClipboard(selectedNodes));
    });

    menu.addItem((item) => {
      item
        .setTitle(copyCount > 1 ? t(`Delete ${copyCount} nodes`, `${copyCount} Knoten löschen`) : t('Delete','Löschen'))
        .setIcon('trash')
        .onClick(() => void view.deleteNodesWithConfirmation(selectedNodes));
    });
  }

  if (targetNode) {
    menu.addItem((item) => {
      item
        .setTitle(t("Add child", "Unterknoten hinzufügen"))
        .setIcon('plus')
        .onClick(() => void view.executeAddChildCommand(targetNode));
    });

    menu.addItem((item) => {
      item
        .setTitle(t("Add sibling", "Knoten auf gleicher Ebene hinzufügen"))
        .setIcon('git-pull-request-create')
        .onClick(() => void view.executeAddSiblingCommand(targetNode));
    });

    if (view.supportsStructuralHeadings) {
      menu.addItem((item) => {
        item
          .setTitle(t("Add heading for this tree", "Überschrift für diesen Baum hinzufügen"))
          .setIcon('heading')
          .onClick(() => void view.executeAddHeadingCommand(targetNode));
      });
    }

    if (selectionIsBullets) {
      menu.addItem((item) => {
        item
          .setTitle(copyCount > 1 ? t(`Convert ${copyCount} selected nodes to unchecked tasks`, `${copyCount} Knoten in offene Aufgaben umwandeln`) : t("Convert to unchecked task", "In offene Aufgabe umwandeln"))
          .setIcon('square')
          .onClick(() => void view.convertNodesToTask(selectedNodes));
      });

      menu.addItem((item) => {
        item
          .setTitle(copyCount > 1 ? t(`Convert ${copyCount} selected nodes to checked tasks`, `${copyCount} Knoten in erledigte Aufgaben umwandeln`) : t("Convert to checked task", "In erledigte Aufgabe umwandeln"))
          .setIcon('square-check-big')
          .onClick(() => void view.convertNodesToCheckedTask(selectedNodes));
      });
    } else if (selectionIsTasks) {
      menu.addItem((item) => {
        item
          .setTitle(copyCount > 1 ? t(`Convert ${copyCount} selected nodes to bullet points`, `${copyCount} Knoten in Aufzählungspunkte umwandeln`) : t("Convert to bullet point", "In Aufzählungspunkt umwandeln"))
          .setIcon('list')
          .onClick(() => void view.convertNodesToBulletPoint(selectedNodes));
      });
    }

    menu.addSeparator();

    menu.addItem((item) => {
      item
        .setTitle(t("Paste", "Einfügen"))
        .setIcon('clipboard-paste')
        .onClick(() => void view.pasteClipboardAsChildren(targetNode));
    });

    menu.addItem((item) => {
      item
        .setTitle(t("Duplicate", "Duplizieren"))
        .setIcon('copy-plus')
        .onClick(() => void view.executeDuplicateNodeCommand(targetNode));
    });
  }

  if (copyCount === 0 && !targetNode) {
    menu.addItem((item) => item.setTitle(t("No node selected", "Kein Knoten ausgewählt")).setDisabled(true));
  }

  view.setActiveNodeContextMenu(menu);
  if (explicitNodeLine !== undefined && typeof menu.showAtPosition === 'function') {
    // Supplying the originating document is important in Obsidian's pop-out
    // windows and mobile WebViews. It also avoids relying on a synthetic
    // event's retargeted `view` when a Pencil long-press opens the menu.
    menu.showAtPosition({ x: event.clientX, y: event.clientY }, view.wrapper.ownerDocument);
  } else {
    // Preserve Obsidian's trusted desktop/contextmenu path and compatibility
    // with app versions predating showAtPosition.
    menu.showAtMouseEvent(event);
  }
}

function contextLineFromEvent(event: MouseEvent): number {
  const path = typeof event.composedPath === 'function'
    ? event.composedPath()
    : [event.target];

  for (const candidate of path) {
    if (!candidate || typeof candidate !== 'object') continue;
    const element = candidate as {
      classList?: { contains?: (className: string) => boolean };
      dataset?: { nodeLine?: string };
      closest?: (selector: string) => Element | null;
    };
    const overlay = element.classList?.contains?.('mindmap-overlay')
      ? element
      : element.closest?.('.mindmap-overlay');
    if (!overlay) continue;
    const line = Number((overlay as HTMLElement).dataset.nodeLine);
    if (!Number.isNaN(line)) return line;
  }

  return NaN;
}

function getSelectedNodesForContext(view: MindmapView, contextNode: OutlineNode | null): OutlineNode[] {
  const selected = view.getFlatNodes()
    .filter((node) => view.selectedNodeLines.has(node.line))
    .sort((a, b) => a.line - b.line);

  if (selected.length > 0 && (!contextNode || view.selectedNodeLines.has(contextNode.line))) {
    return selected;
  }

  return contextNode ? [contextNode] : [];
}
