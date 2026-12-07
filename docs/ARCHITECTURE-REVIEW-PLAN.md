# Architecture follow-up plan

**Source:** [December 2026 architecture review](./architecture-review-2026-12-06.html)
**Status:** All Strong candidates, the `[[` picker race, Candidate 9 and the link-target pass are complete.
**Goal:** follow through on the review’s Strong candidates without reopening storage, Markdown semantics or the completed Note Syntax migration.

## Start here (next session)

No planned task remains. The `[[` picker now creates missing Page Notes; see [Progress](#progress) and [Candidate 9](#candidate-9--create-a-page-note-from-the--picker). The remaining Known gaps are unplanned follow-ups, not a queue.

If you do revisit the picker, the relevant files are:

1. `src/lib/editor/noteLinkPlan.ts` — pure candidate and Create planning.
2. `src/lib/editor/extensions/wysiwygMarkdown/noteLinks.ts` — completion wiring and link insertion.
3. `src/lib/editor/noteLinkPlan.spec.ts` — planner unit tests.
4. `e2e/links.spec.ts` — picker e2e regressions.

Current state: Candidates 1–4, the picker race fix, Candidate 9 and the link-target pass are complete and committed. If `HEAD` differs, run `git log --oneline -10` and treat the newer commits as current. Do not re-implement Candidates 2–4; use their sections for rationale only.

Use the [local e2e harness](#local-e2e-harness) below. A normal `npm run test:e2e` can fail to start because the repo often has a Vite dev server running on port 5173; the harness starts a disposable server on 4173 with `--bypass-lock`.

## Progress

**2026-12-07 — Internal links stay in the current tab**

- Added `src/lib/utils/linkTargets.ts` and `linkNavigation.ts` to classify app routes versus external URLs and apply one click policy.
- App-route links (`/notes/…`, `/journal/…`, `/tags/…`) now navigate in the current tab through SvelteKit’s `goto`; `http(s)` and protocol-relative links keep `target="_blank"` and `rel="noopener noreferrer"`.
- The editor `LinkWidget` and `MarkdownPreview` share the same rule. Attachment and document cards still open in a new tab.
- Regression: `linkTargets.spec.ts` covers the href rules; `e2e/links.spec.ts` verifies the editor link targets and that an internal link navigates without opening a tab.
- Verified: `npm run check`, `npm run lint`, `npm run test:unit -- --run` (114 tests), focused e2e parallel (12 passed), full e2e parallel (57 passed) and `npm run build` (CSP check included).

**2026-12-07 — Create Page Note from the `[[` picker**

- Added `src/lib/editor/noteLinkPlan.ts` with `planNoteLink`, a pure planner for candidates, Create suppression and CodeMirror filtering, plus `noteLinkPlan.spec.ts`.
- Trigger: offer Create whenever the typed text is not an exact active Page Note Title (trimmed, case-insensitive) or a Slug-equivalent Page Note. Partial matches no longer suppress it.
- Ordering: existing Note matches stay first and Create is last, so Enter still links the best match. Create becomes the default only when nothing matches; one Up from the first option wraps to Create.
- Created Notes are normal Page Notes written asynchronously, then linked. A write failure leaves `[[Title` untouched and shows a Notice. Insertion guards the original token so typing during the write cannot be overwritten.
- The Slug guard also switches off CodeMirror’s label filter so `Kitchen Sink!` can surface `Kitchen Sink` even though the query is longer than the Title.
- Regressions: planner unit tests plus e2e for partial-match Create, no-match default Create, exact-Title suppression and the Slug guard.
- Verified: `npm run check`, `npm run lint`, `npm run test:unit -- --run` (112 tests), focused e2e parallel (11 passed), full e2e parallel (56 passed) and `npm run build` (CSP check included).

**2026-12-07 — `[[` Note link picker race fixed**

- Confirmed the failure by instrumenting the completion and Enter handler. At the failing keypress the option list was visible, `completionStatus` was `active` and the list was not disabled — but it had opened only ~37ms earlier.
- Two CodeMirror guards were dropping Enter:
  1. `interactionDelay` (default 75ms) made `acceptCompletion` decline the key while the picker was newly open.
  2. Every keystroke started a debounced async re-query, which disabled the still-visible picker for ~100ms.
- Ruled out the library-load hypothesis: the Note editor only mounts once `library.loading` is false (`notes/[slug]/+page.svelte` shows a loader first), so the picker never queries an empty snapshot on this route.
- Fix: note-link results now rebuild their options through the `CompletionResult.update` hook in the same transaction as the query change, and the editor autocompletion config sets `interactionDelay: 0` for the local completion sources. `noteLinkTitle` now reuses `library.syntaxFor()` so the synchronous rebuild does not re-parse Markdown.
- Regression: `e2e/links.spec.ts` now asserts the saved Welcome Markdown contains `[Link Target](/notes/link-target)`, no `[[Link Target` residue remains, exactly one `link-target` Note exists and no `link-target-2` was created.
- Verified: `npm run check`, `npm run lint`, `npm run test:unit -- --run` (105 tests), focused e2e parallel (8 passed), `e2e/links.spec.ts` stress (25/25 with the fix; 3/20 and 5/25 failed without the two halves), full e2e parallel (53 passed) and `npm run build` (CSP check included).

**2026-12-07 — Candidate 3 complete**

- Added `src/lib/utils/librarySelectors.ts` with pure active/page/journal/bookmark/trash selectors, `journalByDate`, `tagSummaries` and `tasks`.
- Added `src/lib/stores/library.svelte.ts`: one `db.notes` subscription, derived buckets, active-only `noteBySlug`/`journalEntry`, layout error state and an internal `id:updatedAt` Note Syntax cache.
- Replaced `notesState` and its duplicate `liveQuery`; Trash now uses the same snapshot.
- Migrated the layout, Sidebar, Notes, Bookmarks, Tags, Journal, Tasks, Trash, Note detail route, NoteEditor backlinks and the link picker.
- `searchNotes`, `filterNotesByTags`, `summariseTags`, `getNoteTasks` and `collectTasks` accept an optional syntax accessor so the index cache is reused.
- Added ADR-0005 and `librarySelectors.spec.ts`.
- Verified: `npm run check`, `npm run lint`, `npm run test:unit -- --run` (105 tests), full e2e serial (53 passed) and `npm run build` (CSP check included).
- Known pre-existing flake remains: under parallel e2e load the `[[` picker can run before the library has loaded. Reproduced before Candidate 2; full verification was run serially.

**2026-12-07 — Candidate 4 complete**

- Added `src/lib/attachments/reference.ts` with `parseAttachmentReference`, `formatAttachmentPath`, `attachmentId`, `attachmentFilename` and `findReferencedAttachmentIds`, plus unit tests.
- Added `src/lib/attachments/render.ts`: a stable wrapper filled asynchronously with the image, file card, original link or broken card, including resize and replace callbacks.
- Added `src/lib/utils/markdownHtml.ts` sharing `marked` + DOMPurify between the preview and editor; `BlockWidget` now sanitises its HTML.
- Migrated `MarkdownPreview`, `BlockWidget`, `LinkWidget`, `attachmentCards`, `db/attachments` and backup/export path handling.
- Verified: `npm run check`, `npm run lint`, `npm run test:unit -- --run` (100 tests), attachment/print/import/backup/trash e2e (19 passed) and the editor XSS regression.
- Known pre-existing flake remains: under parallel e2e load the `[[` picker can run before `notesState` has loaded. Reproduced on the pre-C2 commit.

**2026-12-07 — Candidate 2 complete**

- Added `src/lib/utils/noteSummary.ts` with `noteTitle`, `noteHref`, `noteKindLabel` and `summariseNote`.
- `search.ts` now ranks only; it imports the summary facts from the new module.
- Migrated the Notes library, Bookmarks, Tag detail, Sidebar, Trash, TaskRow, NoteEditor backlinks and the editor link picker.
- Added `noteSummary.spec.ts`; unit suite is 93 tests.
- Verified: `npm run check`, `npm run lint`, `npm run test:unit -- --run`, focused e2e `links`, `rename`, `bookmarks`, `search-tags`, `journal` (8 passed serially).
- Known pre-existing flake: under parallel e2e load the `[[` picker can run before `notesState` has loaded, offering “Create note” instead of existing Notes. Reproduced on the pre-C2 commit; not caused by Candidate 2.

## Scope

### Complete

- **Candidate 1 — Collapse the Markdown scanners into one Note Syntax model.**
  Implemented in `src/lib/noteSyntax/` and wired into every call site. The adapter modules and moved parsing tests are gone. ADR-0004 records the decision.
- **Candidate 2 — Note summary and navigation module.** One `noteSummary.ts` owns Title, href, kind label, excerpt and Tags; search ranks through the same facts.
- **Candidate 3 — Library index.** One `db.notes` subscription, derived buckets, a memoised Note Syntax cache, one error surface and an active-only `noteBySlug`. ADR-0005 records the read model.
- **Candidate 4 — Attachment reference and render module.** One reference parser and one render adapter; preview, editor and print share sanitized Markdown output.
- **`[[` Note link picker race.** Fixed in `noteLinks.ts` and the editor autocompletion config; the picker no longer drops Enter while the query is pending. See [Progress](#progress).
- **Candidate 9 — Create a Page Note from the `[[` picker.** The picker offers Create whenever the typed text is not an existing active Page Note by Title or Slug, creates the Note in the background and inserts the link without navigation. See [Candidate 9](#candidate-9--create-a-page-note-from-the--picker).

### Parked

- **Candidate 5 — Note session rune** (Worth exploring). Reassessed 2026-12-07: the save lifecycle is duplicated but has been stable. Worth only a narrow autosave controller with tests; skipped for now.
- **Candidate 6 — Typed editor command seam** (Worth exploring). Reassessed 2026-12-07: three in-process events covered by e2e do not justify a full command port. A small typed event helper is enough if the editor is touched again.
- **Candidate 7 — Page Note / Journal Entry discriminated union** (Worth exploring). Reassessed 2026-12-07: 21 guards remain after Candidates 2 and 3, mostly display branches; the broad type churn is not worth the marginal invariant. Parked indefinitely.
- **Candidate 8 — Shared import/restore/export schema** (Speculative).
- The review’s four structural gaps. Fold the error surface and active-Note rule into Candidate 3; leave the restore entry point and coverage gaps for a later pass.

### Known gaps

- **Restore still has two entry points.** `restoreBackup()` and the lower-level `prepareRestore`/`applyRestore` pair offer different guarantees, and the page owns the pre-restore backup policy.
- **Settings liveQuery errors are still discarded.** The library error surface covers Notes, not the settings subscription.
- **Coverage still follows environment rather than risk.** ZIP creation and HTML→Markdown remain mostly e2e-only.

#### `[[` Note link picker / library load race

**Status:** fixed on 2026-12-07. Retained as the diagnosis record.

**Symptom:** typing `[[Title` immediately after a route loads could leave the typed text in place instead of inserting `[Title](/notes/slug)`. The editor showed `[[Title` with an auto-inserted `]]`, or the picker offered only “Create note” for a Note that already existed. The expected Backlink then did not appear.

**Reproduction:** `e2e/links.spec.ts` failed under parallel workers, while the full suite passed serially. The failure reproduced on the pre-Candidate-2 commit. The failing run left the Welcome Note Markdown as `[[Link Target\n]]` even though the Link Target Note existed in IndexedDB.

**Affected files:**

- `src/lib/editor/extensions/wysiwygMarkdown/noteLinks.ts` — reads `library.activeNotes`, builds the completion options and applies the link.
- `src/lib/editor/extensions/index.ts` — autocompletion configuration.
- `src/lib/stores/library.svelte.ts` — starts the one Notes subscription.
- `e2e/links.spec.ts` — the parallel regression.

**Hypotheses considered:**

1. The completion runs before the library snapshot arrives, so `activeNotes` is empty and only the “Create note” option exists.
2. The note option is visible, but the completion is no longer active when Enter is pressed under load; Enter inserts a newline and the bracket-closing extension inserts `]]`.
3. The test observes a lingering tooltip from an earlier completion state rather than the live one.

**Confirmed cause:** hypothesis 2, via two CodeMirror timing guards. At the failing keypress the option list was visible, `completionStatus` was `active` and the list was not disabled, but it had opened ~37ms earlier. The default 75ms `interactionDelay` made `acceptCompletion` decline Enter, and each keystroke also started a debounced async re-query that disabled the still-visible picker for ~100ms. Hypothesis 1 was ruled out because `notes/[slug]/+page.svelte` only mounts `NoteEditor` after `library.loading` becomes false.

**Resolution:** note-link completions rebuild their options synchronously through `CompletionResult.update`, and `autocompletion` uses `interactionDelay: 0` for the local completion sources. The regression in `e2e/links.spec.ts` checks the saved Markdown, the absence of `[[Title` residue, a single `link-target` Note and the Backlink.

**Acceptance:** the `links` e2e passes in parallel; no `[[Title\n]]` residue; no duplicate `link-target-2` Note is created; the Backlink appears.

## Baseline before the follow-through (historical)

After the Note Syntax migration:

- `readNote` and the pure edit functions are the only Markdown reader/writer.
- `src/lib/utils/search.ts` still owns `getNoteTitle` and `getNoteHref`.
- Title, href and card-summary rules are repeated across routes and components.
- `notesState` owns one Dexie subscription; Trash owns another; the Note detail route makes a one-shot query.
- Attachment path parsing, lookup and render branching are repeated in the preview, editor widgets, backup, import and attachment cards.
- Verification baseline: `npm run check`, `npm run lint`, `npm run test:unit -- --run` (86 tests), full e2e (52 tests) and `npm run build` all pass.

## Order and rationale

Recommended sequence: **Candidate 2 → Candidate 4 → Candidate 3**. Confirmed in Grill 1.

1. **Candidate 2 first.** It is the smallest change, removes duplicated navigation and title rules, and gives Candidate 3 a shared Note summary vocabulary.
2. **Candidate 4 second.** It is file-isolated, closes the editor HTML sanitization gap the review found, and stabilises attachment references before the library index starts moving route derivation.
3. **Candidate 3 last.** It is the deepest and riskiest change. It benefits from the Candidate 2 summary API and should get the most review time.

Candidate 3 and Candidate 4 touch mostly disjoint files, so they may run in parallel if needed. Do not start Candidate 3 before Candidate 2 has landed. The order was confirmed in the first grilling session.

After that sequence, Candidates 5–7 were reassessed and parked; Candidate 9 replaced that slot.

Each candidate is a separate phase with a local commit and its own verification gate.

## Grilling protocol

Use the `grill-with-docs` skill **before** each candidate, not during mechanical edits:

- Ask one question at a time and wait for the answer.
- Explore the codebase instead of asking questions the code can answer.
- Update `CONTEXT.md` inline when a term is resolved; keep it a glossary, not a spec.
- Offer an ADR only when the decision is hard to reverse, surprising without context and the result of a real trade-off.

**Grilling checkpoints:**

| Checkpoint | When                                    | Focus                                                          |
| ---------- | --------------------------------------- | -------------------------------------------------------------- |
| Grill 1    | Before Candidate 2                      | Module ownership, summary API and naming.                      |
| Grill 2    | Before Candidate 4                      | Reference API, render adapter contract and sanitization.       |
| Grill 3    | Before Candidate 3                      | Index ownership, subscription shape, cache and error contract. |
| Grill 4    | Only if Candidate 5, 6 or 7 is promoted | Session lifecycle, command port or Note union.                 |
| Grill 5    | Before Candidate 9                      | Trigger, ordering, Slug guard and failure behaviour.           |

All three Strong candidates, the picker race and Candidate 9 are complete. ADR-0005 records the library read model. Grill 4 did not run: Candidates 5–7 were reassessed and parked on 2026-12-07.

## Candidate 2 — Note summary and navigation module

> The candidate sections are the pre-implementation design record. Current state is in Progress; use these sections for rationale, not as a description of today’s code.

### Current evidence

- `src/lib/utils/search.ts` exports `getNoteTitle` and `getNoteHref`.
- Separate `noteHref` copies exist in `Sidebar.svelte`, `bookmarks/+page.svelte` and `tags/[tag]/+page.svelte`.
- `NoteEditor.svelte` has `sourceTitle`/`sourceHref`; `trash/+page.svelte` has `noteLabel`; `TaskRow.svelte` and `noteLinks.ts` re-branch on Journal versus Page.
- Card views in `notes`, `bookmarks`, `tags/[tag]` and `Sidebar` independently slice `plainText`, read tags and choose a title.
- Journal title/date branching repeats across search, cards, backlinks, editor links and trash.

### Target

A single Note summary module at `src/lib/utils/noteSummary.ts`, owning:

```ts
export interface NoteSummary {
	title: string;
	href: string;
	excerpt: string;
	tags: string[];
	kindLabel: string;
}

export function noteTitle(note: Note, syntax?: NoteSyntax): string;
export function noteHref(note: Note): string;
export function noteKindLabel(note: Note): string;
export function summariseNote(
	note: Note,
	options?: { syntax?: NoteSyntax; excerptLength?: number }
): NoteSummary;
```

- Journal title is the formatted Journal Date.
- Page title is `readNote(markdown).title ?? 'Untitled Note'`.
- Passing an existing `NoteSyntax` avoids a second parse in card loops.
- `noteHref` remains `$app/paths`-based, matching current behaviour.
- The module owns facts, not card markup. Markup stays in components.

### Steps

1. Add `noteSummary.ts` and `noteSummary.spec.ts`; cover Page and Journal titles, fallback, hrefs, excerpts and kind labels.
2. Move `getNoteTitle`/`getNoteHref` out of `search.ts`; have search import them. Keep search focused on ranking.
3. Migrate the Notes library, Bookmarks, Tag detail, Sidebar, Trash, TaskRow, NoteEditor backlinks and the editor link picker.
4. Delete local `noteHref`, `sourceHref`, `noteLabel` and duplicated title branches.
5. Verify e2e `links`, `rename`, `bookmarks`, `search-tags`, `journal`.

### Grill 1 questions

1. Module location and name: `utils/noteSummary.ts` or a deeper `noteSummary/` module? Recommended: `utils/noteSummary.ts`; it is one small interface and does not justify a folder.
2. Export surface: only `summariseNote`, or the smaller `noteTitle`/`noteHref` helpers as well? Recommended: export the helpers; hot paths should not pay for an excerpt they do not use.
3. Should `summariseNote` accept an existing `NoteSyntax`? Recommended: yes, to avoid re-parsing card lists.
4. Exact kind labels: `Page note` and `Journal entry`? Recommended: match the existing Trash wording.
5. Should `search.ts` keep re-exports for compatibility? Recommended: no; update imports and delete the duplicate exports.
6. Does `kindLabel` belong in the summary module despite being presentation text? Recommended: yes for now; it is one string and removes repeated branching. Revisit if the presentation refactor lands.

## Candidate 4 — Attachment reference and render module

### Current evidence

- `src/lib/db/attachments.ts` formats paths, parses the id with a regex, and splits paths during orphan GC.
- `src/lib/utils/attachmentCards.ts` re-derives a filename from the path and renders file and broken cards.
- `MarkdownPreview.svelte`, `BlockWidget.ts` and `LinkWidget.ts` repeat the same “lookup → broken / file / image / Blob URL” branch.
- `BlockWidget` inserts `marked` HTML without DOMPurify; the preview already sanitizes. This is the security gap in the review.
- Backup, import and attachment cards format or parse `attachments/<id>/<filename>` independently.
- Printing reuses `MarkdownPreview`, so a shared renderer also covers print.

### Target

A small attachment module, provisionally `src/lib/attachments/`:

```ts
export interface AttachmentReference {
	id: string;
	filename: string;
	path: string;
}

export function parseAttachmentReference(path: string): AttachmentReference | undefined;
export function formatAttachmentPath(
	reference: Pick<AttachmentReference, 'id' | 'filename'>
): string;
export function findReferencedAttachmentIds(markdown: string): Set<string>;

export function renderAttachment(
	path: string,
	options: { kind: 'image' | 'file'; onReplace?: (path: string) => void }
): HTMLElement;
```

- `findReferencedAttachmentIds` uses `readNote(markdown).attachments`.
- `renderAttachment` returns a container immediately and fills it asynchronously; it owns the broken/file/image/download-only decision and Blob URL resolution.
- A shared sanitizer wraps `marked` output for the editor widget so preview, editor and print agree.
- `attachmentTypes.ts` remains the MIME policy.

### Steps

1. Add `reference.ts` with parse, format, id and referenced-id helpers; migrate `db/attachments.ts`, `backup.ts`, `import/v1.ts` and `attachmentCards.ts`.
2. Add `render.ts` returning a DOM container; migrate `MarkdownPreview`, `BlockWidget` and `LinkWidget`.
3. Sanitize `marked` HTML in `BlockWidget`; add a regression test for hostile HTML.
4. Check whether `saveAttachment` should return a path or reference; treat that as an optional cleanup, not a prerequisite.
5. Verify e2e `attachments`, `print`, `import`, `backup`, `trash`.

### Grill 2 questions

1. Render API: a DOM-returning function, or a Svelte component? Recommended: DOM function; CodeMirror widgets need DOM and the preview already decorates DOM.
2. Async contract: return an empty container and fill it, or return a promise? Recommended: synchronous container with async fill, so widgets stay synchronous.
3. Where does the replacement callback live? Recommended: `options.onReplace`, matching the current broken-card API.
4. Sanitization ownership: DOMPurify directly in `BlockWidget`, or a shared `renderMarkdownHtml` helper? Recommended: shared helper so preview and editor cannot drift.
5. Malformed paths: return `undefined` or throw? Recommended: `undefined`; callers skip the reference.
6. Should `findReferencedAttachmentIds` live here or in Note Syntax? Recommended: here; Note Syntax exposes paths, this module owns attachment identity.
7. Should print get its own renderer? Recommended: no; it already uses `MarkdownPreview`.
8. Is a new ADR needed? Recommended: no. ADR-0003 already fixes attachment storage; this is an internal render seam and is reversible.

## Candidate 3 — Library index

### Current evidence

- `src/lib/stores/notes.svelte.ts` re-implements `listNotes()` inside its `liveQuery`.
- `db/notes.ts` still exports tested `listNotes` and `listTrashedNotes`; `trash/+page.svelte` opens a second `liveQuery` and re-implements the trashed query.
- The Note detail route uses a one-shot `getNoteBySlug` and applies `!deletedAt` at the route.
- `notesState.error` is written but never rendered.
- Routes, Sidebar, JournalView and Tasks filter or re-scan the full Note array on each reactive pass.
- After Note Syntax, those passes call `readNote` repeatedly; a library index is the right place for memoisation, not the pure module.

### Target

A library read model, provisionally `src/lib/stores/library.svelte.ts`:

- One subscription to active and trashed Notes.
- Selectors for `activeNotes`, `pageNotes`, `journalNotes`, `journalByDate`, `bookmarks`, `trashedNotes`, `noteBySlug`, `journalEntry`, `tagSummaries` and `tasks`.
- A memoised `syntaxFor(note)` cache, keyed by Note identity and `updatedAt`, invalidated when the snapshot changes.
- One error surface.
- `noteBySlug` excludes trashed Notes by default.
- CRUD stays in `db/notes.ts`; the index is a read model, not a second store.
- ADR-0002 stays intact: the Journal still has exactly one live editor.

### Steps

1. Add selector tests against the current database functions to lock behaviour before moving callers.
2. Introduce the library module with one subscription and selectors; keep the UI unchanged.
3. Migrate the Notes library, Tags index/detail, Bookmarks, Sidebar, JournalView/JournalDay, Tasks, Trash and the Note detail route.
4. Add the `readNote` cache and verify hot lists parse once per Note per change.
5. Render the library error once; move the active-Note rule into `noteBySlug`.
6. Remove the duplicated live queries and decide whether `listNotes`/`listTrashedNotes` remain as tested database helpers.
7. Run the full e2e suite, especially `smoke`, `journal`, `tasks`, `trash`, `import`, `rename` and `search-tags`.

### Grill 3 questions

1. One subscription over all Notes, or separate active/trashed subscriptions? Recommended: one `toArray()` snapshot with derived buckets; simpler invalidation and the dataset is local.
2. Module shape: a Svelte rune module, a class, or plain functions over an index object? Recommended: continue the `$state` module pattern already used by `notesState`.
3. Cache key and invalidation: `id:updatedAt`, markdown string, or WeakMap? Recommended: `id:updatedAt`, dropping entries absent from the new snapshot.
4. Selector API: exported derived runes, or functions over one library object? Recommended: one module with derived getters and pure selector functions where possible.
5. Replace `notesState` outright, or keep a compatibility alias? Recommended: replace it and update imports; no shim.
6. Where does the error surface render? Recommended: one library-level banner visible on the library, tags, bookmarks and trash routes.
7. Does Trash share the same snapshot? Recommended: yes; it is the review’s recommendation and removes the second live query.
8. Does the Note detail route become reactive? Recommended: yes, resolving through `library.noteBySlug`; keep a one-shot fallback only if routing requires it.
9. Should search consume the library index? Recommended: pass Notes into `searchNotes` unchanged for now; ranking is not the index’s concern.
10. Does this need an ADR? Recommended: only if the grilling fixes a hard-to-reverse boundary such as “the library owns the only subscription and the only Note Syntax cache”. If so, record ADR-0005 rather than burying it in code.

## Candidate 9 — Create a Page Note from the `[[` picker

> Implemented 2026-12-07. This section records the design that replaced the parked 5–7 slot.

### Current evidence

- The picker’s Create option only appeared when the filtered list was empty, so typing `Kitchen` with `Kitchen Sink` present offered no way to create `Kitchen`.
- The existing create path already wrote the Page Note asynchronously and inserted the link without navigating; the gap was when the option appeared.
- Exact Title matches were not distinguished from prefix matches.
- Slugs strip punctuation and collapse whitespace, so `Kitchen Sink!` could create a near-duplicate at `kitchen-sink-2`.

### Target

- Add a pure planner, `src/lib/editor/noteLinkPlan.ts`, that receives the active Notes, the typed query and a title accessor.
- Offer Create when the trimmed query is non-empty and no active Page Note matches by exact Title (case-insensitive) or by Slug.
- A Slug match counts as the existing Page Note, is pinned first and suppresses Create; the result disables CodeMirror’s label filter so a Title that does not textually match the query still appears.
- Keep existing Note matches first and Create last. Enter links the best existing match; Create is the default only when it is the sole option. The list wraps, so one Up from the first match reaches Create.
- Create a normal Page Note through `createPageNote`, then replace the original `[[Title` token. On failure, leave the typed text and show a Notice. Guard the async insertion against intervening edits and a closed editor.

### Tests

- `noteLinkPlan.spec.ts` covers no match, partial match, exact Title, Slug equivalence, Journal exclusion, the 40-candidate cap and an empty query.
- `e2e/links.spec.ts` covers partial-match Create (one Up), no-match default Create, exact-Title suppression and the Slug guard (`Kitchen Sink!` links `Kitchen Sink`, no `kitchen-sink-2`).

## Cross-cutting constraints

- Markdown remains canonical (ADR-0001); no storage schema change.
- No new Markdown features or grammar changes (ADR-0004).
- `noteSyntax` stays pure and uncached; memoisation belongs to Candidate 3.
- One live Journal editor remains (ADR-0002).
- Attachments remain IndexedDB Blobs referenced by stable Markdown paths (ADR-0003).
- Keep the existing e2e suite unchanged; it is the regression net for these refactors.
- Do not mix a candidate with unrelated cleanup. Commit per candidate.

## Verification

After each candidate:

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

### Local e2e harness

If another Vite dev server is already running for this project, Playwright’s webServer command can fail with “Found another Vite dev process”. Start a disposable server on the e2e port instead; Playwright reuses it:

```sh
nohup env NO_PROXY='*' ./node_modules/.bin/vite dev --port 4173 --host 127.0.0.1 --bypass-lock \
  > /tmp/my-notes-vite-e2e.log 2>&1 & echo $! > /tmp/my-notes-vite-e2e.pid
for i in $(seq 1 90); do curl -sf -o /dev/null http://127.0.0.1:4173/ && break; sleep 1; done
NO_PROXY='*' npx playwright test e2e/links.spec.ts e2e/rename.spec.ts e2e/bookmarks.spec.ts e2e/search-tags.spec.ts e2e/journal.spec.ts
rc=$?
kill "$(cat /tmp/my-notes-vite-e2e.pid)" 2>/dev/null || true
exit $rc
```

Omit `--workers=1` for the focused set; the `[[` race is fixed. Run serially only when diagnosing unrelated flakes. Do not kill the user’s existing dev server on 5173.

## Acceptance checklist

- [x] Candidate 2 owns Note title, href, kind label, excerpt and tags; no duplicated `noteHref` remains.
- [x] Candidate 4 has one attachment reference parser and one render adapter; editor HTML is sanitized.
- [x] Candidate 3 has one subscription, working selectors, a memoised Note Syntax cache, a visible error surface and an active-only `noteBySlug`.
- [x] Each candidate was grilled before implementation and `CONTEXT.md` reflects resolved terms.
- [x] [ADR-0005](./adr/0005-library-read-model.md) records the library read model and passes the three-part ADR test.
- [x] The `[[` picker accepts Enter immediately after the options appear; the links e2e asserts the saved Markdown, no residue, no duplicate Note and the Backlink.
- [x] Candidate 9 offers Create for non-existing Page Note Titles or Slugs, keeps existing matches first, creates in the background and leaves the typed text on failure.
- [x] Internal Note links open in the current tab; external, protocol-relative and attachment/document links open in a new tab.
- [x] `npm run check`, `npm run lint`, `npm run test:unit -- --run`, full e2e and `npm run build` pass.

## Next session

No planned task remains. The remaining [Known gaps](#known-gaps) are optional follow-ups. If one is promoted, use the same per-change pattern: confirm behaviour first, add a regression, run the focused e2e set in parallel followed by the full suite and build, then update this plan.

## Grilling log

Record decisions here as the sessions resolve them.

### Candidate 2

- Sequence: Candidate 2 → Candidate 4 → Candidate 3.
- Module: `src/lib/utils/noteSummary.ts`.
- Exports: `noteTitle`, `noteHref`, `noteKindLabel`, `summariseNote`.
- Options: `summariseNote(note, { syntax?, excerptLength? })`.
- Labels: `Page note` / `Journal entry`.
- Search ownership: delete `getNoteTitle`/`getNoteHref` from `search.ts` and update imports.
- `kindLabel`: lives in `noteSummary.ts` for now; revisit with the presentation refactor.
- Status: implemented and verified (see Progress).

### Candidate 4

- Render API confirmed: DOM-returning `renderAttachment(path, options): HTMLElement`.
- Async contract confirmed: synchronous stable wrapper, filled asynchronously with the card/image/broken state.
- Replace callback confirmed: `options.onReplace?: (path: string) => void`.
- Sanitization confirmed: shared `renderMarkdownHtml` in `src/lib/utils/markdownHtml.ts`, using `marked` + DOMPurify for preview and editor output.
- Malformed paths confirmed: parser returns `undefined`; renderer falls back to the broken card.
- Reference helper confirmed: `findReferencedAttachmentIds` lives in the attachment reference module and composes `readNote`.
- Print confirmed: no separate renderer; print inherits `MarkdownPreview`.
- ADR confirmed: none. ADR-0003 already fixes attachment storage; this seam is reversible.
- Status: implemented and verified (see Progress).

### Candidate 3

- Subscription confirmed: one `db.notes.toArray()` snapshot with active, page, journal, bookmark and trashed buckets.
- Module shape confirmed: `src/lib/stores/library.svelte.ts` exporting one `library` object with getter properties, plus pure selector helpers for tests.
- Cache confirmed: internal `Map<id:updatedAt, NoteSyntax>`, pruned to the current snapshot; `library.syntaxFor(note)` is the only accessor.
- Selector surface confirmed: one `library` object with bucket getters, `journalByDate` as a `ReadonlyMap`, and `tagSummaries`/`tasks` moved into the index.
- `notesState` confirmed: replace it outright with `library`/`startLibrary`; update all imports.
- Error surface confirmed: one library-error banner in `src/routes/+layout.svelte`.
- Note detail route confirmed: resolve reactively through `library.noteBySlug`; the mounted editor keeps its local draft; active-only by default.
- Search integration confirmed: `searchNotes` accepts an optional `syntaxFor(note)` accessor; the library passes its cache.
- ADR confirmed: add ADR-0005 — the library is the app’s read model over Notes.
- Status: implemented and verified (see Progress).

### Candidate 9

- Trigger confirmed: Create appears whenever the trimmed query is not an active Page Note by exact Title (case-insensitive) or by Slug. Partial matches do not suppress it; Journals and Trashed Notes do not count as existing.
- Ordering confirmed: existing Note matches first, Create last. Enter links the best match; Create is the default only when nothing matches. The list wraps, so one Up from the first match reaches Create.
- Slug guard confirmed: `Kitchen Sink!` counts as `Kitchen Sink` and links the existing Note instead of creating `kitchen-sink-2`.
- Creation confirmed: write the Page Note first, then insert the link. The wait is local and has no dialog or navigation.
- Failure confirmed: leave `[[Title` untouched and show a Notice; never insert a link to a missing Page Note. Guard the async insertion against intervening edits and a closed editor.
- Module confirmed: a pure `planNoteLink` planner plus the existing completion source.
- ADR confirmed: none; this is reversible picker behaviour.
- Status: implemented and verified (see Progress).
