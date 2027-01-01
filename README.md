# git-of-theseus

a [blood](https://blood-lang.org/) port of [Erik Bernhardsson's git-of-theseus](https://github.com/erikbern/git-of-theseus). see which parts of your repo survive over time.

## build

with blood 0.0.28 and clang installed:

```sh
BLOOD_JOBS=1 blood build theseus.main --release --opt z --lto full -o git-of-theseus
./git-of-theseus
```

the binary needs git on your path. running it without arguments opens the interactive cli.

it will ask what repo you want to analyze, write the data into `.theseus/`, then ask if you want plots from the data it just made.

## requirements
- `git` installed and available in your `PATH`
- the target repo needs to have actual commits, because this is powered by git history/blame

## optional faster blame on linux

[bit](https://github.com/maria-rcks/bit) supports incremental blame from [1ba9257](https://github.com/maria-rcks/bit/commit/1ba92572036e850be096ce355c567ebe5cf17bb0) onward. build it separately and point theseus at its binary:

```sh
export THESEUS_BIT="$HOME/code/bit/dist/git"
./git-of-theseus analyze ~/code/my-repo --branch main
```

or install that binary as `theseus-bit` on your `PATH` for automatic detection. both work in interactive mode too. an explicit path must be absolute. theseus checks the version string once and reports a bad explicit setting.

keep git installed. it handles history, tree listings and `--ignore-whitespace`. bit hands unsupported blame requests back to git. set `THESEUS_BIT=0` to skip detection and use the normal `git` command for everything.

## what it makes
analysis writes json files into `.theseus/` by default:

- `cohorts.json` – lines grouped by when they were originally added
- `authors.json` – lines grouped by author
- `exts.json` – lines grouped by file extension
- `dirs.json` – lines grouped by top-level directory
- `domains.json` – lines grouped by author email domain
- `survival.json` – line survival data used for the survival plot

plots are svg files, also in `.theseus/` by default.

## commands
interactive mode is the intended path:

```sh
./git-of-theseus
```

scriptable commands exist too:

```sh
./git-of-theseus analyze ~/code/my-repo --branch main
./git-of-theseus stack-plot .theseus/cohorts.json --outfile .theseus/stack_plot.svg
./git-of-theseus line-plot .theseus/authors.json --normalize --outfile .theseus/authors.svg
./git-of-theseus survival-plot .theseus/survival.json --outfile .theseus/survival.svg
```

## useful flags
- `--outdir .theseus` – change where analysis data is saved
- `--branch main` – pick the branch/ref to analyze
- `--interval 604800` – sample commits at least this many seconds apart
- `--procs 4` – run more blame jobs in parallel
- `--all-filetypes` – include everything, not just common code extensions
- `--ignore 'dist/**'` – skip paths
- `--only 'src/**'` – only include paths
- `--ignore-whitespace` – pass `-w` to git blame

## quick examples
analyze a repo and use the interactive plot prompt:

```sh
./git-of-theseus
```

analyze another repo from here:

```sh
./git-of-theseus analyze ~/code/my-repo --branch main
```

only look at source files in one directory:

```sh
./git-of-theseus analyze ~/code/my-repo --branch main --only 'src/**'
```

make an author share plot after analysis:

```sh
./git-of-theseus line-plot .theseus/authors.json --normalize --outfile .theseus/authors.svg
```

## troubleshooting
- `Not a git repository`
  check the path you entered. `~` is supported, but the final path still has to be a git repo.
- `Branch/ref "master" was not found`
  a lot of repos use `main`. pass `--branch main` or choose `main` in the interactive cli.
- analysis is slow
  yeah. git blame over history is not exactly a spa day. try increasing `--interval`, adding `--only 'src/**'`, or excluding generated folders with `--ignore 'dist/**'`.
- plots look empty
  make sure the analyzed files matched the default code extension list, or rerun with `--all-filetypes`.

## details

the analyzer walks the selected ref with git log, reads trees with git ls-tree and counts runs from git blame --incremental. it reuses blame for unchanged files when the previous sample is the sole parent. a failed blame stops analysis instead of silently counting zero lines.

`--only` and `--ignore` match repository-relative paths with `*`, `?` (one byte), and `**` (across directories). repeat the flag for alternatives. picomatch extensions like braces and character classes aren't supported. blood files are included by default.

the six json files follow the bun version's format. survival histories contain positive counts only. the survival plot treats the end of a history as the end of observation. `--exp-fit` is accepted for compatibility and does not add a fit.

## development

```sh
blood check
blood lint
sh test/cli.sh
```

run the shell test after building. see [benchmarks](BENCHMARK.md) for the comparison with python and bun.
