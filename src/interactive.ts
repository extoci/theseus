import prompts from "prompts";
import { analyze } from "./analyze";
import { linePlot, stackPlot, survivalPlot } from "./svg";

export async function runInteractive() {
  const { action } = await prompts({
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

  if (action === "analyze") {
    const answers = await prompts([
      { type: "text", name: "repoDir", message: "Repository path", initial: "." },
      { type: "text", name: "outdir", message: "Output directory", initial: "." },
      { type: "text", name: "branch", message: "Branch/ref", initial: "master" },
      { type: "number", name: "interval", message: "Seconds between sampled commits", initial: 7 * 24 * 60 * 60 },
      { type: "number", name: "procs", message: "Parallel blame jobs", initial: 2 },
      { type: "confirm", name: "allFiletypes", message: "Analyze all file types?", initial: false },
      { type: "confirm", name: "ignoreWhitespace", message: "Ignore whitespace in blame?", initial: false },
    ]);
    await analyze({ ...answers, cohortfm: "%Y", ignore: [], only: [], quiet: false, opt: false });
  }

  if (action === "stack" || action === "line") {
    const answers = await prompts([
      { type: "text", name: "input", message: "Input JSON", initial: "cohorts.json" },
      { type: "text", name: "outfile", message: "Output SVG", initial: `${action}_plot.svg` },
      { type: "number", name: "maxN", message: "Maximum series", initial: 20 },
      { type: "confirm", name: "normalize", message: "Normalize to 100%?", initial: false },
    ]);
    if (action === "stack") await stackPlot(answers);
    else await linePlot(answers);
  }

  if (action === "survival") {
    const answers = await prompts([
      { type: "list", name: "inputs", message: "Survival JSON files", initial: "survival.json" },
      { type: "text", name: "outfile", message: "Output SVG", initial: "survival_plot.svg" },
      { type: "number", name: "years", message: "Years on x axis", initial: 5 },
    ]);
    await survivalPlot({ ...answers, expFit: false });
  }
}
