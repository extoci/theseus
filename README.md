# git-of-theseus

A TypeScript/Bun port of Erik Bernhardsson's `git-of-theseus`.

The default command is interactive:

```sh
bunx git-of-theseus
```

Scriptable commands are also available:

```sh
bunx git-of-theseus analyze /path/to/repo --branch main
bunx git-of-theseus stack-plot .theseus/cohorts.json --outfile .theseus/stack_plot.svg
bunx git-of-theseus line-plot .theseus/authors.json --normalize --outfile .theseus/authors.svg
bunx git-of-theseus survival-plot .theseus/survival.json --outfile .theseus/survival.svg
```

This port uses `isomorphic-git` for repository traversal and the installed `git`
binary for porcelain blame output. Analysis data and plots default to `.theseus/`.
Plots are written as SVGs to avoid pulling in a large plotting stack.
