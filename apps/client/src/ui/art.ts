// Card and board art: flat angular vector style, Apollo palette only (see ART_DIRECTION.md).
// Every card is drawn in a 120×160 box (the 3:4 card); team colors are passed in, so the same
// drawing gives the red and the blue card. The mockup copy lives in design/art.js.
// Gradients, patterns and filters are shared: ART_DEFS is put into the page once (installArtDefs).

export type TeamId = 'red' | 'blue' | 'gold';
export interface Team { id: TeamId; bg0: string; bg1: string; halo: string; frame: string; A: string; AL: string; AD: string; T: string }
export type SerpentMood = 'calm' | 'warn' | 'rage';

// ---- Apollo palette (by role) -------------------------------------------------------
export const C = {
  ink: '#241527', ink2: '#341c27',
  night0: '#090a14', night1: '#10141f', night2: '#172038', night3: '#1e1d39',
  ochreD: '#884b2b', ochre: '#be772b', gold: '#de9e41', goldL: '#e8c170',
  bone: '#e7d5b3', boneL: '#ebede9', stone: '#c7cfcc', stoneM: '#a8b5b2', stoneD: '#819796', stoneDD: '#577277', slate: '#394a50', slateD: '#202e37',
  skinD: '#7a4841', skin: '#ad7757', skinL: '#c09473', terra: '#884b2b',
  jadeDD: '#19332d', jadeD: '#25562e', jade: '#468232', jadeL: '#75a743', lime: '#a8ca58',
  aqua: '#73bed3', aquaL: '#a4dddb',
  plumD: '#402751', plum: '#7a367b', plumL: '#a23e8c', pink: '#df84a5',
  red: '#cf573c', redD: '#a53030', blood: '#602c2c', orange: '#da863e',
};

// Team sets: bg0/bg1 = card background (edge/center), halo = the disc behind the figure,
// frame = card border, A/AL/AD = the team accent used inside the drawings, T = feather tips / glow.
export const TEAMS: Record<TeamId, Team> = {
  red: { id: 'red', bg0: '#411d31', bg1: '#752438', halo: '#a53030', frame: '#cf573c', A: '#cf573c', AL: '#da863e', AD: '#a53030', T: '#e8c170' },
  blue: { id: 'blue', bg0: '#172038', bg1: '#253a5e', halo: '#3c5e8b', frame: '#4f8fba', A: '#4f8fba', AL: '#73bed3', AD: '#3c5e8b', T: '#a4dddb' },
  gold: { id: 'gold', bg0: '#241527', bg1: '#4d2b32', halo: '#7a4841', frame: '#de9e41', A: '#de9e41', AL: '#e8c170', AD: '#be772b', T: '#ebede9' },
};

const O = C.ink;
const INK = `stroke="${O}" stroke-width="3" stroke-linejoin="miter" stroke-miterlimit="4" stroke-linecap="square"`;

// ---- helpers --------------------------------------------------------------------------
/** Points of a regular polygon (rot in degrees, 0 = a vertex straight up). */
function ngon(cx: number, cy: number, r: number, n: number, rot = 0): string {
  const p: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = (rot + i * 360 / n) * Math.PI / 180;
    p.push((cx + Math.sin(a) * r).toFixed(1) + ',' + (cy - Math.cos(a) * r).toFixed(1));
  }
  return p.join(' ');
}
const poly = (pts: string, fill: string, extra = ''): string => `<polygon points="${pts}" fill="${fill}" ${extra}/>`;

/** An angular feather from (x,y) pointing at `ang` degrees (0 = up), with a chevron tip band. */
function feather(x: number, y: number, ang: number, len: number, w: number, fill: string, tip: string | null): string {
  const L = len, W = w, f = (n: number) => n.toFixed(1);
  const body = `0,0 ${f(W)},${f(-L * 0.3)} ${f(W * 0.7)},${f(-L * 0.82)} 0,${f(-L)} ${f(-W * 0.7)},${f(-L * 0.82)} ${f(-W)},${f(-L * 0.3)}`;
  const tipP = `${f(W * 0.79)},${f(-L * 0.66)} ${f(W * 0.7)},${f(-L * 0.82)} 0,${f(-L)} ${f(-W * 0.7)},${f(-L * 0.82)} ${f(-W * 0.79)},${f(-L * 0.66)} 0,${f(-L * 0.56)}`;
  return `<g transform="translate(${x},${y}) rotate(${ang})">` + poly(body, fill) +
    (tip ? poly(tipP, tip, 'stroke-width="2.2"') : '') + `</g>`;
}

