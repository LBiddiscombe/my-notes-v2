# Agent instructions

## Git

- **Do not push by default.** Committing locally is fine when asked, but never run `git push` or otherwise publish to a remote. The user pushes when ready.
- Only run `git push` if the user explicitly asks to push in that same request.
- Keep generated experiment data out of git. Synthetic libraries and stats reports belong in `datasets/`, which is gitignored.

## Project context

- Domain language lives in `CONTEXT.md`.
- Architectural decisions live in `docs/adr/`.
