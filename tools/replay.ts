// Game record viewer and AI analysis in the terminal. Examples:
//   npm run replay -- games/20261210-153012-k3f9.json                 the game move by move, with the AI's choices
//   npm run replay -- 20261210-153012-k3f9 --at 24                    the position before move 24 (full truth)
//   npm run replay -- 20261210-153012-k3f9 --at 24 --think            ask today's AI what it would play there
//   npm run replay -- 20261210-153012-k3f9 --at 24 --think --model b --depth 3
// A bare id is looked up in games/. --think rebuilds the bot's knowledge by feeding it every view and event
// it saw up to that move, so it decides from exactly what the AI knew in the real game.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { actionText, coordName, getPlayerView, redactEvents, replayRecord } from '@manducat/core';
import type { Difficulty, ModelId } from '@manducat/ai';
import type { GameRecord, GameState, Player } from '@manducat/core';
import { createBot, MODEL_IDS } from '@manducat/ai';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const VALUE_FLAGS = ['--at', '--model', '--depth', '--budget', '--difficulty'];
const target = process.argv.slice(2).find((a, k, all) => !a.startsWith('--') && !VALUE_FLAGS.includes(all[k - 1]));
if (!target) {
  console.error('usage: npm run replay -- <file.json | game id> [--at N] [--think] [--model c] [--depth N] [--budget ms]');
  process.exit(1);
}
const file = existsSync(target) ? target : join('games', target.endsWith('.json') ? target : `${target}.json`);
const rec = JSON.parse(readFileSync(file, 'utf8')) as GameRecord;
const { states, events } = replayRecord(rec);

const who = (p: Player) => `${p}${rec.players[p].kind === 'ai' ? `(AI ${rec.players[p].model ?? ''} ${rec.players[p].difficulty ?? ''})` : ''}`;

function board(s: GameState): string {
  const rows: string[] = ['     A    B    C    D    E    F'];
  for (let r = 0; r < 6; r++) {
    let line = `${r + 1}  `;
    for (let c = 0; c < 6; c++) {
      const i = r * 6 + c, cell = s.board[i];
      let t = '  . ';
      if (cell?.faceUp) t = ` ${cell.owner === 'blue' ? 'b' : 'r'}${cell.value}${cell.shield ? 's' : cell.poison ? 'p' : cell.curse ? 'c' : cell.bless ? 'b' : cell.kamikaze ? 'k' : cell.stone ? 'x' : ' '}`;
      else if (cell) t = cell.value === 'G' ? ' [G]' : ` [${cell.owner === 'blue' ? 'b' : 'r'}${cell.value}]`;
      else if (s.mines[i]) t = s.mines[i] === 3 ? '  ** ' : s.mines[i] === 1 ? '  *b' : '  *r';
      line += t.padEnd(5);
    }
    rows.push(line);
  }
  rows.push(`score blue ${s.scores.blue} : red ${s.scores.red} · hand M blue ${s.hand.blue} red ${s.hand.red} · cooldown blue ${s.cooldown.blue} red ${s.cooldown.red}` +
    ` · quiet ${s.quiet.blue}/${s.quiet.red}${s.countdown ? ` · countdown ${s.countdown}` : ''} · ${s.turn} to move`);
  rows.push('legend: b5/r5 face-up, [b5] face-down (truth), [G] gold, *b/*r mine; suffix s shield p poison c curse b blessing k kamikaze x stone');
  return rows.join('\n');
}

console.log(`${rec.id}  ${rec.title ?? ''}`);
console.log(`blue: ${who('blue')} ${rec.chars.blue}   red: ${who('red')} ${rec.chars.red}   seed ${rec.seed}`);
console.log(`result: ${rec.result ? `${rec.result.winner} wins (${rec.result.reason})` : 'unfinished'}  ${rec.scores.blue}:${rec.scores.red}  ${rec.moves.length} moves\n`);

const at = arg('at');
if (at === undefined) {
  rec.moves.forEach((m, k) => {
    const ev = events[k].map(e => {
      switch (e.t) {
        case 'flip': return `→ ${e.piece.owner} ${e.piece.value}`;
        case 'flipG': return `→ G +${e.pts}`;
        case 'flipM': return `→ ${e.owner} M to hand`;
        case 'capture': return `takes ${e.victim.owner} ${e.victim.value} +${e.pts}`;
        case 'boom': return `mine ${coordName(e.i)} kills ${e.piece.owner} ${e.piece.value}`;
        case 'poisonKill': return `poisoned, dies`;
        case 'reflect': return `shield reflects`;
        case 'end': return `END ${e.result.winner} (${e.result.reason})`;
        default: return '';
      }
    }).filter(Boolean).join(', ');
    const t = m.ai;
    const think = !t ? '' : t.scripted ? '  [scripted]' : t.forced ? '  [forced]'
      : `  [v ${t.value} d${t.depth} ${t.ms}ms | ${t.top?.slice(0, 4).map(x => `${actionText(x.a)} ${x.v}`).join(', ')}]`;
    console.log(`${String(k + 1).padStart(3)}. ${m.p.padEnd(4)} ${(m.resign ? 'resigns' : actionText(m.a!)).padEnd(14)} ${ev}${think}`);
  });
  process.exit(0);
}

// One position: before move N (N = 1 — the start)
const n = Math.max(1, Math.min(rec.moves.length + 1, Number(at)));
const s = states[n - 1];
console.log(`Position before move ${n}:\n${board(s)}\n`);
const m = rec.moves[n - 1];
if (m) {
  console.log(`Played: ${m.p} ${m.resign ? 'resigns' : actionText(m.a!)}`);
  if (m.ai?.top) console.log(`AI then: value ${m.ai.value}, depth ${m.ai.depth}, ${m.ai.ms} ms\n  ` + m.ai.top.map(x => `${actionText(x.a)} ${x.v}`).join('\n  '));
}

if (process.argv.includes('--think')) {
  const me = s.turn;
  const pl = rec.players[me];
  const model = (arg('model') ?? (pl.kind === 'ai' ? pl.model : undefined)) as ModelId | undefined;
  if (model && !MODEL_IDS.includes(model)) throw new Error(`unknown model ${model}`);
  const difficulty = (arg('difficulty') ?? 'hard') as Difficulty;
  const depth = arg('depth') !== undefined ? Number(arg('depth')) : undefined;
  const budgetMs = arg('budget') !== undefined ? Number(arg('budget')) : undefined;
  const bot = createBot(me, difficulty, { model, depth, budgetMs, random: () => 0.5 });
  // Feed the bot everything it would have seen up to this position
  bot.observe(getPlayerView(states[0], me), []);
  for (let k = 0; k < n - 1; k++) bot.observe(getPlayerView(states[k + 1], me), redactEvents(events[k], me));
  const a = bot.chooseAction(getPlayerView(s, me));
  const t = bot.lastThought?.();
  console.log(`\nAI now (${bot.model}, ${difficulty}${depth !== undefined ? `, depth ${depth}` : ''}) as ${me}: ${actionText(a)}`);
  if (t?.top) console.log(`  value ${t.value}, depth ${t.depth}, ${t.ms} ms, ${t.nodes} nodes\n  ` + t.top.map(x => `${actionText(x.a)} ${x.v}`).join('\n  '));
}
