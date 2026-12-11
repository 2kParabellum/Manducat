// Web Worker that hosts the AI, so a long search (Hard thinks up to 2 s) does not freeze the page.
// Protocol: see BotProxy in bot-proxy.ts.
import { createBot } from '@manducat/ai';
import type { Bot } from '@manducat/ai';
import type { BotRequest, BotReply } from './bot-proxy';

let bot: Bot | null = null;

self.onmessage = (e: MessageEvent<BotRequest>) => {
  const m = e.data;
  switch (m.type) {
    case 'init':
      bot = createBot(m.player, m.difficulty, { model: m.model });
      break;
    case 'observe':
      bot?.observe(m.view, m.events);
      break;
    case 'choose': {
      const action = bot!.chooseAction(m.view);
      const thought = bot!.lastThought?.() ?? null;
      (self as unknown as Worker).postMessage({ type: 'action', id: m.id, action, thought } satisfies BotReply);
      break;
    }
  }
};
