import fs from "node:fs/promises";
import path from "node:path";
import { generateColors } from "./colors";
import type { PlotOptions, SeriesJson, SurvivalJson, SurvivalPlotOptions } from "./types";

export async function stackPlot(opts: PlotOptions) {
  const data = await readSeries(opts.input);
  const reduced = reduceSeries(data, opts.maxN, true);
  const y = opts.normalize ? normalizeColumns(reduced.y, 100) : reduced.y;
  await fs.writeFile(opts.outfile, renderStack(y, data.ts, reduced.labels, opts.normalize ? "Share of lines of code (%)" : "Lines of code"));
  console.log(`Writing output to ${opts.outfile}`);
}

export async function linePlot(opts: PlotOptions) {
  const data = await readSeries(opts.input);
  const reduced = reduceSeries(data, opts.maxN, false);
  const y = opts.normalize ? normalizeColumns(reduced.y, 100) : reduced.y;
  await fs.writeFile(opts.outfile, renderLines(y, data.ts, reduced.labels, opts.normalize ? "Share of lines of code (%)" : "Lines of code"));
  console.log(`Writing output to ${opts.outfile}`);
}

export async function survivalPlot(opts: SurvivalPlotOptions) {
  const series = [];
  for (const input of opts.inputs) {
    const data = JSON.parse(await fs.readFile(input, "utf8")) as SurvivalJson;
    series.push({ label: path.basename(path.dirname(path.resolve(input))) || path.basename(input), points: survivalPoints(data, opts.years) });
  }
  await fs.writeFile(opts.outfile, renderSurvival(series, opts.years));
  console.log(`Writing output to ${opts.outfile}`);
}

async function readSeries(input: string): Promise<SeriesJson> {
  return JSON.parse(await fs.readFile(input, "utf8"));
}

function reduceSeries(data: SeriesJson, maxN: number, includeOther: boolean) {
  if (data.y.length <= maxN) return { y: data.y, labels: data.labels };
  const indexes = data.labels.map((_, i) => i).sort((a, b) => Math.max(...data.y[b]!) - Math.max(...data.y[a]!));
  const top = indexes.slice(0, maxN).sort((a, b) => data.labels[a]!.localeCompare(data.labels[b]!));
  const y = top.map((i) => data.y[i]!);
  const labels = top.map((i) => data.labels[i]!);
  if (includeOther) {
    const other = indexes.slice(maxN).reduce((acc, i) => acc.map((v, j) => v + (data.y[i]?.[j] || 0)), Array(data.ts.length).fill(0));
    y.push(other);
    labels.push("other");
  }
  return { y, labels };
}

function normalizeColumns(y: number[][], scale: number) {
  const totals = y[0]?.map((_, i) => y.reduce((sum, row) => sum + (row[i] || 0), 0)) || [];
  return y.map((row) => row.map((value, i) => totals[i] ? (scale * value) / totals[i]! : 0));
}

