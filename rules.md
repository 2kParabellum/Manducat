# Manducat — Game Rules

Rules of a single 1v1 game. Numbers below are the defaults from `packages/core/src/rules-config.ts`; campaign levels may override them.

## Setup

- Board: 6×6 (columns A–F, rows 1–6). Two players: **Blue** and **Red**. Blue moves first.
- Each player's army is 15 cards: `1`×4, `2`×3, `3`×3, `5`×2, `8`×2, `M`×1.
- Plus 6 neutral **G** cards. Total 36 cards — the board is completely full.
- All cards are shuffled and dealt **face down**, one per cell. Nobody knows what is where.
- Each player picks a **character** (see below). Characters may have one ability.

## Turn

On your turn you do exactly one action:

1. **Flip** any face-down card (yours, the opponent's or a G — you don't know which until it's flipped).
2. **Move** one of your face-up cards one cell orthogonally (up/down/left/right) into an empty cell.
3. **Attack** with one of your face-up cards (see Captures).
4. **Place M** from your hand on any empty cell.
5. **Use your character's ability** (if it is ready).

## Flipping

- A unit card (`1`–`8`) stays where it is, face up, and belongs to its owner — even if the opponent flipped it.
- **G**: removed from the board, the player who flipped it gets **+3 points**.
- **M**: removed from the board and goes to its **owner's hand** (no matter who flipped it). The owner can later place it on any empty cell as a turn.

## Captures

- Attacks go like a rook: along a row or column, any distance. The attacker hits the **first card** on that line.
- The target must be a **face-up enemy** card that the attacker can beat. Face-down cards block the line and cannot be attacked.
- The attacker moves into the target's cell; the victim is removed. The attacker scores the victim's **printed value** in points (curses and blessings change strength, not points).
- Who beats whom:
  - A card beats any card of **equal or lower** strength.
  - **M** beats everything, and **everything beats M**. Capturing M gives **0 points**.
  - A **1 beats an 8** (even a cursed or blessed 8).
  - A **Kamikaze** card beats any card (see Kamikaze).

## Winning

- **Score**: the first player to reach **39 points** wins. If both reach it on the same turn, the higher score wins; on a tie the player who made the move wins.
- **Quiet moves and the final countdown**: a move without a flip or a capture (an explosion on a mine also counts as "loud") is quiet. Any loud move resets both players' quiet counters. When a player makes their **15th quiet move in a row**, a warning appears and the **final countdown** starts: each player makes **10 more moves** (the opponent moves first, so the player who triggered it moves last). Flips and captures do **not** stop the countdown. When it ends, more points wins; on a tie the player who made the last move (the one who triggered the countdown) **loses**. Reaching 39 points during the countdown still wins immediately.
- **No moves**: a player who has no legal action on their turn loses.
- **Surrender**: a player may resign at any time.

## Rule of Three Repeats

- If a player's last 6 own actions are **A, B, A, B, A, B** (only moves and attacks count; flips, placing M and abilities break the pattern), action **A is banned** on their next turn.
- The banned target cell is shown in red; trying it shows a warning.
- The ban is lifted if it is the player's only legal action.

## Characters and abilities

- Using an ability takes your whole turn and counts as a quiet move.
- An ability is ready at the start of the game. After use it can be used again only **15 own turns later**.
- Timed effects: poison and shield last **5 opponent turns**; Monk's blessing lasts **5 own turns** and Kamikaze **3 own turns** (not counting the turn given); Witch's curse lasts **5 turns of the cursed card's owner**; Gargoyle's stone lasts **3 turns of the Gargoyle's opponent**; a Miner's mine lives **10 of the Miner's own turns**.

| Character | Ability |
|---|---|
| **Jack** | No ability — the classic game. |
| **Scout** | Secretly peeks at a 2×2 area: sees the face-down cards there and mines on empty cells. The opponent only learns that Scout was used, not where. (In the UI the peek lasts 3 seconds — then you must remember it.) |
| **Poisoner** | Poisons one of **your own** face-up cards. Whoever captures it dies right after the capture: the attacker still scores the victim, and the Poisoner scores the attacker's full value. A shield does not save the attacker. |
| **Witch** | Curses an **enemy** face-up card: −1 to its strength for **5 turns of the card's owner** (its points don't change), then the curse is gone. Capturing does **not** lift it. A cursed card can't be cursed again. Not on M, not on 1s. A 1 still beats a cursed 8. On a **blessed** card the curse only lifts the blessing (a blessed 1 is a valid target). |
| **Miner** | Secretly mines an empty cell (only the Miner sees it). Any card that enters the cell (move or placing M) explodes and is removed; the mine is used up. If it was an enemy mine, the mine's owner scores the card's value. If your own card blows up on your own mine, you **lose** the card's value in points (not below 0). Shields don't help. A mine lives **10 of the Miner's own turns** (not counting the turn it was placed), then blows up by itself on its empty cell: nobody is hurt, and both players see where it was. |
| **Defender** | Shields one of **your own** face-up cards. The shield reflects one attack: the attacker stays in place, nothing is captured, and the shield breaks. Poison and mines go through the shield. |
| **Swapper** | Swaps two orthogonally adjacent cards: yours, the opponent's or face-down ones (face-down cards are not revealed). Effects (curse, blessing, poison, shield) travel with the cards. Stone cards can't be swapped. Both cells are occupied, so mines never trigger. |
| **Runner** | One of **your own** face-up cards **runs at once** (this turn) to any empty cell reachable along a free orthogonal path — any distance, not through cards. Mines on the way don't matter — only a mine in the cell where it stops. A run can't end with an attack. Stone cards can't run. |
| **Necromancer** | Summons a **3** of your own on any empty cell. It stays until it is captured and is worth 3 points like any 3. If the cell has a mine, the summoned card blows up (like placing M). Summoned cards are marked 💀 and are not part of the army (they don't count in the graveyard). |
| **Avenger** | Avenges: the Avenger gets **+3 points**. Only while the Avenger is **behind** on points (not on a tie, not at 0:0). No target. Reaching 39 this way wins. |
| **Monk** | Blesses one of **your own** face-up cards: **+3 strength** for **5 own turns** (its points don't change). Capturing does **not** lift it. Not on M, not on an already blessed card. On a **cursed** card the blessing only lifts the curse. A 1 still beats a blessed 8. |
| **Gravedigger** | Turns **all face-up cards** of a 2×2 area face down — your own and the enemy's. Their effects (curse, blessing, poison, shield) **stay on them and keep counting down** while face down (both players see them); a flip brings the card back with what is left. Stone cards and summoned cards stay face up. Everybody saw what they were: remember it! Face-down cards block lines and can't be attacked; a flip brings them back (a face-down M goes to its owner's hand again). |
| **Kamikaze** | Ignites one of **your own** face-up cards (not M) for **3 own turns** (not counting the turn given): it **beats any card**. Any attack by it destroys it — a capture (the attacker still scores the victim) or an attack reflected by a shield. At the end of its owner's 3rd turn it destroys itself anyway. Every time it is destroyed this way, the **opponent scores its value**. A Gravedigger can't save it: face down it keeps counting down and burns out too. |
| **Escaper** | One of **your own** face-up cards (not stone, not summoned) **escapes**: it turns face down, loses its effects and changes places with a **random face-down card** — nobody knows where it went, not even its owner. The card from there now lies face down on its old cell. Face-down cards that show kept effects (Gravedigger) are never picked. With no face-down card left it just turns face down where it stands. An escaped M goes to its owner's hand when it is flipped, as usual. |
| **Jumper** | One of **your own** face-up cards **jumps at once** two cells in a straight line, **over any cell** (empty, a card of any kind, face down or up): onto an **empty cell** (a move; a mine there blows it up) or onto a face-up **enemy card it beats** (a capture, as an attack: a shield reflects it, poison kills the jumper). Stone cards can't jump. |
| **Jester** | Has no ability of its own: holds a **random ability of another character** (never Jack's "none"). At the start of the game it gets one at random. While it is **ready**, **after each of the Jester's own turns** it changes to another random one with a **50%** chance, so the opponent always sees which ability the Jester will have on its next turn. During the cooldown it doesn't change. The cooldown is the same as the ability's own. |
| **Gargoyle** | Turns **any** face-up card — your own or the enemy's — to **stone** for **3 turns of the Gargoyle's opponent**: it can't move or attack, and it can't be captured (it still blocks line attacks). Stone cards can't be swapped. Use it to protect your card or to freeze an enemy attacker. |

## Series (Bo3 / Bo5)

- Each player builds a **deck of 3 characters** in a fixed order. Jack may appear any number of times; every other character at most once.
- Game 1 is played with each player's first slot. After each game the **winner keeps** their character and the **loser moves to the next slot** (staying on the last one if already there).
- The first player to win the majority (2 of 3, 3 of 5) wins the series. Colors (who is Blue) may be assigned per game.
