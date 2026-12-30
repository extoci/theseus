"""Run from a scratch directory with the three CLIs installed. See BENCHMARK.md."""
import json
import statistics
import subprocess
import sys
import tempfile
import time
from pathlib import Path


def fixture(repo):
    subprocess.run(["git", "init", "-q", "-b", "main", repo], check=True)
    stream = []
    for i in range(40):
        timestamp = 1577836800 + i * 86400 * 20
        stream.append(f"commit refs/heads/main\ncommitter Dev{i%3} <me@team{i%3}.org> {timestamp} +0000\ndata 1\nx\n")
        for j in (range(32) if not i else [i % 32, (i+9) % 32]):
            text = "".join(f"v{k} = {i if k % 10 == 0 else j}\n" for k in range(200))
            stream.append(f"M 100644 inline src/m{j}.py\ndata {len(text)}\n{text}\n")
        stream.append("\n")
    subprocess.run(["git", "fast-import", "--quiet"], cwd=repo,
                   input="".join(stream), text=True, check=True)


def read(out):
    data = {}
    for key in ["authors", "cohorts", "dirs", "exts", "domains", "survival"]:
        obj = json.loads((out / (key + ".json")).read_text())
        if key != "survival":
            obj["ts"] = [s.removesuffix(".000Z") for s in obj["ts"]]
            if key == "dirs":
                obj["labels"] = ["" if s == "/" else s for s in obj["labels"]]
        else:
            obj = {sha: [pair for pair in history if pair[1]] for sha, history in obj.items()}
        data[key] = obj
    return data


def compare(repo, work):
    # Commander passes the default interval as parseInt's radix. Call the unmodified
    # Bun analyzer directly so the CLI bug cannot silently reduce this to one sample.
    module = Path(sys.argv[1]).resolve().parent / "src/analyze.ts"
    code = f'import {{analyze}} from {json.dumps(str(module))}; await analyze(JSON.parse(process.argv.at(-1)))'
    commands = [["git-of-theseus-analyze"], ["bun", "-e", code], [sys.argv[2], "analyze"]]
    timings = [[], [], []]
    memory = [[], [], []]
    for r in range(7):
        for j in range(3):
            i = (j + r) % 3
            out = work / f"out-{r}-{i}"
            out.mkdir()
            args = [repo, "--branch", "main", "--interval", "0", "--procs", "2",
                    "--quiet", "--outdir", out]
            if i == 1:
                args = [json.dumps(dict(repoDir=str(repo), branch="main", interval=0,
                                        procs=2, quiet=True, outdir=str(out)))]
            start = time.perf_counter()
            subprocess.run(["/usr/bin/time", "-f", "%e %M", "-o", work / "time",
                            *commands[i], *args], check=True, stdout=subprocess.DEVNULL)
            elapsed = round(time.perf_counter() - start, 4)
            rss = int((work / "time").read_text().split()[1])
            if r:
                timings[i].append(elapsed)
                memory[i].append(rss)
            data = read(out)
            if not r and not j:
                reference = data
                print(repo, len(data["authors"]["ts"]), "samples", flush=True)
            for key in data:
                if data[key] != reference[key]:
                    raise ValueError((commands[i], key, str(reference[key])[:350], str(data[key])[:350]))
    for cmd, times, rss in zip(commands, timings, memory):
        print(cmd, times, statistics.median(times), statistics.median(rss), flush=True)


with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    fixture(root / "linear")
    for repo in [Path(sys.argv[1]).resolve().parent, root / "linear"]:
        with tempfile.TemporaryDirectory() as work:
            compare(repo, Path(work))
