#!/usr/bin/env bun
import { Command, Option } from "commander";
import { analyze } from "./analyze";
import { PromptCancelledError, runInteractive } from "./interactive";
import { linePlot, stackPlot, survivalPlot } from "./svg";

export function buildProgram() {
  const program = new Command();
  program
    .name("git-of-theseus")
    .description("Analyze how code in a git repository changes over time")
    .version("0.1.0")
    .action(runInteractive);

  program
    .command("analyze")
    .description("Analyze a git repository and write JSON data files")
    .argument("<repo_dir>", "repository to analyze")
    .option("--cohortfm <format>", "strftime-like cohort format; supports %Y, %m, %d", "%Y")
    .option("--interval <seconds>", "minimum difference between commits to analyze", parseInt, 7 * 24 * 60 * 60)
    .option("--ignore <pattern>", "file pattern to ignore; can be repeated", collect, [])
    .option("--only <pattern>", "file pattern to include; can be repeated", collect, [])
    .option("--outdir <dir>", "output directory", ".theseus")
    .option("--branch <branch>", "branch/ref to track", "master")
    .option("--ignore-whitespace", "ignore whitespace changes when running git blame", false)
    .option("--all-filetypes", "include all files", false)
    .option("--quiet", "disable console output", false)
    .option("--procs <count>", "parallel blame jobs", parseInt, 2)
    .option("--opt", "generate git commit-graph before analysis", false)
    .action((repoDir, options) => analyze({ ...options, repoDir }));

  addPlotCommand(program, "stack-plot", stackPlot, true);
  addPlotCommand(program, "line-plot", linePlot, true);

  program
    .command("survival-plot")
    .description("Create an SVG survival plot from survival.json files")
    .argument("<input_fns...>", "survival JSON files")
    .option("--outfile <file>", "output SVG", ".theseus/survival_plot.svg")
    .option("--years <years>", "years on x axis", parseFloat, 5)
    .option("--exp-fit", "accepted for CLI compatibility; not yet rendered", false)
    .action((inputs, options) => survivalPlot({ ...options, inputs }));

  return program;
}

export async function main() {
  try {
    await buildProgram().parseAsync();
  } catch (error) {
    if (error instanceof PromptCancelledError) {
      console.log("\nCancelled.");
      process.exitCode = 130;
      return;
    }
    if (error instanceof Error) {
      console.error(`\nError: ${error.message}`);
      process.exitCode = 1;
      return;
    }
    throw error;
  }
}

function addPlotCommand(program: Command, name: string, action: (opts: any) => Promise<void>, normalize: boolean) {
  const cmd = program
    .command(name)
    .description(`Create an SVG ${name.replace("-", " ")}`)
    .argument("<input_fn>", "input JSON")
    .option("--outfile <file>", "output SVG", `.theseus/${name}.svg`)
    .option("--max-n <count>", "maximum series", parseInt, 20);
  if (normalize) cmd.addOption(new Option("--normalize", "normalize to 100%").default(false));
  cmd.action((input, options) => action({ ...options, input }));
}

function collect(value: string, previous: string[]) {
  previous.push(value);
  return previous;
}

if (import.meta.main) {
  await main();
}
