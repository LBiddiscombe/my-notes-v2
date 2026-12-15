# My Notes v2

A local-first, browser-based note-taking app: WYSIWYG Markdown notes, a date-ordered journal, and dated tasks. All data lives in the browser in IndexedDB; there is no account, server or sync.

**Status:** The M1–M4 milestone deliverables, M4.1 spec compliance and the post-M4 attachment polish are complete. The app supports offline install, Trash, validated backups and import reports, themes, printing, a mobile layout, attachment repair, visible insert controls and image size/alignment presets. M5 (snippets and a timer) remains optional. Note Syntax Step 1 (module + tests) is complete; the call-site migration is next in [`docs/NOTE-SYNTAX-PLAN.md`](./docs/NOTE-SYNTAX-PLAN.md). See [`docs/IMPLEMENTATION.md`](./docs/IMPLEMENTATION.md) for the detailed handoff.

## Start here

- [`CONTEXT.md`](./CONTEXT.md) — the domain glossary.
- [`docs/SPEC.md`](./docs/SPEC.md) — requirements, Markdown conventions, v1 import mapping, data model and milestones.
- [`docs/IMPLEMENTATION.md`](./docs/IMPLEMENTATION.md) — what is built, key files and follow-ups.
- [`docs/NOTE-SYNTAX-PLAN.md`](./docs/NOTE-SYNTAX-PLAN.md) — the planned migration to one Markdown read/write model.
- [`docs/MARKDOWN-RENDERING-CHECKLIST.md`](./docs/MARKDOWN-RENDERING-CHECKLIST.md) — the feature-by-feature rendering review.
- [`docs/RENDERING-PARITY-PLAN.md`](./docs/RENDERING-PARITY-PLAN.md) — how the editor and Read-only Render share one Rendering Contract.
- [`docs/LIST-BEHAVIOUR.md`](./docs/LIST-BEHAVIOUR.md) — expected list numbering, indentation, reordering and wrapping behaviour, with review quirks for a future test suite.
- [`docs/adr/`](./docs/adr) — the hard-to-reverse decisions:
  - Markdown canonical + CodeMirror editor.
  - Windowed journal with one live editor.
  - Attachments as IndexedDB Blobs with stable paths.
  - One Note Syntax model reads and rewrites Markdown.
  - One Rendering Contract across two Markdown engines.

## What works now

### Notes, links and search

- SvelteKit 3 SPA with Svelte 5 runes and Tailwind CSS 4.
- Responsive app shell with a collapsible sidebar on mobile.
- Page Notes: create, open, edit, rename and autosave Markdown.
- WYSIWYG Markdown editor built on CodeMirror 6:
  - syntax hidden except at the cursor,
  - headings, lists, task checkboxes, tables, code blocks, links and Mermaid,
  - slash command menu (`/`), including image and file upload,
  - `Cmd/Ctrl+Enter` cycles `list → unchecked → checked → list`,
  - checking a task writes `@completed(YYYY-MM-DD)`,
  - `@` on a task line offers common Due Dates or a custom date picker.
- Title rename updates the slug, rewrites internal links and offers Undo.
- Inline `#tags` with tag filtering, a Tags view with counts, tag detail pages, related-tag narrowing, and tag rename/delete.
- `[[` internal-link picker with **Create note** for unmatched queries; Page Notes show derived Backlinks.
- Bookmarks view, star controls and a compact sidebar section.
- Global search command palette (`Cmd/Ctrl+K`) across titles, dates, tags and bodies, with ranked results, snippets and keyboard navigation.
- Mermaid fenced blocks render as SVG in read-only previews.
- Fresh databases include a Welcome note and a linked **Kitchen Sink** note covering every supported Markdown element, plus a sample image and file attachment.

### Journal

- Windowed Journal (M2):
  - one long date-ordered document, initially at today or a calendar date,
  - one live CodeMirror editor for the focused day,
  - read-only Markdown previews for neighbouring days,
  - click a day to edit, with scroll anchoring,
  - infinite scroll back/forward over a date window,
  - task checkboxes in previews remain clickable.
- Journal Entries persist by date and are removed when their body is cleared.
- The sidebar calendar jumps to date-specific journal routes.

### Tasks (M3)

- Tasks are derived from Markdown checkboxes; there is no separate Task table.
- `@due(YYYY-MM-DD)` and `@completed(YYYY-MM-DD)` parsing, with the Journal Date as the Planned Day.
- Tasks view (`/tasks`):
  - Today: Overdue, Due today, Planned today, Carried over, plus Upcoming by default,
  - dedicated Upcoming, No date and Completed filters,
  - Completed timeframe filter (Any time / Last 7 days / Last 30 days),
  - Tag filtering across the containing Notes,
  - Show completed, including a Completed today group,
  - overdue highlighting and Note links.
- Toggle completion from the view; checking writes `@completed(today)` and unchecking removes it.
- Due Date and Completed Date pickers in each task row.
- Reschedule a carried-over task onto another Journal day.
- Add a task to a future Journal day.

