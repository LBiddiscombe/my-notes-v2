# Note Syntax implementation plan

**Decision:** [ADR-0004](./adr/0004-note-syntax.md)
**Status:** Step 3 complete — Note Syntax is wired into every Markdown call site and the adapters are deleted.
**Goal:** replace the scattered Markdown regexes with one pure Note Syntax module for reading and rewriting Markdown, then migrate callers behind thin adapters and delete the adapters.

## Progress

**2026-12-07 — Step 3 Phase E complete (migration complete)**

- Every call site now imports `readNote` and the edit functions from `#lib/noteSyntax`; routes, components, db modules and editor extensions no longer import the old Markdown adapters.
- Deleted `utils/markdown.ts`, `utils/markdownImages.ts`, `getInternalLinks`, the tag rewrite helpers, the task parse/edit helpers and their moved parsing specs.
- Kept domain helpers: `slug`, `date`, `search`, `attachmentTypes`, tag summaries/filters, task grouping/buckets and Backlinks.
- Updated the key-file list in `docs/IMPLEMENTATION.md`.
- Verified: `npm run check`, `npm run lint`, `npm run test:unit -- --run` (86 tests), full `NO_PROXY='*' npm run test:e2e` (52 passed) and `npm run build` (CSP check included).
- The Note Syntax migration is complete. Memoisation, the attachment renderer and the presentation refactor remain separate candidates.

**2026-12-07 — Step 3 Phase D complete**

- `import/v1.ts` checks existing Tags with `readNote().tags` and reads the leading H1 through `readNote` before removing or demoting it.
- `backup/backup.ts` derives Markdown-export metadata titles from `readNote().title`; a page without an H1 now omits `title` instead of writing “Untitled Note”.
- `db/seed.ts` and the seed fixtures are unchanged.
- Verified: `npm run check`, `npm run lint`, `npm run test:unit -- --run` (116 tests) and targeted e2e `import`, `backup` (8 passed).
- Next session starts at **Step 3, Phase E — delete adapters and moved tests**.

**2026-12-07 — Step 3 Phase C complete**

- `TaskMarkerWidget` and `MarkdownPreview` toggle Tasks through `toggleTask`, and the preview maps checkboxes from `readNote().tasks` so fenced lines cannot shift indices.
- `keyMap` keeps list cycling local but uses `toggleTask`/`setTaskCompletedDate` for the `@completed` part; its duplicate completed-date regex is gone.
- `Editor.svelte` uploads through `insertAttachment`, repairs attachments with `replaceAttachmentPath` changes, and applies the due picker through `setTaskDueDate` in one transaction.
- `dueDates.ts` checks task lines with `readNote`, so fenced and non-bullet lines stop offering dates.
- `BlockWidget` image presentation and the preview’s image edits call Note Syntax directly, dispatching `changes` wherever a CodeMirror view exists.
- Verified: `npm run check`, `npm run lint`, `npm run test:unit -- --run` (116 tests) and targeted e2e `tasks`, `attachments`, `links`, `rename`, `search-tags` (19 passed).
- Next session starts at **Step 3, Phase D — import and export**.

**2026-12-07 — Step 3 Phase B complete**

- `utils/markdown.ts` (`setTitle`, `toggleTaskAtIndex`, `rewriteInternalLinks`), `utils/tags.ts` (`renameTagInMarkdown`, `removeTagFromMarkdown`) and `utils/markdownImages.ts` (path, size and width helpers) delegate to the Note Syntax edits.
- `utils/tasks.ts` reads tasks through `readNote` and delegates `setTaskDueDate`, `setTaskCompletedDate`, `takeTaskAtIndex` and `appendTaskLine`; its duplicated task regexes are deleted.
- `db/notes.ts` and `db/tags.ts` already called these adapters, so rename, tag and reschedule/add flows now run on Note Syntax inside their existing transactions.
- Two adapter expectations now reflect Note Syntax semantics: prepending a title no longer adds a trailing newline, and removing a whole-line tag leaves the blank line (`One\n#work\nTwo` → `One\n\nTwo`).
- Verified: `npm run check`, `npm run lint`, `npm run test:unit -- --run` (116 tests).
- Next session starts at **Step 3, Phase C — editor changes**.

**2026-12-07 — Step 3 Phase A complete**