/** A fan of feathers around (x,y) from angle a0 to a1. */
function fan(x: number, y: number, a0: number, a1: number, n: number, len: number, w: number, fills: string[], tips?: string[]): string {
  let s = '';
  for (let i = 0; i < n; i++) {
    const a = n === 1 ? (a0 + a1) / 2 : a0 + (a1 - a0) * i / (n - 1);
    const k = 1 - 0.16 * Math.abs(i - (n - 1) / 2) / ((n - 1) / 2 || 1);
    s += feather(x, y, a, len * k, w, fills[i % fills.length], tips ? tips[i % tips.length] : null);
  }
  return s;
}

/** A thick outlined limb/toe (square ends) with a diamond tip. */
function limb(d: string, w: number, col: string, tipXY?: [number, number]): string {
  let s = `<path d="${d}" fill="none" stroke="${O}" stroke-width="${w + 5.6}" stroke-linecap="square" stroke-linejoin="miter"/>` +
    `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="square" stroke-linejoin="miter"/>`;
  if (tipXY) s += poly(ngon(tipXY[0], tipXY[1], w * 0.85, 4), col, `stroke="${O}" stroke-width="2.4"`);
  return s;
}

const mirror = (cx: number, inner: string): string => `<g transform="translate(${2 * cx},0) scale(-1,1)">${inner}</g>`;
/** An ear spool: gold octagon with a team / jade core. */
const spool = (x: number, y: number, r: number, core: string): string => poly(ngon(x, y, r, 8, 22.5), C.gold, 'stroke-width="2.4"') + poly(ngon(x, y, r * 0.42, 4), core, 'stroke-width="1.8"');

// ---- card background: team plate, sun-ray halo, stepped ground --------------------------
function background(t: Team, cx = 64, cy = 90): string {
  let rays = '';
  for (let i = 0; i < 8; i++) rays += `<polygon points="${cx - 7},${cy - 50} ${cx},${cy - 63} ${cx + 7},${cy - 50}" transform="rotate(${i * 45 + 22.5} ${cx} ${cy})" fill="${t.halo}"/>`;
  return `<rect width="120" height="160" fill="url(#mz-bg-${t.id})"/>` +
    rays +
    poly(ngon(cx, cy, 48, 16, 11.25), t.halo, 'opacity="0.55"') +
    poly(ngon(cx, cy, 48, 16, 11.25), 'none', `stroke="${t.halo}" stroke-width="2.4"`) +
    poly('0,160 0,151 16,151 16,145 30,145 30,139 90,139 90,145 104,145 104,151 120,151 120,160', t.bg0, `stroke="${t.halo}" stroke-width="2"`);
}

// ---- 1 · Frog — the poison-dart frog, team-colored skin -------------------------------
function frog(t: Team): string {
  const body = t.A, light = t.AL, dark = t.AD;
  const half =
    poly('44,106 22,98 8,120 14,140 46,140', body) +
    limb('M22,141 L9,152', 5, body, [9, 152]) + limb('M28,143 L23,156', 5, body, [23, 156]) +
    limb('M52,124 L46,145', 6.4, body) + limb('M46,145 L37,153', 4.4, body, [37, 153]) + limb('M46,145 L52,156', 4.4, body, [52, 156]);
  const eye = poly(ngon(42, 71, 13.5, 8, 22.5), body) +
    poly(ngon(42, 71, 9, 8, 22.5), O, `stroke="${C.goldL}" stroke-width="2.4"`) +
    poly(ngon(39, 67.5, 3.2, 4), C.boneL, 'stroke="none"');
  return `<g ${INK}>` + half + mirror(64, half) +
    poly('36,104 92,104 98,124 86,143 42,143 30,124', body) +
    poly('52,112 76,112 81,126 72,139 56,139 47,126', C.goldL, 'stroke-width="2.4"') +
    `<polyline points="55,119 64,126 73,119" fill="none" stroke="${dark}" stroke-width="3"/>` +
    `<polyline points="55,128 64,135 73,128" fill="none" stroke="${dark}" stroke-width="3"/>` +
    poly('26,96 34,77 50,68 78,68 94,77 102,96 88,109 40,109', body) +
    `<polyline points="44,83 64,77 84,83" fill="none" stroke="${light}" stroke-width="4"/>` +
    eye + mirror(64, eye) +
    poly(ngon(52, 92, 4.4, 4), O, 'stroke="none"') + poly(ngon(78, 90, 3.8, 4), O, 'stroke="none"') + poly(ngon(88, 108, 3.6, 4), O, 'stroke="none"') +
    `<polyline points="38,98 52,104 76,104 90,98" fill="none"/>` +
    `</g>`;
}

