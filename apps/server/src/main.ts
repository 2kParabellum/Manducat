// The online server: one HTTP port with a WebSocket endpoint (/ws) and a health check (/health).
// Rooms live in memory: a restart ends the games in progress (fine for one small instance).
//   PORT=2567 npm run dev -w @manducat/server
import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import type { WebSocket } from 'ws';
import { Hub } from './hub';

const PORT = Number(process.env.PORT ?? 2567);
/** Phones drop connections silently (the app goes to the background): ping, and cut those that don't answer. */
const HEARTBEAT_MS = 25_000;

const hub = new Hub({
  moveTimeMs: process.env.MOVE_TIME_MS ? Number(process.env.MOVE_TIME_MS) : undefined,
});

const http = createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, ...hub.stats }));
    return;
  }
  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('Manducat game server. WebSocket: /ws\n');
});

const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 16 * 1024 });
const alive = new WeakMap<WebSocket, boolean>();

wss.on('connection', ws => {
  alive.set(ws, true);
  ws.on('pong', () => alive.set(ws, true));
  const client = hub.connect({
    send: text => { if (ws.readyState === ws.OPEN) ws.send(text); },
    close: () => ws.close(4000, 'replaced'),
  });
  ws.on('message', (data, isBinary) => { if (!isBinary) client.message(data.toString()); });
  ws.on('close', () => client.close());
  ws.on('error', () => ws.terminate());
});

const beat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!alive.get(ws)) { ws.terminate(); continue; }
    alive.set(ws, false);
    ws.ping();
  }
}, HEARTBEAT_MS);
wss.on('close', () => clearInterval(beat));

http.listen(PORT, () => console.log(`Manducat server on :${PORT} (ws path /ws)`));

const stop = () => { wss.close(); http.close(() => process.exit(0)); setTimeout(() => process.exit(0), 2000).unref(); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
