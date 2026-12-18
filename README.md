# Excerpt-Outline-Mindmap-Editor

**English** is the default interface language. To switch both views, open **Settings → Excerpt-Outline-Mindmap-Editor → Interface language**. The choice is saved in this vault. Existing notes keep their original text and subtype spellings. Try the [English workshop example](docs/argument-workshop/freedom.md).

**Deutsch** wählst du unter **Einstellungen → Excerpt-Outline-Mindmap-Editor → Interface language → Deutsch**. Die Auswahl gilt für beide Ansichten und bleibt im Vault gespeichert. Die Texte deiner Notizen bleiben erhalten. [Anleitung zur Argumentationswerkstatt](docs/argument-workshop/README.md) · [Deutsches Beispiel](docs/argument-workshop/denklandschaft.md)

Excerpt-Outline-Mindmap-Editor is an Obsidian plugin for working with Markdown outlines as visual mindmaps. It is built around a simple drag-and-drop workflow, that basically rearranges the underlying Markdown bullet points.

It is especially useful for literature excerpting, research notes, and other situations where a spatial view makes it easy to navigate and structure quotes and thoughts. For this reason every node can also be greyed out with checkboxes.

![](images/screenshot.png)

---

## Core idea

A thought contains Markdown content, a separate task state, and ordered child thoughts. Moving a thought moves its complete content and subtree. Everything is stored in a documented Markdown outline; there is no separate database.