### Trash, settings and polish (M4)

- Trash with soft delete from Page Notes and Journal Entries, plus Undo.
- `/trash` lists deleted Notes with type, excerpt and deletion time: Restore, Delete forever and Empty Trash.
- Permanent deletes and Empty Trash remove Attachments no remaining Note references; Notes deleted more than 30 days ago are purged on app start.
- Settings shows persistent-storage status, IndexedDB usage and quota, and the time of the last full backup.
- The app requests persistent storage once and shows a non-blocking reminder when there has been no full backup for 7 days.
- Light, dark and system themes, persisted in Settings and applied before first paint; system mode follows device changes.
- Print actions on Page Notes and Journal Entries, with a print stylesheet that hides app chrome and renders the full static Markdown, including long notes, images and Mermaid.
- The Journal prints only the day whose Print action was used.

### Compliance hardening (M4.1)

- `Cmd/Ctrl+N` opens the New Note dialog from anywhere in the app.
- Autosave debounces at 500 ms and flushes on editor blur, tab hide, navigation and teardown.
- A practical Content Security Policy covers the production build; the pre-paint theme bootstrap is an external script, so `script-src` does not need `'unsafe-inline'`.
- Dialogs trap Tab focus and return focus to the control that opened them.
- Attachment MIME types are validated on upload and import; only safe image types render inline, and dangerous or unknown files are download-only.
- The v1 import preview counts Bookmarks and lists slug collisions with their resolved slugs.

### Install and work offline

- Web app manifest with notebook icons, standalone display and an Apple touch icon.
- Service worker precaches the built app shell and falls back to it for offline navigation.
- Settings shows an **Install My Notes** action when the browser offers a prompt, or browser/iOS guidance otherwise.
- Notes keep loading from IndexedDB after an offline reload.

### Mobile

- Sidebar drawer with a close button, Escape handling and automatic closing after navigation or creating a Note.
- Dialogs fit short screens and scroll internally when the viewport is reduced by a keyboard.
- Task date editors use the full card width; note, journal and task action buttons have larger touch targets.
- Note cards drop the timestamp beneath the title on narrow screens so titles stay readable.
- A mobile e2e pass covers 320px pages, overflow, the drawer and dialog bounds.

### Import, backup and attachments

- v1 import from Dexie JSON backups:
  - multiple Spaces per run,
  - Space→Tag mapping,
  - HTML→Markdown, mentions→links, tasks, tables, Mermaid, Kanban→table,
  - inline base64 images extracted into attachments,
  - preview, idempotent re-import, batch undo.
  - malformed manifests are rejected with the filename and reason before anything is written,
  - per-Note failures and duplicate Journal Dates are listed separately,
  - a downloadable Markdown report covers imported, skipped, warnings and failures.
- Full ZIP backup and restore:
  - `database.json` plus real attachment files,
  - restores over current data,
  - validates the manifest and attachment files before touching current data,
  - downloads a pre-restore backup first.
- Markdown ZIP export: notes, journal entries, referenced attachments and a metadata sidecar.
- Attachments are stored as Dexie Blobs with SHA-256 dedupe and stable paths:
  - upload via drag/drop, paste, `/image`, `/file` or the visible paperclip button,
  - an editor-only image pill with Actual/10/25/50/100 width presets and left/centre/right alignment, stored in the attachment URL,
  - PDFs and files render as cards that open their local Blob,
  - missing files and images render as broken cards with a Replace action in previews and the editor.
- All note data stays in the browser; there are no network calls for notes.

## Post-M4 attachment polish

- Broken file and image references show a Replace action in previews and the editor.
- A visible paperclip button opens the attachment picker without slash commands.
- Images use an editor-only pill for preset widths and alignment; the choice persists in the image URL.
- Inserting a file leaves the caret on the next line so the rendered attachment appears immediately.

M5 candidates: Snippets and a Timer.

## Stack

SvelteKit 3 · Svelte 5 runes · TypeScript · Tailwind CSS 4 · CodeMirror 6 · Dexie 4 · date-fns · Lucide.

Deliberately not used: Skeleton UI, TipTap, daisyUI, Svelte DnD, Svelte Lazy.

## Commands

```sh
npm run dev          # start the dev server
npm run check        # svelte-check
npm run lint         # prettier + eslint
npm run test:unit    # Vitest
npm run test:e2e     # Playwright (needs a Chromium build)
npm run build        # static build via adapter-static, with CSP and security-header checks
npm run check:csp    # verify the CSP in an existing production build
npm run check:headers # verify the Vercel security headers
```

In this environment, prefix the e2e command with `NO_PROXY='*'` because a system proxy intercepts localhost:

```sh
NO_PROXY='*' npm run test:e2e
```

## Data

The database is `my-notes-v2` in IndexedDB. To reset during development, open DevTools → Application → IndexedDB → delete `my-notes-v2`, then reload. The seeded Welcome and Kitchen Sink notes will be recreated on the next load.
