# Windowed journal with one live editor

The Journal is a single date-ordered document with infinite scroll, but variable-height entries make true virtualisation with many editors expensive. v2 keeps exactly one live CodeMirror editor for the focused day, renders every other day as read-only Markdown, and windows the date range with `content-visibility` and scroll anchoring. This preserves the seamless journal feel without multiplying focus, undo and height-sync problems.

**Considered options:** single-day journal (rejected: loses the seamless timeline); three live editors for previous/current/next (rejected: three-way sync and height management); all visible days live (rejected: jank and memory).
