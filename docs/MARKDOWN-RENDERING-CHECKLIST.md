# Markdown rendering checklist

**Goal:** walk through every Markdown feature the app claims to support, agree it renders correctly, and record where it needs improvement. One feature at a time.

**Resumed 2026-12-09:** the editor/Read-only Render vertical slice (steps 1–4) is complete; see [`RENDERING-PARITY-PLAN.md`](./RENDERING-PARITY-PLAN.md) and ADR-0006. The structural parity test (step 5) is parked as a follow-up.

**Current status:** all checklist items are agreed — items 1–11 and 13–33, plus selection checks 34–43; item 12 is out of scope. The structural parity test remains parked as a follow-up.

**Surfaces under test:**

| Surface        | Engine                             | Where to test                         |
| -------------- | ---------------------------------- | ------------------------------------- |
| Editor         | CodeMirror + custom decorations    | Any Page Note (e.g. **Kitchen Sink**) |
| Read-only view | `marked` + DOMPurify               | A past Journal day, or the print view |
| Print          | `marked` + DOMPurify, print styles | Print action / `Cmd`+`P` from a Note  |

**Status key:** `[ ]` untested · `[x]` agreed working · `[!]` needs improvement · `[-]` not supported / out of scope

**Method:** live walkthrough. Each item has a copy-paste sample in [Sample snippets](#sample-snippets). Paste one snippet into a Page Note or a Journal day, check all three surfaces, then record the verdict and any follow-up below. Keep the sample with the item so the check stays reproducible.

**Manual validation gate:** before checking in a rendering change, post a short **Validate in the app** block in chat with numbered steps for the Editor, Read-only Render and Print, and say what each surface should show. Wait for the reviewer to confirm. Only then mark the row `[x]`, add the progress entry and commit. If a surface fails, leave the row `[!]` and iterate before trying again.

**To resume:** the feature checklist is complete. The structural parity test (step 5 in [`RENDERING-PARITY-PLAN.md`](./RENDERING-PARITY-PLAN.md)) remains parked as a follow-up. The Future grilling topics are queued design questions — do not implement them until they have been discussed.

## Checklist

### Block elements

| #   | Feature                           | Editor | Preview | Print | Notes / decision                                                                                                                                                                                               |
| --- | --------------------------------- | :----: | :-----: | :---: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Headings H1–H6                    |  [x]   |   [x]   |  [x]  | Agreed 2026-12-08. Sizes, weights, tracking, line boxes and proportional top spacing match; print shares the read-only renderer. Setext (`---`/`===` underline) headings are not supported; only ATX headings. |
| 2   | Paragraphs and spacing            |  [x]   |   [x]   |  [x]  | Agreed 2026-12-09. Soft breaks render as `<br>`; 1/3 blank lines and paragraph text match.                                                                                                                     |
| 3   | Hard line break                   |  [x]   |   [x]   |  [x]  | Agreed 2026-12-09. Two-space and backslash forms keep the break and hide their markers.                                                                                                                        |
| 4   | Horizontal rule (`---`)           |  [x]   |   [x]   |  [x]  | Agreed 2026-12-09. Collapsed editor line, muted 1px border, no extra padding.                                                                                                                                  |
| 5   | Blockquote                        |  [x]   |   [x]   |  [x]  | Agreed 2026-12-09. Block content stacks, quoted blank lines are preserved, and wrapper padding is removed.                                                                                                     |
| 6   | Bullet list (nested)              |  [x]   |   [x]   |  [x]  | Agreed 2026-12-09. 0.375rem dot nudged up 2px; nested steps match 26px per level.                                                                                                                              |
| 7   | Ordered list (nested, start)      |  [x]   |   [x]   |  [x]  | Agreed 2026-12-09. Nesting matches 26px; non-1 starts preserved via a stripped render-only separator.                                                                                                          |
| 8   | Task list (open / done)           |  [x]   |   [x]   |  [x]  | Agreed 2026-12-09. Checkbox size/toggle and unstyled completed text. Read-only outer task padding removed; nested step 26px.                                                                                   |
| 9   | Task dates (`@due`, `@completed`) |  [x]   |   [x]   |  [x]  | Agreed 2026-12-09. Muted date chips in both surfaces; click reveals raw token in the editor. Custom picker trailing `@` fixed.                                                                                 |
| 10  | Fenced code block                 |  [x]   |   [x]   |  [x]  | Agreed 2026-12-09. Theme-aware shell, four-corner radius, visible selection, tinted print.                                                                                                                     |
| 11  | Code syntax highlighting          |  [x]   |   [x]   |  [x]  | Agreed 2026-12-08. One palette everywhere; print uses dark-on-light tokens.                                                                                                                                    |
| 12  | Indented code block               |  [-]   |   [-]   |  [-]  | Out of scope 2026-12-09. Fenced code blocks are the supported form; the four-space form is not required.                                                                                                       |
| 13  | Table (GFM)                       |  [x]   |   [x]   |  [x]  | Agreed 2026-12-09. Shared 14px/600 treatment; alignment verified. Extra top/bottom line-box gap removed.                                                                                                       |
| 14  | Mermaid diagram                   |  [x]   |   [x]   |  [x]  | Agreed 2026-12-19. Plain figure block (band removed); editor-only size/alignment pill stored as `{w=… a=…}` fence attributes; hand-drawn look with a fixed seed; parse errors share one chip.                  |
| 15  | Image (`![]()`)                   |  [x]   |   [x]   |  [x]  | Agreed 2026-12-11. Attachment path resolves to a blob URL; alt text preserved; natural 480×240 image with 8px radius and 28px gaps matches all surfaces.                                                       |
| 16  | Image sizing presets              |  [x]   |   [x]   |  [x]  | Agreed 2026-12-11. Pure Markdown `?w=`/`?a=` presets; one editor-only hover pill (Actual/10/25/50/100 + alignment); legacy `<img width height data-align>` renders unchanged.                                  |
| 17  | File / document attachment        |  [x]   |   [x]   |  [x]  | Agreed 2026-12-11. Editor now shares the filename/type/size card used by preview and print; clicking opens the Blob in a new tab. The authored link label is not shown.                                        |
| 18  | Raw HTML block                    |  [x]   |   [x]   |  [x]  | Agreed 2026-12-11. All HTML blocks render sanitised in the editor; scripts/handlers are stripped and legacy `<img>` sizing stays supported. Collapsed details measure 28px everywhere.                         |

### Inline elements

| #   | Feature                 | Editor | Preview | Print | Notes / decision                                                                                                           |
| --- | ----------------------- | :----: | :-----: | :---: | -------------------------------------------------------------------------------------------------------------------------- |
| 19  | Bold                    |  [x]   |   [x]   |  [x]  | Agreed 2026-12-11. Already covered by the Kitchen Sink and selection checks 34–39; 700 weight matches all surfaces.        |
| 20  | Italic                  |  [x]   |   [x]   |  [x]  | Agreed 2026-12-11. Already covered by the Kitchen Sink and selection checks; italic matches all surfaces.                  |
| 21  | Bold + italic           |  [x]   |   [x]   |  [x]  | Agreed 2026-12-11. Nested emphasis already covered by the Kitchen Sink and selection checks 34/39.                         |
| 22  | Strikethrough           |  [x]   |   [x]   |  [x]  | Agreed 2026-12-11. Already covered by the Kitchen Sink; editor strike and read-only `<del>` match.                         |
| 23  | Highlight (`==text==`)  |  [x]   |   [x]   |  [x]  | Agreed 2026-12-11. Shared `.md-mark` styling; nested emphasis works, `==` inside inline code stays literal.                |
| 24  | Inline code             |  [x]   |   [x]   |  [x]  | Agreed 2026-12-09. Shared tokens; chip box and colours match.                                                              |
| 25  | External link           |  [x]   |   [x]   |  [x]  | Agreed 2026-12-09. Serif, theme-aware blue, 2px offset.                                                                    |
| 26  | Internal link           |  [x]   |   [x]   |  [x]  | Agreed 2026-12-09. Same LinkWidget/anchor treatment.                                                                       |
| 27  | Journal link            |  [x]   |   [x]   |  [x]  | Agreed 2026-12-09. Same LinkWidget/anchor treatment.                                                                       |
| 28  | Autolink / bare URL     |  [x]   |   [x]   |  [x]  | Agreed 2026-12-11. Bare URLs, angle autolinks, bare emails and `www.` match all surfaces; editor adds `mailto:`/`http://`. |
| 29  | Reference-style link    |  [x]   |   [x]   |  [x]  | Agreed 2026-12-11. Full/collapsed/shortcut references resolve in the editor; definitions collapse and reveal on click.     |
| 30  | Escaped characters      |  [x]   |   [x]   |  [x]  | Agreed 2026-12-11. Editor hides the escape backslash; read-only/print already render the punctuation literally.            |
| 31  | Superscript / subscript |  [x]   |   [x]   |  [x]  | Agreed 2026-12-11. Single `~` is subscript, `^` superscript; `~~` stays strikethrough and code spans stay literal.         |

### App syntax mixed with Markdown

| #   | Feature                 | Editor | Preview | Print | Notes / decision                                                                             |
| --- | ----------------------- | :----: | :-----: | :---: | -------------------------------------------------------------------------------------------- |
| 32  | Tag (`#tag`)            |  [x]   |   [x]   |  [x]  | Agreed 2026-12-11. `#tag` stays paragraph text on all surfaces; tag extraction is unchanged. |
| 33  | Heading vs tag boundary |  [x]   |   [x]   |  [x]  | Agreed 2026-12-11. `# ` and `## ` are headings; `#tag` and `##tag` remain text.              |

## Sample snippets

Copy one block at a time into a Page Note or a Journal day. Items 15–17 need a stored attachment: drag the file into the note and use the generated `attachments/<id>/<filename>` path, or copy the matching line from the seeded **Kitchen Sink** note. The placeholders below show the shape.

### Block elements

**1. Headings H1–H6**

```text
# Heading 1
## Heading 2
### Heading 3
#### Heading 4
##### Heading 5
###### Heading 6
```

**2. Paragraphs and spacing**

```text
First paragraph line one
and a soft break on line two.

Second paragraph after one blank line.



Third paragraph after three blank lines.
```

**3. Hard line break**

```text
This line ends with a backslash\
so this line stays below.
```

Then replace the backslash with exactly two trailing spaces to check the other hard-break form.

**4. Horizontal rule**

```text
Text above.

---

Text below.
```

**5. Blockquote**

```text
> A blockquote with **formatting**, `code` and a first line.
>
> A second quoted paragraph after a quoted blank line.
>
> — A sample attribution
```

**6. Bullet list (nested)**

```text
- A bullet
  - A nested bullet
    - A deeper bullet
- Another bullet
```

**7. Ordered list (nested, start)**

```text
1. First item
2. Second item
   1. Nested first
   2. Nested second

3. A separate list that starts at three
4. Next item
```

**8. Task list (open / done)**

```text
- [ ] An open task
- [x] A completed task
- [ ] A parent task
  - [ ] A nested task
```

**9. Task dates (`@due`, `@completed`)**

```text
- [ ] Submit the report @due(2026-12-18)
- [x] Book the room @completed(2026-12-11)
- [ ] An invalid date stays literal @due(not-a-date)
```

**10. Fenced code block**

````text
```ts
export function greet(name: string) {
	return `Hello, ${name}!`;
}
```
````

**11. Code syntax highlighting**

Use the item 10 block, then change the fence to another language, for example `css` or `python`.

**13. Table (GFM)**

```text
| Left | Centre | Right |
| :--- | :----: | ----: |
| One  |  Two   | Three |
| Four |  Five  |   Six |
```

**14. Mermaid diagram**

````text
```mermaid
flowchart LR
  A[Write Markdown] --> B[Live render]
  B --> C{Looks right?}
  C -- Yes --> D[Keep writing]
  C -- No --> A
```
````

**15. Image (`![]()`)**

```text
![Alt text for the image](attachments/REPLACE-ID/sample-image.png)
```

**16. Image sizing presets**

```text
![Actual size](attachments/REPLACE-ID/sample-image.png)

![10% width](attachments/REPLACE-ID/sample-image.png?w=10)

![25% width](attachments/REPLACE-ID/sample-image.png?w=25)

![50% width, centred](attachments/REPLACE-ID/sample-image.png?w=50&a=center)

![100% width, right](attachments/REPLACE-ID/sample-image.png?w=100&a=right)
```

Hover any image in the editor for the combined size/alignment pill. Legacy `<img width height data-align>` tags still render.

**17. File / document attachment**

```text
[Download the sample file](attachments/REPLACE-ID/sample-file.txt)
```

Expect one card showing the stored filename, MIME type and size. The authored link label is not shown; clicking the card opens the Blob in a new tab.

**18. Raw HTML block**

```text
<details>
	<summary>Raw HTML block</summary>
	<p>This is <strong>HTML</strong>, not Markdown.</p>
	<script>
		alert('this must never run');
	</script>
</details>
```

Expect a collapsed `▶ Raw HTML block` row on every surface, with the script stripped and never run. Add `open` to `<details>` to check expanded content in print.

### Inline elements

**19. Bold**

```text
**Bold text**
```

**20. Italic**

```text
_Italic text_ and _also italic_
```

**21. Bold + italic**

```text
_**Bold and italic**_ and **_nested emphasis_**
```

**22. Strikethrough**

```text
~~Struck through~~
```

**23. Highlight (`==text==`)**

```text
==Highlighted text==
```

Expect a yellow highlight on all surfaces. Nested emphasis works, and `==` inside inline code stays literal.

**24. Inline code**

```text
`const answer = 42;`
```

**25. External link**

```text
[CommonMark](https://commonmark.org/)
```

**26. Internal link**

```text
[Welcome to My Notes](/notes/welcome-to-my-notes)
```

**27. Journal link**

```text
[Open the Journal](/journal)
```

**28. Autolink / bare URL**

```text
Bare URL: https://commonmark.org/
Autolink: <https://commonmark.org/>
Email: <mail@example.com>
Bare email: mail@example.com
WWW: www.example.com
```

Expect all five to render as links on every surface. Hovering shows `mailto:` for emails and `http://www.example.com` for the `www` link.

**29. Reference-style link**

```text
[CommonMark][cm] and [the docs][cm].

[cm]: https://commonmark.org/
```

Expect both links to resolve; definitions are hidden in read-only/print and collapse in the editor. Click the collapsed line to reveal it.

**30. Escaped characters**

```text
\*not italic\* and \_not italic\_ and \`not code\`
```

Expect the backslash hidden and the punctuation shown literally on every surface; clicking an escape reveals its backslash.

**31. Superscript / subscript**

```text
H~2~O and x^2^
```

Expect `H₂O` and `x²` on every surface. A single `~` is subscript, `~~` stays strikethrough, and `~` inside inline code stays literal.

### App syntax mixed with Markdown

**32. Tag (`#tag`)**

```text
#tag and #another-tag
```

Expect plain body text on every surface; neither tag becomes a heading.

**33. Heading vs tag boundary**

```text
# A heading

#tag
```

Expect one H1 and one paragraph of tag text. `## ` vs `##tag` follows the same boundary.

### Editor interaction and selection

These are editor-only; the Read-only Render has no caret. Record the expected character
offset, what actually happens, and whether reveal-on-click changes it. For each drag test,
also copy the selection and confirm the copied text matches the highlighted range.

**Status:** complete 2026-12-09 — checks 34–43 agreed.

**Selection fixture:** one paragraph with `**bold**`, `_italic_`, `**bold italic**`,
`` `inline code` `` and a [link](https://commonmark.org/), followed by a table, blockquote,
fenced code block, image, Mermaid diagram and horizontal rule, with text before and after each.

| #   | Check                                      | Status | Notes / reproduction                                                                                                                      |
| --- | ------------------------------------------ | :----: | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 34  | Click bold / italic / bold-italic          |  [x]   | Fixed 2026-12-09. Zero-width replace markers; caret lands at 321 inside Bold (319–323).                                                   |
| 35  | Click inline code and links                |  [x]   | Agreed 2026-12-09. Inline code caret fixed; plain click edits; Cmd/Ctrl-click navigates (internal stays in-tab); hand only with modifier. |
| 36  | Double-click word, triple-click line       |  [x]   | Double-click selected “Bold” 319–323; triple-click selected the paragraph line 317–438.                                                   |
| 37  | Click at line start / end around markers   |  [x]   | Agreed 2026-12-09: task line edge reveals raw `- [ ]`; checkbox toggles; text click normal.                                               |
| 38  | Click into a rendered block                |  [x]   | Table/quote/code/image/Mermaid pass. The rule now has a hit area and mousedown handler and enters correctly.                              |
| 39  | Drag across inline elements                |  [x]   | Selection 319→436 from Bold to link end; no jump.                                                                                         |
| 40  | Drag across rendered blocks                |  [x]   | Agreed 2026-12-09. The visual jump is gone; dragging follows the painted range.                                                           |
| 41  | Shift+Arrow across inline/block boundaries |  [x]   | Inline grew one character per press; block boundary grew one newline per press, no snap.                                                  |
| 42  | Click from a read-only day into its editor |  [x]   | Clicking “target” in a read-only day opened the editor with the caret at 8, inside the word.                                              |
| 43  | Selection highlight matches the range      |  [x]   | Agreed 2026-12-09. Highlights and caret stay within the selected range in WebKit and Chromium.                                            |

## Progress log

Newest first. One entry per agreed item or batch of items.

**2026-12-19 — Mermaid presentation presets agreed**

- Mermaid diagrams now use the same presentation model as images: preset widths (Actual/10/25/50/100) and left/centre/right alignment, stored on the fence info string as ` ```mermaid {w=25 a=right} `. Defaults (Actual + centre) are omitted, and only `w`/`a` are rewritten; unknown attribute tokens are preserved.
- The old figure band was removed on every surface in favour of a plain full-column block with a `0.5rem` vertical margin. The editor keeps a `0.25rem` inline inset so its content edge matches the padded lines around it and the read-only render.
- The editor adds the same hover pill as images inside an inner `.mermaid-diagram` box, with the SVG render target kept separate so theme re-renders leave the pill intact. Clicks only rewrite the fence info. The authoring preview panel, rich copy, read-only render and print never show controls.
- `parseMermaidInfo` / `mermaidInfoWithPresentation` own the fence syntax; `setMermaidPresentation` is the pure note rewrite. `renderMarkdownHtml` carries the info string as `data-mermaid-info` so the Read-only Render applies the same presentation.
- Verified with unit tests plus Mermaid e2e coverage for the pill, 25%/right geometry in the editor and read-only render, no controls outside the editor, and the editor/read-only plain block parity.

**2026-12-11 — Tags and heading boundary agreed; checklist complete**

- `#tag`, `#another-tag` and `##tag` stay paragraph text in the editor, read-only and print. `# ` and `## ` still render ATX headings.
- Editor, read-only and print agree on `16px / 400` tag lines, `30px` H1 and `24px` H2. Added an e2e regression for both boundary cases.
- All feature checklist items are now agreed. The structural parity test remains parked as a follow-up.

**2026-12-11 — Superscript and subscript agreed**

- The editor already parsed `H~2~O` and `x^2^`. Read-only and print rendered single `~2~` as strikethrough and left `^2^` literal.
- Added marked subscript/superscript extensions. A single `~` is now subscript, `~~` remains strikethrough, and code spans stay literal.
- Editor and read-only/print share the native `<sub>`/`<sup>` treatment; e2e compares font size, line height and alignment across surfaces.

**2026-12-11 — Escaped characters agreed**

- Read-only and print already removed the escape backslash and rendered the punctuation literally. The editor kept the backslash visible.
- The editor now hides only the backslash and leaves the escaped character; the caret inside an escape reveals it again.
- Added an e2e regression for escaped emphasis, code, heading, brackets and a literal backslash across editor, read-only and print.

**2026-12-11 — Reference-style links agreed**

- Read-only and print already resolved `[text][id]` and hid definitions. The editor left the first reference raw, rendered later ones with an empty `href`, and kept the definition line visible.
- The editor now resolves full, collapsed and shortcut references against the first matching definition, case-insensitively. Definitions collapse to zero height and reveal their raw source on click.
- Blank-line spacing around collapsed definitions matches the Read-only Render. Added an e2e regression for editor, read-only and print.

**2026-12-11 — Autolink and bare URLs agreed**

- The editor URL widget now normalises GFM autolinks: `www.` gets `http://` and bare/angle emails get `mailto:`. Explicit Markdown links are untouched.
- Read-only bare emails were not linked because the task-date start hint jumped to every `@`, splitting the email before marked saw it. Narrowed the hint to real `@due(` / `@completed(` prefixes, which keeps date chips working.
- Added unit coverage for autolink normalisation and an e2e parity test across editor, read-only and print, plus a task-date chip regression.

**2026-12-11 — Setext headings removed (ATX only)**

- A line of `-` or `=` under a paragraph is a setext H2/H1 in CommonMark, so the editor briefly restyled the previous line while starting a list or a `==highlight==`.
- Removed `SetextHeading` from the editor parser and disabled marked's `lheading` tokenizer, so editor, read-only and print all treat those lines as normal content. ATX `#` headings, horizontal rules and lists are unchanged.
- Added regressions for typing `-`, typing `=`, and existing setext-style source in editor, read-only and print.

**2026-12-11 — Inline highlight agreed**

- Added a marked inline extension for `==text==`; read-only and print now render `<mark class="md-mark">` instead of the raw delimiters.
- Moved the editor's yellow/sans highlight treatment into one `.md-mark` rule so all surfaces share the same background, font and 2px/4px padding.
- Nested emphasis works inside a highlight, and `==` inside inline code stays literal. Print keeps the tint through `print-color-adjust`.
- Added `e2e/markdown.spec.ts` coverage for editor, read-only and print.

**2026-12-11 — Emphasis and strikethrough closed**

- Bold, italic, bold + italic and strikethrough were already exercised by the Kitchen Sink samples and selection checks 34–39, so no new rendering gap was found.
- Marked items 19–22 as agreed without code changes. The existing editor decorations and read-only/print `<strong>`, `<em>` and `<del>` treatments already agree.

**2026-12-11 — Raw HTML blocks agreed**

- The editor only rendered raw HTML blocks that were exactly one `<img>` tag; every other HTML block stayed as source while the Read-only Render and print rendered it.
- All `HTMLBlock` nodes now go through the shared sanitised `BlockWidget`. Scripts and event handlers are stripped; legacy `<img width height data-align>` sizing still works because the widget already handled image attributes. New image sizing remains pure Markdown.
- Restored the read-only body line height inside `.cm-renderBlock`; the zero-height block line was otherwise passing `line-height: 0` into raw HTML. Collapsed `<details>`/`<summary>` now measure `28px` in editor, read-only and print.
- Verified the checklist sample in the editor, a read-only Journal day and print: the `<script>` never runs, the details row is collapsed and identical, and clicking the editor block reveals its source. Clicking a read-only day still opens the editor.
- Added an e2e regression for sanitised non-image HTML across editor, read-only and print; the existing `<img>` XSS regression still passes.

**2026-12-11 — Manual validation gate added**

- Every rendering item now ends with guided recreate/validate steps in chat before check-in. The steps name the sample, the surface and the expected result, including print.
- A row stays untested or `[!]` until the reviewer confirms the three surfaces. Only then does it become `[x]`, get a progress entry and get committed.

**2026-12-11 — File / document attachments agreed**

- The editor still rendered `[Download the sample file](attachments/…)` as a raw blue link, while the Read-only Render and print already used the shared file card.
- The editor now uses the same filename/type/size card as the other surfaces. Clicking the card opens its Blob URL in a new tab; the authored link label is not displayed because the card names the stored file.
- Removed the unused `mode: 'link'` render branch so one attachment treatment remains.
- Verified the seeded Kitchen Sink text file and a freshly uploaded text file in a Page Note and a read-only Journal day. Editor and preview cards both measure `172.77 × 57.25px`; print keeps the same card, `12px` radius and tinted background. The editor no longer produces an `a.md-link` for attachment paths.
- Added an e2e regression covering the editor card, read-only parity and print treatment; updated the broken-attachment repair assertion to expect the card.

**2026-12-11 — Image sizing presets agreed**

- Replaced the corner resize handles and the HTML `<img width height data-align>` write path with one editor-only hover pill: Actual, 10%, 25%, 50%, 100%, a divider, then left/centre/right.
- Presentation is stored in the attachment URL as `?w=…&a=…`, so the image stays pure Markdown. Actual size + left adds no query; path replacement preserves the query.
- Percentages are relative to the text column; Actual is the natural size capped at 100%. Read-only Journal days and print render the result with no controls. Legacy `<img>` tags still render exactly as before, without a pill.
- Verified the `50%`/`25%`/`100%` presets at `396px`/`198px`/`792px`, alignment in editor and read-only, no controls in read-only or print, and the legacy sizing path. Added parser/unit tests and an e2e regression for the pill and persisted query.

**2026-12-11 — Image rendering agreed**

- Used the seeded Kitchen Sink SVG in a Journal day, with the alt text changed to “Kitchen Sink alt text”, and checked the editor, read-only render and print.
- All three resolve the attachment to a blob URL, keep the alt text, render the natural `480 × 240px` image with an `8px` radius, and leave `28px` above and below.
- The editor and read-only wrappers measure the same size; print follows the read-only render. No code change was needed, and the existing attachment tests already cover upload and broken-file replacement.

**2026-12-11 — Mermaid diagrams agreed**

- Walked the seeded Kitchen Sink graph and a short journal fixture through the editor, read-only render and print. The editor, read-only render and print now all draw the same SVG and the same figure band; the short fixture measures `792 × 82px` on every surface.
- Found the editor was dropping the read-only treatment: the preview drew a 1px top/bottom rule with `8px` vertical padding, while the editor had neither, leaving it `18px` shorter. Moved the band into the Rendering Contract as `.md-mermaid`; the shared helper owns the class and each surface adds only its own marker.
- Parse errors were also split: the editor showed a small red chip while the read-only render showed a code shell. Both now use the shared `.md-mermaid-error` chip and `--md-error-*` tokens; print resets those tokens to the light palette.
- The band uses `--md-border`, so the light, dark and print colours match. Measured `1px` rules, `8px` padding and an `82px` band in both light and dark mode.
- Added `break-inside: avoid` so a diagram is not split across printed pages, and added an e2e regression asserting identical editor/read-only figure metrics. Also checked three diagrams in one note and the parse-error state.
- Follow-up: restored the hand-drawn Mermaid look from v1 with `look: 'handDrawn'`. Mermaid 12.4.1 still supports it; a fixed `handDrawnSeed` keeps the editor, read-only render and print identical instead of re-rolling the sketch on every render. Kept v2's `neutral` theme and `strict` security. The short fixture is now `792 × 91.25px` (the classic look was `82px`), and the editor/read-only metrics still match.

**2026-12-09 — Block widget spacing normalised**

- Tables, images and Mermaid diagrams were still sitting inside a normal 28px line box, adding a line of blank space above and below each widget.
- They now share the blockquote treatment: a zero-height line box and hidden widget buffers, so the rendered block's own height is the only vertical space.
- The zero-height line box removed the table's inherited line-height, squashing the rows. The shared table rule now sets `line-height: 1.75` explicitly, restoring the `41.5px` rows and the `8px/12px` cell padding.
- Removed the read-only table's compensating top margin, which existed only to mirror the editor's old extra gap.
- Clicking a table, image or Mermaid diagram still enters its raw Markdown source.

**2026-12-09 — Fenced code blocks reworked and agreed**

- Agreed across editor, read-only and print, including the tinted print shell.
- One-line blocks now keep all four rounded corners; previously the close edge class overrode the open edge class.
- Code blocks are theme-aware: a light grey shell with dark-on-light tokens in the light theme, and an elevated stone-800 shell with the pastel palette in dark mode. Print stays light with dark-on-light tokens.
- Text selection inside code blocks is visible again: the opaque code background was covering CodeMirror's selection layer. The layer now sits above content, and the selection colours are slightly stronger in both themes.
- Verified in Chromium and WebKit; one-line radius is 8px and selected code is clearly highlighted.
- Print now forces backgrounds with `print-color-adjust: exact`, so the stone-100 code shell, inline code and table heads stay tinted instead of printing white. Verified with a PDF generated without background graphics.

**2026-12-09 — Indented code blocks out of scope**

- Decided not to support four-space indented code blocks. Fenced code blocks remain the supported form.

**2026-12-09 — Task date chips agreed; custom picker fixed**

- Agreed across editor, read-only and print.
- `@due(…)` and `@completed(…)` now render as muted date chips in the editor and the Read-only Render, so print follows.
- Clicking a chip in the editor reveals the raw token; moving the caret away restores the chip. Invalid dates and tokens inside inline code stay literal.
- The Tasks view is unchanged and still shows its own Due/Completed badges.
- The custom Due Date picker no longer leaves a trailing `@`: the editor now diffs the final Markdown instead of remapping offsets after deleting the trigger.
- Added a regression assertion to the existing custom-date E2E test.

**2026-12-09 — Task list rendering agreed; nested task model queued**

- Item 8 agreed across editor, read-only and print.
- Queued a future grilling topic: nested tasks as independent Tasks versus sub-steps with an open/partial/done parent status.

**2026-12-09 — Task list indentation fixed**

- The Read-only Render was reserving the bullet gutter for task lists even though the marker is a checkbox.
- The outer task list now has no marker padding; nested task lists keep the 26px step. Measured top-level and nested checkbox positions match the editor, and print follows the read-only render.
- Checkbox size/shape, open/done toggling and unstyled completed text were agreed.

**2026-12-09 — Selection checks complete**

- Task-marker edge agreed after the line-edge fix.
- All editor interaction and selection checks 34–43 are complete.

**2026-12-09 — Task-marker edge fixed**

- The bullet decoration now also skips the first content position after `- `, so clicking the edge of a task line reveals the raw `- [ ]` instead of leaving the hidden marker.
- Verified in Chromium and WebKit: line-edge click reveals the source, the rendered checkbox still toggles the task, and clicking the task text keeps the rendered view.

**2026-12-09 — Selection highlight and drag jump agreed**

- `drawSelection()` plus transparent in-layout bullet markers fixed WebKit’s highlight-to-end and zero-height caret.
- The drag-selection visual jump over rendered blocks is also gone.
- Checks 40 and 43 agreed. The only remaining selection check is 37 (task-marker edge).

**2026-12-09 — Selection highlight to document end fixed**

- WebKit was drawing the selection highlight to the end of the document while the selection state and copied text were correct.
- Cause: `coordsAtPos` returned null at a hidden bullet marker, so CodeMirror’s selection rectangles used a huge sentinel height.
- Fix: keep the bullet marker’s source text in layout but transparent, with the dot margin compensated, so the position resolves and the caret stays visible; add `drawSelection()` so highlights come from the editor state. Verified in WebKit with lists/table/code: marker heights match the selected lines, the caret is 22px, and copy is unchanged. Chromium selection and bullet marker metrics are unchanged.

**2026-12-09 — Selection checks 36–38, 41–42; print flake fixed**

- Double/triple-click, marker edges, block clicks, Shift+Arrow and the read-only handoff pass.
- Task marker edge: clicking a task line start lands after the hidden marker; the raw marker is reachable by keyboard.
- Rule: added a 1rem hit area and a mousedown handler so a normal click enters the `---` line.
- Print flake: the 3s fallback cleanup fired during the stubbed-print e2e. Raised the fallback to 10s in both print flows and extended the first print assertion timeout; `print-journal` passed 5/5 repeats.
- Block drag (40) remains open.

**2026-12-09 — Selection checks 34, 35, 39, 40**

- Fixed caret placement in bold/italic/bold-italic and inline code by replacing absolute `sr-only` hidden markers with zero-width replace decorations.
- Fixed link clicks: a plain click places the caret and reveals the raw link; Cmd/Ctrl-click navigates, with internal links staying in the current tab. The pointer cursor only appears while Cmd/Ctrl is held. Read-only links keep their existing navigation.
- Inline drag selection is correct.
- Open: dragging across block widgets holds at the edge and then snaps over the whole block source. This is inherent to the current rendered-widget approach and needs a design decision.

**2026-12-09 — Items 2–7 agreed; selection checks added**

- Agreed paragraphs/soft breaks, hard breaks, horizontal rules, blockquotes, bullet lists and ordered lists.
- Added editor interaction and selection checks 34–42 after reported caret-placement and drag-selection issues over rendered content.
- The structural parity test remains parked as a follow-up.

**2026-12-08 — Item 1: headings**

- Verdict: the editor's heading treatment is the reference. The preview/print render had much larger top and bottom margins and a slightly larger base font (`17px` vs the editor's `16px`).
- Fix: preview/print base font is now `16px` (`text-base`), so `leading-7` matches the editor's `1.75` line height.
- Fix: preview/print headings now use the editor's sizes and weights (H1 1.875rem/700, H2 1.5rem/700, H3 1.25rem/700, H4 1.125rem/600, H5 1rem/600, H6 0.875rem/600), zero bottom margin, and a proportional top margin of `0.75em`.
- Fix: added `heading5`/`heading6` styles to the editor highlight theme, which previously stopped at H4.
- Fix: the editor now gives heading lines the same proportional top spacing via a `cm-heading-N` line decoration and per-level `padding-top`; bottom spacing stays flush as before.
- Paused here pending a wider design decision: make the editor and preview share one rendering model rather than matching them item by item.
- Awaiting visual recheck in editor, preview and print.

**2026-12-08 — Checklist created**

- Created this doc; no items tested yet.

## Known gaps / follow-ups

- The structural parity test (step 5 in [`RENDERING-PARITY-PLAN.md`](./RENDERING-PARITY-PLAN.md)) is intentionally parked as of 2026-12-11. The per-feature e2e parity coverage in `e2e/markdown.spec.ts` is the current guard.
- Nested-task semantics remain queued in the Future grilling topics below.

## Future grilling topics

Queued design questions. Do not change behaviour until they are grilled.

### Nested tasks: real Tasks or sub-steps?

Today every nested `- [ ]` is read as an independent Task, so it has its own checkbox, Due Date and Completed Date and appears in the Tasks view. Grilling question: should a nested checkbox instead be a **sub-step of the parent Task**, with the parent open, partial or done?

Resolve before changing anything:

- Is `partial` derived from the checked sub-steps, or stored?
- What does the parent checkbox show when sub-steps are mixed?
- Does toggling the parent cascade to sub-steps, and vice versa?
- Can sub-steps carry `@due` / `@completed` dates?
- Does the Tasks view list only the parent, or every sub-step?
- How does Journal carry-over treat a parent with incomplete sub-steps?
- What does the Read-only Render show for the parent state?
