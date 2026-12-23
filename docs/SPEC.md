# My Notes v2 — Product & Technical Specification

**Status:** M1–M4, M4.1 and post-M4 attachment polish complete; M5 optional carryovers
**Last updated:** 2026-12-23

## 1. Purpose

My Notes v2 is a local-first, browser-based note-taking app for one person. It replaces the existing `my-notes` app with a much smaller core: a WYSIWYG Markdown editor, Page Notes organised by Tags, a date-ordered Daily Journal, and a separate Tasks view for dated Markdown checkboxes.

All data lives in the browser. There is no account, server, sync or collaboration.

The app must be able to import the existing v1 data so the user can switch without losing notes.

## 2. Goals

- Make daily journaling fast: open the app, land on today, write.
- Make Page Notes easy to create, tag, find and link.
- Treat Markdown as the source of truth, not an export format.
- Derive Tags, Tasks and Backlinks from Markdown instead of duplicating content.
- Keep all data local and portable through lossless backup and Markdown export.
- Ship a small, understandable codebase with no heavyweight UI framework.
- Import v1 data faithfully, with a preview, idempotency and undo.

## 3. Non-goals (v2)

Explicitly out of scope:

- Streaks.
- Kanban boards.
- Multiple isolated Spaces/databases.
- The old Home stats dashboard.
- Accounts, sync, collaboration, sharing or a backend.
- AI features, plugins or an extension API.
- Native mobile or desktop wrappers.
- Folder hierarchy. Tags are flat.
- Hierarchical, coloured or icon-bearing Tags.
- YAML frontmatter as a general note metadata mechanism.
- Task completion timestamps with a time of day.
- Bulk Copy-as-Markdown/HTML actions (the editor Selection Popover's Copy as rich text is in scope).

Snippets and a Timer are kept as later candidates (M5), not core requirements.

## 4. Core principles

1. **Markdown is canonical.** The database stores Markdown. HTML is generated only for read-only rendering, printing or export.
2. **One library.** All notes live in one database. Tags replace Spaces.
3. **Derive, don't duplicate.** Tags, Tasks and Backlinks are parsed from Markdown. They are indexes, not separate sources of truth.
4. **Local-first.** No network requests for app data. The app works fully offline after first load.
5. **Lossless backup, portable export.** A full ZIP backup restores everything; a Markdown ZIP gives readable files with attachments.
6. **Progressive delivery.** Build the shell, notes, journal and import first; add Tasks, search, trash and polish in later milestones.

## 5. Vocabulary

The canonical glossary is [`CONTEXT.md`](../CONTEXT.md). Key terms:

- **Note** — a written document, either a Page Note or a Journal Entry.
- **Page Note** — a Note with a Title, Slug and Tags.
- **Journal Entry** — a Note identified by a Journal Date.
- **Tag** — a flat, case-insensitive label written inline as `#tag`.
- **Task** — a Markdown checkbox item, optionally with a Due Date and a Completed Date.
- **Planned Day** — the Journal Date of the Journal Entry containing a Task.
- **Internal Link** — a standard Markdown link to another Note.
- **Backlink** — a derived reference from another Note.
- **Attachment** — a stored file referenced by a stable path.

## 6. Platform and stack

| Area        | Choice                                                            |
| ----------- | ----------------------------------------------------------------- |
| Framework   | SvelteKit 3 with Svelte 5 runes, TypeScript                       |
| Rendering   | Client-side SPA (`ssr = false`)                                   |
| Styling     | Tailwind CSS 4, small custom components, CSS variables            |
| Icons       | Lucide Svelte                                                     |
| Editor      | CodeMirror 6, reusing the `wysiwyg-markdown-editor` extensions    |
| Persistence | Dexie 4 over IndexedDB                                            |
| PWA         | Service worker + web app manifest, installable, offline app shell |
| Hosting     | Static hosting on Vercel; no server runtime required              |
| Tests       | Vitest for parsers/import; Playwright for core flows              |

No Skeleton UI, TipTap, daisyUI, Svelte DnD or Svelte Lazy in v2.

## 7. App shell and navigation

### 7.1 Layout

- A collapsible left sidebar.
- Main content area with no permanent right inspector.
- On mobile, the sidebar becomes a drawer.
- Backlinks and note actions sit below the note content.

### 7.2 Sidebar contents

Top to bottom:

1. Search command palette trigger.
2. **New Note** button.
3. Primary navigation:
   - Journal
   - Notes
   - Tasks
   - Tags
   - Bookmarks
   - Trash
   - Settings
4. Compact month calendar.
5. Optional storage/backup status.

The calendar marks days that have Journal Entries. Clicking a date opens the Journal scrolled to that day.

### 7.3 Routes

| Route              | Purpose                          |
| ------------------ | -------------------------------- |
| `/`                | Redirect to `/journal` at today  |
| `/journal`         | Journal at today                 |
| `/journal/:date`   | Journal scrolled to `YYYY-MM-DD` |
| `/notes`           | Page Notes list                  |
| `/notes/:slug`     | Page Note editor                 |
| `/tasks`           | Tasks view                       |
| `/tags`            | Tag list                         |
| `/tags/:tag`       | Page Notes filtered by Tag       |
| `/bookmarks`       | Bookmarked Notes                 |
| `/trash`           | Trashed Notes                    |
| `/settings`        | Settings                         |
| `/settings/import` | Import from v1                   |
| `/settings/backup` | Backup, restore, export          |

### 7.4 Keyboard shortcuts

- `Cmd/Ctrl+K` — open the search command palette.
- `Cmd/Ctrl+N` — new Page Note.
- `Cmd/Ctrl+Enter` — on a list item, cycle `list → unchecked task → checked task → list`.
- `Cmd/Ctrl+B` — toggle bold for the selection.
- `Cmd/Ctrl+I` — toggle italic for the selection.
- `[[` — open the Internal Link picker.
- `@` — on a task line, choose a Due Date.
- `#` — Tag autocomplete.
- `/` — slash command menu.
- `Esc` — close menus/dialogs.

### 7.5 Visual direction

- Calm, typographic and content-first.
- Generous whitespace and comfortable line height.
- A restrained accent colour; no decorative chrome competing with the note.
- Light, dark and system themes.
- A compact sidebar so the editor is the visual focus.
- System UI font for chrome; a readable text face for note content.

## 8. Notes

### 8.1 Page Note

A Page Note has:

- A **Title**, written as the first H1 in its Markdown.
- A **Slug**, derived from the Title.
- Zero or more **Tags**, written inline.
- Markdown body content.
- `createdAt`, `updatedAt`.
- An optional Bookmark flag.

Requirements:

- **Create:** New Note opens a small title prompt. Enter creates the note with `# <Title>`, generates a slug, opens the editor, and places the cursor in the body.
- **Default content:** A new Page Note contains only its H1 title plus a blank line.
- **Edit:** The editor edits the Markdown directly.
- **Rename:** Editing the first H1 and committing (Enter or blur) renames the note.
- **Slug generation:** Lowercase, trim, replace spaces and underscores with hyphens, remove punctuation, collapse repeated hyphens.
- **Slug collision:** Append `-2`, `-3`, etc.
- **Rename transaction:** On commit, regenerate the slug, rewrite every internal link that pointed at the old slug, and show a confirmation with an undo action.
- **Autosave:** Debounced 500 ms after typing; flush on blur, route change and tab hide.
- **Empty notes:** A Page Note with only a title is valid and is kept.
- **Sorting:** Default `updatedAt` descending.
- **Filtering:** Filter by active Tags and search query.
- **Note actions:** Bookmark, Print/PDF, Delete (moves to Trash).
- **URL:** `/notes/<slug>`.

### 8.2 Journal Entry

A Journal Entry has:

- A **Journal Date**, unique per day.
- Markdown body content, with no authored Title H1.
- Zero or more Tags.
- Tasks.
- An optional Bookmark flag.
- `createdAt`, `updatedAt`.

Requirements:

- **Identity:** The Journal Date is the identity. One entry per date.
- **No title H1:** The UI renders the date as a header. The Markdown body contains only content.
- **Creation:** Opening an empty day shows a blank placeholder. The entry is only persisted once it has non-empty content.
- **Clearing:** If the body becomes empty, the entry is removed. The editor's undo history covers immediate mistakes.
- **Tags and Tasks:** Work exactly as in Page Notes.
- **URL:** `/journal/YYYY-MM-DD`.
- **Deletion:** Explicit delete moves the entry to Trash, like a Page Note.

### 8.3 Journal view

The Journal is one continuous, date-ordered document.

- Opens at today.
- Every calendar day in the rendered window is a section, including empty days.
- Empty days show a compact placeholder such as "Write about this day…".
- Exactly **one live CodeMirror editor** exists: the focused day.
- All other days render as read-only Markdown with the same typography and spacing.
- Clicking a read-only day makes it the live editor.
- Checkboxes in read-only days remain clickable; toggling one updates the Markdown directly.
- Scroll anchoring preserves the viewport when a section swaps between preview and editor.
- The date window extends as the user scrolls back or forward; use `content-visibility: auto` and intrinsic sizing for off-screen sections.
- Scroll back stops at the earliest Journal Entry (or a sensible earlier buffer). Forward scroll is bounded to a configurable future horizon, initially one year.
- The sidebar calendar and date picker jump to a date.
- "Today" scrolls to today.

### 8.4 Slash commands

The v1 slash command concept is kept and expanded.

- Typing `/` at the start of a line, or after whitespace, opens a filterable command menu.
- Commands insert Markdown and leave the cursor in the right place.
- `Esc` closes the menu; arrow keys move; Enter runs the selected command.
- Slash commands never trigger inside fenced code blocks or inline code.

Built-in commands:

- Heading 1, Heading 2, Heading 3.
- Bullet list.
- Numbered list.
- Task list.
- Blockquote.
- Code block.
- Table.
- Horizontal rule.
- Internal Link picker.
- Image upload.
- File attachment.
- Mermaid diagram.
- Date.
- Snippet (M5 user-defined snippets appear here).

### 8.5 List cycling

- `Cmd/Ctrl+Enter` on a bullet or task list item cycles:
  `bullet list → unchecked task → checked task → bullet list`.
- Changing to a checked task appends `@completed(<today>)`.
- Changing away from a checked task removes `@completed(...)`.
- The same shortcut works on nested list items.
- It does not affect ordered lists or non-list paragraphs.

### 8.6 Rich text paste

- Pasting into a Note editor body converts structured clipboard HTML from browsers, Google Docs, Word, email and similar sources into canonical Markdown.
- Rich HTML wins when it carries Markdown-representable structure. HTML that is only wrapper boilerplate falls back to the plain-text flavour so copied Markdown source stays literal.
- `Cmd/Ctrl+Shift+V` pastes plain text only, bypassing rich conversion, image attachment handling and TSV table conversion.
- Otherwise precedence is: meaningful rich HTML (including HTML tables, which beat a spreadsheet's preview bitmap), renderable clipboard image files, TSV tables, then native plain-text paste.
- Mapping covers headings at the same level, paragraphs and line breaks, nested lists and task items, blockquotes, fenced code with language and literal whitespace, tables with surrounding prose, links, bold, italic, strikethrough, inline code, highlight, sub/sup and horizontal rules.
- Underline, text colours, fonts, sizes and alignment are dropped while keeping their text. Scripts, styles, hidden nodes, forms, embeds and unsafe attributes are removed.
- External `http(s)`, `mailto`, `tel`, fragment-only and app-internal `/notes/` and `/journal/` links are kept; relative web links and unsafe schemes become label text.
- Embedded `data:` images become Attachments with the existing content-hash dedupe; embedded saves are atomic with one undo step and positions map through concurrent edits. Remote, `blob:`, `cid:` and other non-embedded images are never fetched and fall back to alt text or their enclosing link.
- Insertion is context-aware: code blocks and inline code stay plain text, table cells flatten inserted content inline with `<br>` and escaped pipes, list items and blockquotes keep inserted blocks inside their container, inline clips insert inline, and block clips use blank-line separation.
- Applies to Page Note and Journal Entry bodies only; Copy as rich text and the Read-only Render are unchanged.

## 9. Tags

- Tags are written inline as `#tag`.
- A Tag is flat, case-insensitive and stored canonically in lowercase.
- Allowed characters: letters, numbers, underscores and hyphens. No spaces. No hierarchy.
- A note may have zero or many Tags.
- `#` followed by a space is a Markdown heading, not a Tag.
- Tags inside fenced code blocks, inline code, URLs and link destinations are ignored.
- Typing `#` followed by a letter opens Tag autocomplete.
- The Tags view lists every Tag with a Note count.
- Selecting one Tag filters the Notes list; selecting more narrows with **AND**.
- Renaming a Tag:
  - Shows a preview of affected Notes.
  - Rewrites the hashtag in every Note in one transaction.
  - Merges into the target Tag if the new name already exists.
- Deleting a Tag:
  - Shows a preview and confirmation.
  - Removes the hashtag from every Note.
- No Tag hierarchy, colours, icons or descriptions in v2.

## 10. Tasks

### 10.1 Syntax

- A Task is a Markdown task-list item: `- [ ] text` or `- [x] text`.
- Nested task items are supported.
- An optional Due Date is written as `@due(YYYY-MM-DD)` anywhere in the task line.
- An optional Completed Date is written as `@completed(YYYY-MM-DD)`.
- Checking a Task appends `@completed(<today>)`; unchecking removes it.
- A checked imported Task gets `@completed(...)` from v1's `completedDate` when available, otherwise no Completed Date.
- A Task without `@due(...)` has no Due Date.
- Typing `@` on a task line offers Today, Tomorrow, In 3 days, In a week and a custom date picker.
- A Task written in a Journal Entry inherits that entry's Journal Date as its **Planned Day**.
- A Task in a Page Note has no Planned Day.
- Dates are local calendar dates, not timestamps.

Example:

```md
- [ ] Send the report @due(2026-12-11)
- [x] Book the room @completed(2026-12-09)
```

### 10.2 Tasks view

The Tasks view has a smart "Today" default and these filters:

- **Today**: Tasks planned today, due today, overdue, plus incomplete Tasks from past Journal days that have no Due Date, grouped as **Carried over**. Upcoming Tasks are also shown beneath Carried over, grouped by date, so near-future work stays visible.
- **Upcoming**: Tasks with a future Planned Day or Due Date.
- **No date**: Tasks with neither a Planned Day nor a Due Date.
- **Completed**: Checked Tasks, sorted by Completed Date descending, with an Any time / Last 7 days / Last 30 days filter.
- **Tag filter**: narrow by the Tags of the containing Note.
- **Show completed** toggle within Today/Upcoming.

Requirements:

- Tasks are derived by parsing Markdown. There is no separate Task table.
- Overdue Tasks are visually flagged. Only incomplete Tasks with a Due Date can be overdue.
- Clicking a Task opens its containing Note.
- Toggling a Task from the view edits the `[ ]`/`[x]` marker and adds/removes `@completed(...)` in the source Markdown.
- Tasks in Trash are excluded.
- A Task can have both a Planned Day and a Due Date; the two are displayed distinctly.
- The view groups Upcoming by date.
- Completed Tasks show their Completed Date. A checked Task with no Completed Date appears under Completed as "date unknown".
- Carried-over Tasks show their original Planned Day and offer a **Reschedule** action: pick a date and the Task line is moved from its old Journal Entry to the chosen day's entry.

## 11. Internal Links and Backlinks

- An Internal Link is a normal Markdown link:
  - Page Note: `[Title](/notes/slug)`
  - Journal Entry: `[Friday, 4 December 2026](/journal/2026-12-04)`
- Typing `[[` opens a Note picker and inserts the appropriate Markdown link.
- `@` is not an Internal Link trigger. On a task line it opens the Due Date picker instead.
- If the picker query matches no Note, it offers **Create note "<query>"**, which creates a Page Note and inserts the link.
- A broken Internal Link offers a **Create note** action.
- Backlinks are derived by scanning all active Notes for Internal Links.
- Backlinks appear below the Note, grouped by source Note.
- Renaming a Page Note rewrites matching link destinations.
- Deleting a Note leaves broken links styled as broken until the Note is restored or the link is edited.

## 12. Search

- A global search command palette opens from the sidebar search trigger, the mobile header, or `Cmd/Ctrl+K`.
- Searches Page Note Titles, Journal Dates, Markdown bodies and Tags.
- Title matches rank above body matches.
- Results show the Note title/date, a short body snippet, and matching Tags.
- `↑`/`↓` move between results, `Enter` opens the active result, and `Escape` closes the palette.
- Selecting a result opens the Note.
- The Notes view combines its own `?q=` search with active Tag filters using AND.
- Search is case-insensitive and updates as you type.

## 13. Attachments

### 13.1 Storage

- Attachments are rows in a Dexie `attachments` table, alongside Notes.
- Each Attachment has an id, filename, MIME type, size, content hash and Blob.
- Files are deduplicated by content hash.
- Files are stored in the full backup as real files, not base64.

### 13.2 Markdown representation

- Stable path: `attachments/<id>/<filename>`.
- Unsized image: `![alt](attachments/<id>/<filename>)`
- Presentation: append a URL query, e.g. `![alt](attachments/<id>/<filename>?w=50&a=center)`.
  - `w=actual|10|25|50|100` (column-relative; actual is natural size capped at 100%).
  - `a=left|center|right`; left and actual are defaults and add no query.
- Legacy sized image: `<img src="attachments/<id>/<filename>" alt="alt" width="300" height="200">` still renders, but new sizing uses the query form.
- PDF or other document: a normal Markdown link to the stable path.
- The renderer resolves stable paths to local Blobs.
- Markdown ZIP export writes files at the same relative paths.

### 13.3 UI

- Insert via drag-and-drop, paste, a slash command, a visible toolbar button, or a file picker.
- Rich clipboard paste stores embedded `data:` images as Attachments; remote images are never fetched and fall back to alt text or their enclosing link.
- Images render with one editor-only hover pill for Actual/10/25/50/100 width presets and left/centre/right alignment. Read-only and print show the result without controls.
- The pill updates the image URL query; no `<img>` conversion is needed. Legacy `<img width height data-align>` dimensions render as before.
- PDFs and other documents render as a compact file card with name, type and size.
- Clicking a file card opens the file in a new browser tab.
- A missing Attachment renders as a broken-file card with a repair/replace action.
- Attachments are never fetched from the network.

### 13.4 Lifecycle

- Deleting a Note moves it to Trash; its Attachments stay until the Note is purged.
- Permanently deleting a Note removes Attachments that are no longer referenced by any Note.
- Restoring a Note restores its links to Attachments.
- Full backup includes all Attachments. Markdown export includes referenced Attachments.

## 14. Bookmarks

- Every Note has a star toggle.
- Bookmarked Notes appear in a Bookmarks section in the sidebar and on `/bookmarks`.
- Sorted by Title/Date.
- Stored as Note metadata, preserved in the full backup.
- Not written into Markdown; the Markdown export includes a metadata sidecar listing bookmarks.

## 15. Trash

- Deleting a Note sets `deletedAt`; it does not remove content immediately.
- Trash lists deleted Notes with deletion date.
- Restore clears `deletedAt`.
- Permanent delete removes the Note and unreferenced Attachments.
- Notes are auto-purged 30 days after deletion.
- Trashed Notes are excluded from Notes, Journal, Tags counts, Tasks, Search, Bookmarks and Backlinks.

## 16. Import from v1

### 16.1 Source

- v1 exports its Dexie database as a JSON file from **Settings → Backup**.
- Each v1 Space is a separate database and must be exported separately.
- v2 accepts one or more v1 backup JSON files in **Settings → Import**.
- v2 cannot read v1 IndexedDB directly across origins; the file export is the supported path.

### 16.2 Preview

Before writing anything, the import screen shows:

- Detected database name and v1 Space name.
- Counts: Page Notes, Journal Entries, Bookmarks, Attachments, skipped/empty Notes.
- Tag mapping per Space.
- Slug collisions and how they will be resolved.
- Lossy conversions: Kanban → table, task completion time-of-day dropped, skipped Streaks.
- Any Notes that failed to parse.

The user can edit the Tag mapping and cancel without side effects.

### 16.3 Mapping

| v1 field              | v2 result                                                                                               |
| --------------------- | ------------------------------------------------------------------------------------------------------- |
| `subject` (Page Note) | `# <subject>` prepended to Markdown                                                                     |
| `subject` (Journal)   | Ignored; Journal Date is the identity                                                                   |
| `html`                | Converted to Markdown with Turndown                                                                     |
| `text`                | Fallback only when `html` is empty                                                                      |
| `dailyNoteDate`       | Journal Date; note becomes a Journal Entry                                                              |
| `bookmarked`          | Bookmark flag                                                                                           |
| `createdDate`         | `createdAt`                                                                                             |
| `lastUpdated`         | `updatedAt`                                                                                             |
| `todos`               | Recomputed from converted task lists; checked state and `completedDate` preserved via `@completed(...)` |
| `linksTo`             | Recomputed from converted Internal Links                                                                |
| `backlinks`           | Recomputed from converted Internal Links                                                                |
| `json`                | Ignored                                                                                                 |
| Space name            | Editable Tag; default Space "My Notes" is untagged                                                      |

### 16.4 HTML → Markdown conversion

- Use Turndown with the old app's rules as the starting point.
- Headings, emphasis, lists, task lists, tables, blockquotes, code blocks, links and images are preserved.
- TipTap mention spans become Markdown Internal Links:
  - `/notes/<data-id>` for Page Notes.
  - `/journal/YYYY-MM-DD` when the target is an imported Journal Entry.
  - Fallback to plain text if the target is unknown.
- `<svelte-mermaid-component>` becomes a fenced `mermaid` block.
- `<svelte-kanban-component>` becomes a Markdown table (lossy; reported).
- `<svelte-date-component>` becomes its date text.
- Base64 `<img>` sources are extracted into Attachments and replaced with stable paths.
- Sized images become legacy `<img>` tags with a `width`; new presentation presets use the image URL query.
- Scripts, event handlers and unsafe HTML are stripped.
- Space Tags are inserted as a standalone `#tag` line: after the title H1 for Page Notes, and at the top for Journal Entries.
- If the converted body already starts with an H1, it is demoted to H2 so the Page Note keeps exactly one title H1.
- Blank/whitespace-only Notes are skipped.
- Journal Entries are created only if their converted body has content.

### 16.5 Slugs and links

- Existing slugs are preserved where possible.
- A colliding slug gets `-2`, `-3`, etc.
- Links within the same imported Space are rewritten to the resolved slug.
- Links to Journal Entries use the date route.
- Unknown targets remain plain text and are listed in the report.

### 16.6 Safety and idempotency

- Each import run creates an **Import Batch**.
- Imported Notes store `legacyId` = `<databaseName>:<note.id>`.
- Re-importing the same backup skips Notes whose `legacyId` already exists. It never silently overwrites v2 edits.
- Each batch is written in one transaction; a failure rolls the batch back.
- **Undo import** removes the batch's Notes and Attachments after confirmation.
- A downloadable import report lists imported, skipped, converted and failed items.

### 16.7 Not imported

- Streaks.
- Snippets (v1 data was dummy).
- Timer.
- Kanban board interactivity; only a table representation survives.

## 17. Backup, restore and export

### 17.1 Full backup

- Format: `.zip`.
- Contents:
  - `database.json` — notes, journal entries, bookmarks, settings, import batch metadata, attachment manifest.
  - `attachments/<id>/<filename>` — real files.
- Includes Trash.
- Versioned manifest.
- Export is one click from Settings.

### 17.2 Restore

- Restoring replaces all current data.
- Requires confirmation.
- Automatically downloads a pre-restore backup first.
- Restores Notes, Journal Entries, Tags (derived on load), Bookmarks, Attachments, Trash and settings.
- Rebuilds derived indexes after restore.

### 17.3 Markdown export

- Format: `.zip`.
- Contents:
  - `notes/<slug>.md` — Page Notes, with title H1.
  - `journal/YYYY-MM-DD.md` — Journal Entries, no title H1.
  - `attachments/<id>/<filename>` — referenced files.
  - `mynotes-metadata.json` — bookmarks, timestamps and other metadata that Markdown cannot carry.
- Excludes Trash.
- Relative attachment paths match the Markdown.

### 17.4 Reminders and persistence

- Request persistent storage on first run and show status in Settings.
- Remind the user to back up if the last backup is older than 7 days.
- Never upload data anywhere.

## 18. Conceptual data model

### 18.1 `notes`

| Field           | Type                           | Notes                           |
| --------------- | ------------------------------ | ------------------------------- |
| `id`            | auto-increment / UUID          | Internal primary key            |
| `kind`          | `page` \| `journal`            | Note kind                       |
| `slug`          | string, unique, nullable       | Page Notes only                 |
| `journalDate`   | `YYYY-MM-DD`, unique, nullable | Journal Entries only            |
| `markdown`      | string                         | Source of truth                 |
| `bookmarked`    | boolean                        | Default false                   |
| `createdAt`     | Date                           | Imported from v1 where possible |
| `updatedAt`     | Date                           | Autosaved                       |
| `deletedAt`     | Date, nullable                 | Trash                           |
| `legacyId`      | string, nullable               | v1 migration identity           |
| `importBatchId` | string, nullable               | Import undo                     |

Tags, Tasks and Backlinks are derived from `markdown`; they are not columns.

### 18.2 `attachments`

| Field       | Type   | Notes                   |
| ----------- | ------ | ----------------------- |
| `id`        | UUID   | Stable path component   |
| `filename`  | string | Sanitised original name |
| `mime`      | string | Detected type           |
| `size`      | number | Bytes                   |
| `hash`      | string | SHA-256 for dedupe      |
| `blob`      | Blob   | File content            |
| `createdAt` | Date   |                         |

### 18.3 Other tables

- `settings` — key/value app settings.
- `importBatches` — id, createdAt, source filename, counts, status.

### 18.4 Indexes

- `notes`: `id`, `&slug`, `&journalDate`, `updatedAt`, `deletedAt`, `bookmarked`, `legacyId`, `importBatchId`.
- `attachments`: `id`, `hash`.
- Derived indexes are rebuilt at startup and updated incrementally on save.

## 19. Markdown conventions

| Concept                 | Syntax                                                                       |
| ----------------------- | ---------------------------------------------------------------------------- |
| Page Note title         | First H1: `# Title`                                                          |
| Journal date            | Metadata only; no title H1                                                   |
| Tag                     | `#tag` (no space after `#`)                                                  |
| Task                    | `- [ ] text` / `- [x] text`                                                  |
| Due Date                | `@due(YYYY-MM-DD)`                                                           |
| Completed Date          | `@completed(YYYY-MM-DD)`                                                     |
| Internal Link (page)    | `[Title](/notes/slug)`                                                       |
| Internal Link (journal) | `[Date](/journal/YYYY-MM-DD)`                                                |
| Image                   | `![alt](attachments/<id>/<filename>)`                                        |
| Image presentation      | `![alt](attachments/<id>/<filename>?w=50&a=center)`                          |
| Legacy sized image      | `<img src="attachments/<id>/<filename>" alt="alt" width="300" height="200">` |
| Document                | `[file.pdf](attachments/<id>/file.pdf)`                                      |
| Mermaid                 | Fenced ` ```mermaid ` block                                                  |
| Table                   | GFM table                                                                    |
| Code                    | Fenced block with language info                                              |

No YAML frontmatter. Machine-readable dates use ISO `YYYY-MM-DD`; display dates use the user's locale.

## 20. Non-functional requirements

### 20.1 Performance

- App shell interactive in under 2 seconds on a typical laptop after first load.
- Comfortable with at least 10,000 Notes.
- Use a windowed journal and one live editor; never render every day as an editor.
- Autosave and derived-index updates must not block typing.
- CodeMirror handles long notes; read-only rendering is limited to visible sections.

### 20.2 Reliability

- Autosave flushes on blur, route change and tab hide.
- Failed writes surface an error and keep the editor content.
- Full backup is the recovery path; Trash covers normal mistakes.
- Derived indexes can always be rebuilt from Markdown.

### 20.3 Accessibility

- Full keyboard navigation.
- Visible focus states.
- Sufficient contrast in light and dark themes.
- Dialogs trap focus and restore it on close.
- Form controls and icon buttons have accessible names.

### 20.4 Security and privacy

- No telemetry, analytics or remote data calls.
- Render imported/pasted HTML through a sanitiser.
- Strict CSP for the static app, including header-enforced `frame-ancestors 'none'`.
- Response headers deny framing, MIME sniffing, referrers and browser permissions.
- Attachment MIME types are validated; dangerous types are not rendered inline.

### 20.5 Browser support

- Current Chrome, Edge, Firefox and Safari.
- IndexedDB and service-worker support required.
- No OPFS or File System Access API dependency.

### 20.6 Testing

- Vitest: Tag parser, Task parser, Due Date parser, slug generation, link rewriting, HTML→Markdown conversion, v1 import mapping, backup manifest.
- Playwright: create/edit/rename a Page Note; tag filtering; journal navigation; task toggle; import preview; backup/restore.
- Fixture: a small v1 backup JSON committed for import tests.

## 21. Milestones

### M1 — Foundation & Notes (first usable app)

Deliver:

- SvelteKit SPA, Tailwind 4, CodeMirror 6, Dexie 4.
- App shell: sidebar, nav, calendar, responsive drawer.
- Page Notes: create, open, edit, rename, slug, autosave, Tags, Bookmark.
- Editor slash command menu and `Cmd/Ctrl+Enter` list cycling.
- Notes list with search box (basic filtering) and Tag filter.
- Single-day Journal editor with date picker and Today.
- Attachment storage and inline image rendering; extract v1 base64 images.
- v1 JSON import with preview, Space→Tag mapping, batch/undo.
- Full ZIP backup export.

Acceptance:

- Create a Page Note, write Markdown, reload, content persists.
- Type `/` and insert a table/task block from the slash menu.
- Press `Cmd/Ctrl+Enter` on a bullet and cycle to unchecked, checked, then bullet.
- Rename the title; URL changes; an existing internal link is rewritten.
- Add `#tag`; the note appears under that Tag.
- Open today's Journal; write; reload; content persists.
- Import a v1 backup; Page Notes, Journal Entries, Tags, Bookmarks and images appear.
- Export a full backup and restore it into a clean database.

### M2 — Journal & Navigation

Deliver:

- Windowed infinite Journal: one live editor, read-only neighbours, scroll anchoring, calendar jump, empty-day placeholders.
- Global search: title, body, tags, ranking, snippets.
- Tags view with counts and AND filtering; Tag rename/delete.
- Internal Link picker (`[[`) and derived Backlinks.
- Bookmarks view and sidebar section.
- Mermaid rendering.
- Attachment upload via drag/drop, paste, slash command; image size/alignment presets; PDF/file cards and viewer.
- Markdown ZIP export.

Acceptance:

- Scroll the Journal across several days; only one editor is live; scroll position is stable on hand-off.
- Search finds a phrase in a body and opens the note.
- Rename a Tag; all notes update.
- Link two notes; both show correct Backlinks.
- Insert an image, choose a size and alignment preset, reload; both persist.
- Insert a PDF; open it from its card.
- Export Markdown ZIP; files and attachments are readable outside the app.

### M3 — Tasks

Deliver:

- Task parser and derived index.
- `@due(YYYY-MM-DD)` and `@completed(YYYY-MM-DD)` parsing.
- Due Date and Completed Date date pickers.
- Planned Day from Journal Entries.
- Tasks view: Today, Upcoming, No date, Completed, Tag filter.
- Completed timeframe filter: Any time / Last 7 days / Last 30 days.
- Overdue highlighting.
- Toggle completion from the view, adding/removing the Completed Date.
- Add a Task to a future Journal day.

Acceptance:

- A task in today's Journal appears in Today without a Due Date.
- A task in a future Journal appears in Upcoming.
- An unfinished task in yesterday's Journal with no Due Date appears in Today as Carried over.
- Rescheduling a Carried-over task moves its Markdown line to the chosen Journal day.
- A Page Note task with no Due Date appears in No date.
- A task due yesterday is Overdue.
- Checking a task from the view writes `@completed(<today>)`; unchecking removes it.
- Completed view filters correctly by Last 7 days and Last 30 days.
- Tag filter narrows tasks correctly.

### M4 — Safety & Polish

Deliver:

- Trash: soft delete, restore, permanent delete, 30-day purge.
- PWA: manifest, service worker, offline app shell, install prompt.
- Persistent storage request and status.
- Backup reminder.
- Print/PDF stylesheet.
- Mobile polish.
- Dark/light/system theme.
- Import validation, error reporting and report download.

Acceptance:

- Delete a note, restore it from Trash.
- Purge a note; its unreferenced attachments are removed.
- Install the PWA; reload offline; notes still load.
- Print a note; chrome is hidden and content is readable.
- Trigger a failed import; no partial data is written.

### M5 — Optional carryovers

Candidates, only after core use:

- Snippets: reusable Markdown blocks triggered by slash commands.
- Timer: countdown widget.
- Further Mermaid and attachment polish.

## 22. Open questions

- Snippet and Timer details are deferred to M5.
- No other product-level questions remain; the next step is implementation planning.

## 23. Explicit requirements summary

For quick reference, the non-negotiable v2 requirements are:

1. Markdown is the stored source of truth for every Note.
2. Page Notes and Journal Entries are the same Note concept with different identity.
3. Tags are flat, inline `#hashtags`, many per Note.
4. Tasks are Markdown checkboxes with optional `@due(YYYY-MM-DD)` and `@completed(YYYY-MM-DD)`.
5. Journal Entries supply a Task's Planned Day, and unfinished past-planned tasks carry over into Today.
6. The Tasks view has Today/Upcoming/No date/Completed and Tag filters.
7. Internal Links are standard Markdown links; Backlinks are derived.
8. Titles are the first H1 of Page Notes; Slugs follow Titles and links are rewritten on rename.
9. The Journal is a windowed, date-ordered document with one live editor.
10. The app is a local-only, installable PWA with no backend.
11. Attachments are stored as Blobs and referenced by stable paths.
12. Full backup is a ZIP of `database.json` plus `attachments/`.
13. Markdown export is a ZIP of notes, journal entries and attachments.
14. v1 data is imported from Dexie JSON backups, with Space→Tag mapping, batching and undo.
15. Trash protects deleted Notes.
16. The slash command menu is retained and expanded; `Cmd/Ctrl+Enter` cycles list → unchecked → checked → list.
17. No Streaks, Kanban, multiple Spaces or Home stats.
