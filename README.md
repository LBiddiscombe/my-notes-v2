# My Notes v2

A local-first, browser-based note-taking app: WYSIWYG Markdown notes, a date-ordered journal, and dated tasks. All data lives in the browser in IndexedDB; there is no account, server or sync.

This repo currently contains the **vertical slice**: the app shell, Page Note CRUD, the CodeMirror Markdown editor, Tags, autosave, the sidebar calendar, and a seeded welcome note.

## Start here

- [`CONTEXT.md`](./CONTEXT.md) — the domain glossary.
- [`docs/SPEC.md`](./docs/SPEC.md) — requirements, Markdown conventions, v1 import mapping, data model and milestones.
- [`docs/adr/`](./docs/adr) — the hard-to-reverse decisions:
  - Markdown canonical + CodeMirror editor.
  - Windowed journal with one live editor.
  - Attachments as IndexedDB Blobs with stable paths.

## What works now

- SvelteKit 3 SPA with Svelte 5 runes and Tailwind CSS 4.
- Responsive app shell with a collapsible sidebar on mobile.
- Page Notes: create, open, edit and autosave Markdown.
- WYSIWYG Markdown editor built on CodeMirror 6:
  - syntax hidden except at the cursor,
  - headings, lists, task checkboxes, tables, code blocks, links, Mermaid,
  - slash command menu (`/`),
  - `Cmd/Ctrl+Enter` cycles `list → unchecked → checked → list`,
  - checking a task writes `@completed(YYYY-MM-DD)`.
- Title rename updates the slug, rewrites internal links and offers Undo.
- Inline `#tags` extracted and shown in the sidebar and note header; Notes list supports tag filtering.
- Single-day Journal with previous/next day and Today navigation.
  - Journal Entries persist by date and are removed when their body is cleared.
  - The sidebar calendar jumps to date-specific journal routes.
- Windowed Journal (M2):
  - one long date-ordered document, initially at today or a calendar date,
  - one live CodeMirror editor for the focused day,
  - read-only Markdown previews for neighbouring days,
  - click a day to edit, with scroll anchoring,
  - infinite scroll back/forward over a date window,
  - task checkboxes in previews remain clickable.
- v1 import from Dexie JSON backups:
  - multiple Spaces per run,
  - Space→Tag mapping,
  - HTML→Markdown, mentions→links, tasks, tables, Mermaid, Kanban→table,
  - inline base64 images extracted into attachments,
  - preview, idempotent re-import, batch undo.
- Full ZIP backup and restore:
  - `database.json` plus real attachment files,
  - restores over current data,
  - downloads a pre-restore backup first.
- Attachments are stored as Dexie Blobs and rendered in the editor through local Blob URLs.
- IndexedDB persistence via Dexie (`my-notes-v2`), with a seeded welcome note.
- All note data stays in the browser; there are no network calls for notes.

## Not yet implemented

Remaining M2 work:

- Global search results and a dedicated Tags view.
- Internal-link picker and derived Backlinks.
- Bookmarks view and star controls in the sidebar.
- Attachment upload via drag/drop, paste and slash commands.
- Markdown ZIP export.

Later milestones: Tasks view, Trash, PWA/offline, print/PDF, theme toggle and storage status.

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
npm run build        # static build via adapter-static
```

## Data

The database is `my-notes-v2` in IndexedDB. To reset during development, open DevTools → Application → IndexedDB → delete `my-notes-v2`, then reload. The seeded welcome note will be recreated on the next load.