// ---- 2 · Priestess — feathers, step-fret band, ear spools, war paint, pectoral ---------
function priestess(t: Team): string {
  const cx = 66;
  const eye = poly('49.5,84 56,79.5 63.5,83 57,87.5', C.boneL, 'stroke-width="2"') +
    poly(ngon(57, 83.5, 2.9, 4), O, 'stroke="none"') +
    `<polyline points="49,78 56,75 63,77" fill="none" stroke-width="2.6"/>` +
    spool(44, 94, 5.6, t.A) +
    poly('41.5,100 46.5,100 46,110 44,114 42,110', t.T, 'stroke-width="2"');
  return `<g ${INK}>` +
    fan(cx, 60, -64, 64, 5, 50, 8.5, [t.A, C.goldL, t.AL, C.goldL, t.A], [t.T, C.ochreD, t.T, C.ochreD, t.T]) +
    poly('34,60 24,100 20,150 112,150 108,100 98,60', O) +
    poly('56,104 76,104 78,128 54,128', C.skin) +
    poly('8,160 14,138 36,127 54,123 78,123 96,127 118,138 124,160', t.A) +
    poly('42,125 90,125 90,131 82,131 82,137 74,137 74,145 58,145 58,137 50,137 50,131 42,131', C.gold) +
    poly(ngon(66, 134, 4.8, 4), C.jadeL, 'stroke-width="2"') +
    poly('46,64 52,54 66,50 80,54 86,64 86,88 79,103 66,114 53,103 46,88', C.skinL) +
    poly('46.6,78 85.4,78 85.4,88 46.6,88', t.A, 'stroke="none"') +
    poly('42,86 40,62 48,48 66,43 84,48 92,62 90,86 84,68 66,61 48,68', O) +
    eye + mirror(cx, eye) +
    `<polyline points="66.5,87 64.5,97 69,97" fill="none" stroke="${C.skinD}" stroke-width="2"/>` +
    poly('60,104.5 66,101.5 72,104.5 66,108.5', C.blood, 'stroke-width="2"') +
    poly('42,57 90,57 90,67 42,67', C.gold) +
    `<path d="M45,67 V62 H51 V57 M87,67 V62 H81 V57" fill="none" stroke="${C.ochreD}" stroke-width="2.6"/>` +
    poly('66,51 73.5,62 66,73 58.5,62', t.AL, 'stroke-width="2.4"') +
    `</g>`;
}

// ---- 3 · Mask — a pale stone mask in a hood of the team-colored dark -------------------
function mask(t: Team): string {
  const cx = 64;
  const eye = poly('45,80 52,73 62,77 58,86 48,86', O, 'stroke-width="2.4"') +
    poly(ngon(53.5, 79.5, 3.6, 4), t.T, 'stroke="none"') +
    `<path d="M52,90 V100 H48 V116" fill="none" stroke="${t.A}" stroke-width="4"/>`;
  const ear = spool(39, 90, 6, C.jadeL);
  return `<g ${INK}>` +
    poly('18,154 22,96 30,58 46,36 64,28 82,36 98,58 106,96 110,154 101,146 92,154 83,146 74,154 64,146 54,154 45,146 36,154 27,146', t.AD) +
    poly('34,140 36,92 46,66 64,57 82,66 92,92 94,140', C.night0, 'stroke="none"') +
    `<polyline points="30,62 40,46 54,38" fill="none" stroke="${t.AL}" stroke-width="3.4"/>` +
    ear + mirror(cx, ear) +
    `<circle cx="53" cy="80" r="11" fill="url(#mz-eyeglow-${t.id})" stroke="none"/><circle cx="75" cy="80" r="11" fill="url(#mz-eyeglow-${t.id})" stroke="none"/>` +
    poly('42,62 52,49 76,49 86,62 86,92 78,114 64,128 50,114 42,92', C.bone) +
    poly('76,49 86,62 86,92 78,114 64,128 74,110 79,90 79,62', C.stoneM, 'stroke="none"') +
    poly('42,62 52,49 76,49 86,62 86,92 78,114 64,128 50,114 42,92', 'none') +
    eye + mirror(cx, eye) +
    poly('56,66 56,61 60,61 60,57 68,57 68,61 72,61 72,66', t.A, 'stroke-width="2.2"') +
    `<polyline points="57,116 64,119 71,116" fill="none" stroke-width="2.8"/>` +
    `<polyline points="73,49 70,56 74,61" fill="none" stroke-width="2.2"/>` +
    `</g>`;
}

