# List behaviour expectations

**Source:** list grilling and implementation session, 2026-12-15
**Status:** Working expectations for review; intended as the specification for a later interactive/e2e test suite.
**Surfaces:** Editor (`CodeMirror`) and Read-only Render (`marked` + DOMPurify, also used by print).

This document records the behaviour agreed during the session, including edge cases and known quirks. Where a quirk is marked **Review**, decide whether it is intended before encoding it as a test assertion.

Related documents:

- [`CONTEXT.md`](../CONTEXT.md) — domain language.
- [`RENDERING-PARITY-PLAN.md`](./RENDERING-PARITY-PLAN.md) and [`adr/0006-rendering-contract.md`](./adr/0006-rendering-contract.md) — shared editor/read-only presentation decisions.
- [`MARKDOWN-RENDERING-CHECKLIST.md`](./MARKDOWN-RENDERING-CHECKLIST.md) — existing rendering checks for list items 6–9.

---

## 1. Ordered list numbering

### 1.1 Source model

- **L-ORD-01** Ordered lists in Markdown stay valid CommonMark: each marker is digits followed by `.` or `)`, with the source numbering starting at `1` for each ordered list.
- **L-ORD-02** Numbering is stored **locally per ordered list level**. A nested ordered list writes its own `1.`, `2.`, `3.` markers in the source, not `4.1.`, `4.1.1.`.
- **L-ORD-03** Hierarchical labels (`4.`, `4.1.`, `4.1.1.`) are **display-only**. They are derived from the ordered list ancestry and item positions.
- **L-ORD-04** Every ordered list starts at `1`. Custom starting numbers are not preserved after an edit; an edited list beginning at `3.` is normalised to `1.`.
- **L-ORD-05** Ordered ancestors contribute one segment each to the display label. Non-ordered wrappers do not add a numeric segment, but an ordered ancestor above them still contributes its prefix.

### 1.2 Automatic normalisation

- **L-ORD-06** After **any document edit** — typing, Enter, Backspace/Delete, paste, cut, Tab/Shift-Tab, Alt-Arrow move, drag/drop and programmatic changes — every ordered list in the Note is normalised so its markers are sequential from `1` at each list level.
- **L-ORD-07** Normalisation ignores code spans and fenced code blocks. Lines that look like ordered markers inside code are unchanged.
- **L-ORD-08** Each separate ordered list restarts at `1`. Lists are separate when another Markdown block separates them (for example a paragraph or heading).
- **L-ORD-09** Normalisation is composed into the same transaction as the user edit, so:
  - the saved Markdown is already normalised;
  - one Undo reverses both the edit and the renumbering;
  - one Redo restores both;
  - cursor/selection positions remain on the same content after renumbering.
- **L-ORD-10** Typing or deleting an item renumbers the remaining siblings without requiring a separate command. Pressing Enter creates the next sequential item; deleting an item closes the gap.
- **L-ORD-11** If an imported or previously unnormalised Note is opened, both surfaces display normalised labels; the stored Markdown is rewritten on the next edit.
- **L-ORD-12** Preserve the marker delimiter style (`.` vs `)`) when rewriting digits in the source. **Review:** the read-only marker renderer currently always displays `.` in its CSS counter content, so a `)` list matches source in the editor but shows `.` read-only. Decide whether to normalise `)` to `.` or render the stored delimiter read-only.

### 1.3 Display style and geometry

- **L-ORD-13** Ordered markers use the muted marker colour in both surfaces:
  - editor: `--editor-muted`;
  - read-only: `--md-muted`.
- **L-ORD-14** Ordered markers use the body/sans font with `font-variant-numeric: tabular-nums`; they do **not** use the monospace font family. Using the mono family made character spacing noticeably wider and was rejected.
- **L-ORD-15** The read-only marker box is right-anchored and auto-sized so longer labels (`1.1.1.`, `1.1.1.1.`) extend left without overlapping the item text.
- **L-ORD-16** The editor marker width matches the tabular figure widths of the read-only markers, and the marker's right edge sits before the text with the same gap as read-only.
- **L-ORD-17** Ordered-list content advances by a fixed `1.625rem`/`26px` per nesting level in both surfaces (at the 16px body size). Text position does not shift further right just because a marker label grows.
- **L-ORD-18** There is `0.25rem` extra spacing between the ordered marker/content box and the text in both surfaces, in addition to the normal source/trailing marker space. For measurable tests, the visual gap from the end of the marker glyph to the first text character is approximately `8px` at the 16px body size.
- **L-ORD-19** Marker labels and text never overlap at any nesting depth, including `1.1.1.` and `1.1.1.1.`.
- **L-ORD-20** In the editor, when the caret is inside a marker, the raw Markdown marker is revealed for editing. In that transient state the raw local source number is shown rather than the hierarchical label. Read-only always shows the derived hierarchical label.

