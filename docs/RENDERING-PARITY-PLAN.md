# Rendering parity plan

**Source:** design grilling session, 2026-12-08
**Status:** Vertical slice steps 1–4 complete. Step 5 (structural parity test) parked; feature checklist resumed 2026-12-09.
**Goal:** one Rendering Contract so the WYSIWYG editor and the Read-only Render present Markdown the same way, without collapsing them into one engine.

## Decisions

1. **Two engines stay.** CodeMirror remains the editor; `marked` + DOMPurify remains the Read-only Render used by past Journal days, print and export. ADR-0001 and ADR-0002 remain valid.
2. **A Rendering Contract owns appearance.** It covers shared design tokens plus shared renderers for the complex nodes that drift: code blocks and highlighting, tables, images and attachments, Mermaid, task markers. Simple marks (bold, italic, strikethrough, inline code) only consume tokens.
3. **Promote the better treatment.** When the surfaces disagree, decide the intended look once, record it here, and apply it to both. Neither surface is the blanket reference.
4. **Enforce with a structural parity test.** A Playwright test renders one fixed fixture in the editor and the Read-only Render and asserts the same computed font, size, weight, colour and spacing per element, plus one screenshot per surface.
5. **Roll out as a vertical slice.** Build the contract and harness first, then take three high-drift elements end to end before expanding: code blocks, inline code + links, tables.
6. **Drop `@tailwindcss/typography`.** `prose` is only used by `MarkdownPreview` (plus two e2e selectors). Replace it with a contract-owned `.markdown-body` stylesheet so plugin defaults cannot leak back in.

## Progress

**2026-12-08 — Vertical slice step 1 (scaffold) complete**

- Added `src/lib/markdown/appearance.ts`: one code token palette that exports the editor's tag/class pairs and a `staticCodeHighlighter` for the Read-only Render.
- Added `src/lib/markdown/appearance.css`: the `.markdown-body` element rules and the shared `md-code-*` token classes, with light, dark and print tokens.
- Replaced `prose` on `MarkdownPreview` with `.markdown-body`; moved the agreed heading rules into the contract stylesheet.
- Removed `@tailwindcss/typography` and the `not-prose` markers in `attachmentCards.ts`.
- Updated the `.prose` selectors in `e2e/journal.spec.ts` to `.markdown-body`.
- Editor code highlighting now consumes the shared classes rather than its own inline colours.
- Follow-up found during review: read-only headings used `line-height: 1.75` while the editor's Tailwind size classes use tighter paired line-heights. The contract now sets per-level line-heights (H1 `2.25rem`, H2 `2rem`, H3–H6 `1.75rem`) to match the editor's line boxes.
- Follow-up found during review: source blank lines disappeared in the Read-only Render. `renderMarkdownHtml` now has a `preserveBlankLines` option used by `MarkdownPreview`; each source blank line renders as a `.md-blank` spacer of one editor line box (`1.75rem`). Paragraph, list, quote, code, table and rule margins were removed so they cannot add a second gap.
- Follow-up found during review: the editor line has an extra `0.25rem` inline padding on top of the content padding. The contract container now uses `padding-inline: 1.25rem`, so text starts at the same x-position on both surfaces.
- Follow-up found by measuring computed styles: body text matched exactly (family, `16px`, `28px` line-height, normal tracking, 792px text width), but read-only headings kept `letter-spacing: -0.025em` from the old typography class. Removed, so heading tracking now matches the editor.
- Follow-up found when clicking between surfaces: heading lines inherited the body strut (`16px`/`28px`) under a larger heading span, so the editor's heading line box was ~1px taller for H1–H3. Each `cm-heading-N` line now carries the heading's own font family, size and line height, and its spans inherit that line height. Measured gaps now match: H2→H3 `47/47`, H3→H4 `47.5/47.5`, H4→H2 `52/52`, H2→H2 across sections `106.2/106.21`.
- Known limitation still applies to blockquotes: the editor's blockquote widget and the read-only blockquote differ because blank lines inside the quote are rendered on only one surface.
- Known limitation: blank lines _inside_ a list or blockquote are still consumed by Marked's loose-container handling and are not yet represented. Top-level note content is aligned.
- Verified: `npm run check`, 114 unit tests, focused `journal`/`print` e2e (5 passed) and `npm run build` (CSP and headers included).

