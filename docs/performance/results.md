# Baseline results and fixes

Local, dev-server, Chromium on one machine. Not a production benchmark. See
`plan.md` for scope and `perf/README.md` for how to run it.

Dataset: `work-20261212` (1,064 Notes, 1.79M Markdown characters, 1,317 Tasks).
`PERF_RUNS=3` unless noted.

## Baseline (before fixes)

| Scenario          | Wall p50 | Long tasks | Long-task ms | App measures                  |
| ----------------- | -------: | ---------: | -----------: | ----------------------------- |
| Notes list        |   388 ms |          2 |       260 ms | read 16 ms, snapshot 1 ms     |
| Search, cold      |   243 ms |          0 |         0 ms | search 209 ms                 |
| Search, warm      |   207 ms |          0 |         0 ms | search 37 ms                  |
| Dominant tag      |   481 ms |          2 |       363 ms | read 17 ms                    |
| Tasks             |   536 ms |          2 |       388 ms | collect 177 ms                |
| Heavy Journal day |   434 ms |          1 |       180 ms | —                             |
| Longest Page Note |   507 ms |          2 |       365 ms | backlinks 169 ms              |
| Hub Backlinks     |   508 ms |          2 |       373 ms | backlinks 173 ms              |
| Typing + save     |   946 ms |          0 |         0 ms | save 202 ms, backlinks 181 ms |

Every fresh load also carries a ~180 ms long task in dev mode from module
evaluation and hydration. It is a floor under the navigation scenarios and is
not app work.

## Fix 1 — Backlinks no longer parse the whole library

`getBacklinks` parsed every active Note on every open and save. It now skips any
Note whose Markdown does not contain the target path, so only the few Notes that
mention the target are parsed. The path check is a superset of a real link: a
link cannot resolve to a path its Note never mentions.

It also uses the library's shared Note Syntax cache instead of re-parsing.

| Measure                        | Before |    After |
| ------------------------------ | -----: | -------: |
| `backlinks:scan`, hub Note     | 173 ms |    12 ms |
| `backlinks:scan`, longest Note | 169 ms |   0.4 ms |
| `backlinks:scan`, on save      | 181 ms |     2 ms |
| `editor:save`                  | 202 ms | 12–28 ms |
| Longest Page Note, wall p50    | 507 ms |   403 ms |
| Hub Backlinks, wall p50        | 508 ms |   411 ms |

## Fix 2 — Library parse moves off the interaction path

The first search, Tags page and Tasks view each parse the whole library (~190 ms,
of which ~155 ms is the Lezer parse). The library now warms the shared Note
Syntax cache in the background, after the snapshot, using idle callbacks in
6 ms slices. Typing and navigation take priority; each slice stays under a frame
budget.

Steady state is measured by `search-after-warmup`, which waits for
`data-library-warm="true"` before searching.

| Measure                                 |   Cold | After warm-up |
| --------------------------------------- | -----: | ------------: |
| `search:run`                            | 198 ms |         50 ms |
| `search-after-warmup`, wall p50         |      — |        100 ms |
| `search-after-warmup`, wall p50 vs cold | 232 ms |        100 ms |

The trade-off is memory: the full Note Syntax cache now stays resident, roughly
+30 MB of heap in this dataset (search-cold heap 41 MB → 68 MB). Every new
snapshot restarts the warm-up, but only edited Notes are re-parsed.

Cold scenarios are unchanged by design: they navigate and act immediately, so
the background pass has not finished. That is the worst case, and it stays in
the matrix.

The numbers above were measured before Fix 3. Single-shot searches now include
the debounce, so they are not like-for-like with them.

## Fix 3 — Search waits for a pause instead of scanning per keystroke

The palette recomputed the whole-library scan on every input event. On the work
library that is ~37 ms warm per keystroke, so a 9-character query blocked the
main thread for ~340 ms spread over typing.

`search-typing` types `weeknight` at 45 ms per key and waits for a result. The
number of `search:run` samples shows how many scans ran.

| Measure                                 |  Before |  After |
| --------------------------------------- | ------: | -----: |
| Scans for a 9-character query           |       9 |      1 |
| `search:run` samples in `search-typing` |       9 |      1 |
| `search-typing`, script time            |  556 ms |  57 ms |
| `search-typing`, wall p50               | 1119 ms | 591 ms |

Behaviour:

- 120 ms trailing debounce. The previous results stay on screen while waiting,
  so there is no flash of an empty list.
- Enter flushes the pending query first, so it never opens or creates from stale
  results. The "Create Page Note" row stays live on the raw query, so it appears
  immediately.
- Closing the palette cancels the pending scan.

Single-shot scenario walls (`search-cold`, `search-warm`,
`search-after-warmup`) now include the 120 ms debounce, because they fill and
wait. Their `search:run` values are unchanged and remain the comparable number.

## Remaining candidates

- Notes list still spends ~80 ms parsing its 184 Page Notes for excerpts.
  Rendering is cheap; the parse is the cost.
- `liveQuery` re-reads and sorts the whole library on every save (~16 ms read,
  ~1–5 ms sort).
- The editor parses `readNote(markdown)` on every keystroke (~3 ms on the
  29k-character Note, ~0.2 ms typical).
- Persisting derived Note Syntax would remove the cold parse entirely, at the
  cost of a new cache table and invalidation rules.
