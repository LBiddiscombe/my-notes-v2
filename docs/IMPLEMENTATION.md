# Implementation Status

**Updated:** 2026-12-08
**Branch:** `main`
**Current milestone:** M4, M4.1 (spec compliance) and the post-M4 attachment polish are complete; M5 is optional. Note Syntax architecture migration is underway: Step 1 (module + tests) is complete.

## Done

### M1 — Foundation & Notes

- SvelteKit 3 SPA, Svelte 5 runes, Tailwind 4, CodeMirror 6, Dexie 4.
- App shell, responsive sidebar, compact calendar.
- Page Notes with autosave, inline tags, tag filtering and bookmarks.
- Title rename → slug update → internal link rewrite, with Undo.
- WYSIWYG Markdown editor, slash commands, `Cmd/Ctrl+Enter` task cycling.
- Single-day Journal with date routes and persistence.
- v1 Dexie JSON import: preview, Space→Tag, HTML→Markdown, journals, bookmarks, links, images, idempotency and undo.
- Attachment Blob store, SHA-256 dedupe, stable paths and Blob URL rendering.
- Full ZIP backup/restore with attachments and a pre-restore backup.
- Fresh databases seed a Welcome note and a linked Kitchen Sink note demonstrating every renderer feature, with a sample image and file attachment.

### M2 — Windowed Journal

- One long date-ordered journal document.
- One live CodeMirror editor for the focused day.
- Read-only Markdown previews for all other days.
- Click a day to edit; previews are clickable and task checkboxes remain interactive.
- Infinite scroll over a date window: starts ±14 days, extends by 30 days.
- Calendar jump resets the window around the selected date.
- Scroll anchoring on editor/preview hand-off.
- Click-to-edit focuses the new editor and places the caret at the clicked point.
- Scroll anchoring follows the clicked point while the active day and neighbouring previews settle.
- Every day keeps the same minimum writing area as a preview, focused editor or empty placeholder.
- Read-only previews use `marked` + lazily imported DOMPurify, with attachment image resolution.
- Global search command palette: instant ranked title/date/tag/body matches, snippets, keyboard navigation and `Cmd/Ctrl+K`.
- Tags view with counts, tag detail pages, related-tag narrowing and Notes tag filters using AND.
- Tag rename/delete with an affected-note preview, rewriting Markdown outside code, links and URLs.
- Notes list supports `?q=` search results and multi-tag `?tags=` filtering.
- Bookmarks view with note cards, bookmark removal and a compact sidebar section.
- The command palette is reachable from the sidebar trigger and the mobile header; the calendar hides on short screens to leave room for lists.
- `[[` internal-link picker inserts Markdown links; unmatched queries offer creating a Page Note.
- Page Notes show derived Backlinks from other notes.
- Attachment upload via paste, drag/drop and `/image` / `/file` pickers; content-hash deduplicated (identical files share one attachment, while different content gets a new id even with the same filename).
- Images use an editor-only pill with Actual/10/25/50/100 width presets and left/centre/right alignment, stored in the attachment URL query.
- PDF and file attachments render as file cards that open their local Blob.
- Missing attachments render as a broken-file card.
- Markdown ZIP export: `notes/`, `journal/`, referenced attachments and `mynotes-metadata.json`.
- Mermaid fenced blocks render as SVG in read-only previews.

### M3 — Tasks

- Task parsing from Note Syntax (`readNote`): checklist lines with `-`/`*`/`+`, nesting, `@due(...)` and `@completed(...)`, fenced-code exclusion and CRLF handling.
- Derived tasks from active Notes with source Note, Tags and Planned Day.
- Bucket (`today` / `upcoming` / `no-date` / `completed`), overdue and carried-over helpers.
- Tasks view (`/tasks`): Today groups (Overdue, Due today, Planned today, Carried over) with Upcoming shown beneath them by default, plus dedicated Upcoming, No date, and Completed filters (Any time / 7 days / 30 days).
- Tag filter uses AND across the Tags of the containing Notes; Show completed reveals dated completed tasks and a Completed today group, including tasks completed from earlier days or undated tasks.
- Task rows link back to their Note, show Planned/Due/Completed badges and toggle completion from the view.
- Due Date and Completed Date pickers in each task row, with Clear actions.
- Typing `@` on a task line offers Today / Tomorrow / In 3 days / In a week plus a custom Due Date dialog. `@` no longer opens the Internal Link picker; `[[` is the link trigger.
- Reschedule a carried-over task to another Journal day: the Markdown line is moved transactionally, the target entry is created when missing, and the source entry is deleted if it becomes empty.
- Add Task dialog appends a new `- [ ]` task to a chosen future Journal day.
- Task grouping, bucket, filter and carried-over unit tests, plus 10 Tasks e2e tests.

