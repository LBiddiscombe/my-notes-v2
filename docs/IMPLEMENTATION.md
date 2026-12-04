# Implementation Status

**Updated:** 2026-12-04
**Branch:** `main`
**Current milestone:** M2 in progress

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

## Remaining M2 work

Recommended order and file ownership:

1. **Global search results + Tags view**
   - New search index/results surface.
   - `src/routes/tags`, `src/routes/tags/[tag]`, `src/routes/notes/+page.svelte`, `src/lib/components/Sidebar.svelte`.
   - Current basic search filters the sidebar and the Notes list has tag chips.

2. **Internal link picker + Backlinks**
   - `[[` and `@` pickers in the editor.
   - Derived backlink index.
   - `src/lib/editor/extensions`, `src/lib/utils/markdown.ts`, note/journal headers.

3. **Bookmarks view**
   - `src/routes/bookmarks/+page.svelte`.
   - Stars already exist on Page Notes and Journal Entries.

4. **Attachment upload**
   - Drag/drop, paste, slash commands and image resizing.
   - `src/lib/components/Editor.svelte`, `src/lib/db/attachments.ts`, slash completions.

5. **Markdown ZIP export**
   - `src/lib/backup/backup.ts`, `src/routes/settings/backup/+page.svelte`.
   - `database.json` + attachments already exist for the full backup.

## Key files

- `CONTEXT.md` — glossary.
- `docs/SPEC.md` — requirements and milestones.
- `docs/adr/` — three hard-to-reverse decisions.
- `src/lib/components/JournalView.svelte` — date window, infinite scroll, active date.
- `src/lib/components/JournalDay.svelte` — one day, active editor or read-only preview.
- `src/lib/components/MarkdownPreview.svelte` — sanitized preview, task toggles, attachment URLs.
- `src/lib/import/` — v1 Dexie parser, HTML→Markdown, preview/apply/undo.
- `src/lib/backup/backup.ts` — full ZIP backup/restore.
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