- `utils/markdown.ts` (`getExplicitTitle`, `getTitle`, `getTags`, `getExcerpt`), `utils/backlinks.ts` (`getInternalLinks`) and `utils/search.ts` (title, tags, plain text) delegate to `readNote`; search's private `plainText` is deleted.
- `utils/tags.ts` already reads through the `getTags` adapter, so `filterNotesByTags` and `getTagSummaries` pick up Note Syntax without further changes.
- `db/attachments.ts` orphan GC and `backup/backup.ts` Markdown export collect `readNote(...).attachments`; `getTitle` stays an adapter until Phase D.
- Verified: `npm run check`, `npm run lint`, `npm run test:unit -- --run` (116 tests).
- Note Syntax now drives read-only paths. Writes, editor `changes` and import/export are still unchanged.
- Next session starts at **Step 3, Phase B — Markdown rewrites**.

**2026-12-06 — Step 1 complete**

- Created `src/lib/noteSyntax/` with `types.ts`, `parser.ts`, `read.ts`, `edit.ts`, `changes.ts`, `lines.ts`, `tags.ts`, `tokens.ts`, `index.ts` and `noteSyntax.spec.ts`.
- 19 Note Syntax tests cover title, tags, links, attachments, tasks, plain text, every edit, no-ops, CRLF, `applyChanges` round-trips and the Kitchen Sink golden note.
- Verified: `npm run check`, `npm run lint`, `npm run test:unit -- --run` (116 tests) and `npm run build` (CSP check included).
- Note Syntax is **not wired into call sites yet**. It is inert, so no user-visible behaviour has changed.
- Next session starts at **Step 3, Phase A — read-only call sites**.

## Non-goals

These boundaries follow the candidate split in the [December 2026 architecture review](./architecture-review-2026-12-06.html): Note Syntax is candidate 1, Note summary/navigation is candidate 2, the library index is candidate 3 and the attachment renderer is candidate 4.

- No new Markdown features. Task grammar stays `-`, `*`, `+`, indentation and fenced-code exclusion.
- No library cache or store rewrite. Memoisation belongs to the library-index candidate.
- No attachment renderer rewrite. Note Syntax exposes attachment references; the render module stays a separate candidate.
- No presentation refactor (`getNoteHref`, card markup, Note summary). That is the next candidate.
- No storage change. Markdown remains canonical; Note Syntax is derived on read and never stored.

## Shape

```
src/lib/noteSyntax/
  index.ts          public exports
  types.ts          NoteSyntax, NoteLink, AttachmentRef, TaskSyntax, TextChange, EditResult
  parser.ts         Lezer GFM parser + tree helpers (code/URL/HTML/definition ranges)
  read.ts           readNote(markdown)
  edit.ts           pure edit functions
  changes.ts        applyChanges + minimalChange
  lines.ts          line-start, content-end and line-ending helpers
  tags.ts           tag grammar and normalisation
  tokens.ts         @due/@completed token helpers
  noteSyntax.spec.ts
```

`@lezer/markdown` (`^1.8.3`) and `@lezer/common` (`^1.5.7`, for the `SyntaxNode` type) are direct dependencies. Import `parser` and `GFM` from `@lezer/markdown` and configure with `parser.configure(GFM)` so the module is pure and works in the Vitest node environment; do not import CodeMirror.

### Public interface

```ts
export interface NoteSyntax {
	title?: string; // first ATXHeading1 or SetextHeading1; undefined if none
	tags: string[]; // normalized, deduped, first-seen order
	links: NoteLink[]; // note | journal | external
	attachments: AttachmentRef[]; // Markdown image/link + inline HTML img/a
	tasks: TaskSyntax[]; // document order, fenced code excluded
	plainText: string; // body without title, markup stripped, whitespace collapsed
}

export interface NoteLink {
	kind: 'note' | 'journal' | 'external';
	label: string;
	href: string;
	path?: string; // note/journal href without query or hash
}

export interface AttachmentRef {
	path: string; // attachments/<id>/<filename>
	kind: 'image' | 'file';
}

export interface TaskSyntax {
	index: number;
	line: number;
	indent: string;
	marker: '-' | '*' | '+';
	checked: boolean;
	text: string; // valid @due/@completed tokens removed; invalid tokens kept
	dueDate?: string;
	completedDate?: string;
}

export interface TextChange {
	from: number;
	to: number;
	insert: string;
}

export interface EditResult {
	markdown: string;
	changes: TextChange[];
}

export interface TaskEditResult extends EditResult {
	line?: string; // present when takeTask removed a line
}

export function readNote(markdown: string): NoteSyntax;
export function applyChanges(markdown: string, changes: TextChange[]): string;

export function setTitle(markdown: string, title: string): EditResult;
export function toggleTask(markdown: string, index: number): EditResult;
export function setTaskDueDate(markdown: string, index: number, date: string | null): EditResult;
export function setTaskCompletedDate(
	markdown: string,
	index: number,
	date: string | null
): EditResult;
export function takeTask(markdown: string, index: number): TaskEditResult;
export function appendTask(markdown: string, line: string): EditResult;
export function renameTag(markdown: string, from: string, to: string): EditResult;
export function removeTag(markdown: string, tag: string): EditResult;
export function rewriteInternalLinks(
	markdown: string,
	oldSlug: string,
	newSlug: string
): EditResult;
export function replaceAttachmentPath(
	markdown: string,
	oldPath: string,
	newPath: string
): EditResult;
export function setAttachmentImagePresentation(
	markdown: string,
	path: string,
	presentation: {
		width: 'actual' | '10' | '25' | '50' | '100';
		align: 'left' | 'center' | 'right';
	}
): EditResult;
export function insertAttachment(
	markdown: string,
	at: number,
	ref: { path: string; kind: 'image' | 'file'; label: string }
): EditResult;
```

