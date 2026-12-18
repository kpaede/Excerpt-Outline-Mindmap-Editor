import { describe, expect, it } from 'vitest';
import { lastMenu } from './obsidian-mock';
import { showNodeContextMenu } from '../src/view/context-menu';
import type { OutlineNode } from '../src/utils/outline';

function node(text: string): OutlineNode {
  return { text, indent: '', marker: '-', line: 4, endLine: 4, children: [], checkbox: 'none' };
}

let edited: number | undefined;
function menuTitlesFor(targetNode: OutlineNode, app?: unknown, supportsStructuralHeadings = true): string[] {
  const overlay = { dataset: { nodeLine: String(targetNode.line) } };
  const ownerDocument = {} as Document;
  const event = {
    preventDefault: () => undefined,
    stopPropagation: () => undefined,
    clientX: 120,
    clientY: 80,
    composedPath: () => [{ closest: (selector: string) => selector === '.mindmap-overlay' ? overlay : null }],
    target: { closest: (selector: string) => selector === '.mindmap-overlay' ? overlay : null },
  } as unknown as MouseEvent;
  const view = {
    supportsStructuralHeadings,
    enterEditModeForNodeByLine: (line: number) => { edited = line; },
    app,
    file: app ? { path: 'Map.md' } : null,
    wrapper: { classList: { contains: () => false }, focus: () => undefined, ownerDocument },
    isDirectNodeDragActive: () => false,
    selectedNodeLines: new Set<number>(),
    getNodeByLine: (line: number) => line === targetNode.line ? targetNode : null,
    selectNode: (line: number) => view.selectedNodeLines.add(line),
    getFlatNodes: () => [targetNode],
    setActiveNodeContextMenu: () => undefined,
  } as never;
  showNodeContextMenu(view, event);
  return lastMenu?.items.map((item) => item.title) ?? [];
}

describe('structural heading capability', () => {
  it('keeps the standalone action and omits only that action for embedded hosts', () => {
    const standalone = menuTitlesFor(node('Idea'));
    const hosted = menuTitlesFor(node('Idea'), undefined, false);
    expect(standalone).toContain('Add heading for this tree');
    expect(hosted).toEqual(standalone.filter(title => title !== 'Add heading for this tree'));
  });
});

describe('node context menu', () => {
  it('edits text and embeds as Markdown with the same menu', () => {
    for (const text of ['Idea', '![[Idea.svg]]', '![[Idea.excalidraw]]']) {
      const titles = menuTitlesFor(node(text));
      expect(titles.filter(title => title === 'Edit')).toHaveLength(1);
      expect(titles.some(title => /drawing|excalidraw/i.test(title))).toBe(false);
      lastMenu?.items.find(item => item.title === 'Edit')?.click?.();
      expect(edited).toBe(4);
      edited = undefined;
    }
  });

  it('uses the explicit node supplied by a Pencil long-press even when WebKit retargets the event', () => {
    const targetNode = node('Pencil target');
    const ownerDocument = {} as Document;
    const event = {
      preventDefault: () => undefined,
      stopPropagation: () => undefined,
      clientX: 42,
      clientY: 64,
      target: {},
      composedPath: () => [{}],
    } as unknown as MouseEvent;
    const view = {
      wrapper: { classList: { contains: () => false }, focus: () => undefined, ownerDocument },
      isDirectNodeDragActive: () => false,
      selectedNodeLines: new Set<number>(),
      getNodeByLine: (line: number) => line === targetNode.line ? targetNode : null,
      selectNode: (line: number) => view.selectedNodeLines.add(line),
      getFlatNodes: () => [targetNode],
      setActiveNodeContextMenu: () => undefined,
    } as never;

    showNodeContextMenu(view, event, targetNode.line);

    const titles = lastMenu?.items.map((item) => item.title) ?? [];
    expect(titles).toContain('Add child');
    expect(titles).toContain('Add sibling');
    expect(lastMenu?.position).toEqual({ x: 42, y: 64 });
    expect(lastMenu?.positionDocument).toBe(ownerDocument);
  });
});
