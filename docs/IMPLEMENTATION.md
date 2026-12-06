# Implementation Status

**Updated:** 2026-12-06
**Branch:** `main`
**Current milestone:** M3 complete; M4 next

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
- Global sidebar search: debounced, ranked title/date/tag/body matches, snippets, `Cmd/Ctrl+K`, and Journal Date results.
- Tags view with counts, tag detail pages, related-tag narrowing and Notes tag filters using AND.
- Tag rename/delete with an affected-note preview, rewriting Markdown outside code, links and URLs.
- Notes list supports `?q=` search results and multi-tag `?tags=` filtering.
- Bookmarks view with note cards, bookmark removal and a compact sidebar section.
- Sidebar search hides the calendar while active, and the calendar hides on short screens to leave room for lists.
- `[[` internal-link picker inserts Markdown links; unmatched queries offer creating a Page Note.
- Page Notes show derived Backlinks from other notes.
- Attachment upload via paste, drag/drop and `/image` / `/file` pickers; content-hash deduplicated (identical files share one attachment, while different content gets a new id even with the same filename).
- Images resize from a preview/editor handle and persist as HTML `<img width="…">`.
- PDF and file attachments render as file cards that open their local Blob.
- Missing attachments render as a broken-file card.
- Markdown ZIP export: `notes/`, `journal/`, referenced attachments and `mynotes-metadata.json`.
- Mermaid fenced blocks render as SVG in read-only previews.

### M3 — Tasks

- Task parser (`src/lib/utils/tasks.ts`): checklist lines with `-`/`*`/`+`, nesting, `@due(...)` and `@completed(...)`, fenced-code exclusion and CRLF handling.
- Derived tasks from active Notes with source Note, Tags and Planned Day.
- Bucket (`today` / `upcoming` / `no-date` / `completed`), overdue and carried-over helpers.
- Tasks view (`/tasks`): Today groups (Overdue, Due today, Planned today, Carried over) with Upcoming shown beneath them by default, plus dedicated Upcoming, No date, and Completed filters (Any time / 7 days / 30 days).
- Tag filter uses AND across the Tags of the containing Notes; Show completed reveals dated completed tasks and a Completed today group, including tasks completed from earlier days or undated tasks.
- Task rows link back to their Note, show Planned/Due/Completed badges and toggle completion from the view.
- Due Date and Completed Date pickers in each task row, with Clear actions.
- Typing `@` on a task line offers Today / Tomorrow / In 3 days / In a week plus a custom Due Date dialog. `@` no longer opens the Internal Link picker; `[[` is the link trigger.
- Reschedule a carried-over task to another Journal day: the Markdown line is moved transactionally, the target entry is created when missing, and the source entry is deleted if it becomes empty.
- Add Task dialog appends a new `- [ ]` task to a chosen future Journal day.
- 27 unit tests in `src/lib/utils/tasks.spec.ts`, plus 7 Tasks e2e tests.

## Post-M3 follow-ups

M3 is complete. Follow-ups for later milestones:

- Broken-attachment repair/replace action.
- Richer attachment insertion affordances (visible toolbar button outside slash commands).
- Drag handles for resizing images beyond width.
- **M4 (Safety & Polish): attachment garbage collection.** `cleanupOrphanAttachments()` exists but currently only runs after import undo. Wire it into permanent note deletion/purge, and decide whether removing the last Markdown reference should also prune immediately. Until then, removing a reference leaves the attachment row and Blob in IndexedDB.

## Key files

- `CONTEXT.md` — glossary.
- `docs/SPEC.md` — requirements and milestones.
- `docs/adr/` — three hard-to-reverse decisions.
- `src/lib/components/JournalView.svelte` — date window, infinite scroll, active date.
- `src/lib/components/JournalDay.svelte` — one day, active editor or read-only preview.
- `src/lib/components/MarkdownPreview.svelte` — sanitized preview, task toggles, attachment URLs.
- `src/lib/utils/search.ts` — ranked global search and note links/snippets.
- `src/lib/utils/tags.ts` — tag summaries, AND filters and safe tag rewriting.
- `src/lib/utils/backlinks.ts` — internal-link parsing and derived Backlinks.
- `src/lib/utils/markdownImages.ts` — rewrites image references to sized HTML.
- `src/lib/utils/tasks.ts` — task parsing, Planned Day, buckets, grouping, date edits and carried-over rules.
- `src/routes/tasks/+page.svelte` — Today/Upcoming/No date/Completed filters, tag filter, completion toggles and rescheduling.
- `src/lib/components/TaskRow.svelte` — one task row with badges, Note link, checkbox and date pickers.
- `src/lib/components/AddTaskDialog.svelte` — append a task to a future Journal day.
- `src/lib/db/tasks.ts` — transactional reschedule and add-to-Journal actions.
- `src/lib/db/seed.ts` — default Welcome/Kitchen Sink notes and sample attachments.
- `src/lib/db/seed/kitchen-sink.md` — the seeded renderer tour, with attachment/date placeholders.
- `src/lib/editor/extensions/wysiwygMarkdown/dueDates.ts` — the `@` Due Date completion and custom-picker hand-off.
- `src/lib/db/tags.ts` — tag rename/delete transactions.
- `src/lib/db/attachments.ts` — attachment dedupe, lookup, Blob URLs and file cards.
- `src/lib/import/` — v1 Dexie parser, HTML→Markdown, preview/apply/undo.
- `src/lib/backup/backup.ts` — full ZIP backup/restore and Markdown ZIP export.
- `src/lib/db/db.ts` — Dexie v1→v2 schema (`notes`, `attachments`, `importBatches`).

## Verification

```sh
npm run check
npm run lint
npm run test:unit -- --run
NO_PROXY='*' npm run test:e2e
npm run build
```

The `NO_PROXY='*'` prefix is only needed in this environment because a system proxy intercepts localhost.

## Handoff notes

- Read `README.md`, `CONTEXT.md`, `docs/SPEC.md` and the ADRs first.
- Do not run parallel subagents on the same shared files (`db.ts`, `Editor.svelte`, `Sidebar.svelte`, `NoteEditor.svelte`, `JournalDay.svelte`).
- The windowed journal intentionally keeps exactly one live CodeMirror instance.
- The active journal editor uses `autoHeight`; previews use `content-visibility: auto` for off-screen days.
- Imported tasks preserve checked state and `@completed(YYYY-MM-DD)`; v1 Space tags are inserted as inline `#tags`.