### Invariants

- `readNote` never throws; malformed Markdown yields the best facts available.
- Edits are pure and never throw. An invalid task index, invalid date or missing reference returns the input Markdown with `changes: []`.
- `applyChanges(markdown, result.changes) === result.markdown`.
- `changes` are sorted ascending, non-overlapping and expressed against the input Markdown.
- CRLF is preserved: read normalises internally, edits choose the target line’s ending (or the document’s dominant ending for insertions).
- Multi-Note operations stay in `db/` and call these functions per Note inside the existing transaction.

## Step 1 — Build the module (complete)

### `parser.ts`

- `const md = parser.configure(GFM)`.
- Walk the tree once and collect ranges for `CodeBlock`, `FencedCode`, `InlineCode`, `URL`, `HTMLTag`, `HTMLBlock`, `Link`, `Image`, `Task`, `TaskMarker`, plus `markRanges` for list/header/link/emphasis/table syntax.
- Collect `HTMLTag`/`HTMLBlock` attribute ranges for Attachment references.
- Provide line helpers for line starts, line content ends, line breaks and the document’s dominant line ending.
- Lezer GFM also parses ordered task lists. Collect only tasks whose list parent is a `BulletList` and whose line prefix is whitespace; do not include ordered or blockquoted tasks, preserving today’s line grammar.

### `read.ts`

- **Title:** first `ATXHeading1` or `SetextHeading1` text. Do not apply the “Untitled Note” fallback; callers own that.
- **Tags:** scan text outside code, URL and HTML-tag ranges. Reuse the existing tag grammar (`#` followed by letters, numbers, `_`, `-`) and normalise to lower case; dedupe in first-seen order.
- **Links:** walk `Link` and `URL` nodes. Classify `/notes/...` as `note`, `/journal/YYYY-MM-DD` as `journal`, everything else as `external`. Strip query/hash into `path` for note/journal only.
- **Attachments:** collect Markdown `Image`/`Link` targets beginning `attachments/`, reference-definition URLs, plus `src`/`href` attributes in `HTMLTag`/`HTMLBlock` beginning `attachments/`. Dedupe by path; if any reference is an image, kind is `image`. Exclude attachments from `links`.
- **Tasks:** collect bullet `Task` nodes in document order. Preserve `indent`, `marker`, `checked`, and the existing `@due`/`@completed` token rules: valid dates populate fields and are removed from `text`; invalid tokens stay visible.
- **Plain text:** mask the Title heading, code, images, link destinations, HTML, link definitions and Markdown marks, then collapse whitespace. Tags remain as visible text, matching today’s excerpt/search behaviour.

### `edit.ts`

Implement each edit by reading the relevant node/range and producing minimal changes. Use one change where the line is being replaced; use multiple changes for multi-occurrence rewrites.

- `setTitle`: replace the first H1 text if present (ATX or setext); otherwise insert `# title` plus a blank line using the document line ending.
- `toggleTask`: replace the task marker state and add/remove `@completed(todayISO())` exactly as today.
- `setTaskDueDate` / `setTaskCompletedDate`: replace, add or clear the token at the task line; validate with `isValidJournalDate`.
- `takeTask`: remove the task line and its line ending; tidy runs of three or more newlines; return the removed line.
- `appendTask`: append with a blank line between blocks.
- `renameTag` / `removeTag`: rewrite tag occurrences outside code, URL and HTML ranges; do not touch link destinations or bare URLs.
- `rewriteInternalLinks`: replace `/notes/<oldSlug>` targets exactly, preserving `?query` and `#hash`.
- `replaceAttachmentPath`: rewrite Markdown image/link targets, reference definitions and HTML `src`/`href` attributes, preserving query/hash.
- `setAttachmentImagePresentation`: rewrite the `?w=`/`?a=` query on a Markdown image URL; leave the alt and title untouched.
- `insertAttachment`: insert `![label](path)` for image or `[label](path)` for file at the requested offset; add a trailing newline when the caret ends the line.