### M4 — Safety & Polish

- Trash with soft delete from both Page Notes and Journal Entries, plus an Undo notice.
- `/trash` lists deleted Notes with type, excerpt and deletion time; Restore, Delete forever and Empty Trash.
- Permanent delete and Empty Trash remove Attachments no remaining Note references, including Notes still in Trash.
- Notes deleted more than 30 days ago are purged on app start.
- 4 database unit tests for soft delete, restore, permanent delete, expiry and attachment GC, plus 4 Trash e2e tests.
- Dexie `settings` table (schema v3) for app preferences and the last backup time.
- Persistent storage is requested once on first run; Settings shows persisted status, usage and quota.
- Every successful full backup records its time; Settings shows the last backup.
- The sidebar and Settings show a non-blocking reminder when there has been no backup in 7 days.
- Backups now include settings, while browser-local settings (backup time, storage request) are preserved on restore.
- 5 settings database tests and 4 backup-reminder unit tests, plus 2 Settings e2e tests.
- Light, dark and system themes, persisted in `settings` and mirrored to localStorage for a flash-free first paint.
- Tailwind's `dark:` variant and editor CSS variables follow `data-theme`, and system mode reacts to device changes.
- Theme picker in Settings; 3 theme unit tests and 1 theme e2e test.
- Print actions on Page Notes and Journal Entries.
- Print stylesheet hides the sidebar, mobile header, note chrome, actions and backlinks, forces a light page and expands the CodeMirror content.
- Printing uses a full static Markdown render instead of the CodeMirror viewport, so long notes, off-screen images and Mermaid diagrams survive.
- The journal prints only the day whose Print action was used.
- 2 print e2e tests covering the actions, print-media chrome, single-day isolation, images and Mermaid.
- Web app manifest with notebook icons, install metadata, theme colours and an Apple touch icon.
- Service worker precaches the built app shell, runtime-caches development assets, falls back to the cached shell for navigation and cleans up old caches on activation.
- Settings captures `beforeinstallprompt`, shows an Install My Notes action when available, and otherwise explains browser or iOS installation.
- 3 PWA e2e tests: manifest and icons, offline reload, and Settings install guidance; the production build was manually accepted offline, including navigation to an unvisited route.
- v1 imports now validate the Dexie manifest before conversion: malformed files are rejected with the filename and reason, with no database writes.
- Individual malformed Note rows become import failures instead of aborting the run; duplicate Journal Dates and already-imported Notes are skipped with reasons.
- Import previews report imported, skipped, warnings and failures, and downloads a Markdown report from the preview or completed import.
- Full backup restore validates `database.json` and every attachment path before downloading the pre-restore backup or touching current data.
- 14 import and backup unit tests for validation, duplicate handling, reporting, attachment checks and transaction rollback.
- 7 import/backup e2e tests, including the downloadable report, a rejected v1 backup leaving the database untouched, and a rejected full backup leaving notes unchanged.
- Mobile review improved Note cards, dialogs, Task date editors, action touch targets and the drawer.
- Dialogs stay inside short viewports and scroll internally; the drawer has a close button, responds to Escape and closes after creating a Note.
- 2 mobile e2e tests cover every main page at 320px, drawer behaviour, dialog bounds and horizontal overflow.
- Full M4 acceptance list passed from `docs/SPEC.md` §21.

### Post-M4 attachment polish

- Broken file and image references render as cards with a Replace action in Journal previews and the Page Note editor.
- Replacing a missing attachment stores the chosen file, rewrites every reference to its stable path and refreshes the note.
- A visible paperclip button in Page Notes and the active Journal day opens the attachment picker outside slash commands.
- Images use one editor-only hover pill for Actual/10/25/50/100 width presets and left/centre/right alignment. Presentation is stored in the attachment URL as `?w=…&a=…`; read-only and print show the result without controls. Legacy `<img width height data-align>` tags still render as before.
- Inserted attachments leave the caret on the next line so the rendered image appears immediately.
- Image presentation parser/unit tests and an attachment e2e test cover the presets and persisted query.

