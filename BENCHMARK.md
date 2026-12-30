# Analyzer benchmark

Median elapsed time and median peak RSS over six runs on Linux x86-64 (4 vCPUs, 8 GiB). Each analyzer gets one excluded warm-up per repository. The harness rotates the order, uses a new output directory each time, and includes startup, Git subprocesses and JSON writes. Plotting is excluded.

| Repository | Analyzer | Final build | Peak RSS | Earlier run |
|---|---|---:|---:|---:|
| Theseus, 4 commits | Python | 542 ms | 81.7 MiB | 408 ms |
| | Bun | 132 ms | 51.9 MiB | 105 ms |
| | Blood | 21.9 ms | 5.1 MiB | 16.1 ms |
| Generated, 40 commits | Python | 561 ms | 81.6 MiB | 560 ms |
| | Bun | 1,896 ms | 110.3 MiB | 1,883 ms |
| | Blood | 120 ms | 5.2 MiB | 130 ms |

The final build took 4.7× less time than Python and 15.8× less than Bun on the generated history. The earlier run used the same protocol before a copy annotation on the plotting code and package metadata cleanup. Both runs passed the output comparison.

The small repository is [extoci/theseus at 0b5fb62](https://github.com/extoci/theseus/tree/0b5fb6216a2f9eb6ccd5be8cd70ae53624e404fa). The generated repository has 40 linear commits, 32 Python files of 200 lines each and three authors. Each subsequent commit edits two files. This favors unchanged-file reuse. Python and Blood both reuse blame, while Bun blames every file at every sample. These ratios won't necessarily carry over to large merge-heavy histories or widely spaced samples.

All three sample every commit on main with interval 0, two workers and default file filters. The Bun CLI passes the default interval as the radix to parseInt, so the harness calls the original analyze function directly to avoid sampling only one commit. Python samples first parents, so both comparison histories are linear.

Each run compares all six parsed JSON files against the first Python result. The harness strips the UTC .000Z suffix, maps Python's root directory label / to the empty string, and drops explicit zero-count survival entries. The Bun and Blood formats omit those entries. This checks nonzero survival counts, not equivalence of the survival estimators.

Wall time uses Python's monotonic performance counter around GNU time. RSS uses GNU time %M, the maximum reported for a process, not the simultaneous sum across workers. The Python baseline is [erikbern/git-of-theseus at 961bda0](https://github.com/erikbern/git-of-theseus/tree/961bda027ffa9fcd8bbe99d5b8809cc0eaa86464). Versions were Python 3.13.5, GitPython 3.2.1, Bun 1.4.4, Blood 0.0.28 and Git 2.47.3.

## Reproduce

From the checkout after the release build in the README, with GNU time at /usr/bin/time and Python venv available:

```sh
work=$(mktemp -d)
git clone https://github.com/erikbern/git-of-theseus "$work/python"
git -C "$work/python" checkout 961bda027ffa9fcd8bbe99d5b8809cc0eaa86464
python3 -m venv "$work/venv"
"$work/venv/bin/pip" install "$work/python"
git clone https://github.com/extoci/theseus "$work/bun"
git -C "$work/bun" branch -f baseline 0b5fb6216a2f9eb6ccd5be8cd70ae53624e404fa
git -C "$work/bun" checkout --detach baseline
git -C "$work/bun" branch -f main baseline
(cd "$work/bun" && bun install --frozen-lockfile)
PATH="$work/venv/bin:$PATH" python3 bench/compare.py "$work/bun/index.ts" ./git-of-theseus
```

The generated repository and outputs are temporary. Remove the scratch directory printed by `echo "$work"` when done.