### 1.4 Read-only renderer

- **L-ORD-21** Read-only ordered markers are generated with CSS counters so nested lists display hierarchical labels (`4.`, `4.1.`, `4.1.1.`) independent of source formatting.
- **L-ORD-22** Read-only ordered lists always start counting at `1` and reset their child counter per nested list.
- **L-ORD-23** Print uses the same read-only list treatment and shows the same labels.

---

## 2. Reordering list items with `Alt+ArrowUp/Down`

- **L-MOVE-01** When the caret is on a list item line, `Alt+ArrowUp` / `Alt+ArrowDown` moves the **whole list item subtree** — the item line and all nested descendants — as one block.
- **L-MOVE-02** Moves happen only among direct siblings at the same nesting level.
  - A parent item can move above/below its sibling parents.
  - A child item can move above/below its sibling children.
  - A child cannot move out of its parent level by crossing the first/last sibling boundary.
- **L-MOVE-03** Boundary moves are no-ops and consume the shortcut:
  - first sibling + `Alt+ArrowUp` → unchanged;
  - last sibling + `Alt+ArrowDown` → unchanged;
  - first top-level item + `Alt+ArrowUp`, last top-level item + `Alt+ArrowDown` → unchanged.
- **L-MOVE-04** Moving a child carries its own descendants. For example, moving `4.1` carries `4.1.1` with it.
- **L-MOVE-05** Moving a parent carries all of its descendants. For example, moving `4` below `5` keeps `4.1`, `4.1.1`, etc. attached to it.
- **L-MOVE-06** After a move, ordered markers are renumbered automatically. The moved item takes its new position's number; displaced siblings renumber accordingly.
- **L-MOVE-07** The caret/selection follows the moved item, preserving its relative position in the moved line/subtree.
- **L-MOVE-08** Moves preserve blank-line gaps between loose list items; swapping two siblings does not collapse or duplicate the gap between them.
- **L-MOVE-09** The movement applies to ordered, bullet and task list items alike.
- **L-MOVE-10** When the caret is not on a list item line, `Alt+ArrowUp/Down` keeps the normal CodeMirror line-move behaviour.
- **L-MOVE-11** When there are multiple selections or a selection extends outside the current list item, the command falls back to normal line movement rather than partially corrupting list structure.

Example:

Before:

```markdown
1. one
2. two
3. three
4. four
   1. child a
   2. child b
      1. grandchild
5. five
```

Move `4` down with `Alt+ArrowDown`:

```markdown
1. one
2. two
3. three
4. five
5. four
   1. child a
   2. child b
      1. grandchild
```

Move `4.2` (source `2. child b`) up with `Alt+ArrowUp` inside `4`:

```markdown
1. one
2. two
3. three
4. four
   1. child b
      1. grandchild
   2. child a
5. five
```

---

## 3. List indentation with `Tab` / `Shift+Tab`

- **L-TAB-01** On a list item line, pressing `Tab` once moves that item down one nesting level, under its previous sibling at the same level.
- **L-TAB-02** The required indentation is the previous sibling's content column:
  - ordered marker `1. ` → `3` spaces;
  - ordered marker `10. ` → `4` spaces;
  - bullet marker `- ` → `2` spaces;
  - a bullet task marker uses the bullet content column (`2` spaces).
    A single Tab inserts the required indentation width; it does not require repeated Tabs.
- **L-TAB-03** `Tab` on a list item also triggers ordered-list normalisation after re-parsing, so a newly nested ordered list starts its local count at `1`.
- **L-TAB-04** Pressing `Tab` on a list item with no previous sibling (for example the first item at a level) is a no-op and consumes the key.
- **L-TAB-05** `Shift+Tab` on a nested list item dedents it one level: its indentation becomes the same as its parent item's line indentation, making it a sibling of the former parent.
- **L-TAB-06** `Shift+Tab` on a top-level item with no parent list item falls back to the normal editor dedent behaviour.
- **L-TAB-07** On non-list lines, and for multi-line/multiple selections, `Tab`/`Shift+Tab` fall back to the editor's normal indent behaviour (`indentUnit` = 2 spaces by default).
- **L-TAB-08** A list item can still be moved between levels with `Tab`/`Shift+Tab` independently of `Alt+Arrow` subtree reordering.

Example:

Before:

```markdown
1. one
2. two
3. three
```

Caret on `2. two`, press `Tab` once:

```markdown
1. one
   1. two
2. three
```

