#!/usr/bin/env python3
"""Character balance: a round robin of bot games between all characters, for a long run on your own computer.

Every pair of characters plays --games games (colors alternate, so each side is blue half of the time).
The games are split into jobs of --chunk games; jobs run in parallel, one per CPU core, each job is one
`npx tsx tools/sim.ts` process. Every finished job is appended to the results file at once, so the run can be
stopped at any time (Ctrl+C) and continued later with the same command: finished jobs are skipped.

Needs Node.js 20+ and `npm install` done in the repository. Examples (from the repository root):

    python3 tools/balance.py                                   # all characters, 40 games a pair, Hard, 0.5 s a move
    python3 tools/balance.py --games 100 --budget 1000         # more precise, slower
    python3 tools/balance.py --chars jack,defender,runner      # only these characters
    python3 tools/balance.py --report                          # only print the table from the results file

Results: balance-results.jsonl (one line per job). The report goes to the screen and to balance-report.md.
"""
import argparse
import json
import math
import os
import shutil
import signal
import subprocess
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from itertools import combinations

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def npx() -> str:
    exe = shutil.which('npx') or shutil.which('npx.cmd')
    if not exe:
        sys.exit('npx not found: install Node.js 20+ and run `npm install` in the repository')
    return exe


def all_characters() -> list:
    out = subprocess.run(
        [npx(), 'tsx', '-e', "import('@manducat/core').then(m => console.log(m.CHARACTER_IDS.join(',')))"],
        cwd=ROOT, capture_output=True, text=True, check=True)
    return out.stdout.strip().splitlines()[-1].split(',')


def job_key(j: dict) -> tuple:
    return (j['a'], j['b'], j['seed'], j['games'], j['budget'], j['difficulty'], j['model'])


def load_results(path: str) -> list:
    if not os.path.exists(path):
        return []
    rows = []
    with open(path, encoding='utf-8') as f:
        for line in f:
            line = line.strip()
            if line:
                try:
                    rows.append(json.loads(line))
                except json.JSONDecodeError:
                    pass   # a line cut by a crash
    return rows


procs = set()
procs_lock = threading.Lock()
stopping = threading.Event()