// ---- 5 · Jaguar — a heavy-jowled big cat with a sly sideways look --------------------
function jaguar(t: Team): string {
  const spot = (x: number, y: number, r: number) => poly(ngon(x, y, r, 4), O, 'stroke="none"');
  return `<g ${INK}>` +
    // ears
    poly('22,66 25,33 50,50', C.gold) + poly('28,58 29.5,42 43,52', C.skinD, 'stroke-width="2.2"') +
    poly('84,48 104,27 110,58', C.gold) + poly('90,48 102,36 105,54', C.skinD, 'stroke-width="2.2"') +
    // head
    poly('14,92 22,62 44,46 72,42 98,46 112,62 114,86 120,106 112,126 96,142 72,150 44,148 20,138 8,118', C.gold) +
    poly('98,46 112,62 114,86 120,106 112,126 96,142 102,118 104,92 104,66', C.ochre, 'stroke="none"') +
    poly('14,92 22,62 44,46 72,42 98,46 112,62 114,86 120,106 112,126 96,142 72,150 44,148 20,138 8,118', 'none') +
    // forehead marks and spots
    poly('59,44 66,44 62.5,57', O, 'stroke="none"') + poly('71,43 78,44 74,55', O, 'stroke="none"') + poly('49,48 55,47 53.5,57', O, 'stroke="none"') +
    poly(ngon(38, 64, 4.6, 4), 'none', 'stroke-width="2.6"') + spot(97, 60, 3.4) + spot(107, 92, 3.2) + spot(24, 84, 3.2) + spot(66, 66, 3) + spot(110, 72, 2.8) +
    // jowls with fur tufts
    poly('8,116 16,110 12,103 24,104 22,97 36,102 52,110 62,104 86,100 102,102 104,95 110,104 120,104 116,112 120,118 112,124 104,136 88,144 70,148 46,146 24,138 14,129 8,129 12,122', C.bone) +
    // nose and the smirk
    poly('71,99 91,99 85,109 77,109', C.skinD) +
    `<polyline points="81,109 81,115" fill="none" stroke-width="2.8"/>` +
    `<polyline points="62,116 72,121 81,115 92,119 102,109" fill="none" stroke-width="2.8"/>` +
    poly('90,118.5 93,127 96,117', C.boneL, 'stroke-width="2"') +
    // eyes: half-closed, looking sideways at you
    poly('30,86 38,78 54,77 60,84 52,90 36,91', C.lime) +
    poly('39,79 41,85 39,91 37,85', O, 'stroke="none"') +
    poly('28,87 37,76 55,75 63,84 54,81 37,82', C.ochre) +
    poly('84,79 90,73 102,73 107,78 101,84 89,84', C.lime) +
    poly('89,75 90.6,79.5 89,84 87.4,79.5', O, 'stroke="none"') +
    poly('82,79 89,71 103,71 109,78 101,77 89,78', C.ochre) +
    `<polyline points="28,71 44,66 60,71" fill="none" stroke-width="3.4"/>` +
    `<polyline points="82,67 96,64 108,69" fill="none" stroke-width="3.4"/>` +
    // team war paint under the near eye
    poly('24,95 42,93 35,100', t.A, 'stroke-width="2.2"') +
    // whiskers
    `<path d="M60,121 L28,119 M60,126 L32,134 M100,117 L120,113" fill="none" stroke-width="1.8"/>` +
    // ear spool on the near ear
    spool(23, 70, 5.4, t.A) +
    `</g>`;
}

