# Markdown is canonical; CodeMirror is the editor

v1 stored TipTap HTML plus JSON and only produced Markdown for copy/export. v2 stores Markdown as the source of truth and edits it with a CodeMirror 6 WYSIWYG layer; HTML is generated only for read-only rendering, printing or export. This keeps notes portable, avoids rich-text lock-in, and matches the existing `wysiwyg-markdown-editor` prototype. The cost is a one-time HTML→Markdown conversion for v1 import and an editor that must manage Markdown syntax.

**Considered options:** keep HTML/TipTap (rejected: lock-in and conversion on every export); store both Markdown and HTML (rejected: two sources of truth); split Markdown/preview panes (rejected: worse writing experience).