### M4.1 — Spec compliance

- Global `Cmd/Ctrl+N` opens the New Note dialog and never stacks it on another modal.
- Autosave uses the 500 ms debounce from the SPEC and flushes on editor blur, tab hide, route change and destroy.
- Attachment MIME types are normalised on upload and import; only a safe image allowlist renders inline.
- Dangerous and unknown file types render as download-only cards instead of clickable Blob URLs.
- Every dialog uses a shared focus trap: Tab stays inside, and focus returns to the opener on close.
- The production build has a practical CSP, and the theme bootstrap now loads from an external pre-paint script.
- The v1 import preview shows Bookmark counts and slug collisions with their resolved slugs.
- 5 attachment MIME unit tests, 1 slug-collision unit test and 5 new e2e tests cover the phase. The suite is now 97 unit tests and 52 e2e tests.
- Two SPEC requirements were removed instead of implemented: `Cmd/Ctrl+I` italic and the Notes Title A–Z sort toggle.

## Security header check-in (2026-12-08)

- Added Vercel response headers in `vercel.json`: `frame-ancestors 'none'` (header-enforced because SvelteKit omits it from the `<meta>` CSP), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, a restrictive `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Resource-Policy: same-origin`.
- Tightened the production CSP with `frame-src 'none'` and `script-src-attr 'none'`.
- `npm run build` now runs both `scripts/check-csp.mjs` and `scripts/check-security-headers.mjs`; `npm run check:headers` checks the Vercel headers on their own.
- Local verification: `npm run check` (0 errors), `npm run lint`, `npm run test:unit -- --run` (114 passed), the full Playwright suite (58 passed) and `npm run build` (CSP and header checks passed).
- **Status: checked in as `ae8df45` but not yet published.** Production verification is pending the first Vercel deploy. After deploying, confirm the response headers on `/` and an immutable asset:
  ```sh
  curl -sI https://<deployment>/ | grep -iE 'content-security-policy|x-frame-options|x-content-type-options|referrer-policy|permissions-policy|cross-origin-(opener|resource)-policy'
  ```
  Also check DevTools → Console for CSP violations, then re-test the editor, attachments, Mermaid, an offline reload and the install prompt.
- `style-src 'unsafe-inline'` remains intentional: CodeMirror and Mermaid inject styles at runtime. `X-XSS-Protection` is intentionally omitted as obsolete; HSTS is left to Vercel's edge default.

## M4 — Safety & Polish plan

Ordered so each step ships independently and ends with checks plus tests. Steps 1–7 are complete.

### 1. Trash, permanent delete and attachment GC

- [x] Soft delete from a Page Note and a Journal Entry, with an Undo notice.
- [x] `/trash` list: title/date, deletion date, Restore, permanent delete and Empty Trash.
- [x] Auto-purge Notes deleted more than 30 days ago on app start.
- [x] Run `cleanupOrphanAttachments()` after permanent delete, Empty Trash and expiry. Trashed Notes count as references, so only attachments unreferenced by any remaining Note (including Trash) are removed.
- [x] Unit tests for soft delete, restore, permanent delete with attachment GC, and expiry.
- [x] E2E: delete → Trash → restore; permanent delete removes an unreferenced attachment.

### 2. Settings table, persistent storage and backup reminder

- [x] Add a Dexie `settings` table (version 3) for theme and `lastBackupAt`.
- [x] Request `navigator.storage.persist()` on first run; show persisted status, usage and quota in Settings.
- [x] Record the time of each successful full backup.
- [x] Show a non-blocking reminder when the last backup is older than 7 days (or none exists).

### 3. Theme control

- [x] Light / dark / system modes, persisted in `settings`, applied before first paint.
- [x] Settings control and accessible names; system remains the default.

### 4. Print / PDF

- [x] Print action for a Page Note and the focused Journal day.
- [x] `@media print` stylesheet hides sidebar, chrome and editing handles, and keeps content readable on paper.

### 5. PWA

- [x] Web app manifest with icons, theme colours and install metadata.
- [x] Service worker precaching the offline app shell; navigation fallback.
- [x] Install prompt surfaced from Settings when available.
- [x] E2E: manifest and icons, service-worker activation and offline reload; production offline navigation manually accepted.