// ---- 8 · Eagle — sky eagle (phoenix in red, quetzal in blue) ---------------------------
function eagle(t: Team): string {
  const cx = 64;
  const wing =
    fan(52, 94, -122, -36, 5, 64, 9, [t.A, t.AL], [t.T]) +
    fan(53, 92, -108, -52, 3, 38, 9, [C.gold, C.goldL]);
  return `<g ${INK}>` +
    fan(cx, 120, 156, 204, 3, 40, 10, [t.A, C.goldL, t.AL], [t.T]) +
    wing + mirror(cx, wing) +
    limb('M57,128 L52,140', 4.2, C.gold, [52, 140]) + limb('M71,128 L76,140', 4.2, C.gold, [76, 140]) +
    poly('54,86 74,86 81,104 78,124 64,134 50,124 47,104', C.gold) +
    `<polyline points="56,104 64,110 72,104" fill="none" stroke="${C.ochreD}" stroke-width="2.6"/>` +
    `<polyline points="56,114 64,120 72,114" fill="none" stroke="${C.ochreD}" stroke-width="2.6"/>` +
    fan(58, 50, -70, -18, 3, 30, 7, [t.A, t.AL], [t.T]) +
    poly('50,96 47,72 52,54 62,43 76,38 88,44 91,56 86,70 79,80 78,96', C.goldL) +
    poly('84,45 99,44 107,54 104,69 98,62 86,63', C.gold) +
    `<polyline points="66,43 86,45" fill="none" stroke-width="4"/>` +
    poly(ngon(78, 51.5, 5, 8, 22.5), t.T, 'stroke-width="2.2"') + poly(ngon(78.8, 51.5, 2.3, 4), O, 'stroke="none"') +
    `</g>`;
}

// ---- M · Manducat — the devourer: a cracked skull in a team-colored flame --------------
function skull(t: Team): string {
  const cx = 64;
  const flame = '24,84 20,56 32,64 33,36 46,50 52,20 64,38 76,20 82,50 95,36 96,64 108,56 104,84';
  const side = poly('38,80 44,72 56,72 62,82 56,94 44,94', O) +
    poly(ngon(50, 83, 5.4, 4), t.T, 'stroke="none"') + poly(ngon(50, 83, 2.2, 4), C.boneL, 'stroke="none"') +
    spool(24, 100, 7.4, C.jadeL);
  return `<g ${INK}>` +
    poly(flame, t.A) + poly(flame, t.AL, 'stroke-width="2.6" transform="translate(64 84) scale(.68) translate(-64 -84)"') +
    poly('28,92 30,66 42,48 56,42 72,42 86,48 98,66 100,92 92,106 88,120 40,120 36,106', C.bone) +
    poly('86,48 98,66 100,92 92,106 90,92 92,70', C.stoneM, 'stroke="none"') +
    poly('28,92 30,66 42,48 56,42 72,42 86,48 98,66 100,92 92,106 88,120 40,120 36,106', 'none') +
    `<polyline points="80,45 76,55 81,61" fill="none" stroke-width="2.4"/>` +
    poly(ngon(64, 57, 6.4, 4), t.A, 'stroke-width="2.4"') +
    side + mirror(cx, side) +
    poly('64,94 57,106 71,106', O) +
    poly('40,110 88,110 86,130 78,138 50,138 42,130', C.bone) +
    `<path d="M42,121 H86 M54,112 V136 M64,112 V137 M74,112 V136" fill="none" stroke-width="2.4"/>` +
    `</g>`;
}

// ---- G · Gold — the sun (neutral, +3 points) ------------------------------------------
function sun(): string {
  const cx = 64, cy = 86;
  let rays = '', blocks = '';
  for (let i = 0; i < 12; i++) {
    const R = i % 2 ? 48 : 57;
    rays += `<polygon points="${cx - 9},${cy - 32} ${cx},${cy - R} ${cx + 9},${cy - 32}" transform="rotate(${i * 30} ${cx} ${cy})" fill="${i % 2 ? C.goldL : C.gold}"/>`;
  }
  for (let i = 0; i < 8; i++) blocks += `<rect x="${cx - 3.5}" y="${cy - 32}" width="7" height="6" transform="rotate(${i * 45 + 22.5} ${cx} ${cy})" fill="${C.goldL}" stroke-width="2"/>`;
  const eye = poly('50,82 55,79 60,82 55,85', O, 'stroke="none"') + poly(ngon(50, 93, 3, 4), C.orange, 'stroke="none"');
  return `<g ${INK}>` + rays +
    poly(ngon(cx, cy, 35, 16, 11.25), C.gold) + blocks +
    poly(ngon(cx, cy, 24, 16, 11.25), C.goldL, `stroke="${C.ochre}" stroke-width="3"`) +
    eye + mirror(cx, eye) +
    `<path d="M49,75 L60,76.5 M68,76.5 L79,75" fill="none" stroke-width="2.6"/>` +
    poly('64,82 60.5,93 67.5,93', C.gold, 'stroke-width="2"') +
    poly('55,97 73,97 69,104 59,104', O, 'stroke-width="2"') +
    `</g>`;
}