function renderFrame(title: string, ylabel: string, body: string, legend: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="760" viewBox="0 0 1200 760">
<style>text{font-family:Arial,sans-serif;fill:#222}.axis{stroke:#333;stroke-width:1.5}.grid{stroke:#ddd;stroke-width:1}.legend{font-size:15px}.title{font-size:24px;font-weight:700}</style>
<rect width="1200" height="760" fill="#fff"/>
<text x="600" y="40" text-anchor="middle" class="title">${escapeXml(title)}</text>
<text x="28" y="360" transform="rotate(-90 28 360)" text-anchor="middle">${escapeXml(ylabel)}</text>
<line x1="90" y1="650" x2="1120" y2="650" class="axis"/>
<line x1="90" y1="80" x2="90" y2="650" class="axis"/>
${body}
${legend}
</svg>
`;
}

function renderStack(y: number[][], ts: string[], labels: string[], ylabel: string) {
  const width = 1030, height = 570, x0 = 90, y0 = 80;
  const totals = y[0]?.map((_, i) => y.reduce((sum, row) => sum + (row[i] || 0), 0)) || [0];
  const max = Math.max(1, ...totals);
  const colors = generateColors(labels.length);
  const acc = Array(ts.length).fill(0);
  const paths = y.map((row, ri) => {
    const lower = acc.slice();
    row.forEach((v, i) => acc[i] += v);
    const top = acc.map((v, i) => point(i, v, ts.length, max, x0, y0, width, height)).join(" L ");
    const bottom = lower.map((v, i) => point(i, v, ts.length, max, x0, y0, width, height)).reverse().join(" L ");
    return `<path d="M ${top} L ${bottom} Z" fill="${colors[ri]}" opacity="0.86"/>`;
  }).join("\n");
  return renderFrame("Git of Theseus stack plot", ylabel, `${grid(max)}${paths}${xLabels(ts)}`, legend(labels, colors));
}

function renderLines(y: number[][], ts: string[], labels: string[], ylabel: string) {
  const max = Math.max(1, ...y.flat());
  const colors = generateColors(labels.length);
  const lines = y.map((row, i) => `<polyline fill="none" stroke="${colors[i]}" stroke-width="3" points="${row.map((v, j) => point(j, v, ts.length, max, 90, 80, 1030, 570).replace(",", " ")).join(" ")}"/>`).join("\n");
  return renderFrame("Git of Theseus line plot", ylabel, `${grid(max)}${lines}${xLabels(ts)}`, legend(labels, colors));
}

function survivalPoints(data: SurvivalJson, years: number) {
  const year = 365.25 * 24 * 60 * 60;
  const deltas = new Map<number, [number, number]>();
  let total = 0;
  for (const history of Object.values(data)) {
    if (!history.length) continue;
    const [t0, original] = history[0]!;
    total += original;
    let last = original;
    for (const [t, count] of history.slice(1)) {
      const prev = deltas.get(t - t0) || [0, 0];
      deltas.set(t - t0, [prev[0] + count - last, prev[1]]);
      last = count;
    }
    const end = history.at(-1)!;
    const prev = deltas.get(end[0] - t0) || [0, 0];
    deltas.set(end[0] - t0, [prev[0] - last, prev[1] - original]);
  }
  let n = total;
  let p = 1;
  return [...deltas.entries()].sort((a, b) => a[0] - b[0]).map(([t, [dk, dn]]) => {
    const point = [Math.min(years, t / year), 100 * p] as [number, number];
    p *= n ? 1 + dk / n : 1;
    n += dk + dn;
    return point;
  }).filter(([x]) => x <= years);
}

function renderSurvival(series: Array<{ label: string; points: Array<[number, number]> }>, years: number) {
  const colors = generateColors(series.length);
  const body = series.map((s, i) => `<polyline fill="none" stroke="${colors[i]}" stroke-width="3" points="${s.points.map(([x, y]) => `${90 + (x / years) * 1030} ${650 - (y / 100) * 570}`).join(" ")}"/>`).join("\n");
  return renderFrame("% of lines still present in code after n years", "%", `${grid(100)}${body}`, legend(series.map((s) => s.label), colors));
}

function point(i: number, v: number, n: number, max: number, x0: number, y0: number, width: number, height: number) {
  const x = x0 + (n <= 1 ? 0 : (i / (n - 1)) * width);
  const y = y0 + height - (v / max) * height;
  return `${x.toFixed(1)},${y.toFixed(1)}`;
}

function grid(max: number) {
  return Array.from({ length: 6 }, (_, i) => {
    const y = 650 - (i / 5) * 570;
    return `<line x1="90" y1="${y}" x2="1120" y2="${y}" class="grid"/><text x="82" y="${y + 4}" text-anchor="end">${Math.round((i / 5) * max)}</text>`;
  }).join("\n");
}

function xLabels(ts: string[]) {
  if (!ts.length) return "";
  return `<text x="90" y="680">${new Date(ts[0]!).getUTCFullYear()}</text><text x="1120" y="680" text-anchor="end">${new Date(ts.at(-1)!).getUTCFullYear()}</text>`;
}

function legend(labels: string[], colors: string[]) {
  return labels.slice(0, 24).map((label, i) => {
    const x = 930;
    const y = 96 + i * 23;
    return `<rect x="${x}" y="${y - 12}" width="14" height="14" fill="${colors[i]}"/><text x="${x + 20}" y="${y}" class="legend">${escapeXml(label.slice(0, 32))}</text>`;
  }).join("\n");
}

function escapeXml(value: string) {
  return value.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);
}
