#!/bin/sh
set -eu
bin="$PWD/git-of-theseus"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
git init -q -b main repo
cd repo
git config user.name 'Ada & Co'
git config user.email ada@example.org
mkdir -p src/nested
printf 'a\nb\n' >'src/nested/a file.py'
echo note >notes.txt
git add .
GIT_COMMITTER_DATE=2020-01-02T00:00:00Z git commit -qm first
echo c >>'src/nested/a file.py'
git config user.name Bob
git add .
GIT_COMMITTER_DATE=2021-02-03T00:00:00Z git commit -qm second
cd ..
"$bin" analyze repo --branch main --cohortfm %Y-%m --only 'src/**/*.py' --quiet
grep -F '"y":[[2,2],[0,1]]' .theseus/authors.json
grep -F 'Code added in 2021-02' .theseus/cohorts.json
"$bin" stack-plot .theseus/cohorts.json --max-n 1 --outfile stack.svg
grep -q '>other<' stack.svg
"$bin" line-plot .theseus/authors.json --normalize --outfile line.svg
grep -q 'Ada &amp; Co' line.svg
"$bin" survival-plot .theseus/survival.json --outfile survival.svg
grep -q '<polyline' survival.svg
"$bin" analyze repo --ignore 'src/**' --quiet
grep -F '"labels":[]' .theseus/exts.json
printf '1\nrepo\noutput\nmain\n0\n1\ny\nn\n123\n' | "$bin"
test -s output/stack_plot.svg && test -s output/authors_plot.svg && test -s output/survival_plot.svg
grep -F '.txt' output/exts.json

# A side-by-side installation handles blame only. Git still reads the history.
mkdir tools
cat >tools/theseus-bit <<'SH'
#!/bin/sh
set -eu
if [ "$1" = --version ]; then echo 'git version 2.47.3 (bit test)'; exit 0; fi
test "$1" = blame && test "$2" = --incremental && test "$3" != -w || exit 1
touch "$TRACE"
exec git "$@"
SH
chmod +x tools/theseus-bit
export TRACE="$tmp/used-bit" PATH="$tmp/tools:$PATH"
unset THESEUS_BIT
"$bin" analyze repo --branch main --quiet --outdir auto
test -f "$TRACE"
rm "$TRACE"
THESEUS_BIT=0 "$bin" analyze repo --branch main --quiet --outdir stock
"$bin" analyze repo --branch main --quiet --ignore-whitespace --outdir whitespace
test ! -f "$TRACE"
diff -r stock auto
diff -r stock whitespace
