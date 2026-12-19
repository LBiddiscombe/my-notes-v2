# Architecture follow-up plan — December 2026 Whiteboard session

**Source:** [19 December 2026 architecture review](./architecture-review-2026-12-19.html)
**Status:** Candidate 1 grilled and ready to implement. Candidates 2–6 are not selected and are out of scope.
**Goal:** Deepen the Whiteboard editor by extracting a headless Whiteboard Session from `WhiteboardEngine`, with no user-visible behaviour change.

## Start here (next session)

Implement Candidate 1 from this document. The design decisions below are settled; do not re-grill them unless the code contradicts them. Read [ADR-0009](./adr/0009-first-party-whiteboard-engine.md) and the **Whiteboard Session** entry in [CONTEXT.md](../CONTEXT.md) first.

Current baseline:

- `src/lib/whiteboards/engine/engine.ts` is a 1,462-line class with 31 public commands and event handlers.
- The 28 whiteboard unit tests cover only pure helpers; nothing instantiates `WhiteboardEngine`.
- `e2e/whiteboards.spec.ts` has 8 browser tests with 10 fixed sleeps.
- Unit baseline: 40 files, 250 tests passing.
- `WhiteboardEditor.svelte` is the only consumer of `WhiteboardEngine`.

Relevant files:

1. `src/lib/whiteboards/engine/engine.ts` — the class to replace.
2. `src/lib/whiteboards/engine/{geometry,render,order,snap,history,input,source,constants,types}.ts` — pure helpers and shared types to keep.
3. `src/lib/whiteboards/engine/render.ts` — canvas draw primitives used by the renderer adapter.
4. `src/lib/components/WhiteboardEditor.svelte` — canvas host, chrome, toolbar flyouts, keyboard help, textarea, and the DOM adapter wiring.
5. `src/lib/components/WhiteboardDialog.svelte` — calls `getSource`, `hasContent`, `exportPreview`, `focus`; keep this interface unchanged.
6. `src/lib/whiteboards/index.ts` and `src/lib/whiteboards/engine/index.ts` — public whiteboard exports.
7. `e2e/whiteboards.spec.ts` — behaviour regression suite.

Do not run `git push`. Commit locally when asked.

## Settled decisions

| #   | Question                     | Decision                                                                                                                                                                                                                                                                |
| --- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Input seam                   | The session receives normalised input intents. A DOM adapter is the only thing that knows about browser `PointerEvent` / `KeyboardEvent` / `WheelEvent`, pointer capture, and element coordinates.                                                                      |
| 2   | Camera and viewport          | The session owns camera, viewport size, pan/zoom/fit, wheel handling, and screen→world conversion. Camera is view state only and never enters the Whiteboard Source. The adapter reports canvas size and canvas-local pointer positions.                                |
| 3   | Inline text editing          | The session owns editing state: open editor, input, commit, cancel, empty standalone text removal, remeasure, and history. Text measurement enters through an injected measurer. The DOM overlay adapter positions/focuses the textarea and forwards input/blur/Escape. |
| 4   | Read model and notifications | One read model/scene snapshot serves the canvas renderer and chrome. Two notification kinds exist: document commits (dirty/autosave) and view/selection changes (redraw/toolbar refresh). Camera and selection changes never dirty the board.                           |
| 5   | PNG preview export           | Export is a renderer/export adapter concern. It takes the session source and renders the light-theme whole-board PNG on an offscreen canvas. The session knows nothing about blobs or DOM canvases. `WhiteboardEditor` keeps `exportPreview()` for the dialog.          |
| 6   | Engine replacement           | Replace `WhiteboardEngine` outright with no compatibility wrapper; `WhiteboardEditor.svelte` is the only consumer. Keep the existing pure helpers in place. Add **Whiteboard Session** to `CONTEXT.md`.                                                                 |
| 7   | Session write interface      | One typed intent entry point (`dispatch(intent)`) handles pointers, keys, and commands, alongside the read model and subscriptions. Do not grow separate public methods for each toolbar command or gesture step.                                                       |

## Target shape

**Whiteboard Session** is the deep, headless module. It owns:

- elements, connections, selection, selected connection, tool;
- camera, viewport size, screen→world conversion, fit-to-content;
- pointer gesture state, snapping, clipboard, history;
- inline text-editing state and empty-text removal;
- the read model for renderer/chrome and the two notification classes;
- the Whiteboard Source snapshot and `hasContent()`.