// ---- Card back — a scale of the great Serpent -----------------------------------------
// The scales are drawn out, not a <pattern>: iOS Safari does not paint patterns from the shared hidden defs.
const SCALES = (() => {
  let d = '';
  for (let y = 0; y < 160; y += 16) for (let x = 0; x < 120; x += 24) d += `M${x},${y} ${x + 12},${y + 10} ${x + 24},${y} ${x + 24},${y + 6} ${x + 12},${y + 16} ${x},${y + 6}Z`;
  return `<path d="${d}" fill="${C.jadeD}" stroke="${C.jade}" stroke-width="2" stroke-linejoin="miter"/>`;
})();
function back(): string {
  return `<rect width="120" height="160" fill="${C.jadeDD}"/>` + SCALES +
    `<rect width="120" height="160" fill="${C.night0}" opacity="0.3"/>` +
    `<rect width="120" height="160" fill="url(#mz-back-glow)"/>`;
}

// ---- The Serpent — a carved stone head (Teotihuacan-like), above the players ----------
// state: 'calm' (all is well), 'warn' (a repeat was banned), 'rage' (the final countdown).
// Drawn in a 300×180 box: goggle eyes, a collar of stone petals, fangs, a forehead gem.
export function serpent(state: SerpentMood = 'calm', countdown: string | number = ''): string {
  const S = { light: C.stoneD, mid: C.stoneDD, dark: C.slate, deep: C.slateD };
  const lit = state !== 'calm';
  const glow = lit ? 'filter="url(#mz-sglow)"' : '';
  const eyeFill = state === 'calm' ? S.deep : state === 'warn' ? C.gold : C.red;
  const brow = state === 'rage' ? '84,54 136,70 132,81 88,65' : state === 'warn' ? '86,58 134,63 131,74 89,69' : '86,62 134,62 130,72 90,72';
  let petals = '';
  for (let i = 0; i < 13; i++) {
    const a = -108 + i * 18;
    petals += `<g transform="translate(150 104) rotate(${a}) translate(0 -46)">` +
      poly('0,0 13,-16 10,-44 0,-54 -10,-44 -13,-16', i % 2 ? C.skin : C.terra) +
      poly('-10,-44 0,-34 10,-44 0,-54', i % 2 ? C.terra : C.skinD, 'stroke-width="2"') + `</g>`;
  }
  const eye = poly(ngon(112, 92, 17, 8, 22.5), S.dark) +
    poly(ngon(112, 92, 10.5, 8, 22.5), eyeFill, glow) +
    poly(ngon(112, 92, 10.5, 8, 22.5), 'none') +
    poly(`112,${state === 'rage' ? 83 : 84} ${state === 'rage' ? 113.6 : 114.6},92 112,${state === 'rage' ? 101 : 100} ${state === 'rage' ? 110.4 : 109.4},92`, state === 'calm' ? S.dark : O, 'stroke="none"') +
    poly(brow, S.dark, 'stroke-width="3"') +
    `<path d="M78,74 H90 V86" fill="none" stroke="${S.dark}" stroke-width="3"/>` +
    poly(ngon(70, 112, 9, 8, 22.5), S.mid) + poly(ngon(70, 112, 4, 4), S.dark, 'stroke-width="2"') +
    poly('100,126 113,126 106,162', C.boneL, 'stroke-width="2.6"');
  let teeth = '';
  for (let i = 0; i < 6; i++) teeth += `<rect x="${116 + i * 12}" y="126" width="8" height="7" fill="${C.boneL}" stroke-width="2"/>`;
  const mouthFill = state === 'rage' ? C.blood : state === 'warn' ? C.ink2 : S.deep;
  return `<svg class="serpent-face" viewBox="0 0 300 180" xmlns="http://www.w3.org/2000/svg">` +
    `<g ${INK}>` + petals +
    poly('96,52 204,52 222,72 224,118 204,148 96,148 76,118 78,72', 'url(#mz-stoneG)', 'stroke-width="3.6"') +
    eye + mirror(150, eye) +
    // forehead plates + gem
    `<path d="M120,52 V60 H180 V52" fill="none" stroke="${S.dark}" stroke-width="3"/>` +
    poly('150,58 163,73 150,88 137,73', state === 'calm' ? S.deep : state === 'warn' ? C.gold : C.red, glow) +
    (state === 'rage' && countdown !== '' ? `<text x="150" y="79" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="900" font-size="17" fill="${C.ink}" stroke="none">${countdown}</text>` : '') +
    // snout and nostrils
    poly('116,108 184,108 192,123 108,123', S.light) +
    `<path d="M126,118 H134 V113 M174,118 H166 V113" fill="none" stroke-width="3"/>` +
    // mouth, teeth
    poly('92,126 208,126 199,142 101,142', mouthFill, state === 'rage' ? glow : '') + teeth +
    (state === 'rage'
      ? `<path d="M150,142 V164 M150,164 L141,175 M150,164 L159,175" fill="none" stroke="${C.red}" stroke-width="4" ${glow}/>` +
        `<path d="M100,60 L108,70 L102,78 M196,62 L190,72 L198,80 M88,132 L94,138" fill="none" stroke="${C.red}" stroke-width="2.6" ${glow}/>`
      : `<path d="M100,60 L108,70 L102,78 M196,62 L190,72 L198,80" fill="none" stroke-width="2"/>`) +
    `</g></svg>`;
}

