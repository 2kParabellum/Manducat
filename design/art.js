// Manducat card art — flat "glyph" vector style, Apollo palette only.
// Every piece is drawn in a 120×160 box (the 3:4 card). Team colors are passed in, so the
// same drawing gives the red and the blue card. Plain JS on purpose: the mockup loads it
// as a script, the game can later import it as a module (window.MANDUCAT_ART).
(function () {
  'use strict';

  // ---- Apollo palette (by role) -------------------------------------------------------
  const C = {
    ink: '#241527', // outlines, pupils, hair
    ink2: '#341c27',
    night0: '#090a14', night1: '#10141f', night2: '#172038', night3: '#1e1d39',
    ochreD: '#884b2b', ochre: '#be772b', gold: '#de9e41', goldL: '#e8c170',
    bone: '#e7d5b3', boneL: '#ebede9', stone: '#c7cfcc', stoneD: '#819796', stoneDD: '#577277',
    skinD: '#7a4841', skin: '#ad7757', skinL: '#c09473', brown: '#4d2b32',
    jadeDD: '#19332d', jadeD: '#25562e', jade: '#468232', jadeL: '#75a743', lime: '#a8ca58',
    aqua: '#73bed3', aquaL: '#a4dddb',
    plumD: '#402751', plum: '#7a367b', plumL: '#a23e8c', pink: '#df84a5',
    blood: '#602c2c',
  };

  // Team sets: bg0/bg1 = card background (edge/center), halo = the disc behind the figure,
  // frame = card border, A/AL/AD = the team accent used inside the drawings.
  const TEAMS = {
    red: { id: 'red', bg0: '#411d31', bg1: '#752438', halo: '#a53030', frame: '#cf573c', A: '#cf573c', AL: '#da863e', AD: '#a53030', T: '#e8c170' },
    blue: { id: 'blue', bg0: '#172038', bg1: '#253a5e', halo: '#3c5e8b', frame: '#4f8fba', A: '#4f8fba', AL: '#73bed3', AD: '#3c5e8b', T: '#a4dddb' },
    gold: { id: 'gold', bg0: '#241527', bg1: '#4d2b32', halo: '#7a4841', frame: '#de9e41', A: '#de9e41', AL: '#e8c170', AD: '#be772b', T: '#ebede9' },
  };

  const O = C.ink;
  const INK = `stroke="${O}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"`;

  // ---- helpers --------------------------------------------------------------------------
  /** A feather: a leaf from (x,y) pointing at `ang` degrees (0 = up, + = clockwise). */
  function feather(x, y, ang, len, w, fill, tip, rib) {
    const L = len, W = w;
    const body = `M0,0 C${W},${-L * 0.3} ${W},${-L * 0.8} 0,${-L} C${-W},${-L * 0.8} ${-W},${-L * 0.3} 0,0 Z`;
    const tipP = `M${-W * 0.93},${-L * 0.66} C${-W * 0.5},${-L * 0.6} ${W * 0.5},${-L * 0.6} ${W * 0.93},${-L * 0.66} C${W * 0.85},${-L * 0.84} ${W * 0.4},${-L * 0.95} 0,${-L} C${-W * 0.4},${-L * 0.95} ${-W * 0.85},${-L * 0.84} ${-W * 0.93},${-L * 0.66} Z`;
    return `<g transform="translate(${x},${y}) rotate(${ang})">` +
      `<path d="${body}" fill="${fill}"/>` +
      (tip ? `<path d="${tipP}" fill="${tip}" stroke-width="1.6"/>` : '') +
      `<path d="M0,-3 L0,${-L * 0.9}" fill="none" stroke="${rib || O}" stroke-width="1.3"/>` +
      `</g>`;
  }

  /** A fan of feathers around (x,y) from angle a0 to a1. */
  function fan(x, y, a0, a1, n, len, w, fills, tips) {
    let s = '';
    for (let i = 0; i < n; i++) {
      const a = n === 1 ? (a0 + a1) / 2 : a0 + (a1 - a0) * i / (n - 1);
      // outer feathers a bit shorter
      const k = 1 - 0.18 * Math.abs(i - (n - 1) / 2) / ((n - 1) / 2 || 1);
      s += feather(x, y, a, len * k, w, fills[i % fills.length], tips ? tips[i % tips.length] : null);
    }
    return s;
  }

  /** A thick outlined limb/toe: dark stroke under a colored stroke, with a round tip. */
  function limb(d, w, col, tipXY) {
    let s = `<path d="${d}" fill="none" stroke="${O}" stroke-width="${w + 4.8}" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
    if (tipXY) s += `<circle cx="${tipXY[0]}" cy="${tipXY[1]}" r="${w * 0.62}" fill="${col}" stroke="${O}" stroke-width="2"/>`;
    return s;
  }

  const mirror = (cx, inner) => `<g transform="translate(${2 * cx},0) scale(-1,1)">${inner}</g>`;

  // ---- card background (team plate + halo disc + ground band) ---------------------------
  function background(t, cx = 64, cy = 92) {
    let rays = '';
    for (let i = 0; i < 20; i++) {
      const a = i * 18 * Math.PI / 180;
      const x1 = cx + Math.sin(a) * 47, y1 = cy - Math.cos(a) * 47;
      const x2 = cx + Math.sin(a) * 56, y2 = cy - Math.cos(a) * 56;
      rays += `<path d="M${x1.toFixed(1)},${y1.toFixed(1)} L${x2.toFixed(1)},${y2.toFixed(1)}" stroke="${t.halo}" stroke-width="${i % 2 ? 3 : 6}" stroke-linecap="square"/>`;
    }
    let zig = 'M0,151';
    for (let x = 0; x <= 120; x += 8) zig += ` L${x + 4},147 L${x + 8},151`;
    return `<defs><radialGradient id="bg-${t.id}" cx="0.53" cy="0.55" r="0.75">` +
      `<stop offset="0" stop-color="${t.bg1}"/><stop offset="1" stop-color="${t.bg0}"/></radialGradient></defs>` +
      `<rect width="120" height="160" fill="url(#bg-${t.id})"/>` +
      `<circle cx="${cx}" cy="${cy}" r="42" fill="${t.halo}" opacity="0.38"/>` +
      `<circle cx="${cx}" cy="${cy}" r="42" fill="none" stroke="${t.halo}" stroke-width="2"/>` +
      rays +
      `<rect y="146" width="120" height="14" fill="${t.bg0}"/>` +
      `<path d="${zig}" fill="none" stroke="${t.halo}" stroke-width="2"/>`;
  }

  // ---- 1 · Frog — the poison-dart frog, team-colored skin -------------------------------
  function frog(t) {
    const body = t.A, light = t.AL, dark = t.AD;
    const leftHalf =
      // back leg: thigh + foot toes
      `<path d="M42,108 C24,100 8,116 12,132 C15,144 32,146 46,138 Z" fill="${body}"/>` +
      `<circle cx="24" cy="126" r="6.5" fill="${light}" stroke-width="1.8"/><circle cx="24" cy="126" r="2.6" fill="${O}" stroke="none"/>` +
      limb('M24,142 L8,152', 4.2, body, [8, 152]) +
      limb('M26,143 L17,157', 4.2, body, [17, 157]) +
      limb('M30,143 L29,158', 4.2, body, [29, 158]) +
      // front arm + fingers
      limb('M52,126 L47,146', 6, body) +
      limb('M47,146 L38,153', 3.6, body, [38, 153]) +
      limb('M47,146 L46,157', 3.6, body, [46, 157]) +
      limb('M47,146 L55,155', 3.6, body, [55, 155]);
    return `<g ${INK}>` +
      leftHalf + mirror(64, leftHalf) +
      // body + golden belly with chevrons
      `<ellipse cx="64" cy="116" rx="30" ry="27" fill="${body}"/>` +
      `<ellipse cx="64" cy="124" rx="16" ry="15" fill="${C.goldL}" stroke-width="1.8"/>` +
      `<path d="M55,119 L64,125 L73,119 M55,127 L64,133 L73,127" fill="none" stroke="${dark}" stroke-width="2.2"/>` +
      // head
      `<path d="M26,97 C24,77 40,66 64,66 C88,66 104,77 102,97 C96,107 82,111 64,111 C46,111 32,107 26,97 Z" fill="${body}"/>` +
      `<path d="M40,79 Q64,70 88,79" fill="none" stroke="${light}" stroke-width="3.2"/>` +
      // eyes
      `<circle cx="42" cy="71" r="13" fill="${body}"/><circle cx="86" cy="71" r="13" fill="${body}"/>` +
      `<circle cx="42" cy="71" r="8.8" fill="${O}" stroke="${C.goldL}" stroke-width="1.8"/>` +
      `<circle cx="86" cy="71" r="8.8" fill="${O}" stroke="${C.goldL}" stroke-width="1.8"/>` +
      `<circle cx="39" cy="67.5" r="2.8" fill="${C.boneL}" stroke="none"/><circle cx="83" cy="67.5" r="2.8" fill="${C.boneL}" stroke="none"/>` +
      `<circle cx="45" cy="74" r="1.2" fill="${C.boneL}" stroke="none"/><circle cx="89" cy="74" r="1.2" fill="${C.boneL}" stroke="none"/>` +
      // dart-frog markings
      `<circle cx="52" cy="90" r="3.6" fill="${O}" stroke="none"/><circle cx="78" cy="88" r="3" fill="${O}" stroke="none"/>` +
      `<circle cx="64" cy="82" r="2.4" fill="${O}" stroke="none"/><circle cx="42" cy="108" r="2.6" fill="${O}" stroke="none"/>` +
      `<circle cx="88" cy="106" r="3" fill="${O}" stroke="none"/>` +
      // mouth + nostrils
      `<path d="M36,98 Q64,109 92,98" fill="none"/>` +
      `<circle cx="58" cy="85" r="1.5" fill="${O}" stroke="none"/><circle cx="70" cy="85" r="1.5" fill="${O}" stroke="none"/>` +
      `</g>`;
  }

  // ---- 2 · Mask — mosaic ritual mask with a feather crown --------------------------------
  function mask(t) {
    const pid = `mos-${t.id}`;
    const ear = `<path d="M28,98 L28,126" stroke="${O}" stroke-width="5.6" fill="none"/>` +
      `<path d="M28,98 L28,126" stroke="${t.AL}" stroke-width="2.6" fill="none"/>` +
      `<circle cx="28" cy="131" r="4.6" fill="${C.jadeL}"/>` +
      `<circle cx="28" cy="88" r="10" fill="${C.gold}"/><circle cx="28" cy="88" r="5.4" fill="${C.jadeL}" stroke-width="1.8"/>` +
      `<circle cx="28" cy="88" r="2" fill="${O}" stroke="none"/>`;
    const eye = `<path d="M40,88 Q50,79 60,87 Q50,94 40,88 Z" fill="${C.boneL}" stroke-width="2"/>` +
      `<path d="M44,88 Q50,85 56,87.5" fill="none" stroke="${O}" stroke-width="3.2"/>` +
      `<circle cx="44" cy="104" r="3" fill="${C.gold}" stroke-width="1.6"/>`;
    let teeth = '';
    for (let i = 0; i < 5; i++) teeth += `<rect x="${51.5 + i * 5}" y="114.5" width="4" height="5" rx="1" fill="${C.boneL}" stroke-width="1.2"/>`;
    for (let i = 0; i < 4; i++) teeth += `<rect x="${54 + i * 5}" y="122" width="4" height="4" rx="1" fill="${C.boneL}" stroke-width="1.2"/>`;
    return `<defs><pattern id="${pid}" width="9" height="8" patternUnits="userSpaceOnUse">` +
      `<rect width="9" height="8" fill="${O}"/>` +
      `<rect x="0.7" y="0.7" width="3.6" height="2.9" fill="${t.A}"/><rect x="5" y="0.7" width="3.3" height="2.9" fill="${t.AL}"/>` +
      `<rect x="0.7" y="4.3" width="2.4" height="3" fill="${t.AL}"/><rect x="3.8" y="4.3" width="4.5" height="3" fill="${t.A}"/>` +
      `</pattern></defs>` +
      `<g ${INK}>` +
      fan(64, 60, -74, 74, 9, 46, 6.5, [t.A, C.bone, t.AL, C.gold], [t.T, t.AD, C.ink2, C.ochreD]) +
      ear + mirror(64, ear) +
      // face plate, mosaic
      `<path d="M34,62 L94,62 L92,110 C90,127 78,137 64,139 C50,137 38,127 36,110 Z" fill="url(#${pid})"/>` +
      // headband with step glyphs
      `<path d="M30,50 L98,50 L98,66 L30,66 Z" fill="${C.gold}"/>` +
      `<path d="M36,62 v-6 h6 v-3 M50,62 v-6 h6 v-3 M64,62 v-6 h6 v-3 M78,62 v-6 h6 v-3 M92,62 v-6" fill="none" stroke="${C.ochreD}" stroke-width="2"/>` +
      `<rect x="58" y="42" width="12" height="10" fill="${t.A}" stroke-width="2"/>` +
      // eyes + cheek marks
      eye + mirror(64, eye) +
      // nose ridge
      `<path d="M60,84 L55,104 Q64,109 73,104 L68,84 Z" fill="${C.gold}" stroke-width="2"/>` +
      `<circle cx="60.5" cy="103" r="1.6" fill="${O}" stroke="none"/><circle cx="67.5" cy="103" r="1.6" fill="${O}" stroke="none"/>` +
      // mouth with teeth
      `<path d="M47,113 Q64,108 81,113 L78,127 Q64,131 50,127 Z" fill="${C.blood}" stroke-width="2"/>` + teeth +
      // jade chin beads
      `<circle cx="52" cy="144" r="4" fill="${C.jadeL}" stroke-width="1.8"/><circle cx="64" cy="147" r="4.4" fill="${C.jadeL}" stroke-width="1.8"/><circle cx="76" cy="144" r="4" fill="${C.jadeL}" stroke-width="1.8"/>` +
      `</g>`;
  }

  // ---- 3 · Woman — a feathered priestess ------------------------------------------------
  function woman(t) {
    const cx = 66;
    const eye = `<path d="M52,85 Q58,80.5 63.5,85 Q58,88.5 52,85 Z" fill="${C.boneL}" stroke-width="1.5"/>` +
      `<circle cx="58.4" cy="84.8" r="2.3" fill="${O}" stroke="none"/>` +
      `<path d="M51.5,79.5 Q57.5,76.5 63,78.5" fill="none" stroke-width="1.9"/>` +
      `<circle cx="47.5" cy="96" r="4" fill="${C.gold}" stroke-width="1.6"/>` +
      `<path d="M47.5,100 C44.5,106 46,112 47.5,116 C49,112 50.5,106 47.5,100 Z" fill="${t.AL}" stroke-width="1.4"/>`;
    let beads = '';
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI * (0.15 + 0.7 * i / 8);
      beads += `<circle cx="${(cx - Math.cos(a) * 25).toFixed(1)}" cy="${(126 + Math.sin(a) * 16).toFixed(1)}" r="2.2" fill="${C.goldL}" stroke-width="1.2"/>`;
    }
    return `<g ${INK}>` +
      fan(cx, 66, -82, 82, 11, 54, 6.4, [t.A, C.bone, t.AL, C.gold, t.AD], [t.T, C.ochreD, C.ink2, C.ochreD, t.T]) +
      // hair, back
      `<path d="M40,64 C30,84 30,120 24,152 L108,152 C102,120 102,84 92,64 Z" fill="${O}"/>` +
      `<path d="M36,100 C35,118 33,132 30,148 M97,100 C98,118 100,132 102,148" fill="none" stroke="${C.stoneDD}" stroke-width="1.6"/>` +
      // shoulders
      `<path d="M18,160 C20,140 38,131 54,128 L78,128 C94,131 112,140 114,160 Z" fill="${C.skin}"/>` +
      `<path d="M27,146 L33,150 M28,154 L34,157 M105,146 L99,150 M104,154 L98,157" fill="none" stroke="${C.bone}" stroke-width="2.6"/>` +
      // neck
      `<path d="M57,108 L75,108 L77,130 L55,130 Z" fill="${C.skin}"/>` +
      `<path d="M57,116 Q66,121 75,116" fill="none" stroke="${C.skinD}" stroke-width="1.6"/>` +
      // jade collar with gold beads and a pendant
      `<path d="M38,126 Q66,150 94,126 L98,133 Q66,163 34,133 Z" fill="${C.jade}"/>` + beads +
      `<path d="M60,142 L72,142 L66,153 Z" fill="${C.gold}" stroke-width="1.8"/><circle cx="66" cy="146" r="2" fill="${t.A}" stroke="none"/>` +
      // face
      `<path d="M48,78 C48,63 56,57 66,57 C76,57 84,63 84,78 C84,98 76,114 66,114 C56,114 48,98 48,78 Z" fill="${C.skinL}"/>` +
      // war paint across the eyes (team) + chin line
      `<path d="M49,81.5 L83,81.5 L82.4,89.5 L49.6,89.5 Z" fill="${t.A}" stroke="none" opacity="0.92"/>` +
      `<path d="M66,106 L66,113" fill="none" stroke="${C.boneL}" stroke-width="2.6"/>` +
      // hair front
      `<path d="M46,82 C43,60 55,50 66,50 C77,50 89,60 86,82 C82,70 75,65 66,65 C57,65 50,70 46,82 Z" fill="${O}"/>` +
      eye + mirror(cx, eye) +
      `<path d="M66.5,87 L64.5,96 Q66.5,98 69,96" fill="none" stroke="${C.skinD}" stroke-width="1.6"/>` +
      `<path d="M60.5,103.5 Q66,100.5 71.5,103.5 Q66,108 60.5,103.5 Z" fill="${C.blood}" stroke-width="1.4"/>` +
      // headband with a gem
      `<path d="M44,63 Q66,52 88,63 L88,71 Q66,60 44,71 Z" fill="${C.gold}"/>` +
      `<path d="M66,53 L72,60.5 L66,68 L60,60.5 Z" fill="${t.A}" stroke-width="1.8"/>` +
      `<circle cx="52" cy="65" r="1.8" fill="${t.AD}" stroke="none"/><circle cx="80" cy="65" r="1.8" fill="${t.AD}" stroke="none"/>` +
      `</g>`;
  }

  // ---- 5 · Jaguar — the jaguar warrior --------------------------------------------------
  function jaguar(t) {
    const cx = 66;
    const half =
      `<path d="M31,92 L20,98 L29,103 L21,111 L33,114 L28,122 L40,122 Z" fill="${C.gold}"/>` +
      `<path d="M37,66 C29,46 45,38 54,52 Z" fill="${C.gold}"/><path d="M40,61 C37,50 45,46 50,53 Z" fill="${C.skinD}" stroke-width="1.6"/>`;
    const face =
      `<path d="M44,86 L61,81 L59,92 Q50,95 44,86 Z" fill="${C.lime}" stroke-width="2"/>` +
      `<ellipse cx="53.5" cy="87.5" rx="1.7" ry="3.8" fill="${O}" stroke="none"/>` +
      `<path d="M60,93 L62.5,104" fill="none" stroke-width="2.2"/>` +
      `<circle cx="38" cy="100" r="3.8" fill="none" stroke-width="2"/><circle cx="38" cy="100" r="1.2" fill="${O}" stroke="none"/>` +
      `<circle cx="42" cy="114" r="2.4" fill="${O}" stroke="none"/><circle cx="37" cy="88" r="2.2" fill="${O}" stroke="none"/>` +
      `<circle cx="51" cy="77" r="2.2" fill="${O}" stroke="none"/>` +
      `<circle cx="57" cy="108" r="1.1" fill="${O}" stroke="none"/><circle cx="60" cy="111" r="1.1" fill="${O}" stroke="none"/>` +
      `<path d="M56.5,117.5 L58.5,128 L61.5,118.5 Z" fill="${C.boneL}" stroke-width="1.6"/>`;
    let discs = '';
    for (let i = 0; i < 5; i++) discs += `<circle cx="${42 + i * 12}" cy="${66 - (i === 2 ? 4 : i % 2 ? 3 : 0)}" r="2.6" fill="${C.goldL}" stroke-width="1.4"/>`;
    return `<g ${INK}>` +
      fan(cx, 62, -64, 64, 7, 44, 6.4, [t.A, C.goldL, t.AL, C.boneL], [t.T, C.ochreD]) +
      half + mirror(cx, half) +
      // head
      `<path d="M30,84 C30,60 46,52 66,52 C86,52 102,60 102,84 C104,104 98,122 84,132 C78,138 72,140 66,140 C60,140 54,138 48,132 C34,122 28,104 30,84 Z" fill="${C.gold}"/>` +
      `<path d="M38,100 C40,118 52,132 66,136" fill="none" stroke="${C.ochre}" stroke-width="3"/>` +
      // helmet band
      `<path d="M36,63 Q66,50 96,63 L93,74 Q66,62 39,74 Z" fill="${t.A}"/>` + discs +
      `<circle cx="72" cy="79" r="2" fill="${O}" stroke="none"/><circle cx="61" cy="78" r="1.6" fill="${O}" stroke="none"/>` +
      // muzzle, open mouth
      `<path d="M50,104 C50,96 58,96 66,100 C74,96 82,96 82,104 C84,117 76,126 66,126 C56,126 48,117 50,104 Z" fill="${C.bone}"/>` +
      `<path d="M53,116 Q66,112 79,116 Q74,133 66,134 Q58,133 53,116 Z" fill="${C.blood}" stroke-width="2"/>` +
      `<path d="M61,129 Q66,124 71,129 Q66,133 61,129 Z" fill="${C.pink}" stroke="none"/>` +
      face + mirror(cx, face) +
      `<path d="M58,97.5 L74,97.5 L66,107.5 Z" fill="${C.skinD}" stroke-width="2"/>` +
      `<path d="M66,107.5 L66,113" fill="none" stroke-width="2"/>` +
      // collar
      `<path d="M40,136 Q66,151 92,136 L96,147 Q66,165 36,147 Z" fill="${t.A}"/>` +
      `<circle cx="52" cy="148" r="2.8" fill="${C.goldL}" stroke-width="1.4"/><circle cx="66" cy="152" r="3.2" fill="${C.goldL}" stroke-width="1.4"/><circle cx="80" cy="148" r="2.8" fill="${C.goldL}" stroke-width="1.4"/>` +
      `</g>`;
  }

  // ---- 8 · Bird — the sky eagle (phoenix in red, quetzal in blue) -----------------------
  function bird(t) {
    const cx = 64;
    const wing =
      fan(52, 94, -122, -34, 8, 64, 8.4, [t.A, t.AL], [t.T, t.T]) +
      fan(53, 92, -114, -44, 6, 42, 8, [C.gold, t.A, C.goldL], [t.AD, C.ochreD]) +
      fan(54, 90, -104, -56, 4, 24, 7, [C.goldL, C.gold]);
    let chev = '';
    for (let i = 0; i < 4; i++) chev += `<path d="M57,${100 + i * 7} L64,${105 + i * 7} L71,${100 + i * 7}" fill="none" stroke="${C.ochreD}" stroke-width="1.8"/>`;
    return `<g ${INK}>` +
      fan(cx, 120, 150, 210, 5, 40, 7.4, [t.A, C.goldL, t.AL], [t.T, t.AD]) +
      wing + mirror(cx, wing) +
      limb('M57,128 L52,140', 3.8, C.gold, [52, 140]) + limb('M71,128 L76,140', 3.8, C.gold, [76, 140]) +
      `<ellipse cx="${cx}" cy="108" rx="16" ry="24" fill="${C.gold}"/>` + chev +
      fan(58, 50, -74, -12, 4, 30, 5.4, [t.A, t.AL], [t.T]) +
      `<path d="M50,96 C46,72 50,52 62,44 C74,36 90,40 90,56 C90,70 80,80 78,96 Z" fill="${C.goldL}"/>` +
      `<path d="M84,46 C99,43 107,54 104,69 C99,63 92,62 85,63 Z" fill="${C.gold}"/>` +
      `<path d="M87,57 C92,56 97,58 101,62" fill="none" stroke-width="1.6"/>` +
      `<path d="M66,43 L86,45" fill="none" stroke-width="3.6"/>` +
      `<circle cx="78" cy="51.5" r="4.4" fill="${t.T}" stroke-width="1.8"/><circle cx="78.8" cy="51.5" r="2" fill="${O}" stroke="none"/>` +
      `<path d="M58,64 L65,62 L63,69 L70,67 L68,74" fill="none" stroke="${C.ochre}" stroke-width="2.2"/>` +
      `</g>`;
  }

  // ---- M · Skull — Manducat, the devourer -----------------------------------------------
  function skull(t) {
    const cx = 64;
    const socket = `<path d="M40,80 C40,69 56,69 59,79 C59,90 49,95 42,90 Z" fill="${O}"/>` +
      `<circle cx="49.5" cy="82" r="5" fill="${t.AL}" stroke="none"/><circle cx="49.5" cy="82" r="2.2" fill="${C.boneL}" stroke="none"/>` +
      `<path d="M33,70 h5 v5 h-3 v-2" fill="none" stroke="${t.A}" stroke-width="2.2"/>` +
      `<circle cx="27" cy="98" r="7" fill="${C.jade}"/><circle cx="27" cy="98" r="3" fill="${C.lime}" stroke-width="1.6"/>`;
    let teeth = '';
    for (let i = 0; i < 6; i++) teeth += `<path d="M${49 + i * 6},110 L${49 + i * 6},126" fill="none" stroke-width="1.6"/>`;
    let petals = '';
    for (let i = 0; i < 4; i++) petals += `<path d="M${cx},50 L${cx + 3.5},56 L${cx},62 L${cx - 3.5},56 Z" transform="rotate(${45 + i * 90} ${cx} 56)" fill="${t.AL}" stroke-width="1.4"/>`;
    return `<g ${INK}>` +
      fan(cx, 62, -76, 76, 9, 46, 6.4, [t.A, C.ink2, t.AL, C.bone], [t.T, t.A, t.T, C.ink2]) +
      // cranium
      `<path d="M30,80 C30,52 46,40 64,40 C82,40 98,52 98,80 C98,94 94,102 88,106 L86,118 L42,118 L40,106 C34,102 30,94 30,80 Z" fill="${C.bone}"/>` +
      `<path d="M88,62 C94,72 94,90 86,102" fill="none" stroke="${C.stoneD}" stroke-width="3"/>` +
      // forehead flower glyph
      petals + `<circle cx="${cx}" cy="56" r="4.2" fill="${t.A}" stroke-width="1.6"/><circle cx="${cx}" cy="56" r="1.5" fill="${C.goldL}" stroke="none"/>` +
      socket + mirror(cx, socket) +
      // nose
      `<path d="M64,90 L57.5,102 Q64,106 70.5,102 Z" fill="${O}"/>` +
      // jaw + teeth
      `<path d="M42,106 L86,106 L84,128 C78,137 50,137 44,128 Z" fill="${C.bone}"/>` +
      `<path d="M43,118 L85,118" fill="none" stroke-width="2"/>` + teeth +
      `</g>`;
  }

  // ---- G · Gold — the sun disc (neutral, +3 points) -------------------------------------
  function sun() {
    const cx = 64, cy = 86;
    let rays = '';
    for (let i = 0; i < 16; i++) {
      const R = i % 2 ? 46 : 56, a = i * 22.5;
      rays += `<path d="M${cx - 7},${cy - 34} L${cx},${cy - R} L${cx + 7},${cy - 34} Z" transform="rotate(${a} ${cx} ${cy})" fill="${i % 2 ? C.goldL : C.gold}"/>`;
    }
    let ring = '';
    for (let i = 0; i < 20; i++) ring += `<rect x="${cx - 2.4}" y="${cy - 33}" width="4.8" height="5.4" transform="rotate(${i * 18} ${cx} ${cy})" fill="${C.goldL}" stroke-width="1.2"/>`;
    const eye = `<path d="M50,80 Q56,75 62,80 Q56,84 50,80 Z" fill="${O}" stroke="none"/><circle cx="56" cy="80" r="1.5" fill="${C.goldL}" stroke="none"/>` +
      `<circle cx="50" cy="95" r="3" fill="${C.ochre}" stroke-width="1.4"/>`;
    return `<g ${INK}>` + rays +
      `<circle cx="${cx}" cy="${cy}" r="35" fill="${C.ochre}"/>` + ring +
      `<circle cx="${cx}" cy="${cy}" r="25" fill="${C.goldL}"/>` +
      eye + mirror(cx, eye) +
      `<path d="M64,80 L60,92 L68,92 Z" fill="${C.gold}" stroke-width="1.8"/>` +
      `<path d="M55,98 L73,98 L70,106 L58,106 Z" fill="${O}" stroke-width="1.6"/>` +
      `<path d="M61,101 L67,101 L66,109 L62,109 Z" fill="#cf573c" stroke-width="1.4"/>` +
      `<path d="M56,73 L72,73" fill="none" stroke-width="2"/>` +
      `</g>`;
  }

  // ---- Card back — a scale of the great Serpent -----------------------------------------
  function back() {
    return `<defs><pattern id="scales" width="20" height="14" patternUnits="userSpaceOnUse">` +
      `<rect width="20" height="14" fill="${C.jadeDD}"/>` +
      `<path d="M0,0 Q10,16 20,0" fill="${C.jadeD}" stroke="${C.jade}" stroke-width="1.6"/>` +
      `<path d="M-10,7 Q0,23 10,7 M10,7 Q20,23 30,7" fill="${C.jadeD}" stroke="${C.jade}" stroke-width="1.6"/>` +
      `</pattern>` +
      `<radialGradient id="back-glow" cx="0.5" cy="0.5" r="0.6"><stop offset="0" stop-color="${C.jadeDD}" stop-opacity="0"/><stop offset="1" stop-color="${C.night0}" stop-opacity="0.7"/></radialGradient></defs>` +
      `<rect width="120" height="160" fill="url(#scales)"/>` +
      `<rect width="120" height="160" fill="${C.night0}" opacity="0.28"/>` +
      `<rect width="120" height="160" fill="url(#back-glow)"/>` +
      `<g ${INK}>` +
      `<path d="M60,48 L86,80 L60,112 L34,80 Z" fill="${C.jadeDD}" stroke="${C.gold}" stroke-width="3.2"/>` +
      `<path d="M60,58 L77,80 L60,102 L43,80 Z" fill="none" stroke="${C.ochre}" stroke-width="1.8"/>` +
      `<path d="M46,80 Q60,66 74,80 Q60,94 46,80 Z" fill="${C.goldL}" stroke="none"/>` +
      `<ellipse cx="60" cy="80" rx="2.4" ry="7.5" fill="${O}" stroke="none"/>` +
      `</g>`;
  }

  const FIGURES = { '1': frog, '2': mask, '3': woman, '5': jaguar, '8': bird, M: skull };
  const NAMES = { '1': 'Frog', '2': 'Mask', '3': 'Priestess', '5': 'Jaguar', '8': 'Eagle', M: 'Manducat', G: 'Sun gold', back: 'Serpent scale' };

  /** The full art of a card as an SVG string. value: '1'|'2'|'3'|'5'|'8'|'M'|'G'|'back'; team: 'red'|'blue'. */
  function cardSVG(value, team) {
    let inner;
    if (value === 'back') inner = back();
    else if (value === 'G') inner = background(TEAMS.gold, 64, 86) + sun();
    else inner = background(TEAMS[team]) + FIGURES[value](TEAMS[team]);
    return `<svg class="art" viewBox="0 0 120 160" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
  }

  // ---- small glyph icons (effects, abilities) — 24×24 -----------------------------------
  const ICONS = {
    curse: `<circle cx="12" cy="12" r="10" fill="${C.plum}" stroke="${O}" stroke-width="2"/><path d="M5,12 Q12,5 19,12 Q12,19 5,12 Z" fill="${C.pink}" stroke="${O}" stroke-width="1.4"/><circle cx="12" cy="12" r="2.6" fill="${O}"/>`,
    bless: (() => {
      let r = '';
      for (let i = 0; i < 8; i++) r += `<path d="M10.2,4.6 L12,0.8 L13.8,4.6 Z" transform="rotate(${i * 45} 12 12)" fill="${C.goldL}" stroke="${O}" stroke-width="1"/>`;
      return r + `<circle cx="12" cy="12" r="7" fill="${C.gold}" stroke="${O}" stroke-width="2"/><circle cx="12" cy="12" r="3" fill="${C.goldL}" stroke="${O}" stroke-width="1.2"/>`;
    })(),
    poison: `<path d="M12,2 C16,8 19,11 19,15 C19,19 16,22 12,22 C8,22 5,19 5,15 C5,11 8,8 12,2 Z" fill="${C.jadeL}" stroke="${O}" stroke-width="2"/><circle cx="9.6" cy="15" r="1.7" fill="${O}"/><circle cx="14.4" cy="15" r="1.7" fill="${O}"/><path d="M10,19 h4" stroke="${O}" stroke-width="1.4"/>`,
    shield: `<path d="M12,2 L20,5 L19,13 C18,18 15,20.5 12,22 C9,20.5 6,18 5,13 L4,5 Z" fill="${C.stone}" stroke="${O}" stroke-width="2"/><path d="M12,6 L16,8 L15.4,13 C15,15.5 13.6,17 12,18 C10.4,17 9,15.5 8.6,13 L8,8 Z" fill="${C.jadeL}" stroke="${O}" stroke-width="1.2"/>`,
    haste: `<circle cx="12" cy="12" r="10" fill="${C.night2}" stroke="${O}" stroke-width="2"/><path d="M5,9 H14 Q18,9 17,6 M4,13 H17 Q21,13 20,17 M7,17 H12" fill="none" stroke="${C.aquaL}" stroke-width="2" stroke-linecap="round"/>`,
    stone: `<path d="M6,4 L17,3 L21,10 L18,20 L6,21 L3,12 Z" fill="${C.stoneD}" stroke="${O}" stroke-width="2"/><path d="M11,4 L10,10 L14,13 L12,20 M10,10 L5,12" fill="none" stroke="${O}" stroke-width="1.3"/>`,
    summoned: `<path d="M5,11 C5,5 8,3 12,3 C16,3 19,5 19,11 C19,14 17,15 16,16 L16,20 L8,20 L8,16 C7,15 5,14 5,11 Z" fill="${C.bone}" stroke="${O}" stroke-width="2"/><circle cx="9" cy="11" r="2.3" fill="${O}"/><circle cx="15" cy="11" r="2.3" fill="${O}"/><path d="M10,20 V17 M12,20 V17 M14,20 V17" stroke="${O}" stroke-width="1"/>`,
    mine: `<circle cx="12" cy="13" r="7.5" fill="${C.ink2}" stroke="${O}" stroke-width="2"/><path d="M12,5.5 V2 M17,8 L19.5,5" stroke="#da863e" stroke-width="2" stroke-linecap="round"/><circle cx="9.5" cy="11" r="2" fill="${C.stoneD}"/>`,
    target: `<circle cx="12" cy="12" r="8" fill="none" stroke="${C.boneL}" stroke-width="2.2"/><path d="M12,1 V7 M12,17 V23 M1,12 H7 M17,12 H23" stroke="${C.boneL}" stroke-width="2.2"/><circle cx="12" cy="12" r="2.4" fill="${C.boneL}"/>`,
  };
  const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">${ICONS[name]}</svg>`;

  window.MANDUCAT_ART = { C, TEAMS, NAMES, cardSVG, icon, ICONS };
})();