It imports no Svelte, database, or DOM globals. It receives normalised intents and an injected text measurer.

Suggested module layout (names can settle during implementation, semantics cannot):

- `src/lib/whiteboards/session/session.ts` — `WhiteboardSession` implementation.
- `src/lib/whiteboards/session/intents.ts` — typed intent and read-model types.
- `src/lib/whiteboards/session/session.spec.ts` — in-process session tests with a deterministic measurer.
- `src/lib/whiteboards/adapters/canvasRenderer.ts` — draws the scene snapshot through the existing `render.ts` helpers, owns DPR and canvas sizing.
- `src/lib/whiteboards/adapters/textOverlay.ts` — positions/focuses the textarea from session/layout facts and forwards input/blur/Escape.
- `src/lib/whiteboards/adapters/pngExport.ts` — offscreen whole-board PNG export (light theme, 1x, existing bounds/size rules).
- `src/lib/whiteboards/adapters/domInput.ts` — maps DOM pointer/keyboard/wheel events to typed intents and owns pointer capture; `input.ts` wheel classification stays a pure helper.
- `src/lib/whiteboards/adapters/canvasMeasurer.ts` — browser measurer adapter; tests use a deterministic stub.

Target write/read surface, illustrative:

```ts
session.dispatch(intent); // pointer, wheel, key, command, or text-editing intent
const scene = session.getScene(); // one read model for canvas + chrome
session.subscribe({ onDocumentCommit, onViewChange }); // semantics, not fixed callback names
```

Intent families to cover:

- **Pointer:** down, move, up, cancel, double-click with canvas-local coordinates, button, modifiers.
- **Wheel:** deltas, delta mode, modifiers, canvas-local position.
- **Key:** down, up with key/code/modifiers/repeat; space-held panning, tool shortcuts, undo/redo, copy/cut/paste, duplicate, delete, Escape.
- **Commands:** tool, clear board, colour, font size, text alignment, vertical alignment, layer move, delete selection, zoom, fit, viewport resize.
- **Text editing:** input, commit/blur, cancel/Escape. Adapter forwards textarea events; session owns the element text and history entry.

The read model must carry enough transient state for the canvas adapter to draw without reading session internals: elements/connections, selection/selected connection, editing id, hover connect target, active gesture preview (rubberband, connecting line, resize handle), camera, viewport size, tool, and history flags. Chrome derives its own toolbar capabilities and placement from this read model plus its own DOM measurements; there is no reverse `setControlsSize` call into the session.

`WhiteboardEditor.svelte` remains the chrome and DOM binding module: it creates the session, binds DOM events to intents, subscribes the renderer/chrome, owns toolbar/flyout/help state, positions the text overlay adapter, and delegates `getSource`, `hasContent`, `focus`, and `exportPreview` as it does today. `WhiteboardDialog.svelte` is unchanged.

## Steps

1. **Add session tests and implementation skeleton.** Define typed intents and the scene read model; create `WhiteboardSession` with injected measurer and notification semantics. Write helper test utilities for dispatching pointer/key sequences and reading the scene.
2. **Port document commands and history.** Tool selection, placing shapes/text/notes, moving with snapping/Alt bypass, resizing, rubberband selection, connection creation, duplicate/copy/cut/paste, delete, layer move, colour, font size, alignments, clear, undo/redo. Assert document commits vs view/selection notifications separately.
3. **Port camera and wheel behaviour.** Pan, zoom at point, fit-to-content, viewport resize, space/hand panning, right/middle-drag panning; verify camera movement never emits a document commit.
4. **Port inline text editing.** Open/input/commit/cancel, blur, Escape, Enter rules for standalone text, empty-text removal, standalone remeasure and shape text editing state. Use a deterministic measurer in tests.
5. **Extract browser adapters.** Canvas renderer uses the existing draw helpers and scene; DOM input converts events to intents and owns pointer capture; text overlay positions/focuses/forwards textarea events; canvas measurer; PNG export adapter renders light-theme whole-board PNG.
6. **Rewire `WhiteboardEditor.svelte`.** Replace `new WhiteboardEngine(...)` with session + adapters. Keep toolbar, flyouts, help peek, zoom display, focus, and loading behaviour identical. Move toolbar capability/placement derivation into chrome from scene facts and its own measured box.
7. **Delete `WhiteboardEngine` and `engine.ts`.** Remove obsolete types (`WhiteboardUiState`, `WhiteboardSelectionControls`) or replace them with chrome/session types. Keep exported element/source types and pure helpers intact; update `whiteboards/index.ts` and `engine/index.ts`.
8. **Add regressions and verify.** Keep all 28 helper tests; add session unit tests covering the behaviours previously only reached by e2e. Keep whiteboard e2e passing unchanged, or strengthen assertions only where the same behaviour is covered.
9. **Update docs.** Keep the `CONTEXT.md` **Whiteboard Session** entry; amend ADR-0009 to record the session/adapter split and that the headless session owns interaction state while browser adapters own canvas rendering, DOM overlay, DOM input and PNG export.