def run_job(j: dict) -> dict:
    side = lambda c: f"{j['difficulty']}:{c}@{j['model']}"
    cmd = [npx(), 'tsx', 'tools/sim.ts', '--games', str(j['games']), '--seed', str(j['seed']),
           '--a', side(j['a']), '--b', side(j['b']), '--budget', str(j['budget'])]
    p = subprocess.Popen(cmd, cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
    with procs_lock:
        procs.add(p)
    try:
        out, _ = p.communicate()
    finally:
        with procs_lock:
            procs.discard(p)
    if stopping.is_set():
        raise RuntimeError('stopped')
    lines = [l for l in out.splitlines() if l.strip()]
    if p.returncode != 0 or len(lines) < 2:
        raise RuntimeError(f"sim failed ({p.returncode}): {' '.join(cmd)}\n{out[-500:]}")
    score = lines[-2].rsplit('—', 1)[1].strip().split()[0]
    wa, wb = (int(x) for x in score.split(':'))
    stats = json.loads(lines[-1])
    return {**j, 'winsA': wa, 'winsB': wb, **stats, 'time': time.strftime('%Y-%m-%d %H:%M:%S')}


def ci95(w: int, n: int) -> float:
    if n == 0:
        return 0.0
    p = w / n
    return 1.96 * math.sqrt(p * (1 - p) / n)


def report(rows: list, out_path: str) -> str:
    chars = sorted({r['a'] for r in rows} | {r['b'] for r in rows})
    if not chars:
        return 'No results yet.'
    wins = {c: 0 for c in chars}
    games = {c: 0 for c in chars}
    pair = {}   # (row, col) -> [wins of row, games]
    for r in rows:
        a, b, wa, wb = r['a'], r['b'], r['winsA'], r['winsB']
        n = wa + wb
        wins[a] += wa; wins[b] += wb
        games[a] += n; games[b] += n
        pair.setdefault((a, b), [0, 0]); pair.setdefault((b, a), [0, 0])
        pair[(a, b)][0] += wa; pair[(a, b)][1] += n
        pair[(b, a)][0] += wb; pair[(b, a)][1] += n

    order = sorted(chars, key=lambda c: -(wins[c] / games[c] if games[c] else 0))
    lines = ['# Character balance', '',
             f"{sum(r['winsA'] + r['winsB'] for r in rows)} games, settings: " +
             ', '.join(sorted({f"{r['difficulty']} @{r['model']} {r['budget']} ms" for r in rows})), '',
             '## Overall', '', '| # | Character | Win % | ± (95%) | Games |', '|---|---|---|---|---|']
    for k, c in enumerate(order, 1):
        n = games[c]
        lines.append(f"| {k} | {c} | {100 * wins[c] / n:.1f} | {100 * ci95(wins[c], n):.1f} | {n} |" if n else f'| {k} | {c} | – | – | 0 |')
    lines += ['', '## Pairs (win % of the row against the column)', '',
              '| | ' + ' | '.join(c[:5] for c in order) + ' |', '|---|' + '---|' * len(order)]
    for a in order:
        cells = []
        for b in order:
            w, n = pair.get((a, b), (0, 0))
            cells.append('·' if a == b else (f'{100 * w / n:.0f}' if n else ''))
        lines.append(f'| {a} | ' + ' | '.join(cells) + ' |')
    pairs_n = [n for (a, b), (w, n) in pair.items() if a < b]
    if pairs_n:
        lines += ['', f'A pair cell has ± {100 * 1.96 * 0.5 / math.sqrt(min(pairs_n)):.0f}% (95%) at {min(pairs_n)} games; '
                      'the overall rate is much more precise.']
    text = '\n'.join(lines) + '\n'
    with open(out_path, 'w', encoding='utf-8') as f:
        f.write(text)
    return text


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--chars', help='comma-separated characters (default: all)')
    ap.add_argument('--games', type=int, default=40, help='games per pair (default 40)')
    ap.add_argument('--chunk', type=int, default=10, help='games per job (default 10)')
    ap.add_argument('--budget', type=int, default=500, help='thinking time per move, ms (default 500)')
    ap.add_argument('--difficulty', default='hard')
    ap.add_argument('--model', default='c', help='AI model (default c)')
    ap.add_argument('--procs', type=int, default=max(1, (os.cpu_count() or 2) - 1), help='parallel games (default: CPU cores - 1)')
    ap.add_argument('--seed', type=int, default=10000, help='base seed (default 10000)')
    ap.add_argument('--out', default='balance-results.jsonl', help='results file')
    ap.add_argument('--report-file', default='balance-report.md')
    ap.add_argument('--report', action='store_true', help='only print the report from the results file')
    args = ap.parse_args()

    out = os.path.join(ROOT, args.out) if not os.path.isabs(args.out) else args.out
    rep = os.path.join(ROOT, args.report_file) if not os.path.isabs(args.report_file) else args.report_file
    if args.report:
        print(report(load_results(out), rep))
        return

    chars = args.chars.split(',') if args.chars else all_characters()
    jobs = []
    for k, (a, b) in enumerate(combinations(chars, 2)):
        for c in range(0, args.games, args.chunk):
            jobs.append({'a': a, 'b': b, 'seed': args.seed + 1000 * k + c, 'games': min(args.chunk, args.games - c),
                         'budget': args.budget, 'difficulty': args.difficulty, 'model': args.model})
    done = {job_key(r) for r in load_results(out)}
    todo = [j for j in jobs if job_key(j) not in done]
    total_games = sum(j['games'] for j in todo)
    print(f"{len(chars)} characters, {len(jobs)} jobs ({len(jobs) - len(todo)} already done), "
          f"{total_games} games to play on {args.procs} processes, {args.budget} ms a move.")
    print(f'Rough time: {total_games * 80 * args.budget * 0.8 / 1000 / 3600 / args.procs:.1f} h. Ctrl+C stops; run again to continue.')
    if not todo:
        print(report(load_results(out), rep))
        return

    def stop(*_):
        stopping.set()
        with procs_lock:
            for p in list(procs):
                p.terminate()
    signal.signal(signal.SIGINT, stop)
    if hasattr(signal, 'SIGTERM'):
        signal.signal(signal.SIGTERM, stop)

    t0 = time.time()
    played = 0
    with ThreadPoolExecutor(max_workers=args.procs) as pool, open(out, 'a', encoding='utf-8') as f:
        futures = {pool.submit(run_job, j): j for j in todo}
        for fut in as_completed(futures):
            j = futures[fut]
            try:
                r = fut.result()
            except Exception as e:
                if not stopping.is_set():
                    print(f"\n{j['a']} vs {j['b']} seed {j['seed']}: {e}", file=sys.stderr)
                continue
            f.write(json.dumps(r) + '\n')
            f.flush()
            played += r['games']
            el = time.time() - t0
            eta = el / played * (total_games - played)
            print(f"\r{played}/{total_games} games · {j['a']} vs {j['b']} {r['winsA']}:{r['winsB']} · "
                  f"{el / 3600:.1f} h done, ~{eta / 3600:.1f} h left   ", end='', flush=True)
            if stopping.is_set():
                break
    print()
    if stopping.is_set():
        print('Stopped. Run the same command again to continue.')
    print(report(load_results(out), rep))


if __name__ == '__main__':
    main()
