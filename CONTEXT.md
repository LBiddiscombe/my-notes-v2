# My Notes v2

A local-first personal note-taking app for writing Markdown notes, keeping a daily journal, and tracking dated tasks.

## Language

### Notes

**Note**:
The single written-document concept in the app. Every Note has Markdown content and is either a Page Note or a Journal Entry.
_Avoid_: document, doc, file, item

**Page Note**:
A Note that is not tied to a calendar date and is organised by Tags.
_Avoid_: page, doc, document, note page

**Journal Entry**:
A Note identified by a calendar date, with at most one per day.
_Avoid_: daily note, daily journal, diary entry

**Title**:
The human-readable name of a Page Note, written as its first H1.
_Avoid_: subject, name, heading

**Journal Date**:
The calendar date that identifies a Journal Entry and acts as the Planned Day for Tasks written in it. A Journal Entry has no authored Title.
_Avoid_: daily date, journal title

**Slug**:
The URL-safe identifier derived from a Page Note's Title. Changing the Title changes the Slug and rewrites internal links that pointed at the old Slug.
_Avoid_: URL, path, handle

**Note Syntax**:
The parsed structure of a Note's Markdown: its Title, Tags, Internal Links, Attachment references, Tasks and plain text. Note Syntax is derived from Markdown on read and is never stored; edits are expressed as pure rewrites of the Markdown.
_Avoid_: document model, note document, AST, parser output

**Note Summary**:
The display facts for a Note: its Title or Journal Date, where it lives, a short excerpt, its Tags, and whether it is a Page Note or Journal Entry.
_Avoid_: note card, preview, metadata

**Library**:
The collection of all Notes in this browser, including Notes in Trash.
_Avoid_: database, storage, workspace

### Rendering

**Read-only Render**:
The non-editable Markdown view used for past Journal days, printing and export, produced by the static HTML renderer rather than the editor.
_Avoid_: preview, preview pane, HTML view

**Rendering Contract**:
The shared definition of how each Markdown element is presented, consumed by both the editor and the Read-only Render.
_Avoid_: theme, design system, stylesheet

**Selection Popover**:
The floating toolbar shown beside a settled, non-empty selection in the editor, offering inline formatting, list conversion and Copy as rich text.
_Avoid_: context menu, bubble, floating toolbar

**Table Toolbar**:
The floating toolbar shown while the caret is inside a table in the editor, offering structural row and column edits as Note Syntax rewrites of the raw Markdown.
_Avoid_: table menu, grid toolbar, table editor

### Organisation

**Tag**:
A flat, case-insensitive label applied to a Note. A Note may have zero or many Tags, and a Tag may apply to many Notes.
_Avoid_: folder, directory, category, label, notebook

### Links

**Internal Link**:
A standard Markdown link whose target is another Note in the app.
_Avoid_: mention, wiki link, reference

**Backlink**:
A reference from another Note to this Note, derived by scanning Internal Links. Backlinks are not authored directly.
_Avoid_: mention, reverse link

**Attachment**:
A stored file such as an image or PDF, referenced from a Note by a stable path rather than embedded in the Markdown.
_Avoid_: asset, file, upload, image blob

**Attachment Reference**:
The stable `attachments/<id>/<filename>` path a Note uses to point at an Attachment.
_Avoid_: file path, asset URL, attachment link

### Whiteboards

**Whiteboard**:
A diagram authored in an embedded whiteboard editor and shown in Notes through an image preview. Opening the preview edits the Whiteboard.
_Avoid_: canvas, board, drawing, sketch

**Whiteboard Source**:
The saved editable content of a Whiteboard that can regenerate its image preview.
_Avoid_: canvas data, board JSON, document

**Whiteboard Session**:
The live editing state of one Whiteboard while its editor is open: its elements, connections, selection, camera and command history. A Whiteboard Session is never stored; only the Whiteboard Source and its image preview are.
_Avoid_: engine, canvas, board state, document

### Tasks

**Task**:
An actionable Markdown checkbox item embedded in a Note. A Task may carry one optional Due Date and one optional Completed Date.
_Avoid_: todo, to-do, action item

**Due Date**:
The single calendar date by which a Task should be completed.
_Avoid_: deadline, scheduled date, start date

**Completed Date**:
The calendar date on which a Task's checkbox was last marked complete.
_Avoid_: done date, completion timestamp

**Planned Day**:
The date of the Journal Entry in which a Task appears. A Task in a Page Note has no Planned Day.
_Avoid_: scheduled date, start date

### Navigation

**Bookmark**:
A Note marked for quick access from the Bookmark list.
_Avoid_: favourite, favorite, pin, star

**Trash**:
The holding area for deleted Notes before they are permanently removed.
_Avoid_: bin, recycle bin, archive

### Migration

**Space (v1)**:
An isolated v1 database. v1 Spaces are replaced in v2 by Tags on a single library.
_Avoid_: workspace, database (for v2)

**Import Batch**:
One run of importing a v1 backup. An Import Batch can be undone as a unit.
_Avoid_: migration, job, sync
