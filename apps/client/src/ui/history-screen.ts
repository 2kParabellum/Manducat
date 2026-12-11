// Game history screen: games saved on this device and games in the GitHub repository.
// Open a game to replay it; export it as a file, upload it to GitHub, import files, open a game by its id.
import { recordToJson } from '@manducat/core';
import type { GameRecord, Player } from '@manducat/core';
import { CHARACTER_INFO } from '../content/characters';
import { asRecord, deleteGame, listGames, loadGame, markUploaded, saveGame } from '../meta/history';
import type { GameSummary } from '../meta/history';
import { canUpload, fetchRemote, listRemote, loadGithub, uploadRecord } from '../meta/github';
import type { RemoteGame } from '../meta/github';
import { $, askConfirm, escapeHtml, showScreen, showToast } from './dom';
import type { ReplayScreen } from './replay-screen';

type Source = 'local' | 'github';

export class HistoryScreen {
  private source: Source = 'local';
  private remote: RemoteGame[] | null = null;
  private onBack: () => void = () => {};

  constructor(private readonly replay: ReplayScreen) {
    $('btn-history-back').onclick = () => this.onBack();
    $('history-source').addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('.opt');
      if (!b) return;
      this.source = b.dataset.value as Source;
      if (this.source === 'github') this.remote = null;
      this.render();
    });
    $('btn-history-import').onclick = () => $<HTMLInputElement>('history-file').click();
    $<HTMLInputElement>('history-file').onchange = e => void this.importFiles(e.target as HTMLInputElement);
    $('btn-history-open').onclick = () => void this.openById();
    $<HTMLInputElement>('history-id').onkeydown = e => { if (e.key === 'Enter') void this.openById(); };
    $('history-list').addEventListener('click', e => void this.onListClick(e));
  }

  open(onBack: () => void): void {
    this.onBack = onBack;
    this.render();
    showScreen('history');
  }

  private render(): void {
    $('history-source').querySelectorAll<HTMLElement>('.opt').forEach(b => b.classList.toggle('active', b.dataset.value === this.source));
    if (this.source === 'local') this.renderLocal();
    else void this.renderRemote();
  }

  private renderLocal(): void {
    const games = listGames();
    $('history-count').textContent = games.length ? `${games.length} saved` : '';
    const gh = canUpload(loadGithub());
    $('history-list').innerHTML = games.length
      ? games.map(g => this.row(g, gh)).join('')
      : '<p class="hint">No games yet. Every game you play is saved here automatically.</p>';
  }

  private row(g: GameSummary, gh: boolean): string {
    const d = new Date(g.date);
    const side = (p: Player) => {
      const ch = CHARACTER_INFO[g.chars[p]];
      const who = g.mode === 'ai' ? (g.ai === p ? 'AI' : 'You') : p === 'blue' ? 'Blue' : 'Red';
      return `<span class="${p}">${ch?.icon ?? ''} ${ch?.name ?? g.chars[p]} <small>${who}</small></span>`;
    };
    let result = 'unfinished';
    if (g.result) {
      const w = g.result.winner;
      result = g.mode === 'ai' ? (g.ai === w ? 'AI won' : 'You won') : `${w === 'blue' ? 'Blue' : 'Red'} won`;
      result += ` · ${g.result.reason}`;
    }
    const cls = !g.result ? '' : g.mode === 'ai' ? (g.ai === g.result.winner ? 'lose' : 'win') : g.result.winner;
    return `<div class="h-row" data-id="${escapeHtml(g.id)}">
      <div class="h-main" data-act="open">
        <div class="h-top"><b>${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</b>
          <span class="h-title">${escapeHtml(g.title ?? '')}${g.series ? ` · G${g.series.game}` : ''}</span></div>
        <div class="h-vs">${side('blue')} <span class="h-x">vs</span> ${side('red')}</div>
        <div class="h-meta"><span class="h-res ${cls}">${result}</span> · ${g.scores.blue}:${g.scores.red} · ${g.moves} moves ·
          <code>${escapeHtml(g.id)}</code>${g.uploaded ? ' · ☁️' : ''}</div>
      </div>
      <div class="h-btns">
        <button class="btn small" data-act="open" title="Replay">▶</button>
        <button class="btn small" data-act="export" title="Download the record (JSON)">⬇</button>
        ${gh ? `<button class="btn small" data-act="upload" title="Upload to GitHub">☁</button>` : ''}
        <button class="btn small" data-act="delete" title="Delete">🗑</button>
      </div>
    </div>`;
  }

  private async renderRemote(): Promise<void> {
    const list = $('history-list');
    const s = loadGithub();
    $('history-count').textContent = s.repo;
    if (!this.remote) {
      list.innerHTML = `<p class="hint">Loading ${escapeHtml(s.repo)} / ${escapeHtml(s.folder)} (${escapeHtml(s.branch)})…</p>`;
      try {
        this.remote = await listRemote(s);
      } catch (e) {
        list.innerHTML = `<p class="hint">${escapeHtml((e as Error).message)}</p><p class="hint">GitHub settings are in Settings → GitHub.</p>`;
        return;
      }
      if (this.source !== 'github') return;
    }
    const local = new Set(listGames().map(g => g.id));
    list.innerHTML = this.remote.length
      ? this.remote.map(r => `<div class="h-row" data-id="${escapeHtml(r.id)}" data-path="${escapeHtml(r.path)}">
          <div class="h-main" data-act="remote"><div class="h-top"><code>${escapeHtml(r.id)}</code>${local.has(r.id) ? ' <small>· on this device</small>' : ''}</div></div>
          <div class="h-btns"><button class="btn small" data-act="remote" title="Replay">▶</button></div></div>`).join('')
      : `<p class="hint">No games in ${escapeHtml(s.repo)}/${escapeHtml(s.folder)} on branch ${escapeHtml(s.branch)} yet.</p>`;
    $('history-count').textContent = `${this.remote.length} on GitHub`;
  }

  private async onListClick(e: Event): Promise<void> {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
    const row = (e.target as HTMLElement).closest<HTMLElement>('.h-row');
    if (!btn || !row) return;
    const id = row.dataset.id!;
    switch (btn.dataset.act) {
      case 'open': {
        const rec = loadGame(id);
        if (rec) this.watch(rec);
        else showToast('This game record is missing');
        break;
      }
      case 'export': {
        const rec = loadGame(id);
        if (rec) download(`${rec.id}.json`, recordToJson(rec));
        break;
      }
      case 'upload': {
        const rec = loadGame(id);
        if (!rec) return;
        showToast('Uploading…');
        try {
          const path = await uploadRecord(loadGithub(), rec);
          markUploaded(id, path);
          showToast(`Uploaded: ${path}`);
          this.render();
        } catch (err) {
          showToast((err as Error).message);
        }
        break;
      }
      case 'delete':
        askConfirm(`Delete game ${id} from this device?`, () => { deleteGame(id); this.render(); });
        break;
      case 'remote': {
        showToast('Loading…');
        try {
          const rec = await fetchRemote(loadGithub(), row.dataset.path!);
          this.watch(rec);
        } catch (err) {
          showToast((err as Error).message);
        }
        break;
      }
    }
  }

  private watch(rec: GameRecord): void {
    try {
      this.replay.open(rec, () => this.open(this.onBack));
      showScreen('replay');
    } catch (e) {
      showToast(`Can not replay ${rec.id}: ${(e as Error).message}`);
    }
  }

  /** Opens a game by id: from this device, else from GitHub. */
  private async openById(): Promise<void> {
    const id = $<HTMLInputElement>('history-id').value.trim().replace(/\.json$/, '');
    if (!id) return;
    const rec = loadGame(id);
    if (rec) return this.watch(rec);
    const s = loadGithub();
    showToast('Looking on GitHub…');
    try {
      this.watch(await fetchRemote(s, `${s.folder.replace(/^\/+|\/+$/g, '')}/${id}.json`));
    } catch (e) {
      showToast(`Game ${id} not found: ${(e as Error).message}`);
    }
  }

  private async importFiles(input: HTMLInputElement): Promise<void> {
    const files = [...(input.files ?? [])];
    input.value = '';
    let ok = 0;
    let last: GameRecord | null = null;
    for (const f of files) {
      try {
        const rec = asRecord(JSON.parse(await f.text()));
        if (saveGame(rec)) { ok++; last = rec; }
      } catch (e) {
        showToast(`${f.name}: ${(e as Error).message}`);
      }
    }
    this.source = 'local';
    this.render();
    if (ok === 1 && last) this.watch(last);
    else if (ok > 1) showToast(`Imported ${ok} games`);
  }
}

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
