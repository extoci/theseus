export type SeriesJson = {
  y: number[][];
  ts: string[];
  labels: string[];
};

export type SurvivalJson = Record<string, Array<[number, number]>>;

export type AnalyzeOptions = {
  repoDir: string;
  cohortfm: string;
  interval: number;
  ignore: string[];
  only: string[];
  outdir: string;
  branch: string;
  ignoreWhitespace: boolean;
  allFiletypes: boolean;
  quiet: boolean;
  procs: number;
  opt: boolean;
};

export type PlotOptions = {
  input: string;
  outfile: string;
  maxN: number;
  normalize: boolean;
};

export type SurvivalPlotOptions = {
  inputs: string[];
  outfile: string;
  years: number;
  expFit: boolean;
};
