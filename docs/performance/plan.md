# Performance testing plan

A dev-only optimisation helper for the synthetic `work` library. It is not a
production benchmark, a CI gate, or a user-facing feature.

## Decisions

- **Chromium on this machine only.** Results are for local before/after
  comparisons, not cross-device or production claims.
- **Opt-in, dev-only instrumentation.** Marks are behind `?perf=1` and
  `import.meta.env.DEV`, so production pays nothing.
- **Serial restore.** The work backup is restored once at the start of a run
  through the real Settings → Backup & restore flow. Scenarios then reload or
  navigate against that dataset.
- **Harness in git, results ignored.** `perf/` is checked in.
  `perf/results/` and traces are gitignored.

## Inputs

- Dataset: `datasets/work-20261212/v2-backup.zip` (gitignored).
- Regenerate:
  `npm run data:generate -- --profile work --seed 20261212`
- Shape: 1,064 Notes, 1.79M Markdown characters, 1,317 Tasks,
  177 internal / 1,424 external links, 58 attachments / 11.19MB,
  40 code / 30 tables / 21 Mermaid / 8 HTML.
- Run with `npm run perf`.

## Questions

- Which user-visible actions are slow enough to notice?
- Is the cost CPU, main-thread blocking, IndexedDB I/O, rendering or memory?
- Which dimension drives it: note count, Markdown bytes, Tasks, links,
  attachments or a specific component?
- What improves after a fix, and what regresses?

## Scenarios

| Scenario                | What to capture                                      |
| ----------------------- | ---------------------------------------------------- |
| Restore work backup     | prepare + apply time, long tasks                     |
| Notes list              | boot/navigation time, long tasks, heap               |
| Search, cold cache      | first search after a page that has not parsed Notes  |
| Search, warm cache      | second search                                        |
| Tag page                | render time for the dominant Tag                     |
| Tasks                   | derive + render time                                 |
| Journal, heavy day      | navigation + editor ready                            |
| Page Note, longest Note | editor ready                                         |
| Hub Note Backlinks      | editor + Backlinks ready                             |
| Typing + save           | keystroke latency, save complete, library resnapshot |
| Backup export           | time to download, long tasks, ZIP size               |

Each scenario records:

- wall-clock time
- long-task count, total and maximum
- opt-in app measures (`library:read`, `library:snapshot`, `search:run`,
  `tasks:collect`, `tags:summarise`, `backlinks:scan`, `editor:save`,
  `backup:create`, `restore:prepare`, `restore:apply`)
- CDP `TaskDuration`, `ScriptDuration`, `LayoutDuration`,
  `RecalcStyleDuration` and `JSHeapUsedSize` where the page does not navigate

`PERF_RUNS` controls repetitions of read-only scenarios. Default is 1 for a
quick pass; use 3–5 for a baseline.

## Instrumentation

`src/lib/utils/perf.ts` is a no-op unless the URL has `?perf=1` and the app is
running in dev. Marks are added at the places that matter:

- library snapshot read and sort
- search ranking
- Tasks and Tags summaries
- Backlinks scan
- editor save
- backup creation and restore prepare/apply

The harness reads them with `performance.getEntriesByType('measure')`.

## Phases

**Phase 0 — Harness and marks.** Done when `npm run perf` restores the work
dataset once and writes a `metrics.json` plus `summary.md`.

**Phase 1 — Baseline.** Run the scenario matrix with `PERF_RUNS=3` or `5`.
Publish the numbers. Change nothing.

**Phase 2 — Attribution.** Use the marks, CDP metrics and CPU profiles to
rank the top bottlenecks. If needed, generate diagnostic profiles (for example,
the same text without attachments) to isolate a dimension.

**Phase 3 — Fix and re-measure.** One change at a time, rerun the whole matrix,
and record the metric movement.

**Phase 4 — Guardrail.** Optional. Keep the full matrix local; if a CI smoke
test is added, use generous thresholds and a small profile.

## Known suspects to confirm or rule out

- `liveQuery(() => db.notes.toArray())` re-reads and sorts the whole library on
  every Note write.
- `getBacklinks` re-parses every active Note on each call.
- First search, Tasks and Tags parses every Note and fills the syntax cache.
- `zipSync` / `unzipSync` run on the main thread.
- The editor parses `readNote(markdown)` on every keystroke.
- The Notes list renders all Page Notes with excerpts.
- The Journal calendar and day rendering.

## Deliverables

- `perf/` harness and `npm run perf`.
- `perf/results/<timestamp>/metrics.json` and `summary.md` (ignored).
- A short baseline report with environment, p50/p95, long tasks and heap.
- A ranked findings list with evidence and proposed fixes.
- No production behaviour changes beyond opt-in, dev-only marks.
