# git-of-theseus

A TypeScript/Bun port of Erik Bernhardsson's `git-of-theseus`.

The default command is interactive:

```sh
bunx git-of-theseus
```

Scriptable commands are also available:

```sh
bunx git-of-theseus analyze /path/to/repo --outdir theseus-data --branch main
bunx git-of-theseus stack-plot theseus-data/cohorts.json --outfile stack_plot.svg
bunx git-of-theseus line-plot theseus-data/authors.json --normalize --outfile authors.svg
bunx git-of-theseus survival-plot theseus-data/survival.json --outfile survival.svg
```

This port uses `isomorphic-git` for repository traversal and the installed `git`
binary for porcelain blame output. Plots are written as SVGs to avoid pulling in
a large plotting stack.
