// Local game: the "truth" lives in the browser, the opponent is a bot or a second person at the same screen.
import {
  ABILITIES, applyAction, createGame, getPlayerView, isLegalAction, opponent, randomSeed, redactEvents, resign, startRecord, syncRecord,
} from '@manducat/core';
import type { Action, CardIdentity, CharacterId, GameEvent, GameRecord, GameState, MoveThought, PerPlayer, Player, RecordPlayer } from '@manducat/core';
import { STABLE_MODEL } from '@manducat/ai';
import type { Difficulty, ModelId } from '@manducat/ai';
import { BotProxy } from './bot-proxy';
import type { BotMove } from './bot-proxy';
import type { GameSession, SessionInfo, SessionUpdate } from './types';

export interface LocalSetup {
  mode: 'ai' | 'hotseat';
  chars: PerPlayer<CharacterId>;
  /** Human's color in a game against the AI. */
  humanColor?: Player;
  difficulty?: Difficulty;
  /** AI model (the latest stable one when not set). */
  model?: ModelId;
  seed?: number;
  /** A fixed layout instead of a random one (tutorial, scripted levels). */
  layout?: ReadonlyArray<CardIdentity | null>;
  /** The bot's first moves: its k-th turn plays botScript[k] (if legal), then it thinks on its own. */
  botScript?: readonly Action[];
  /** Pause before the bot moves, ms. */
  botDelayMs?: number;
  /** For the game record: caption and place in a series. */
  title?: string;
  series?: GameRecord['series'];
}

const BOT_THINK_MS = 350;

export class LocalSession implements GameSession {
  readonly info: SessionInfo;
  private state: GameState;
  private bot: BotProxy | null = null;
  private listeners = new Set<(u: SessionUpdate) => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;
  private botTurns = 0;
  private readonly botScript: readonly Action[];
  private readonly botDelay: number;
  /** The game record: every move with the bot's thinking, for the history and replays. */
  readonly record: GameRecord;

  constructor(setup: LocalSetup) {
    this.state = createGame({ chars: setup.chars, seed: setup.seed ?? randomSeed(), layout: setup.layout });
    this.botScript = setup.botScript ?? [];
    this.botDelay = setup.botDelayMs ?? BOT_THINK_MS;
    if (setup.mode === 'ai') {
      const human = setup.humanColor ?? 'blue';
      this.bot = new BotProxy(opponent(human), setup.difficulty ?? 'normal', setup.model);
      this.info = { mode: 'ai', localSeats: [human], botSeat: this.bot.player };
    } else {
      this.info = { mode: 'hotseat', localSeats: ['blue', 'red'], botSeat: null };
    }
    const seat = (p: Player): RecordPlayer => p === this.info.botSeat
      ? { kind: 'ai', difficulty: setup.difficulty ?? 'normal', model: setup.model ?? STABLE_MODEL } : { kind: 'human' };
    this.record = startRecord(this.state, {
      mode: setup.mode, players: { blue: seat('blue'), red: seat('red') }, title: setup.title, series: setup.series,
    });
  }

  /** Number of moves played so far. */
  get moveCount(): number { return this.record.moves.length; }

  subscribe(listener: (u: SessionUpdate) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  start(): void {
    this.bot?.observe(getPlayerView(this.state, this.bot.player), []);
    this.emit({ kind: 'start', view: this.view() });
    this.scheduleBot();
  }

  submit(action: Action): boolean {
    const s = this.state;
    if (this.disposed || s.result || !this.info.localSeats.includes(s.turn)) return false;
    if (!isLegalAction(s, s.turn, action)) return false;
    this.play(action);
    return true;
  }

  resign(player: Player): void {
    if (this.disposed || this.state.result) return;
    const events = resign(this.state, player);
    this.record.moves.push({ p: player, resign: true });
    syncRecord(this.record, this.state);
    this.clearTimer();
    this.broadcast(events, player, null);
  }

  dispose(): void {
    this.disposed = true;
    this.clearTimer();
    this.bot?.dispose();
    this.listeners.clear();
  }

  // Hot-seat is a debug mode: everything is visible, including mines and scouting.
  private get reveal(): boolean { return this.info.mode === 'hotseat'; }
  private get viewer(): Player | null { return this.info.mode === 'ai' ? this.info.localSeats[0] : null; }
  private view() { return getPlayerView(this.state, this.viewer, { revealSecrets: this.reveal }); }

  private play(action: Action, thought?: MoveThought | null): void {
    const actor = this.state.turn;
    const events = applyAction(this.state, action);
    this.record.moves.push(thought ? { p: actor, a: action, ai: thought } : { p: actor, a: action });
    syncRecord(this.record, this.state);
    const secret = action.type === 'ability' && ABILITIES[action.kind].secret && !this.reveal && actor !== this.viewer;
    this.broadcast(events, actor, secret ? null : action);
    this.scheduleBot();
  }

  private broadcast(events: GameEvent[], actor: Player, action: Action | null): void {
    if (this.bot) this.bot.observe(getPlayerView(this.state, this.bot.player), redactEvents(events, this.bot.player));
    this.emit({
      kind: 'action',
      view: this.view(),
      events: redactEvents(events, this.viewer, { revealSecrets: this.reveal }),
      actor,
      action,
    });
  }

  private scheduleBot(): void {
    const bot = this.bot;
    if (!bot || this.disposed || this.state.result || this.state.turn !== bot.player) return;
    this.emit({ kind: 'thinking', player: bot.player });
    const move = this.state.moveNumber;
    const scripted = this.botScript[this.botTurns++];
    // The bot thinks in a worker while the pause runs; it moves when both are done
    const think: Promise<BotMove> = scripted && isLegalAction(this.state, bot.player, scripted)
      ? Promise.resolve({ action: scripted, thought: { scripted: true } }) : bot.chooseAction(getPlayerView(this.state, bot.player));
    const pause = new Promise<void>(res => { this.timer = setTimeout(() => { this.timer = null; res(); }, this.botDelay); });
    void Promise.all([think, pause]).then(([{ action, thought }]) => {
      const s = this.state;
      // The game may have moved on meanwhile (resigned, left the screen)
      if (this.disposed || s.result || s.moveNumber !== move || s.turn !== bot.player) return;
      this.play(action, thought);
    });
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private emit(u: SessionUpdate): void {
    for (const l of this.listeners) l(u);
  }
}