Press `Shift+Tab` once on `1. two`:

```markdown
1. one
2. two
3. three
```

---

## 4. Wrapped lines, hanging indents and long text

### 4.1 Hanging indents

- **L-WRAP-01** In both editor and read-only, a list item that wraps continues on the next line aligned with the **first line's content text after the marker/checkbox**, not with the line's left edge.
- **L-WRAP-02** Ordered lists: continuation lines align with text after the marker; the `26px` per-level text step and marker right-anchoring from §1.3 apply to wrapped lines as well.
- **L-WRAP-03** Bullet lists: continuation lines align with the text after the bullet dot.
- **L-WRAP-04** Task lists: continuation lines align with the first line's task text after the checkbox and its gap. In read-only task items, the checkbox occupies a fixed `2rem` first column and the task content the remaining column.
- **L-WRAP-05** Only the first line carries the marker/checkbox. Wrapped continuation lines never show a marker/checkbox.
- **L-WRAP-06** Nested lists keep the same per-level step in both surfaces (`26px` for ordered and bullet levels; task text aligns after the checkbox gutter).

### 4.2 Long unbroken text (URLs, fake URLs)

- **L-WRAP-07** A task with a long unbroken token after the checkbox keeps the checkbox and the start of the token on the **same first line**; the checkbox does not sit alone on its own line.
- **L-WRAP-08** The long token wraps across subsequent lines, with continuation lines aligned under the task text after the checkbox.
- **L-WRAP-09** This applies to both editor and read-only render, at top level and nested levels.
- **L-WRAP-10** Ordinary task text still wraps preferably at spaces without splitting ordinary words mid-word.
- **L-WRAP-11** Editor long-token handling applies `word-break: break-all` to unbroken tokens of `32+` characters in list lines; read-only uses `overflow-wrap: anywhere` with the task grid column (`minmax(0, 1fr)`). **Review:** keep the 32-character threshold as an implementation detail or test by viewport/wrapping outcome instead of the threshold.
- **L-WRAP-12** In read-only, task list items must not create a break opportunity between the checkbox and the first word: the checkbox renderer emits no trailing space, and spacing is supplied by CSS margins.
- **L-WRAP-13** A long unbroken token in a bullet or ordered list item should not leave the marker alone on a line either. The editor marks list-line long tokens with the same break behaviour.

### 4.3 Reproducible fixture

```markdown
- [x] dkemkmkkkdddekdmkemdkemdonriucrebvrbvueiuvruibviuebuivenvbneivbirebvibvibriunejndvcjdncjnuincbvubrnejncjndunuincinijncjernjncione @due(2026-12-15) @completed(2026-12-15)
- [ ] normal task sentence with ordinary words that wrap at spaces rather than splitting words
  - [ ] nested task
```

Expected on a normal desktop width (e.g. 900px viewport):

- checkbox sits left of the first line of the long token;
- wrapped token lines align with the token's first character, not the checkbox's left edge;
- `Due Dec 15` and `Completed Dec 15` pills stay compact and inline;
- the normal task sentence wraps at spaces;
- nested task text is indented one level and behaves the same way.

---

## 5. Task date chips (`@due`, `@completed`)

- **L-CHIP-01** In the editor, Task Date tokens render as muted inline pills when the caret is outside the token; placing the caret in/at the token reveals the raw `@due(...)` / `@completed(...)` Markdown for editing.
- **L-CHIP-02** Read-only and print render the same chips as inline content (`Due 15 Dec`, `Completed 15 Dec` style labels).
- **L-CHIP-03** Chip text stays inside its pill. Pills are never clipped to one column or stretched to fill an entire line.
- **L-CHIP-04** In task lists, chips remain inline with the task text after the checkbox. If they do not fit at the end of a line they move as inline items to the next line, rather than being treated as separate grid columns.
- **L-CHIP-05** Long unbroken task text must not alter chip bounds or cause the due/completed chips to overlap each other or the task text.
- **L-CHIP-06** Hanging indents applied to list lines must not shift text inside inline-block chips: editor chips explicitly reset inherited `text-indent`.

---

## 6. Surfaces, parity and print

- **L-PARI-01** Editor and Read-only Render share the same list indentation steps, ordered label text positions, marker colours and hanging indents for equivalent content.
- **L-PARI-02** Print uses the read-only renderer and therefore shows the same hierarchical ordered labels, hanging indents, wrapped task/checkbox layout and date chips.
- **L-PARI-03** Editing affordances that are allowed to differ:
  - raw Markdown revealed while the caret is inside a marker/token;
  - caret/selection/focus styling;
  - command interactions (`Tab`, `Alt+Arrow`, `Mod+Enter`) are editor-only.