### 6. Import validation and report

- [x] Reject malformed manifests and backups with a clear message and no writes.
- [x] Downloadable import report listing imported, skipped, warnings and failures.
- [x] E2E: a deliberately failing import leaves the database untouched.

### 7. Mobile polish and M4 acceptance

- [x] Review small-screen sidebar, dialogs, task rows, Trash and Settings.
- [x] Run the full M4 acceptance list from `docs/SPEC.md` §21.

### M4 acceptance results

- Delete a Note and restore it from Trash: passed (`e2e/trash.spec.ts`).
- Purge a Note and remove its unreferenced Attachments: passed (`e2e/trash.spec.ts`).
- Installable PWA, offline reload and offline navigation fallback: passed (`e2e/pwa.spec.ts` and a production preview check).
- Print a Note with chrome hidden and readable content: passed (`e2e/print.spec.ts`).
- Failed v1 import and malformed backup leave the database untouched: passed (`e2e/import.spec.ts`, `e2e/backup.spec.ts`).

## Post-M4 follow-ups

All three planned follow-ups are complete:

- [x] Broken-attachment repair/replace action.
- [x] Richer attachment insertion affordances (visible toolbar button outside slash commands).
- [x] Preset image sizing and alignment from an editor-only hover pill.

M5 candidates: Snippets and a Timer.

### Architecture — Note Syntax (Step 1 complete)

- [ADR-0004](./adr/0004-note-syntax.md) records one pure Note Syntax model for reading and rewriting Markdown.
- [`src/lib/noteSyntax/`](../src/lib/noteSyntax) is built on Lezer GFM and exposes `readNote` plus pure edit functions that return the next Markdown and minimal text changes.
- 19 Note Syntax unit tests cover title, tags, links, attachments, tasks, plain text, edits, no-ops, CRLF, change round-trips and the Kitchen Sink golden note. The unit suite is now 116 tests.
- The module is intentionally inert: no call site uses it yet, so user-visible behaviour is unchanged.
- Next step is Phase A in [`docs/NOTE-SYNTAX-PLAN.md`](./NOTE-SYNTAX-PLAN.md): switch read-only call sites to adapters over `readNote`.

## M4.1 — Spec compliance plan (complete)

Agreed after the 2026-12-06 docs audit. Two SPEC requirements were removed instead of implemented: `Cmd/Ctrl+I` italic and the Notes Title A–Z sort toggle.

Ordered so each step ships independently and ends with checks plus tests. All steps are complete.

### 1. Shortcut and autosave fidelity

- [x] Add global `Cmd/Ctrl+N` to open the New Note dialog; do not trigger it while another dialog is open.
- [x] Align the autosave debounce to 500 ms and flush pending saves on editor blur and tab hide, as well as route change and destroy.
- [x] Add unit/e2e coverage for the shortcut and flush behaviour.

### 2. Attachment safety

- [x] Validate MIME types on upload and import, and keep only a safe inline image allowlist.
- [x] Render dangerous or unknown file types as download-only cards instead of clickable Blob URLs.
- [x] Add unit/e2e coverage for MIME normalisation and download-only attachments.

### 3. Dialog focus management

- [x] Add a shared focus-trap action for every dialog: Tab containment, Escape handling and focus restoration to the opener.
- [x] Apply it to New Note, Add Task, Due Date, Trash and Tag rename/delete dialogs.
- [x] Add an e2e test for Tab containment and focus restoration.

### 4. Security headers

- [x] Add a practical CSP for the static app: self assets, hashed inline scripts, and blob/data images.
- [x] Move the theme bootstrap to an external pre-paint script so `script-src` does not need `'unsafe-inline'`.
- [x] Add `frame-src 'none'` and `script-src-attr 'none'` to the production CSP.
- [x] Enforce response headers in `vercel.json`: frame denial, nosniff, referrer, permissions, COOP and CORP.
- [x] Enforce `frame-ancestors 'none'` with a response header because SvelteKit omits it from the `<meta>` CSP.
- [x] Add build-level CSP and security-header checks that run as part of `npm run build`.

### 5. Import preview fidelity

- [x] Add a Bookmark count to the v1 import preview.
- [x] List slug collisions and the resolved slug for each affected Page Note.
- [x] Add unit/e2e coverage for the new preview counts and collision report.

### 6. Verification and handoff