const FIGURES: Record<string, (t: Team) => string> = { '1': frog, '2': priestess, '3': mask, '5': jaguar, '8': eagle, M: skull };
export const ART_NAMES: Record<string, string> = { '1': 'Frog', '2': 'Priestess', '3': 'Mask', '5': 'Jaguar', '8': 'Eagle', M: 'Manducat', G: 'Sun gold', back: 'Serpent scale' };

/** The full art of a card as an SVG string. value: '1'|'2'|'3'|'5'|'8'|'M'|'G'|'back'; team: 'red'|'blue'. */
export function cardSVG(value: string, team?: TeamId): string {
  let inner;
  if (value === 'back') inner = back();
  else if (value === 'G') inner = background(TEAMS.gold, 64, 86) + sun();
  else inner = background(TEAMS[team ?? 'blue']) + FIGURES[value](TEAMS[team ?? 'blue']);
  return `<svg class="art" viewBox="0 0 120 160" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
}

// ---- small glyph icons (effects, abilities) — 24×24 -----------------------------------
export const ICONS = {
  curse: `<circle cx="12" cy="12" r="10" fill="${C.plum}" stroke="${O}" stroke-width="2"/><path d="M5,12 Q12,5 19,12 Q12,19 5,12 Z" fill="${C.pink}" stroke="${O}" stroke-width="1.4"/><circle cx="12" cy="12" r="2.6" fill="${O}"/>`,
  bless: (() => {
    let r = '';
    for (let i = 0; i < 8; i++) r += `<path d="M10.2,4.6 L12,0.8 L13.8,4.6 Z" transform="rotate(${i * 45} 12 12)" fill="${C.goldL}" stroke="${O}" stroke-width="1"/>`;
    return r + `<circle cx="12" cy="12" r="7" fill="${C.gold}" stroke="${O}" stroke-width="2"/><circle cx="12" cy="12" r="3" fill="${C.goldL}" stroke="${O}" stroke-width="1.2"/>`;
  })(),
  poison: `<path d="M12,2 C16,8 19,11 19,15 C19,19 16,22 12,22 C8,22 5,19 5,15 C5,11 8,8 12,2 Z" fill="${C.jadeL}" stroke="${O}" stroke-width="2"/><circle cx="9.6" cy="15" r="1.7" fill="${O}"/><circle cx="14.4" cy="15" r="1.7" fill="${O}"/><path d="M10,19 h4" stroke="${O}" stroke-width="1.4"/>`,
  shield: `<path d="M12,2 L20,5 L19,13 C18,18 15,20.5 12,22 C9,20.5 6,18 5,13 L4,5 Z" fill="${C.stone}" stroke="${O}" stroke-width="2"/><path d="M12,6 L16,8 L15.4,13 C15,15.5 13.6,17 12,18 C10.4,17 9,15.5 8.6,13 L8,8 Z" fill="${C.jadeL}" stroke="${O}" stroke-width="1.2"/>`,
  haste: `<circle cx="12" cy="12" r="10" fill="${C.night2}" stroke="${O}" stroke-width="2"/><path d="M5,9 H14 Q18,9 17,6 M4,13 H17 Q21,13 20,17 M7,17 H12" fill="none" stroke="${C.aquaL}" stroke-width="2" stroke-linecap="round"/>`,
  kamikaze: `<path d="M12,2 C14,7 19,9 19,15 C19,19.5 16,22 12,22 C8,22 5,19.5 5,15 C5,11 8,9 9,5 C10,8 11,9 12,9 Z" fill="${C.red}" stroke="${O}" stroke-width="2"/><path d="M12,12 C13.5,14.5 15,15.5 15,17.5 C15,19.5 13.6,20.5 12,20.5 C10.4,20.5 9,19.5 9,17.5 C9,15.5 11,14.5 12,12 Z" fill="${C.goldL}" stroke="${O}" stroke-width="1.2"/>`,
  stone: `<path d="M6,4 L17,3 L21,10 L18,20 L6,21 L3,12 Z" fill="${C.stoneD}" stroke="${O}" stroke-width="2"/><path d="M11,4 L10,10 L14,13 L12,20 M10,10 L5,12" fill="none" stroke="${O}" stroke-width="1.3"/>`,
  summoned: `<path d="M5,11 C5,5 8,3 12,3 C16,3 19,5 19,11 C19,14 17,15 16,16 L16,20 L8,20 L8,16 C7,15 5,14 5,11 Z" fill="${C.bone}" stroke="${O}" stroke-width="2"/><circle cx="9" cy="11" r="2.3" fill="${O}"/><circle cx="15" cy="11" r="2.3" fill="${O}"/><path d="M10,20 V17 M12,20 V17 M14,20 V17" stroke="${O}" stroke-width="1"/>`,
  target: `<circle cx="12" cy="12" r="8" fill="none" stroke="${C.boneL}" stroke-width="2.2"/><path d="M12,1 V7 M12,17 V23 M1,12 H7 M17,12 H23" stroke="${C.boneL}" stroke-width="2.2"/><circle cx="12" cy="12" r="2.4" fill="${C.boneL}"/>`,
  ban: `<circle cx="12" cy="12" r="9" fill="${C.blood}" stroke="${C.red}" stroke-width="2.4"/><path d="M7.5,7.5 L16.5,16.5 M16.5,7.5 L7.5,16.5" stroke="${C.goldL}" stroke-width="2.6" stroke-linecap="round"/>`,
};
export const icon = (name: IconName): string => `<svg class="icon" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">${ICONS[name]}</svg>`;

export type IconName = keyof typeof ICONS;

/** Shared gradients, patterns and filters of all art (ids start with mz-). */
export function artDefs(): string {
  const bg = (t: Team) => `<radialGradient id="mz-bg-${t.id}" cx="0.53" cy="0.55" r="0.75"><stop offset="0" stop-color="${t.bg1}"/><stop offset="1" stop-color="${t.bg0}"/></radialGradient>`;
  const eye = (t: Team) => `<radialGradient id="mz-eyeglow-${t.id}"><stop offset="0" stop-color="${t.T}" stop-opacity=".9"/><stop offset="1" stop-color="${t.T}" stop-opacity="0"/></radialGradient>`;
  return bg(TEAMS.red) + bg(TEAMS.blue) + bg(TEAMS.gold) + eye(TEAMS.red) + eye(TEAMS.blue) +
    `<radialGradient id="mz-back-glow" cx="0.5" cy="0.5" r="0.6"><stop offset="0" stop-color="${C.jadeDD}" stop-opacity="0"/><stop offset="1" stop-color="${C.night0}" stop-opacity="0.7"/></radialGradient>` +
    `<filter id="mz-sglow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="3.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>` +
    `<linearGradient id="mz-stoneG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.stoneD}"/><stop offset="1" stop-color="${C.stoneDD}"/></linearGradient>`;
}

/** Puts the shared art definitions into the page (once). */
export function installArtDefs(): void {
  if (document.getElementById('mz-art-defs')) return;
  const holder = document.createElement('div');
  holder.innerHTML = `<svg id="mz-art-defs" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true"><defs>${artDefs()}</defs></svg>`;
  document.body.prepend(holder.firstElementChild!);
}