## Step 2 — Tests at the new seam (module tests complete)

`src/lib/noteSyntax/noteSyntax.spec.ts` tests only through `readNote` and the edit functions. The old parsing tests still exist and move as their adapters are replaced.

### Read fixtures

- Title: ATX, setext, none, title not first line.
- Tags: headings vs inline; backtick and tilde fences; inline code; link destination; bare URL; Unicode; duplicates; first-seen order.
- Links: note, journal with `?query`/`#hash`, external, autolink; attachment references excluded.
- Attachments: Markdown image, Markdown file link, reference definition, inline HTML `<img>`, block HTML `<img>`, HTML `<a href="attachments/…">`, duplicate path, image/file kind.
- Tasks: `-`, `*`, `+`; indentation; checked/unchecked; fenced code and blockquote exclusion; CRLF; valid and invalid `@due`/`@completed`; text stripping; document order.
- Plain text: title excluded, code removed, image alt removed, link label kept, tags kept, whitespace collapsed.

### Edit fixtures

- `setTitle`: replace ATX, replace setext and write ATX, prepend when missing, LF and CRLF.
- `toggleTask`: normal toggle, fenced task ignored, out-of-range no-op, completed token add/remove.
- Task dates: set, replace, clear, invalid no-op.
- `takeTask`: line returned, entry becomes empty, blank-line tidy.
- `appendTask`: empty and non-empty bodies; line ending preserved.
- Tag edits: normal, code/inline code/link destination/URL untouched, no-op.
- Link rewrite: exact slug, similar slug, query/hash, no-op.
- Attachment edits: path replacement in Markdown and HTML, image size, insert image/file, no-op.
- Invariant tests: `applyChanges` round-trip for every edit; sorted non-overlapping changes; no-op returns `changes: []`.

### Golden test

Run `readNote` over `src/lib/db/seed/kitchen-sink.md` and assert the title, tags, link kinds, attachment paths, task count and plain text. This catches grammar drift without duplicating the whole fixture in prose.

### Test migration (pending)

- Move parsing cases out of `markdown.spec.ts`, `tags.spec.ts`, `backlinks.spec.ts` and `tasks.spec.ts`.
- Keep `tasks.spec.ts` grouping/bucket/filter tests: they test domain behaviour, not Markdown parsing.
- Delete the old parsing tests when their adapters are deleted.
- Add one e2e regression for a fenced `- [ ]` line followed by a real task: toggling the real task must not toggle the fenced one.

## Next session

The Note Syntax migration is complete. Follow the Strong-candidate sequence in [ARCHITECTURE-REVIEW-PLAN.md](./ARCHITECTURE-REVIEW-PLAN.md):

1. Candidate 2 — Note summary and navigation module.
2. Candidate 4 — Attachment reference and render module.
3. Candidate 3 — Library index.

Each candidate starts with a `grill-with-docs` checkpoint before implementation. Memoisation, the attachment renderer and the presentation refactor remain separate candidates.

Constraints to preserve:

- `Note Syntax` stays pure and uncached. No store or library work in this migration.
- `readNote` never throws. Edits never throw; invalid input returns `changes: []`.
- `applyChanges(markdown, result.changes) === result.markdown`.
- `takeTask` and `appendTask` return one minimal change computed from the common prefix/suffix.
- No CodeMirror import inside `noteSyntax`; the editor consumes `changes` at the boundary.

## Step 3 — Adapters and migration order

Add thin adapters, switch call sites in this order, and keep the suite green at each step.

### Phase A — read-only call sites

- `utils/markdown.ts`: `getExplicitTitle`, `getTitle`, `getTags`, `getExcerpt` delegate to `readNote`.
- `utils/backlinks.ts`: `getInternalLinks` filters `readNote().links` to note/journal.
- `utils/search.ts`: use `readNote` for title, tags and plain text; delete its private `plainText`.
- `utils/tags.ts`: `filterNotesByTags` and `getTagSummaries` use `getTags` adapter or `readNote`.
- `db/attachments.ts`: `cleanupOrphanAttachments` collects `readNote(note.markdown).attachments` instead of its own regex.
- `backup/backup.ts`: `createMarkdownExportBlob` collects referenced attachments the same way; `getTitle` stays an adapter.