- [x] Run `npm run check`, `npm run lint`, `npm run test:unit -- --run`, `NO_PROXY='*' npm run test:e2e`, `npm run build`.
- [x] Update the README and this document when the phase is complete.

## Key files

- `CONTEXT.md` — glossary.
- `docs/SPEC.md` — requirements and milestones.
- `docs/adr/` — three hard-to-reverse decisions.
- `src/lib/components/JournalView.svelte` — date window, infinite scroll, active date.
- `src/lib/components/JournalDay.svelte` — one day, active editor or read-only preview.
- `src/lib/components/MarkdownPreview.svelte` — sanitized preview, task toggles, attachment URLs.
- `src/lib/utils/search.ts` — ranked global search and snippets.
- `src/lib/utils/noteSummary.ts` — Note title, link, excerpt, Tags and kind label for cards and pickers.
- `src/lib/utils/tags.ts` — tag summaries and AND filters.
- `src/lib/utils/backlinks.ts` — derived Backlinks from Note Syntax internal links.
- `src/lib/utils/imagePresentation.ts` — image presentation parsing/URL rewriting, the editor hover pill and legacy pixel sizing.
- `src/lib/utils/attachmentCards.ts` — shared attachment file card, download-only card and missing-attachment repair card.
- `src/lib/utils/attachmentTypes.ts` — MIME normalisation, inline image allowlist and safe-open policy.
- `src/lib/attachments/reference.ts` — stable attachment path parsing/formatting and referenced ids.
- `src/lib/attachments/render.ts` — shared image, file, link and broken attachment renderer.
- `src/lib/utils/markdownHtml.ts` — `marked` plus DOMPurify HTML for preview, editor and print.
- `src/lib/noteSyntax/` — pure Note Syntax reader/writer over Lezer GFM, used by every Markdown call site.
- `docs/NOTE-SYNTAX-PLAN.md` — Note Syntax migration progress, next session and acceptance checklist.
- `docs/architecture-review-2026-12-06.html` — point-in-time architecture review that seeded the Note Syntax, Note summary, library-index and attachment-renderer candidates.
- `docs/ARCHITECTURE-REVIEW-PLAN.md` — follow-through plan for the review’s Strong candidates.
- `docs/adr/0004-note-syntax.md` — the one Markdown read/write model decision.
- `src/lib/utils/tasks.ts` — task Planned Day, buckets, grouping, filters and carried-over rules.
- `src/routes/tasks/+page.svelte` — Today/Upcoming/No date/Completed filters, tag filter, completion toggles and rescheduling.
- `src/lib/components/TaskRow.svelte` — one task row with badges, Note link, checkbox and date pickers.
- `src/lib/components/AddTaskDialog.svelte` — append a task to a future Journal day.
- `src/lib/db/tasks.ts` — transactional reschedule and add-to-Journal actions.
- `src/lib/db/seed.ts` — default Welcome/Kitchen Sink notes and sample attachments.
- `src/lib/db/seed/kitchen-sink.md` — the seeded renderer tour, with attachment/date placeholders.
- `src/lib/editor/extensions/wysiwygMarkdown/dueDates.ts` — the `@` Due Date completion and custom-picker hand-off.
- `src/lib/db/tags.ts` — tag rename/delete transactions.
- `src/lib/db/attachments.ts` — attachment dedupe, lookup, Blob URLs and file cards.
- `src/lib/db/notes.ts` — Note CRUD, rename, soft delete, restore, permanent delete and Trash expiry.
- `src/lib/db/settings.ts` — key/value settings, last backup time and local-only setting keys.
- `src/lib/stores/settings.svelte.ts` — live last-backup state and theme preference.
- `src/lib/stores/library.svelte.ts` — one Note subscription, derived buckets and the Note Syntax cache.
- `src/lib/utils/librarySelectors.ts` — pure Note bucket, tag summary and task selectors.
- `src/lib/utils/storage.ts` — persistent-storage request, storage status/quota and byte formatting.
- `src/lib/utils/backupStatus.ts` — 7-day backup reminder rule.
- `src/lib/utils/focusTrap.ts` — dialog Tab containment and focus restoration.
- `src/lib/utils/theme.ts` — theme values, system resolution, localStorage mirror and pre-paint application.
- `src/lib/utils/print.ts` — waits for previews, attachments and Mermaid before printing.
- `src/lib/utils/download.ts` — shared Blob download helper for backups and reports.
- `src/lib/stores/install.svelte.ts` — deferred install prompt, installed/standalone state and iOS detection.
- `src/service-worker/index.ts` — app-shell precache, runtime caching and offline navigation fallback.
- `static/manifest.webmanifest` — web app manifest and icon declarations.
- `static/icons/` — generated 192/512/maskable/Apple touch icons.
- `scripts/generate-icons.mjs` — redraws the favicon and PWA icons.
- `scripts/check-csp.mjs` — verifies the production CSP and external theme bootstrap after a build.
- `scripts/check-security-headers.mjs` — verifies the Vercel response headers, including header-enforced `frame-ancestors`.
- `vercel.json` — response security headers for the static deployment.
- `static/theme-init.js` — pre-paint theme bootstrap loaded from a CSP-safe external script.
- `src/app.html` — theme bootstrap link, manifest links and install metadata.
- `src/routes/layout.css` — `data-theme` dark variant and editor colour variables.
- `src/routes/settings/+page.svelte` — storage status, last backup and reminder.
- `src/routes/trash/+page.svelte` — Trash list, restore, permanent delete and Empty Trash.
- `src/lib/db/trash.spec.ts` — Trash and attachment-GC database tests.
- `src/lib/db/settings.spec.ts` — settings and storage-request tests.
- `src/lib/import/v1.spec.ts` — v1 manifest validation, per-Note failures, duplicate handling, reports and rollback.
- `src/lib/backup/backup.spec.ts` — backup manifest validation, attachment checks and no-write rejection.
- `e2e/trash.spec.ts` — delete, restore and permanent-delete flows.
- `e2e/settings.spec.ts` — storage status and backup-reminder flows.
- `e2e/theme.spec.ts` — theme selection, persistence and system changes.
- `e2e/print.spec.ts` — note and journal print actions and print-media layout.
- `e2e/pwa.spec.ts` — manifest, icons, service-worker activation and offline reload.
- `e2e/mobile.spec.ts` — 320px page overflow, mobile drawer and short-viewport dialogs.
- `src/lib/import/` — v1 Dexie parser, HTML→Markdown, preview/apply/undo.
- `src/lib/import/validation.ts` — per-row v1 Note validation with reportable failures.
- `src/lib/import/report.ts` — Markdown import report with imported, skipped, warnings and failures.
- `src/lib/backup/backup.ts` — full ZIP backup/restore and Markdown ZIP export.
- `src/lib/backup/manifest.ts` — backup manifest, attachment and import-batch validation before restore.
- `src/lib/db/db.ts` — Dexie v1→v3 schema (`notes`, `attachments`, `importBatches`, `settings`).