**2026-12-08 — Vertical slice step 2 (code blocks) complete**

- `renderMarkdownHtml` now highlights fenced code with `staticCodeHighlighter`, using `@lezer/highlight` and `@codemirror/language-data`. Unknown languages fall back to plain code and `mermaid` is skipped so the existing SVG renderer still runs.
- Code tokens moved to `:root` (`--md-code-bg` / `--md-code-fg`); the editor theme and `.markdown-body pre` consume the same variables.
- Read-only `pre` now matches the editor shell: `margin: 0 0.25rem`, `padding: 0.6rem 0.75rem`, `0.875rem` / `1.6`, `0.5rem` radius.
- The editor collapses the fenced-code open/close lines when the cursor is outside and moves the `0.6rem` edge padding onto the first and last code lines. Measured block height is `86.36px` on both surfaces; the fences return when the cursor enters the block.
- Print gets a dark-on-light token palette. The print variable override now outranks the dark-theme rules, which also fixes the earlier print contrast bug.
- The Copy button was later removed from the editor; use Mod-A selection → Copy instead.
- Verified: `npm run lint`, `npm run check`, 114 unit tests, focused `journal`/`print`/`mermaid` e2e (6 passed) and `npm run build`.

**2026-12-09 — Vertical slice step 3 (inline code + links) complete**

- Hoisted `--md-link` and `--md-inline-code-*` to `:root` so the editor and the Read-only Render consume the same tokens.
- Links now share one `.md-link` treatment (body serif, `var(--md-link)`, underline, `2px` offset), used by both `.markdown-body a` and the editor `LinkWidget`. Light mode is blue-600 on both; dark mode is blue-400 on both.
- Inline code's editor wrapper now carries the mono font and `0.9em`, with its syntax span reset to `1em` so the size does not compound. Measured box matches the read-only render exactly (`20.78px` high, `162.44px` wide, same padding, radius and colours).
- Verified computed styles in light and dark mode, plus print link/code colours, `npm run lint`, `npm run check`, 114 unit tests, focused `links`/`print` e2e (7 passed) and `npm run build`.

**2026-12-09 — Vertical slice step 4 (tables) complete**

- Hoisted `--md-table-head` and added `--md-table-border` at `:root`; removed `--editor-table-head`.
- Moved table rules into `appearance.css`, targeting both `.markdown-body table` and `.cm-renderBlock table`. The read-only treatment was promoted to both: 14px Inter, 600 headers, stone-200 borders in light (stone-800 dark), `0.5rem 0.75rem` padding, collapsed 1px borders, `width: 100%`, `min-width: max(20rem, 100%)`.
- GFM alignment verified: Marked's `align` attributes survive DOMPurify and produce left/centre/right on both surfaces.
- Measured the Kitchen Sink table at `792 × 167px` on both surfaces; `th`/`td` are `395.5 × 41.5px` with identical fonts, weight, padding, borders and header background.
- Spacing follow-up (2026-12-09): table, image and Mermaid widgets now use the blockquote's zero-height line box, so they no longer add 28px above and below. The read-only table's compensating `margin-block-start` was removed; surrounding space now comes from the same source blank lines on both surfaces. The shared table rule sets `line-height: 1.75` explicitly so the zero-height line box cannot squash its rows.
- Verified: `npm run lint`, `npm run check`, 114 unit tests, focused `print`/`journal` e2e (5 passed; one print-journal flake reran green) and `npm run build`.

**2026-12-11 — Mermaid figure band promoted**

- The read-only render drew Mermaid diagrams inside a 1px top/bottom rule with `8px` vertical padding; the editor widget had neither, so the same diagram was `18px` shorter there. The band is now contract-owned as `.md-mermaid`, applied by the shared helper on both surfaces.
- Parse errors also had two treatments. They now share `.md-mermaid-error` and the `--md-error-*` tokens; print restores the light error palette and keeps a diagram from splitting across pages.
- Measured the short journal fixture at `792 × 82px` on both surfaces in light and dark; print follows the read-only render.
- Follow-up: restored v1's hand-drawn Mermaid look with `look: 'handDrawn'` and a fixed `handDrawnSeed`, so both surfaces stay identical and the sketch does not change on every render. Kept v2's `neutral` theme and `strict` security. The short fixture is now `792 × 91.25px`; editor/read-only metrics still match.