- **L-PARI-04** Empty/placeholder lines and other Markdown blocks around lists retain their existing editor/read-only parity rules from the Rendering Contract.

---

## 7. Known quirks and decisions to review

These are current behaviours or ambiguities that came up during the session. Review before locking them into tests.

1. **Blank line does not necessarily split an ordered list (CommonMark).**  
   In Markdown, a blank line followed by another ordered item of the same list type is still the same loose list. For example, `1. one`, `2. two`, blank line, `7. seven` normalises to `3. seven`, not `1. seven`. A paragraph/heading or a different list type is needed to start a fresh list. Decide whether this is accepted or whether the normaliser should treat blank-line-separated groups as fresh lists.

2. **Non-1 starting numbers.**  
   Requirement is always start at `1`. Untouched imported Markdown may still store `3.`, while display counters start at `1`; the first edit normalises it. The existing render-only `separateOrderedListStarts` workaround in `markdownHtml.ts` may now be redundant; review/remove when convenient.

3. **`)` marker delimiter.**  
   Source dots/parentheses are preserved by normalisation, and editor raw marker/labels preserve the delimiter, but the read-only CSS counter always outputs `.`. Decide whether to render the stored delimiter read-only or normalise `)` to `.` everywhere.

4. **First-child `Tab` is a no-op.**  
   A list item with no previous sibling cannot be nested “under” anything at that moment, so Tab does nothing. Confirm this is preferred over using the default 2-space indent or doing something else.

5. **Ordered lists inside bullet/task wrappers.**  
   Ordered ancestors contribute display prefixes even if a bullet/task level sits between them. Confirm this is the desired numbering model and capture in tests.

6. **Editor bullet vs read-only absolute offset.**  
   Ordered and task text align exactly; editor bullet text is currently ~3px to the right of read-only bullet text at the same nesting level because of bullet marker gutter math. The 26px per-level step matches. Decide whether to align the absolute bullet offset too.

7. **Long-token threshold.**  
   Editor break-all is triggered at 32+ unbroken characters on list lines; read-only wraps based on available width. For very narrow viewports a 20–31 character unbroken token could wrap differently between surfaces. Test wrapping outcomes rather than the threshold if this is acceptable.

8. **Undo/redo and normalisation.**  
   Normalisation is skipped for literal Undo/Redo transactions so undo restores the prior document state. Since normal edits are already normalised, the common case undoes in one step; confirm tests around editing a previously unnormalised imported Note.

9. **Multiple selections and multi-line selections.**  
   `Alt+Arrow` and list-aware `Tab` currently fall back to CodeMirror defaults for multi-selection or selections spanning items. Confirm this edge is acceptable or specify desired bulk-list behaviour.

---

## 8. Implementation map for future test work

Primary implementation points:

- `src/lib/editor/extensions/wysiwygMarkdown/orderedLists.ts` — ordered normalisation, hierarchical labels, transaction filter.
- `src/lib/editor/extensions/wysiwygMarkdown/keyMap.ts` — `Alt+Arrow` subtree moves, list-aware `Tab`/`Shift+Tab`, other editor commands.
- `src/lib/editor/extensions/wysiwygMarkdown/decorations.ts` — list line hanging-indent variables, ordered marker widget, long-token break marks, task/date decorations.
- `src/lib/editor/extensions/wysiwygMarkdown/widgets/OrderedListWidget.ts` and `TaskMarkerWidget.ts` — editor marker widgets.
- `src/lib/editor/extensions/wysiwygMarkdown/theme.ts` — editor list-line hanging-indent/indent styles.
- `src/routes/layout.css` — editor marker colours, ordered marker typography/widths, task date chip text-indent reset.
- `src/lib/markdown/appearance.css` — read-only ordered counters, list spacing, task grid, chips, print-shared styles.
- `src/lib/components/MarkdownPreview.svelte` — read-only task-content wrapping for grid layout.
- `src/lib/utils/markdownHtml.ts` — read-only checkbox rendering without a breakable trailing space.

Existing tests to build on:

- `e2e/ordered-lists.spec.ts` — normalisation, labels, Alt-Arrow subtree moves, Tab/Shift-Tab nesting, 26px editor indent steps, read-only counters.
- `e2e/task-list-wrapping.spec.ts` — long unbroken task wrapping and chip bounds in editor/read-only.
- `e2e/journal.spec.ts` — hanging indent for wrapped nested list text.
- `e2e/markdown.spec.ts` — existing rendering parity/task-date chip checks.
- `src/lib/editor/extensions/wysiwygMarkdown/orderedLists.spec.ts` — normalisation and hierarchical label unit tests.