### Phase B — Markdown rewrites

- `utils/markdown.ts`: `setTitle`, `toggleTaskAtIndex`, `rewriteInternalLinks`.
- `utils/tags.ts`: `renameTagInMarkdown`, `removeTagFromMarkdown`.
- `utils/markdownImages.ts`: `replaceAttachmentPath`, `replaceAttachmentImageSize`, `replaceAttachmentImageWidth`.
- `db/notes.ts`: rename and undo use the adapter.
- `db/tags.ts`: rename/delete loops use the adapter per Note.
- `db/tasks.ts`: reschedule/add use `takeTask`/`appendTask` adapters.

### Phase C — editor call sites

- `Editor.svelte`: upload uses `insertAttachment`; repair uses `replaceAttachmentPath`; the due picker uses `setTaskDueDate`.
- `TaskMarkerWidget`: toggle via `toggleTask` and dispatch `changes`.
- `keyMap.ts`: keep cursor/list cycling in the editor, but use `toggleTask`/`setTaskCompletedDate` for the task-token part.
- `dueDates.ts`: use the task date edit or a small token insertion helper; do not keep a second `@completed` regex.
- `BlockWidget`: image presentation uses `setAttachmentImagePresentation`.
- `MarkdownPreview`: task checkbox uses `toggleTask`.

### Phase D — import and export

- `import/v1.ts`: use `readNote` for existing-tag checks and title handling. Keep tag insertion local unless an `insertTag` edit proves necessary.
- `backup/backup.ts`: derive metadata title from `readNote().title`.
- `db/seed.ts` and fixtures: no behaviour change.

### Phase E — delete

- Delete adapters only after all call sites use Note Syntax directly.
- Delete `utils/markdown.ts` parsing helpers that remain, `utils/backlinks` link parser, tag rewrite internals, `markdownImages` regexes, and the duplicated task regexes in editor widgets/keymaps.
- Delete the moved parsing tests.
- Keep `slug`, `date`, `search`, `attachmentTypes` and tasks grouping tests.

## Step 4 — Verification

After each phase:

```sh
npm run check
npm run lint
npm run test:unit -- --run
```

Before handoff:

```sh
NO_PROXY='*' npm run test:e2e
npm run build
```

The full e2e suite must pass unchanged: `tasks`, `attachments`, `links`, `rename`, `search-tags`, `journal`, `print`, `import`, `backup`.

## Risks and mitigations

- **Setext titles become visible.** Some notes may gain a Title they did not have. Accepted by ADR-0004; add a fixture and verify the seeded notes.
- **Lezer exposes ordered tasks.** Filter to bullet lists so Tasks view counts do not change.
- **Attachment references widen.** HTML `src`/`href` references now count for GC/export; previously they could be missed. This prevents data loss and is covered by the attachment fixtures.
- **CRLF edits.** Use line-ending helpers and test LF/CRLF round-trips; do not silently normalise imported notes.
- **Editor undo/cursor.** Dispatch the returned `changes` in one CodeMirror transaction. Never replace the whole document for a task toggle.
- **Performance without a cache.** `readNote` runs per Note per reactive pass until the library candidate lands. If a view regresses, add memoisation in the library layer, not inside Note Syntax.
- **Parser drift from the editor.** Both use the GFM grammar family. Add the Kitchen Sink golden test and a fenced-task regression. If the editor later adds syntax extensions that affect facts, mirror them in `parser.ts`.

## Acceptance checklist

- [x] `@lezer/markdown` and `@lezer/common` are direct dependencies and Note Syntax imports no CodeMirror module.
- [x] `readNote` covers title, tags, links, attachments, tasks and plainText with the fixtures above.
- [x] Every edit returns the Markdown + changes invariant and a no-op for invalid input.
- [x] The fenced-task toggle regression is fixed and tested at the Note Syntax seam.
- [x] The editor dispatches `changes`, not a full-document replacement.
- [x] Multi-Note rename/rewrite still runs inside one transaction.
- [x] Old parsing adapters and their tests are deleted.
- [x] `CONTEXT.md` and ADR-0004 are the durable description.
- [x] `npm run check`, `npm run lint`, `npm run test:unit -- --run` and `npm run build` pass for Step 1.
- [x] Full e2e suite passes after call-site migration.
