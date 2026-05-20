import prompts from "prompts";
import path from "node:path";
import { analyze } from "./analyze";
import { linePlot, stackPlot, survivalPlot } from "./svg";

type AnalyzeAnswers = {
  repoDir: string;
  outdir: string;
  branch: string;
  interval: number;
  procs: number;
  allFiletypes: boolean;
  ignoreWhitespace: boolean;
};

type PlotAnswers = {
  input: string;
  outfile: string;
  maxN: number;
  normalize: boolean;
};

type SurvivalAnswers = {
  inputs: string[];
  outfile: string;
  years: number;
};

type PostAnalyzePlotAnswers = {
  plots: string[];
};

export class PromptCancelledError extends Error {
  constructor() {
    super("Cancelled.");
    this.name = "PromptCancelledError";
  }
}

export async function runInteractive() {
  const { action } = await ask({
    type: "select",
    name: "action",
    message: "What do you want to do?",
    choices: [
      { title: "Analyze a git repository", value: "analyze" },
      { title: "Create a stack plot", value: "stack" },
      { title: "Create a line plot", value: "line" },
      { title: "Create a survival plot", value: "survival" },
    ],
  });

  if (!action) return;

  if (action === "analyze") {
    const answers = await ask<AnalyzeAnswers>([
      { type: "text", name: "repoDir", message: "Repository path", initial: "." },
      { type: "text", name: "outdir", message: "Output directory", initial: ".theseus" },
      { type: "text", name: "branch", message: "Branch/ref", initial: "master" },
      { type: "number", name: "interval", message: "Seconds between sampled commits", initial: 7 * 24 * 60 * 60 },
      { type: "number", name: "procs", message: "Parallel blame jobs", initial: 2 },
      { type: "confirm", name: "allFiletypes", message: "Analyze all file types?", initial: false },
      { type: "confirm", name: "ignoreWhitespace", message: "Ignore whitespace in blame?", initial: false },
    ]);
    await analyze({ ...answers, cohortfm: "%Y", ignore: [], only: [], quiet: false, opt: false });
    await promptForPostAnalyzePlots(answers.outdir || ".theseus");
  }

  if (action === "stack" || action === "line") {
    const answers = await ask<PlotAnswers>([
      { type: "text", name: "input", message: "Input JSON", initial: path.join(".theseus", action === "stack" ? "cohorts.json" : "authors.json") },
      { type: "text", name: "outfile", message: "Output SVG", initial: path.join(".theseus", `${action}_plot.svg`) },
      { type: "number", name: "maxN", message: "Maximum series", initial: 20 },
      { type: "confirm", name: "normalize", message: "Normalize to 100%?", initial: false },
    ]);
    if (action === "stack") await stackPlot(answers);
    else await linePlot(answers);
  }

  if (action === "survival") {
    const answers = await ask<SurvivalAnswers>([
      { type: "list", name: "inputs", message: "Survival JSON files", initial: path.join(".theseus", "survival.json") },
      { type: "text", name: "outfile", message: "Output SVG", initial: path.join(".theseus", "survival_plot.svg") },
      { type: "number", name: "years", message: "Years on x axis", initial: 5 },
    ]);
    await survivalPlot({ ...answers, expFit: false });
  }
}

async function promptForPostAnalyzePlots(outdir: string) {
  const { plots } = await ask<PostAnalyzePlotAnswers>({
    type: "multiselect",
    name: "plots",
    message: "Analysis complete. Create plots now?",
    hint: "Space to select. Return to continue",
    choices: [
      { title: "Stack plot from cohorts.json", value: "stack", selected: true },
      { title: "Line plot from authors.json", value: "line" },
      { title: "Survival plot from survival.json", value: "survival" },
    ],
  });

  if (!plots?.length) return;

  if (plots.includes("stack")) {
    await stackPlot({
      input: path.join(outdir, "cohorts.json"),
      outfile: path.join(outdir, "stack_plot.svg"),
      maxN: 20,
      normalize: false,
    });
  }
  if (plots.includes("line")) {
    await linePlot({
      input: path.join(outdir, "authors.json"),
      outfile: path.join(outdir, "authors_plot.svg"),
      maxN: 20,
      normalize: true,
    });
  }
  if (plots.includes("survival")) {
    await survivalPlot({
      inputs: [path.join(outdir, "survival.json")],
      outfile: path.join(outdir, "survival_plot.svg"),
      years: 5,
      expFit: false,
    });
  }
}

function ask<T extends Record<string, unknown>>(questions: Parameters<typeof prompts>[0]) {
  return prompts(questions, {
    onCancel: () => {
      throw new PromptCancelledError();
    },
  }) as Promise<T>;
}
