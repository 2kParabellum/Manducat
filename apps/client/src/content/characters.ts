// Character texts and icons. Mechanics live in @manducat/core (abilities.ts).
import { CHARACTERS, CHARACTER_IDS } from '@manducat/core';
import type { AbilityId, CharacterId, RulesConfig } from '@manducat/core';

export interface CharacterInfo {
  name: string;
  icon: string;
  /** Ability name on the button. */
  verb?: string;
  /** Hint while choosing a target. */
  hint?: string;
  /** Two-cell abilities: hint while choosing the second cell. */
  hint2?: string;
  desc(rules: RulesConfig): string;
}

export const CHARACTER_INFO: Readonly<Record<CharacterId, CharacterInfo>> = {
  jack: {
    name: 'Jack', icon: '🃏',
    desc: () => 'No ability — the classic game.',
  },
  scout: {
    name: 'Scout', icon: '🔍', verb: 'Scout',
    hint: 'Choose a 2×2 area to scout',
    desc: () => 'Secretly peeks at 4 cards (a 2×2 area) for 3 seconds — then you have to remember them. Reveals mines.',
  },
  poisoner: {
    name: 'Poisoner', icon: '☠️', verb: 'Poison',
    hint: 'Choose your face-up card to poison',
    desc: r => `Poisons your face-up card for ${r.effectTurns} opponent turns. Whoever captures it dies too (the Poisoner scores for the attacker).`,
  },
  witch: {
    name: 'Witch', icon: '🔮', verb: 'Curse',
    hint: 'Choose an enemy card to curse (not 1, M or an already cursed card)',
    desc: r => `Lowers an enemy card\'s strength by 1 for ${r.effectTurns} of its owner\'s turns (its points don\'t change). Capturing doesn\'t lift it. A cursed card can\'t be cursed again. Not on 1 or M. A 1 still beats a cursed 8. On a blessed card it only lifts the Monk\'s blessing.`,
  },
  miner: {
    name: 'Miner', icon: '💣', verb: 'Mine',
    hint: 'Choose an empty cell to mine',
    desc: r => `Mines an empty cell. Only the Miner sees it. Any piece that steps on it dies (single use); an enemy piece gives you its points, your own piece costs you its points. Shields don\'t help. A mine lives ${r.mineTurns} of your turns, then blows up by itself (harmlessly, everyone sees it).`,
  },
  defender: {
    name: 'Defender', icon: '🛡️', verb: 'Shield',
    hint: 'Choose your face-up card to shield',
    desc: r => `Shields your card for ${r.effectTurns} opponent turns. The shield reflects one attack (the attacker stays in place) and breaks. Poison and mines go through it.`,
  },
  swapper: {
    name: 'Swapper', icon: '🔄', verb: 'Swap',
    hint: 'Choose a card, then a neighbouring card to swap it with',
    hint2: 'Now choose a neighbouring card to swap with',
    desc: () => 'Swaps two neighbouring cards (up/down/left/right): yours, the opponent\'s or face-down ones. Effects travel with the cards. Stone cards can\'t be swapped.',
  },
  runner: {
    name: 'Runner', icon: '💨', verb: 'Run',
    hint: 'Choose your face-up card, then where it runs',
    hint2: 'Now choose where it runs',
    desc: () => 'Your face-up card runs at once to any empty cell reachable along a free path (any distance, not through cards). No attack after the run. Mines only matter in the cell where it stops.',
  },
  necromancer: {
    name: 'Necromancer', icon: '💀', verb: 'Summon',
    hint: 'Choose an empty cell to summon a 3',
    desc: () => 'Summons your own 3 on any empty cell. It stays until captured (worth 3 points). A mine on the cell blows it up. A Gravedigger can\'t turn it face down.',
  },
  avenger: {
    name: 'Avenger', icon: '⚔️', verb: 'Avenge',
    desc: r => `Avenges: you get +${r.strikePoints} points. Works only while you are behind on points (not on a tie).`,
  },
  gargoyle: {
    name: 'Gargoyle', icon: '🗿', verb: 'Stone',
    hint: 'Choose any face-up card (yours or the enemy\'s) to turn to stone',
    desc: r => `Turns any face-up card — yours or the enemy\'s — to stone for ${r.stoneTurns} of your opponent\'s turns: it can\'t move or attack, but can\'t be captured either (it still blocks lines).`,
  },
  jester: {
    name: 'Jester', icon: '🎭',
    desc: r => `Gets a random ability of another character. While it is ready, after each of your own turns it changes to another random one with a ${Math.round(r.jesterChance * 100)}% chance — so your opponent always sees what you will have next turn. During the cooldown it stays.`,
  },
  monk: {
    name: 'Monk', icon: '🙏', verb: 'Bless',
    hint: 'Choose your face-up card to bless (not M)',
    desc: r => `Blesses your card: +3 strength for ${r.effectTurns} of your turns (its points don\'t change). Capturing doesn\'t lift it. On a cursed card it only lifts the Witch\'s curse. A 1 still beats a blessed 8.`,
  },
  gravedigger: {
    name: 'Gravedigger', icon: '⚰️', verb: 'Bury',
    hint: 'Choose a 2×2 area: its face-up cards are turned face down',
    desc: () => 'Turns all face-up cards in a 2×2 area face down — yours and the enemy\'s. Their effects stay and keep counting down; a flip brings the card back with what is left. Stone and summoned cards stay face up. Face-down cards can\'t be attacked: remember what was there!',
  },
  kamikaze: {
    name: 'Kamikaze', icon: '🔥', verb: 'Ignite',
    hint: 'Choose your face-up card (not M) to ignite',
    desc: r => `Ignites your card for ${r.kamikazeTurns} of your turns: it beats any card. Any attack by it (a capture, or one a shield reflects) destroys it, and after ${r.kamikazeTurns} of your turns it destroys itself anyway — every time your opponent scores its points.`,
  },
  escaper: {
    name: 'Escaper', icon: '🌫️', verb: 'Escape',
    hint: 'Choose your face-up card to escape',
    desc: () => 'Your face-up card turns face down and changes places with a random face-down card: nobody knows where it went, not even you. It loses its effects. With no face-down card left it just turns face down. Not on stone or summoned cards.',
  },
  jumper: {
    name: 'Jumper', icon: '🐸', verb: 'Jump',
    hint: 'Choose your face-up card, then where it jumps',
    hint2: 'Now choose where it jumps (two cells away)',
    desc: () => 'Your face-up card jumps at once two cells in a straight line, over any cell: onto an empty cell, or onto an enemy card it beats — then it captures it. A mine in the landing cell blows up.',
  },
};

/** Texts of an ability: the ones of the character it belongs to (the Jester borrows them). */
export function abilityInfo(kind: AbilityId): CharacterInfo {
  return CHARACTER_INFO[CHARACTER_IDS.find(c => CHARACTERS[c].ability === kind)!];
}

export const charLabel = (c: CharacterId): string => `${CHARACTER_INFO[c].icon} ${CHARACTER_INFO[c].name}`;
