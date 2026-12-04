# Attachments as IndexedDB Blobs with stable Markdown paths

Images and documents must work offline, survive backup and remain readable outside the app. v2 stores Attachments as Blob rows in Dexie, referenced from Markdown by a stable path such as `attachments/<id>/<filename>`, deduplicated by content hash. Full backups and Markdown ZIP exports write those paths as real files; the renderer resolves them to local Blobs.

**Considered options:** OPFS file system (rejected: browser variance and a separate backup story); inline base64 (rejected: huge notes and poor PDF support); external links only (rejected: useless offline).