Notes remain readable in Obsidian’s Markdown editor. Compatibility with [Lineage](https://github.com/ycnmhd/obsidian-lineage) is limited to the verified common subset described in [the test report](docs/multiline-test-report.md).

---

## Drag and drop

The main interaction is dropping one node onto another. The target node is split into four drop zones:

- **Upper left:** insert as sibling before the target
- **Upper right:** insert as sibling after the target
- **Lower left:** insert as first child of the target
- **Lower right:** insert as last child of the target

```text
+-------------------+-------------------+
|   Upper Left:     |   Upper Right:    |
|  Sibling Before   |   Sibling After   |
+-------------------+-------------------+
|   Lower Left:     |   Lower Right:    |
|   First Child     |    Last Child     |
+-------------------+-------------------+
```

When you move a node, its whole subtree moves with it. The result is written back to the Markdown outline, so the visual operation and the document structure stay in sync.

---

## Quick start

Requires Obsidian 1.8.7 or newer. Desktop and mobile.

1. Create a Markdown file, either empty or with an outline.
2. Open the file as a mindmap:
   - Select the three-dot menu in the editor and choose **Open as mindmap (EOME)**.
   - Or right-click the file in the file explorer and choose **Open as mindmap (EOME)**.
3. Build or restructure the outline visually.

All changes are written back to the Markdown file. You can switch between the mindmap and the normal Markdown editor at any time.

**Open in editor** keeps that file in the normal Obsidian view in the selected tab, including when switching windows or restoring the workspace. Newly opened tabs still open marked mindmap files automatically. Opening another file in the tab ends its previous view choice.

---

## Markdown data

Existing, unversioned mindmaps retain their legacy list interpretation. Opening a file never migrates it. For multiline thoughts, run **Preview migration to multiline outline**, review the full result, and select **Back up and migrate**. The complete original is saved beside the note as a unique `.eome-backup` file. **Restore note from before multiline conversion** previews and restores a chosen backup, with another safety backup first. Unsupported legacy continuation text stops migration for manual review.

New multiline files use `eome-outline-format: 2` in frontmatter. Structural indentation uses tabs; continuation lines use the thought’s structural tabs plus two spaces. Internal Markdown lists and headings remain content. See the [complete grammar and migration rules](docs/multiline-format.md).

Use `eome-view: mindmap` in a note's frontmatter to open it in the classic EOME mindmap. Existing `excerpt-outline-mindmap` settings still select that view. With `eome-view: markdown`, the note opens in Obsidian's editor. Select **Open in argument workshop** next to **Open as mindmap (EOME)** in the native pane menu to open the same Markdown file in the optional [argument workshop](docs/argument-workshop/README.md). Opening a view never converts the note. Set `eome-view: workshop` to make the workshop the preferred view. Both modes support the EOME v2 outline.

Legacy example:

```markdown
- Parent node
  - Child node
    - Grandchild node
- Another parent node
```

Task list items are supported too:

```markdown
- [ ] Unchecked task
- [x] Checked task
```

Markdown headings can be used to group separate trees in the same file. A heading creates a visual frame around the tree below it:

```markdown
# First tree
- Parent node
  - Child node

## Nested section
- Another parent node
```

Headings stay as normal Markdown headings in the file and are rendered with your current Obsidian theme in the mindmap view.

Mindmap nodes, connection lines, heading frames, and source icons follow the active light or dark theme. Open mindmaps and code-block embeds update their colors when the theme changes.

Under **Layout options → Connection lines**, select **Direct** (default) or **Right angles (90°)**. The choice is saved per mindmap and also applies to code-block embeds and SVG/PDF exports. Right-angle lines follow the selected tree direction.

If the file contains non-outline content outside list items, the mindmap view may reject it as incompatible. Display settings such as layout, zoom, node width, and keyboard navigation mode are stored per file in the `excerpt-outline-mindmap` frontmatter key.

### Embedded host capability

Hosts embedding a `MindmapView` can set `view.supportsStructuralHeadings = false` to omit **Add heading for this tree** and make direct calls to `executeAddHeadingCommand` a no-op. This public instance option defaults to `true`, affects only that view, and is never saved to Markdown or plugin settings. Markdown headings inside multiline entries remain editable.

---

## What you can do

### Structure

- Move nodes with the four-zone drag-and-drop system.
- Add child and sibling nodes from hover controls or the context menu.
- Add a heading frame for a tree from a node's context menu with **Add heading for this tree**.
- Copy, cut, paste, duplicate, and delete nodes.
- Select multiple nodes by clicking with **Cmd**/**Ctrl** or **Shift**, or by drawing a selection box on empty canvas space.
- Delete only a node or delete its full subtree when children are involved.

### Editing

- Double-click a node, press **Enter**, or choose **Edit** in the context menu. The editor shows the complete Markdown, including embeds.
- Double-click a heading to edit its raw Markdown heading text, including the leading `#` characters.
- The editor is actually the full Obsidian editor.
- Newly created child and sibling nodes enter edit mode automatically.
- Editing an offscreen node pans it into view at the current zoom. Connection geometry includes offscreen nodes and refreshes after layout changes and when returning to a mindmap tab.
- Markdown content renders inside nodes, including links, emphasis, images, SVGs, and other Obsidian-rendered content.
- In multiline format, **Enter** continues or exits a Markdown list; outside lists it saves. **Shift+Enter** inserts a line break; **Ctrl/Cmd+Enter** also saves; **Escape** cancels. Normal paste in the text editor keeps multiline text as content. The structural paste action outside the editor remains separate.
- At the bottom of **General settings → Node editing**, choose **Classic single line** for compact editing with Enter to save. The choice applies to this mindmap. A counted safety notice explains that existing multiline thoughts keep their full editor; switching modes never flattens text. Multiline paste expands the editor without discarding text.
- Node previews grow to display their entire content without internal scrollbars. The embedded text editor scrolls while editing long content. Documents exceeding 50,000 characters retain complete contents and undo states.
- The toolbar shows the total thought count; its tooltip includes the maximum child depth. Large maps open focused on the first thought at a readable zoom. **Fit to view** still shows the whole outline.
- Writes check the complete source snapshot and open Markdown editors. A conflict retains the draft in the open node editor and stops the write. Undo stores complete snapshots and drops whole old entries when its memory budget is reached; snapshots are never truncated.

Keyboard shortcuts:

| Key | Multiline Markdown | Classic single line |
| --- | --- | --- |
| Enter | Continue or exit a list; otherwise save | Save |
| Shift+Enter | Insert a line break | Save |
| Ctrl/Cmd+Enter | Save | Save |
| Escape | Cancel; cancel a new empty node by removing it | Same |

Existing or pasted multiline content always uses the full multiline editor, including when classic editing is selected. The editor starts at the node's existing height, grows with its text, and scrolls for long excerpts.

### Tasks and sources

- Nodes using `- [ ]` and `- [x]` are recognized as tasks and can be toggled directly in the mindmap.
- Non-task nodes can optionally show a checkbox on hover and become task items when clicked.
- Checked nodes are visually muted.
- Nodes containing Zotero links show a Zotero badge for opening the source.

### Export

- Use the command **Export current mindmap to Canvas** to create an Obsidian Canvas from the active mindmap.
- The export creates text cards for all nodes, connects parent and child nodes, and keeps task nodes as Markdown task list items.

### Navigation

- Pan with two fingers on a trackpad or by holding the middle mouse button.
- Zoom with a trackpad pinch gesture or **Ctrl** + mouse wheel.
- Use **Fit to view** in the toolbar to refit the whole mindmap.
- Navigate selected nodes with the arrow keys.
- Choose spatial or hierarchical keyboard navigation in **General settings**.

### Toolbar

- **Undo** and **Redo**
- **Fit to view**
- Zoom menu
- Layout options
- Node width options
- General settings

### Keyboard shortcuts

- **Arrow keys** navigate through nodes.
- **Enter** edits the selected node.
- **Cmd/Ctrl + Arrow Down** adds a last child to the selected node.
- **Cmd/Ctrl + Arrow Left** adds a sibling before the selected node.
- **Cmd/Ctrl + Arrow Right** adds a sibling after the selected node.
- **Cmd/Ctrl + C** copies the selected node or selected nodes.
- **Cmd/Ctrl + X** cuts the selected node or selected nodes.
- **Cmd/Ctrl + V** pastes onto the currently selected node.
- **Delete**/**Backspace** deletes the selected node or selected nodes.

---

## Embed a mindmap in another note

Run **Embed mind map** in the destination editor or use a `mindmap-eome` code block with exactly one Markdown filename:

````markdown
```mindmap-eome
mindmap.md
```
````

The embedded mindmap is shown as a full read-only overview. Hover the top-right corner of the embed and select the icon to open that file in the regular editable mindmap view.

The classic `mindmap-eome` block takes just the filename.

For an [argument workshop](docs/argument-workshop/README.md), choose **Embed argument map** or use an `argument-workshop-eome` block. Put the note path on the first line. By default the entire map fits the note width. Add a percentage such as `75%` on the second line to change its scale.

![](images/embedding.png)

---

## Mobile support

The plugin offers mobile support. You can navigate, edit, and restructure your mindmaps using touch gestures or Apple Pencil. A double tap edits a node, matching desktop double-click. Press and hold opens the desktop-style context menu; moving after that hold picks the node up. Pinch and pan gestures never start a node drag.

---

## Libraries

- [Cytoscape.js](https://js.cytoscape.org/) for graph rendering
- [Dagre](https://github.com/dagrejs/dagre) for automatic hierarchical layout

Thanks to the developers.

---

## Inspiration

- [Lineage](https://github.com/ycnmhd/obsidian-lineage)
- [MarginNote](https://www.marginnote.com/)

---

## Roadmap

- Export and print options  

---

## Disclaimer

I vibecode my plugins—and the scope of this work exceeds my programming skills. Because of this, there is always a residual risk when using them. I do this primarily to bridge certain gaps in my own workflow. Should these plugins ever become obsolete because a professional developer used them as inspiration to code something truly solid and sophisticated, I would be absolutely thrilled.