## Verification

```sh
npm run check
npm run lint
npm run test:unit -- --run
NO_PROXY='*' npm run test:e2e
npm run build
```

The `NO_PROXY='*'` prefix is only needed in this environment because a system proxy intercepts localhost.

`npm run build` also runs `scripts/check-csp.mjs` and `scripts/check-security-headers.mjs`, so a missing or weakened production CSP or Vercel security header fails the build.

## Handoff notes

- Read `README.md`, `CONTEXT.md`, `docs/SPEC.md` and the ADRs first.
- Note Syntax is built and tested but inert. Continue with `docs/NOTE-SYNTAX-PLAN.md` Step 3, Phase A; do not change its public interface without revisiting ADR-0004 and `CONTEXT.md`.
- Do not run parallel subagents on the same shared files (`db.ts`, `Editor.svelte`, `Sidebar.svelte`, `NoteEditor.svelte`, `JournalDay.svelte`).
- The windowed journal intentionally keeps exactly one live CodeMirror instance.
- The active journal editor uses `autoHeight`; previews use `content-visibility: auto` for off-screen days.
- Imported tasks preserve checked state and `@completed(YYYY-MM-DD)`; v1 Space tags are inserted as inline `#tags`.
- The theme bootstrap must stay in `static/theme-init.js`; an inline script would require `'unsafe-inline'` and fail the CSP check.
- `frame-ancestors` cannot be enforced from a `<meta>` CSP, so it must stay in the `Content-Security-Policy` response header in `vercel.json`.
- Attachment rendering is governed by `src/lib/utils/attachmentTypes.ts`: only the inline image allowlist renders in `<img>`, and unknown or dangerous file types stay download-only.
