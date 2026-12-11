// A match: one game or a best-of-N series against the AI (or hot-seat).
// Creates a LocalSession + GameScreen per game and keeps the series score.
import { createSeries, newGameId, opponent, recordGame, seriesChars, seriesWinner } from '@manducat/core';
import type { Action, CardIdentity, CharacterId, GameRecord, Player, SeriesState, Side } from '@manducat/core';
import type { Difficulty, ModelId } from '@manducat/ai';
import { LocalSession } from '../session/local';
import { GameScreen } from '../ui/game-screen';
import type { GameOverInfo } from '../ui/game-screen';
import type { Guide } from '../ui/guide';
import { $, showScreen } from '../ui/dom';
import { archiveGame } from './archive';

/** A scripted game (the tutorial): fixed layout, the bot's first moves and a coach. Single games only. */
export interface Scenario {
  layout: ReadonlyArray<CardIdentity | null>;
  botScript: readonly Action[];
  guide(): Guide;
}

export interface MatchConfig {
  mode: 'ai' | 'hotseat';
  bestOf: 1 | 3 | 5;
  /** Side a is the human (blue in hot-seat), side b is the AI (red in hot-seat). */
  decks: Record<Side, CharacterId[]>;
  difficulty: Difficulty;
  /** AI model (the latest stable one when not set). */
  model?: ModelId;
  /** Side a's color: fixed or random for every game. */
  color: Player | 'random';
  /** Caption above the board, e.g. "Level 7 · The Gauntlet". */
  title: string;
  scenario?: Scenario;
}

export interface GameEnd {
  game: GameOverInfo;
  /** Which side won this game. */
  winner: Side;
  series: SeriesState;
  /** Series winner, null while the series goes on. */
  seriesWinner: Side | null;
  /** Game number that just ended (1-based). */
  gameNo: number;
  /** The game's record (already saved in the history). */
  record: GameRecord;
}

/** The bot moves a bit slower in scripted games, so the player can follow. */
const SCENARIO_BOT_DELAY_MS = 700;

export class Match {
  readonly series: SeriesState;
  private session: LocalSession | null = null;
  private screen: GameScreen | null = null;
  private colorA: Player = 'blue';
  /** Links the records of one series' games. */
  private readonly seriesId: string;

  constructor(readonly config: MatchConfig, private readonly onGameEnd: (e: GameEnd) => void) {
    this.series = createSeries(config.bestOf, config.decks);
    this.seriesId = newGameId();
  }

  get isOver(): boolean { return !!seriesWinner(this.series); }
  get gameInProgress(): boolean { return !!this.screen && !this.screen.isOver; }

  sideName(s: Side): string {
    if (this.config.mode === 'ai') return s === 'a' ? 'You' : 'AI';
    return s === 'a' ? 'Player 1' : 'Player 2';
  }

  /** Starts the next game of the series. */
  next(): void {
    if (this.isOver) return;
    this.stopGame();
    const cfg = this.config;
    const chars = seriesChars(this.series);
    this.colorA = cfg.color === 'random' ? (Math.random() < 0.5 ? 'blue' : 'red') : cfg.color;
    const byColor = { [this.colorA]: chars.a, [opponent(this.colorA)]: chars.b } as Record<Player, CharacterId>;
    const sc = cfg.scenario;
    const gameNo = this.series.games.length + 1;
    const meta = { title: cfg.title, series: cfg.bestOf > 1 ? { id: this.seriesId, game: gameNo, bestOf: cfg.bestOf } : undefined };
    this.session = cfg.mode === 'ai'
      ? new LocalSession({
        mode: 'ai', chars: byColor, humanColor: this.colorA, difficulty: cfg.difficulty, model: cfg.model,
        layout: sc?.layout, botScript: sc?.botScript, botDelayMs: sc ? SCENARIO_BOT_DELAY_MS : undefined, ...meta,
      })
      : new LocalSession({ mode: 'hotseat', chars: byColor, layout: sc?.layout, ...meta });
    this.screen = new GameScreen(this.session, info => this.finish(info, gameNo), sc?.guide());
    $('series-bar').textContent = this.caption(gameNo);
    showScreen('game');
    this.session.start();
  }

  private caption(gameNo: number): string {
    const { bestOf, title } = this.config;
    if (bestOf === 1) return title;
    const w = this.series.wins;
    return `${title} · Game ${gameNo} · Bo${bestOf} · ${this.sideName('a')} ${w.a}–${w.b} ${this.sideName('b')}`;
  }

  private finish(info: GameOverInfo, gameNo: number): void {
    const winner: Side = info.result.winner === this.colorA ? 'a' : 'b';
    recordGame(this.series, winner);
    const record = this.session!.record;
    archiveGame(record, true);
    this.onGameEnd({ game: info, winner, series: this.series, seriesWinner: seriesWinner(this.series), gameNo, record });
  }

  private stopGame(): void {
    // A game left midway is kept too (finished ones were saved when they ended)
    if (this.session && !this.screen?.isOver) archiveGame(this.session.record, !!this.session.record.result);
    this.screen?.dispose();
    this.session?.dispose();
    this.screen = null;
    this.session = null;
  }

  dispose(): void {
    this.stopGame();
  }
}