## Verification

Run from the repo root:

- `npm run check`
- `npm run lint`
- `npm run test:unit -- --run` — baseline 40 files / 250 tests; new session tests raise the count.
- `npx playwright test e2e/whiteboards.spec.ts` — 8 existing whiteboard e2e tests.
- `npm run test:e2e` — full suite.
- `npm run build` — includes CSP and security-header checks.

Manual smoke in the app: create a Whiteboard from the slash command, add a note, rect, ellipse, text and arrow; drag/snap with Alt bypass; resize; rubberband select; copy/paste/duplicate; layer/align/colour/font commands; undo/redo; pan/zoom/fit; edit text and clear; close; reopen from the preview and from the Attachments page. Confirm preview export is light-theme whole-board and unchanged.

## Acceptance checklist

- [ ] `WhiteboardSession` is headless: no Svelte, database, DOM globals, `HTMLCanvasElement`, `Blob`, or textarea dependencies.
- [ ] Session writes go through one typed intent entry point plus the read model; no separate public method per command/gesture step.
- [ ] Session owns camera, viewport, screen→world conversion, gestures, snapping, clipboard, history, and inline text-editing state.
- [ ] One read model serves canvas and chrome; document-commit notifications drive dirty/autosave, view/selection notifications drive redraw/toolbar only.
- [ ] Canvas renderer, DOM input, text overlay, measurer, and PNG export live behind adapters outside the session.
- [ ] `WhiteboardEditor.svelte` keeps `getSource`, `hasContent`, `exportPreview`, and `focus`; `WhiteboardDialog.svelte` is unchanged.
- [ ] `WhiteboardEngine` and `engine.ts` are deleted; pure helpers remain and circular imports do not appear.
- [ ] In-process session tests cover gestures, shortcuts, snapping, clipboard, history, text editing, camera, and notification separation without a canvas.
- [ ] Existing whiteboard e2e and helper tests pass; `check`, `lint`, full unit, full e2e, and `build` pass.
- [ ] `CONTEXT.md` contains **Whiteboard Session**; ADR-0009 is amended.
- [ ] No visible behaviour change and no Whiteboard Source schema change.

## Out of scope

- Candidate 2 (Whiteboard lifecycle module), Candidate 3 (element model), Candidate 4 (text layout unification), Candidate 5 (selection chrome module), Candidate 6 (Mermaid render seam), and the structural gaps. Parts of Candidate 5 may fall out naturally when toolbar derivation leaves the session, but do not expand the refactor into a separate design pass.
- Storage, backup, preview lifecycle, Note reference insertion/removal, source schema version, Mermaid rendering, and the December 6 follow-up work.
- New Whiteboard features or UI changes.

## Grilling log

### Candidate 1 — Whiteboard session

- Selected candidate: 1 — Split the Whiteboard editor into a headless session and a canvas adapter.
- Input seam: normalised typed intents; DOM adapter owns browser event conversion and pointer capture.
- Camera/view: session owns camera, viewport size, pan/zoom/fit/wheel and screen→world conversion; camera stays out of the Source.
- Text editing/measurement: session owns editing state and history; measurement is injected; DOM overlay adapter only positions/focuses/forwards events.
- Read model/notifications: one read model; document commits vs view/selection changes are separate; camera/selection never dirty.
- Export: PNG preview export lives in the export adapter; `WhiteboardEditor` delegates.
- Migration: replace `WhiteboardEngine` outright, no facade; keep pure helpers; add **Whiteboard Session** to `CONTEXT.md`.
- Session write interface: one typed `dispatch(intent)` entry point plus read model/subscriptions.
- Status: design settled; implementation not started. Ready to pick up in the next session.
