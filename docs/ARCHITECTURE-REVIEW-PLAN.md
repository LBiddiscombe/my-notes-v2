# Architecture follow-up plan

**Source:** [December 2026 architecture review](./architecture-review-2026-12-06.html)
**Status:** All three remaining Strong candidates complete (2, 4, 3).
**Goal:** follow through on the review’s Strong candidates without reopening storage, Markdown semantics or the completed Note Syntax migration.

## Start here (next session)

The Strong-candidate work is complete. The only planned next task is the **`[[` Note link picker / library load race** under Known gaps below. Read that brief first, then these files:

1. `src/lib/editor/extensions/wysiwygMarkdown/noteLinks.ts`
2. `src/lib/stores/library.svelte.ts`
3. `src/lib/components/Editor.svelte` — completion registration and editor lifecycle.
4. `e2e/links.spec.ts` — the parallel regression.

Current state: Candidates 1–4 are complete and committed (latest code commit `e42e80c`; the known-gap document update is `528192e`). If `HEAD` differs, run `git log --oneline -10` and treat the newer commits as current. Do not re-implement Candidates 2–4; use their sections for rationale only.

Use the [local e2e harness](#local-e2e-harness) below. A normal `npm run test:e2e` can fail to start because the repo often has a Vite dev server running on port 5173; the harness starts a disposable server on 4173 with `--bypass-lock`.

Guardrails:

- Confirm which hypothesis holds before changing the completion or library lifecycle.
- Do not weaken existing e2e assertions. Adding a regression is allowed.
- If the fix is test-only, say so explicitly and still add the product-level regression described in the brief if possible.
- Update this plan’s Progress and Known gaps, then commit the fix separately.

## Progress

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

### In scope

- **Candidate 2 — Note summary and navigation module** (Strong).
- **Candidate 3 — Library index** (Strong).
- **Candidate 4 — Attachment reference and render module** (Strong).

### Parked

- **Candidate 5 — Note session rune** (Worth exploring). Strong testability win, but not part of this follow-through.
- **Candidate 6 — Typed editor command seam** (Worth exploring).
- **Candidate 7 — Page Note / Journal Entry discriminated union** (Worth exploring). If promoted, land it with Candidate 2 because both touch title/href branching.
- **Candidate 8 — Shared import/restore/export schema** (Speculative).
- The review’s four structural gaps. Fold the error surface and active-Note rule into Candidate 3; leave the restore entry point and coverage gaps for a later pass.

### Known gaps

- **`[[` Note link picker can race the library load.** See the detailed brief below before starting the next session.
- **Restore still has two entry points.** `restoreBackup()` and the lower-level `prepareRestore`/`applyRestore` pair offer different guarantees, and the page owns the pre-restore backup policy.
- **Settings liveQuery errors are still discarded.** The library error surface covers Notes, not the settings subscription.
- **Coverage still follows environment rather than risk.** ZIP creation and HTML→Markdown remain mostly e2e-only.

#### `[[` Note link picker / library load race

**Status:** known, pre-existing, not started.

**Symptom:** typing `[[Title` immediately after a route loads can leave the typed text in place instead of inserting `[Title](/notes/slug)`. The editor may show `[[Title` with an auto-inserted `]]`, or the picker may offer only “Create note” for a Note that already exists. The expected Backlink then does not appear.

**Reproduction:** `e2e/links.spec.ts` fails under parallel workers, while the full suite passes serially. The failure reproduced on the pre-Candidate-2 commit. The failing run left the Welcome Note Markdown as `[[Link Target\n]]` even though the Link Target Note existed in IndexedDB.

**Affected files:**

- `src/lib/editor/extensions/wysiwygMarkdown/noteLinks.ts` — reads `library.activeNotes`, builds the completion options and applies the link.
- `src/lib/stores/library.svelte.ts` — starts the one Notes subscription.
- `src/routes/+layout.svelte` — calls `startLibrary()` in `onMount`.
- `e2e/links.spec.ts` — the parallel regression.

**Hypotheses to confirm first:**

1. The completion runs before the library snapshot arrives, so `activeNotes` is empty and only the “Create note” option exists.
2. The note option is visible, but the completion is no longer active when Enter is pressed under load; Enter inserts a newline and the bracket-closing extension inserts `]]`.
3. The test observes a lingering tooltip from an earlier completion state rather than the live one.

**Next-session brief:**

1. Reproduce with the focused set and parallel workers:
   `NO_PROXY='*' npx playwright test e2e/links.spec.ts e2e/rename.spec.ts e2e/bookmarks.spec.ts e2e/search-tags.spec.ts e2e/journal.spec.ts`
2. Add temporary logging in `noteLinkCompletions` for `library.loading`, `library.activeNotes.length`, the candidate count, option labels and whether `apply` runs. Inspect the saved Markdown after the Enter key.
3. Choose a fix only after confirming which hypothesis holds:
   - gate note-link completion while `library.loading`, then reopen or defer;
   - make the editor wait for the library snapshot before accepting input;
   - or, if the completion is active but Enter is lost, address the CodeMirror interaction rather than the data.
4. Add a regression: type `[[Link Target` immediately after load and assert the Markdown becomes `[Link Target](/notes/link-target)`, only one Link Target Note exists, and the Backlink appears.
5. Re-run the focused set in parallel and the full e2e suite.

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

All three Strong candidates and their grilling checkpoints are complete. ADR-0005 records the library read model.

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

Omit `--workers=1` when reproducing the `[[` race; run serially when checking unrelated work. Do not kill the user’s existing dev server on 5173.

## Acceptance checklist

- [x] Candidate 2 owns Note title, href, kind label, excerpt and tags; no duplicated `noteHref` remains.
- [x] Candidate 4 has one attachment reference parser and one render adapter; editor HTML is sanitized.
- [x] Candidate 3 has one subscription, working selectors, a memoised Note Syntax cache, a visible error surface and an active-only `noteBySlug`.
- [x] Each candidate was grilled before implementation and `CONTEXT.md` reflects resolved terms.
- [x] [ADR-0005](./adr/0005-library-read-model.md) records the library read model and passes the three-part ADR test.
- [x] `npm run check`, `npm run lint`, `npm run test:unit -- --run`, full e2e and `npm run build` pass.

## Next session

Start with the **`[[` Note link picker / library load race** under Known gaps. It is a focused bug fix: confirm the hypothesis, fix the completion/load ordering, add the regression, then run the focused e2e set in parallel followed by the full suite and build. See [Start here](#start-here-next-session) for the read order and the local e2e harness.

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
