# Synthetic dataset factory

This folder builds fake My Notes libraries for performance work. It never reads
or copies real notes.

Three ideas:

- **A profile is a spec sheet.** It describes the _shape_ of a library: counts,
  sizes, distributions, ratios and dates. It is not note content.
- **The generator is the factory.** It invents recipe/food-journal content and
  shapes it until it matches the profile.
- **The ZIP is the import artifact.** It is a normal v2 backup that the app's
  existing **Settings → Backup & restore** page can restore.

Only the profile, generator and this README live in git. Generated ZIPs and
reports go to `datasets/`, which is gitignored.

## The `work` profile

`workProfile` in `profiles.mjs` is calibrated from the real library's **Library
stats** report on 2026-12-12:

| Metric                                |               Real library |              `work` target |
| ------------------------------------- | -------------------------: | -------------------------: |
| Notes                                 |                      1,064 |                      1,064 |
| Page Notes                            |                        184 |                        184 |
| Journal Entries                       |                        880 |                        880 |
| Journal span                          |        1,724 days at 51.0% |        1,724 days at 51.0% |
| Markdown characters                   |                  1,787,724 |                  1,787,724 |
| Tasks                                 |                      1,317 |                      1,317 |
| Completed / open                      |                1,168 / 149 |                1,168 / 149 |
| Carried-over open Tasks               |                        141 |                        141 |
| Tags                                  |  14 unique, 58 assignments |  14 unique, 58 assignments |
| Internal / external links             |                177 / 1,424 |                177 / 1,424 |
| Internal link targets                 |                         56 |                         56 |
| Attachments                           | 58 files, 11,190,926 bytes | 58 files, 11,190,926 bytes |
| Notes with attachments                |                         36 |                         36 |
| Fenced code / tables / Mermaid / HTML |           40 / 30 / 21 / 8 |           40 / 30 / 21 / 8 |

The profile also carries the distributions behind those totals:

- Page Note and Journal Entry Markdown length at min, p50, p90, p99 and max.
- Tasks per Note at min, p50, p90, p99 and max.
- Attachment size at min, p50, p90, p99 and max.
- Tag usage counts, including one dominant tag.
- Internal-link fan-out counts, including a hub pattern and a self-link target.
- External links per Note.

`quantileValues` reconstructs a sample from those anchors. It searches for a
convex curve between p50 and p90 so the sample mean matches the real mean while
the anchors stay put. That keeps the long tail and the exact total.

A `work` run with seed `20261212` produces 1,064 Notes, 1,787,747 Markdown
characters (target 1,787,724), 1,317 Tasks, 177 internal and 1,424 external
links, and 58 attachments totalling 11,190,926 bytes. The handful of extra
characters come from Notes whose structural blocks are larger than their filler
target.

## What the generator does

`buildDataset(profile, seed)`:

1. Picks 880 Journal Dates across the real span, weighted towards weekdays.
2. Invents 184 unique Page Note titles and slugs.
3. Creates Note length targets from the profile and trims them to the exact
   Markdown character totals.
4. Assigns Tags with the real counts and skew.
5. Marks the Notes that carry code, tables, Mermaid, HTML and images.
6. Creates 1,317 Tasks with the real split: almost all in Journal Entries,
   almost no Due Dates, 141 carried over, one Due Date.
7. Builds the internal-link graph with the real target fan-out, a self-link and
   duplicate links, then adds the external links.
8. Generates 58 real PNG files at the requested sizes. The images are random
   noise on purpose: they do not compress much, so the backup stays dominated
   by attachment bytes like the real library.
9. Fills each Note with recipe-style prose to hit its length target, then
   appends the structural blocks (images, code, tables, Tasks, links).
10. Emits a v2 backup manifest and attachment bytes, plus a summary report.

Same seed → same dataset. A different seed gives a statistically similar library
with different wording, notes and link choices.

## Why the shape matters

The app's performance depends on these dimensions more than on the exact words:

- **Note count and total Markdown bytes** drive the one `liveQuery` snapshot,
  sorting, search and Note Syntax parsing.
- **Page/Journal length distributions** affect editor typing and the long tail
  of parse costs.
- **Tasks and Tags** drive the Tasks and Tags views.
- **Internal link fan-out** drives Backlinks, which currently re-parses Notes.
- **Attachment bytes** drive backup and restore, because ZIP work is synchronous
  on the main thread.
- **Journal date coverage** drives the calendar and Journal navigation.

A fake library made only of small notes would exercise the wrong bottlenecks.
The `work` profile keeps the awkward parts: text is only ~1.79M characters while
attachments are ~10.7 MiB, Tasks are almost entirely journal-based, Tags are
sparse, and a few Notes carry most of the Backlinks.

## Usage

```sh
npm run data:generate -- --profile work --seed 20261212
```

Output:

```text
datasets/work-20261212/v2-backup.zip
datasets/work-20261212/summary.json
```

Options:

- `--profile work|smoke` — which spec sheet to use.
- `--seed 20261212` — change it for a different dataset with the same shape.
- `--out path` — write somewhere other than `datasets/<profile>-<seed>`.
- `--today 2026-12-12` — move the library's reference date without editing the
  profile. Useful if you want current-day Tasks to look sensible later.

Then:

1. Restore `v2-backup.zip` from **Settings → Backup & restore**. A pre-restore
   backup is downloaded first; keep it if the browser contains real notes.
2. Open **Settings → Library stats** and compare the synthetic library to
   `summary.json` and the profile.
3. Tune the profile if a distribution is materially wrong, regenerate, repeat.
4. Use a fixed seed as the baseline for before/after performance measurements.

`summary.json` contains the actual generated summary, the ZIP size and the full
profile target, so a run is self-describing.

## What this is not

- It is not a copy, summary or reconstruction of real notes.
- It does not reproduce real titles, projects, teams, tags or wording.
- It is not a hand-made fixture; it is generated, seeded and adjustable.
- It is not checked in. Only the generator, profiles and README are.

## Files

```text
scripts/generate-dataset.mjs     CLI: build, zip, write, print summary
scripts/dataset/model.mjs        factory
scripts/dataset/model.spec.mjs   manifest validation and real restore-path test
scripts/dataset/profiles.mjs     work and smoke spec sheets
scripts/dataset/quantiles.mjs    quantile-ladder reconstruction
scripts/dataset/png.mjs          deterministic PNG attachment generator
scripts/dataset/random.mjs       seeded PRNG and UUIDs
scripts/dataset/dates.mjs        UTC date helpers
```