**2026-12-11 — Image presentation presets**

- The editor and read-only render now share one image presentation model: preset widths (Actual/10/25/50/100) and left/centre/right alignment stored as `?w=`/`?a=` on the attachment URL.
- The editor renders one hover pill for those presets; read-only and print render the result with no controls. Legacy `<img width height data-align>` tags remain render-only.
- `src/lib/utils/imagePresentation.ts` owns parsing, URL rewriting, the legacy pixel sizing and the pill. `setAttachmentImagePresentation` updates only the image URL query, so the Markdown stays pure.

**2026-12-19 — Mermaid presentation presets**

- Mermaid diagrams now share the image presentation model: preset widths (Actual/10/25/50/100) and left/centre/right alignment stored on the fence info as ` ```mermaid {w=25 a=right} `, with defaults omitted and unknown attribute tokens preserved.
- Removed `.md-mermaid`'s hairlines and padding on every surface in favour of a plain full-column figure block with a `0.5rem` block margin. The editor adds the same hover pill as images inside an inner sized/aligned `.mermaid-diagram` box; read-only render and print show the result with no controls, and the authoring preview panel and rich copy are unchanged.
- `renderMarkdownHtml` forwards the info string as `data-mermaid-info` so both surfaces apply the same presentation.

Next: step 5, the structural parity test.

## Contract shape

- `src/lib/markdown/appearance.ts` — one code tag-colour table that builds both the CodeMirror `HighlightStyle` and a static highlighter, plus any shared class/token maps.
- `src/lib/markdown/appearance.css` — `.markdown-body` element rules and editor line rules, imported once from `src/routes/layout.css`.
- `src/lib/markdown/parity.spec.ts` — the computed-style spec shared by the parity test.
- Existing widget and attachment helpers (`renderAttachment`, `mermaidHelper`, `parseAttachmentReference`) become the shared renderers rather than being reimplemented per surface.

## Vertical slice

1. **Scaffold.** Add `appearance.ts` and `appearance.css`; replace the `prose` classes on `MarkdownPreview` with `.markdown-body`; update the `.prose` selectors in `e2e/journal.spec.ts`; keep the heading rules already agreed in the checklist.
2. **Code blocks.** Move the code palette to the shared table; highlight code in the Read-only Render with `@lezer/highlight`; share the block shell (background, padding, radius, language label).
3. **Inline code + links.** Remove the typography plugin's backtick decoration; make links use the body serif on both surfaces; share colour, underline and offset.
4. **Tables.** Move the editor's `.cm-renderBlock table` rules into the contract and apply the same classes to the Read-only Render.
5. **Parity test.** _Parked 2026-12-09._ Add the structural assertion for the elements converted so far, using the Kitchen Sink note as the fixture.

## Exemptions

These are editing affordances, not content appearance, and are allowed to differ:

- Raw Markdown syntax revealed while the cursor is inside an element.
- Selection, cursor and focus styling.

The structural parity test compares the cursor-away editor state.

## Relationship to the feature checklist

[`MARKDOWN-RENDERING-CHECKLIST.md`](./MARKDOWN-RENDERING-CHECKLIST.md) stays the inventory of features and the record of verdicts. The checklist resumed on 2026-12-09. The structural parity test (step 5) is parked as a follow-up; when it is built, it becomes the automated guard for any element the contract has converted.

## Step 2 decisions (2026-12-08)

- Print gets a dark-on-light code token palette; the block itself stays light on paper.
- No language label on code blocks for now.
- The Copy button was later removed in favour of Mod-A selection → Copy.

## Open questions

- Does `==highlight==` belong in the Read-only Render? Resolve with checklist item 23.
- Confirm the editor's code-block tokens are the intended dark palette (currently yes).
