# Performance harness

Dev-only Chromium harness for the synthetic `work` library. It is not a
production benchmark and is not wired into CI.

## Prerequisites

Generate the dataset if it is not already present:

```sh
npm run data:generate -- --profile work --seed 20261212
```

This writes `datasets/work-20261212/v2-backup.zip`, which is gitignored.

## Run

```sh
npm run perf
```

For a more stable baseline:

```sh
PERF_RUNS=3 npm run perf
```

The harness:

1. Starts the Vite dev server on port 4174.
2. Opens Chromium at 1440×900.
3. Restores `datasets/work-20261212/v2-backup.zip` once through the real
   Settings → Backup & restore flow. This is setup only, not a measured
   scenario.
4. Runs the scenarios against that dataset.
5. Writes results to `perf/results/<timestamp>/`.

Override the dataset with `PERF_DATASET=/path/to/backup.zip`.

## What it measures

- **Wall time** for each scenario.
- **Long tasks** via a `PerformanceObserver` installed before load.
- **Opt-in app measures** from `src/lib/utils/perf.ts`:
  `library:read`, `library:snapshot`, `search:run`, `tasks:collect`,
  `tags:summarise`, `backlinks:scan`, `editor:save`.
- **CDP deltas** where the page does not navigate: `TaskDuration`,
  `ScriptDuration`, `LayoutDuration`, `RecalcStyleDuration`, plus
  `JSHeapUsedSize`.

The app marks exist only in dev and only when the URL has `?perf=1`.

## Scenarios

- `notes-list`
- `search-cold` (from Settings, so Note Syntax is cold)
- `search-warm`
- `search-after-warmup` (first search after the background warm-up finishes)
- `search-typing` (types a query at a human pace)
- `tag-dominant` (`#weeknight`)
- `tasks-today`
- `journal-heavy`
- `note-longest`
- `backlinks-hub`
- `typing-save`

Backup and restore are deliberately excluded. They are maintenance actions,
not daily interactions.

The dataset reader picks the longest Page Note, the heaviest Journal day and
the most-linked hub Note directly from the backup manifest.

## Results

```text
perf/results/<timestamp>/
  metrics.json   full run data
  summary.md     p50/p95, long tasks, app measures
```

`perf/results/` and `perf/traces/` are gitignored. Check in the harness and
written reports only if they are small and worth keeping.

## Notes

- The harness runs the dev server, not a production build. It is for local
  before/after comparisons on one machine.
- Every fresh page load in dev has a ~180ms boot task (module evaluation and
  hydration). It is a floor under the navigation scenarios and not app work.
- Dataset setup still downloads the automatic pre-restore backup; the harness
  deletes it after the restore. That restore is not timed or reported.
- The `typing-save` scenario mutates the longest Note. It runs once, after the
  read-only scenarios.
- Tasks-view numbers drift if the dataset's `today` no longer matches the
  machine date. Regenerate with `--today` for a fresh series, or keep one
  dataset for a single before/after comparison.

See `docs/performance/plan.md` for the wider plan.
