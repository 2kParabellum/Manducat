// Manducat card art — flat "glyph" vector style, Apollo palette only.
// Every piece is drawn in a 120×160 box (the 3:4 card). Team colors are passed in, so the
// same drawing gives the red and the blue card. Plain JS on purpose: the mockup loads it
// as a script, the game can later import it as a module (window.MANDUCAT_ART).
//
// v0.2: less detail (thicker lines, fewer and bigger shapes — the card is ~59 px wide on a phone),
// inspired by Mesoamerican art but not copied from it; 2 = Priestess, 3 = Mask; 5 = sly leopard.
(function () {
  'use strict';

  // ---- Apollo palette (by role) -------------------------------------------------------
  const C = {
    ink: '#241527', ink2: '#341c27',
    night0: '#090a14', night1: '#10141f', night2: '#172038', night3: '#1e1d39',
    ochreD: '#884b2b', ochre: '#be772b', gold: '#de9e41', goldL: '#e8c170',
    bone: '#e7d5b3', boneL: '#ebede9', stone: '#c7cfcc', stoneM: '#a8b5b2', stoneD: '#819796', stoneDD: '#577277', slate: '#394a50', slateD: '#202e37',
    skinD: '#7a4841', skin: '#ad7757', skinL: '#c09473',
    jadeDD: '#19332d', jadeD: '#25562e', jade: '#468232', jadeL: '#75a743', lime: '#a8ca58',
    aqua: '#73bed3', aquaL: '#a4dddb',
    plumD: '#402751', plum: '#7a367b', plumL: '#a23e8c', pink: '#df84a5',
    red: '#cf573c', redD: '#a53030', blood: '#602c2c', orange: '#da863e',
  };

  // Team sets: bg0/bg1 = card background (edge/center), halo = the disc behind the figure,
  // frame = card border, A/AL/AD = the team accent used inside the drawings, T = feather tips / glow.
  const TEAMS = {
    red: { id: 'red', bg0: '#411d31', bg1: '#752438', halo: '#a53030', frame: '#cf573c', A: '#cf573c', AL: '#da863e', AD: '#a53030', T: '#e8c170' },
    blue: { id: 'blue', bg0: '#172038', bg1: '#253a5e', halo: '#3c5e8b', frame: '#4f8fba', A: '#4f8fba', AL: '#73bed3', AD: '#3c5e8b', T: '#a4dddb' },
    gold: { id: 'gold', bg0: '#241527', bg1: '#4d2b32', halo: '#7a4841', frame: '#de9e41', A: '#de9e41', AL: '#e8c170', AD: '#be772b', T: '#ebede9' },
  };

  const O = C.ink;
  const INK = `stroke="${O}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;

  // ---- helpers --------------------------------------------------------------------------
  /** A feather: a leaf from (x,y) pointing at `ang` degrees (0 = up, + = clockwise). */
  function feather(x, y, ang, len, w, fill, tip) {
    const L = len, W = w;
    const body = `M0,0 C${W},${-L * 0.3} ${W},${-L * 0.8} 0,${-L} C${-W},${-L * 0.8} ${-W},${-L * 0.3} 0,0 Z`;
    const tipP = `M${-W * 0.93},${-L * 0.66} C${-W * 0.5},${-L * 0.6} ${W * 0.5},${-L * 0.6} ${W * 0.93},${-L * 0.66} C${W * 0.85},${-L * 0.84} ${W * 0.4},${-L * 0.95} 0,${-L} C${-W * 0.4},${-L * 0.95} ${-W * 0.85},${-L * 0.84} ${-W * 0.93},${-L * 0.66} Z`;
    return `<g transform="translate(${x},${y}) rotate(${ang})">` +
      `<path d="${body}" fill="${fill}"/>` +
      (tip ? `<path d="${tipP}" fill="${tip}" stroke-width="2"/>` : '') +
      `</g>`;
  }

  /** A fan of feathers around (x,y) from angle a0 to a1. */
  function fan(x, y, a0, a1, n, len, w, fills, tips) {
    let s = '';
    for (let i = 0; i < n; i++) {
      const a = n === 1 ? (a0 + a1) / 2 : a0 + (a1 - a0) * i / (n - 1);
      const k = 1 - 0.16 * Math.abs(i - (n - 1) / 2) / ((n - 1) / 2 || 1);
      s += feather(x, y, a, len * k, w, fills[i % fills.length], tips ? tips[i % tips.length] : null);
    }
    return s;
  }

  /** A thick outlined limb/toe: dark stroke under a colored stroke, with a round tip. */
  function limb(d, w, col, tipXY) {
    let s = `<path d="${d}" fill="none" stroke="${O}" stroke-width="${w + 5.6}" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
    if (tipXY) s += `<circle cx="${tipXY[0]}" cy="${tipXY[1]}" r="${w * 0.66}" fill="${col}" stroke="${O}" stroke-width="2.4"/>`;
    return s;
  }

  const mirror = (cx, inner) => `<g transform="translate(${2 * cx},0) scale(-1,1)">${inner}</g>`;

  // ---- card background: team plate + one soft halo disc ----------------------------------
  function background(t, cx = 64, cy = 90) {
    return `<defs><radialGradient id="bg-${t.id}" cx="0.53" cy="0.55" r="0.75">` +
      `<stop offset="0" stop-color="${t.bg1}"/><stop offset="1" stop-color="${t.bg0}"/></radialGradient></defs>` +
      `<rect width="120" height="160" fill="url(#bg-${t.id})"/>` +
      `<circle cx="${cx}" cy="${cy}" r="48" fill="${t.halo}" opacity="0.5"/>` +
      `<circle cx="${cx}" cy="${cy}" r="56" fill="none" stroke="${t.halo}" stroke-width="3" opacity="0.8"/>`;
  }

  // ---- 1 · Frog — the poison-dart frog, team-colored skin -------------------------------
  function frog(t) {
    const body = t.A, light = t.AL, dark = t.AD;
    const leftHalf =
      `<path d="M42,108 C24,100 8,116 12,132 C15,144 32,146 46,138 Z" fill="${body}"/>` +
      limb('M24,142 L10,152', 4.6, body, [10, 152]) +
      limb('M28,143 L24,157', 4.6, body, [24, 157]) +
      limb('M52,126 L47,146', 6.4, body) +
      limb('M47,146 L39,154', 4, body, [39, 154]) +
      limb('M47,146 L52,157', 4, body, [52, 157]);
    return `<g ${INK}>` +
      leftHalf + mirror(64, leftHalf) +
      `<ellipse cx="64" cy="116" rx="30" ry="27" fill="${body}"/>` +
      `<ellipse cx="64" cy="124" rx="16" ry="15" fill="${C.goldL}" stroke-width="2.4"/>` +
      `<path d="M55,122 L64,129 L73,122" fill="none" stroke="${dark}" stroke-width="3"/>` +
      `<path d="M26,97 C24,77 40,66 64,66 C88,66 104,77 102,97 C96,107 82,111 64,111 C46,111 32,107 26,97 Z" fill="${body}"/>` +
      `<path d="M42,80 Q64,72 86,80" fill="none" stroke="${light}" stroke-width="4"/>` +
      `<circle cx="42" cy="71" r="13" fill="${body}"/><circle cx="86" cy="71" r="13" fill="${body}"/>` +
      `<circle cx="42" cy="71" r="8.8" fill="${O}" stroke="${C.goldL}" stroke-width="2.2"/>` +
      `<circle cx="86" cy="71" r="8.8" fill="${O}" stroke="${C.goldL}" stroke-width="2.2"/>` +
      `<circle cx="39" cy="67.5" r="3" fill="${C.boneL}" stroke="none"/><circle cx="83" cy="67.5" r="3" fill="${C.boneL}" stroke="none"/>` +
      `<circle cx="52" cy="91" r="4" fill="${O}" stroke="none"/><circle cx="79" cy="89" r="3.4" fill="${O}" stroke="none"/>` +
      `<circle cx="88" cy="107" r="3.4" fill="${O}" stroke="none"/>` +
      `<path d="M38,98 Q64,108 90,98" fill="none"/>` +
      `</g>`;
  }

  // ---- 2 · Priestess — a soul of a woman: crescent diadem, war paint, team cloak ---------
  function priestess(t) {
    const cx = 66;
    const eye = `<path d="M49.5,84 Q57,78 64,84 Q57,88.5 49.5,84 Z" fill="${C.boneL}" stroke-width="2"/>` +
      `<circle cx="57.2" cy="83.6" r="2.9" fill="${O}" stroke="none"/>` +
      `<path d="M49,77 Q56,73.5 63,76" fill="none" stroke-width="2.6"/>` +
      `<circle cx="44.5" cy="96" r="3.4" fill="${C.gold}" stroke-width="2"/>` +
      `<path d="M44.5,100 C41.5,106 43,112 44.5,115 C46,112 47.5,106 44.5,100 Z" fill="${t.T}" stroke-width="2"/>`;
    return `<g ${INK}>` +
      // hair, back
      `<path d="M36,58 C24,86 26,118 20,150 L112,150 C106,118 108,86 96,58 Z" fill="${O}"/>` +
      // neck
      `<path d="M56,104 L76,104 L78,128 L54,128 Z" fill="${C.skin}"/>` +
      // cloak in the team color + gold torc
      `<path d="M8,160 C12,136 32,126 52,123 L80,123 C100,126 120,136 124,160 Z" fill="${t.A}"/>` +
      `<path d="M30,136 C34,150 36,156 36,160 M102,136 C98,150 96,156 96,160" fill="none" stroke="${t.AD}" stroke-width="4"/>` +
      limb('M45,127 Q66,143 87,127', 4.4, C.gold) +
      `<circle cx="66" cy="139" r="5.2" fill="${t.T}" stroke-width="2.4"/>` +
      // face
      `<path d="M44,76 C44,56 54,48 66,48 C78,48 88,56 88,76 C88,98 78,114 66,114 C54,114 44,98 44,76 Z" fill="${C.skinL}"/>` +
      `<path d="M45.2,78.5 L86.8,78.5 L86.2,88.5 L45.8,88.5 Z" fill="${t.A}" stroke="none" opacity="0.95"/>` +
      // hair front
      `<path d="M41,82 C37,54 51,39 66,39 C81,39 95,54 91,82 C87,64 79,58 66,58 C53,58 45,64 41,82 Z" fill="${O}"/>` +
      eye + mirror(cx, eye) +
      `<path d="M66.5,87 L64.5,97 Q66.5,99 69,97" fill="none" stroke="${C.skinD}" stroke-width="2"/>` +
      `<path d="M59.5,104.5 Q66,101 72.5,104.5 Q66,109.5 59.5,104.5 Z" fill="${C.blood}" stroke-width="2"/>` +
      // crescent diadem
      `<path d="M50,40 C52,58 80,58 82,40 C76,50 56,50 50,40 Z" fill="${C.goldL}"/>` +
      `<circle cx="66" cy="56" r="4" fill="${t.AL}" stroke-width="2.2"/>` +
      `</g>`;
  }

  // ---- 3 · Mask — a pale mask floating in a hood of the team-colored dark -----------------
  function mask(t) {
    const cx = 64;
    const eye = `<path d="M44,81 C47,71 58,70 62,79 C59,87 49,89 44,81 Z" fill="${O}" stroke-width="2.4"/>` +
      `<circle cx="53" cy="80" r="3.2" fill="${t.T}" stroke="none"/>` +
      `<path d="M52,89 L49,114" fill="none" stroke="${t.A}" stroke-width="4"/>`;
    return `<defs><radialGradient id="eyeglow-${t.id}"><stop offset="0" stop-color="${t.T}" stop-opacity=".9"/><stop offset="1" stop-color="${t.T}" stop-opacity="0"/></radialGradient></defs>` +
      `<g ${INK}>` +
      // hood / shroud
      `<path d="M18,154 C16,124 26,100 24,78 C22,52 40,30 64,28 C88,30 106,52 104,78 C102,100 112,124 110,154 C102,144 96,156 87,146 C80,156 72,146 64,156 C56,146 48,156 41,146 C32,156 26,144 18,154 Z" fill="${t.AD}"/>` +
      `<path d="M34,136 C30,104 36,72 64,60 C92,72 98,104 94,136 Z" fill="${C.night0}" stroke="none"/>` +
      `<path d="M30,60 C36,46 48,38 60,36" fill="none" stroke="${t.AL}" stroke-width="3.4"/>` +
      // the mask
      `<circle cx="53" cy="80" r="11" fill="url(#eyeglow-${t.id})" stroke="none"/><circle cx="75" cy="80" r="11" fill="url(#eyeglow-${t.id})" stroke="none"/>` +
      `<path d="M40,76 C40,56 51,46 64,46 C77,46 88,56 88,76 C88,104 78,124 64,130 C50,124 40,104 40,76 Z" fill="${C.bone}"/>` +
      `<path d="M78,52 C86,62 88,84 82,104 C78,114 72,122 66,127 C76,116 82,96 80,76 C80,66 79,58 78,52 Z" fill="${C.stoneM}" stroke="none"/>` +
      eye + mirror(cx, eye) +
      `<circle cx="64" cy="61" r="4" fill="${t.A}" stroke-width="2.4"/>` +
      `<path d="M58,114 Q64,117 70,114" fill="none" stroke-width="2.8"/>` +
      `<path d="M73,47 L69,57 L73,63" fill="none" stroke-width="2.2"/>` +
      `</g>`;
  }

  // ---- 5 · Leopard — a fat-cheeked, sly big cat, three-quarter view ----------------------
  function leopard(t) {
    return `<g ${INK}>` +
      // ears (far one on the right, near one on the left)
      `<path d="M84,54 C90,32 108,32 110,58 Z" fill="${C.gold}"/><path d="M90,52 C94,40 104,40 105,55 Z" fill="${C.skinD}" stroke-width="2.2"/>` +
      `<path d="M28,66 C22,42 40,34 54,48 Z" fill="${C.gold}"/><path d="M32,60 C30,46 41,42 48,50 Z" fill="${C.skinD}" stroke-width="2.2"/>` +
      // head: wide, heavy cheeks
      `<path d="M18,98 C14,70 34,46 64,45 C92,44 112,62 110,88 C112,100 116,112 110,124 C104,138 88,148 70,149 C48,150 26,142 16,128 C10,118 12,106 18,98 Z" fill="${C.gold}"/>` +
      // far side of the face in the team color (split coloring, like the reference)
      `<path d="M84,47 C100,52 112,68 110,88 C112,100 116,112 110,124 C104,138 88,148 72,149 C84,128 86,104 80,84 C78,70 80,56 84,47 Z" fill="${t.A}" stroke-width="2.4"/>` +
      // rosettes (few, big)
      `<circle cx="64" cy="60" r="5" fill="none" stroke-width="3"/><circle cx="48" cy="58" r="3.2" fill="${O}" stroke="none"/>` +
      `<circle cx="34" cy="76" r="3.6" fill="${O}" stroke="none"/><circle cx="24" cy="96" r="3.4" fill="${O}" stroke="none"/>` +
      `<path d="M92,56 L96,64 M100,60 L103,68" fill="none" stroke-width="3"/>` +
      // the white jaw: fluffy cheeks + muzzle in one shape
      `<path d="M14,106 L24,110 L16,117 L27,121 L20,129 L33,131 L31,140 C44,147 58,147 70,145 C83,147 96,143 104,135 L100,129 L111,125 L104,119 L113,113 C108,104 98,100 90,104 C86,99 66,99 60,105 C50,99 30,99 14,106 Z" fill="${C.bone}"/>` +
      `<path d="M74.5,114 C70,121 64,124 58,122 M74.5,114 C79,121 86,122 92,118" fill="none" stroke-width="2.6"/>` +
      // eyes: half-closed, sly
      `<path d="M30,88 C35,79 52,77 61,84 C56,93 40,95 30,88 Z" fill="${C.lime}"/>` +
      `<ellipse cx="48" cy="87" rx="2" ry="4.4" fill="${O}" stroke="none"/>` +
      `<path d="M28,89 C34,78 52,75 63,84 L61,86 C52,82 40,83 30,90 Z" fill="${C.ochre}"/>` +
      `<path d="M82,82 C86,76 97,75 103,80 C100,86 90,88 82,82 Z" fill="${C.lime}"/>` +
      `<ellipse cx="93" cy="81.6" rx="1.6" ry="3.4" fill="${O}" stroke="none"/>` +
      `<path d="M80,82 C85,74 98,73 105,79 L103,81 C97,78 88,78 82,84 Z" fill="${C.ochre}"/>` +
      `<path d="M30,74 C38,68 50,68 58,73 M84,71 C90,67 98,67 104,70" fill="none" stroke-width="3.2"/>` +
      // nose + smirk
      `<path d="M65,104 C70,100 79,100 84,104 C83,109 78,113 74.5,114 C71,113 66,109 65,104 Z" fill="${C.skinD}"/>` +
      `<path d="M66,130 C72,134 80,133 88,126" fill="none" stroke-width="2.6"/>` +
      `<path d="M83,129 L85,135 L87.5,127.5 Z" fill="${C.boneL}" stroke-width="2"/>` +
      // whiskers
      `<path d="M54,119 L28,118 M55,124 L32,130 M96,118 L114,115" fill="none" stroke-width="1.8"/>` +
      `</g>`;
  }

  // ---- 8 · Eagle — sky eagle (phoenix in red, quetzal in blue) ---------------------------
  function eagle(t) {
    const cx = 64;
    const wing =
      fan(52, 94, -122, -36, 5, 64, 9, [t.A, t.AL], [t.T]) +
      fan(53, 92, -108, -52, 3, 38, 9, [C.gold, C.goldL]);
    return `<g ${INK}>` +
      fan(cx, 120, 156, 204, 3, 40, 10, [t.A, C.goldL, t.AL], [t.T]) +
      wing + mirror(cx, wing) +
      limb('M57,128 L52,140', 4.2, C.gold, [52, 140]) + limb('M71,128 L76,140', 4.2, C.gold, [76, 140]) +
      `<ellipse cx="${cx}" cy="108" rx="17" ry="24" fill="${C.gold}"/>` +
      `<path d="M56,104 L64,110 L72,104 M56,114 L64,120 L72,114" fill="none" stroke="${C.ochreD}" stroke-width="2.6"/>` +
      fan(58, 50, -70, -18, 3, 30, 7, [t.A, t.AL], [t.T]) +
      `<path d="M50,96 C46,72 50,52 62,44 C74,36 90,40 90,56 C90,70 80,80 78,96 Z" fill="${C.goldL}"/>` +
      `<path d="M84,46 C99,43 107,54 104,69 C99,63 92,62 85,63 Z" fill="${C.gold}"/>` +
      `<path d="M66,43 L86,45" fill="none" stroke-width="4"/>` +
      `<circle cx="78" cy="51.5" r="4.6" fill="${t.T}" stroke-width="2.2"/><circle cx="78.8" cy="51.5" r="2.1" fill="${O}" stroke="none"/>` +
      `</g>`;
  }

  // ---- M · Manducat — the devourer: a skull in a team-colored flame -----------------------
  function skull(t) {
    const cx = 64;
    const flame = (s) => `M64,${14 + s} C70,30 82,26 84,${40 + s} C92,30 100,40 98,${56 + s} C108,52 110,66 104,80 L24,80 C18,66 20,52 30,${56 + s} C28,40 36,30 44,${40 + s} C46,26 58,30 64,${14 + s} Z`;
    const socket = `<path d="M37,82 C39,71 56,70 60,83 C58,94 46,97 40,91 Z" fill="${O}"/>` +
      `<circle cx="50" cy="84" r="5" fill="${t.T}" stroke="none"/><circle cx="50" cy="84" r="2" fill="${C.boneL}" stroke="none"/>`;
    return `<g ${INK}>` +
      `<path d="${flame(0)}" fill="${t.A}"/>` +
      `<path d="${flame(14)}" fill="${t.AL}" stroke-width="2.4" transform="translate(64 80) scale(.72) translate(-64 -80)"/>` +
      // cranium
      `<path d="M28,86 C28,58 44,42 64,42 C84,42 100,58 100,86 C100,100 94,108 88,112 L86,122 L42,122 L40,112 C34,108 28,100 28,86 Z" fill="${C.bone}"/>` +
      `<path d="M88,64 C95,74 95,92 86,104" fill="none" stroke="${C.stoneD}" stroke-width="3.4"/>` +
      `<path d="M66,43 L61,56 L67,63 L63,70" fill="none" stroke-width="2.4"/>` +
      socket + mirror(cx, socket) +
      `<path d="M64,93 L57.5,105 Q64,109 70.5,105 Z" fill="${O}"/>` +
      // jaw with big teeth
      `<path d="M41,110 L87,110 L84,132 C77,141 51,141 44,132 Z" fill="${C.bone}"/>` +
      `<path d="M43,121 L85,121 M54,112 L54,130 M64,112 L64,131 M74,112 L74,130" fill="none" stroke-width="2.4"/>` +
      `</g>`;
  }

  // ---- G · Gold — a calm sun coin (neutral, +3 points) ----------------------------------
  function sun() {
    const cx = 64, cy = 86;
    let rays = '';
    for (let i = 0; i < 12; i++) {
      const R = i % 2 ? 48 : 56;
      rays += `<path d="M${cx - 9},${cy - 32} L${cx},${cy - R} L${cx + 9},${cy - 32} Z" transform="rotate(${i * 30} ${cx} ${cy})" fill="${i % 2 ? C.goldL : C.gold}"/>`;
    }
    return `<g ${INK}>` + rays +
      `<circle cx="${cx}" cy="${cy}" r="34" fill="${C.gold}"/>` +
      `<circle cx="${cx}" cy="${cy}" r="26" fill="${C.goldL}" stroke="${C.ochre}" stroke-width="3"/>` +
      `<path d="M50,82 Q55,77 60,82 M68,82 Q73,77 78,82" fill="none" stroke-width="3"/>` +
      `<path d="M53,94 Q64,103 75,94" fill="none" stroke-width="3"/>` +
      `<circle cx="49" cy="92" r="3" fill="${C.orange}" stroke="none" opacity=".8"/><circle cx="79" cy="92" r="3" fill="${C.orange}" stroke="none" opacity=".8"/>` +
      `</g>`;
  }

  // ---- Card back — a scale of the great Serpent -----------------------------------------
  function back() {
    return `<defs><pattern id="scales" width="30" height="20" patternUnits="userSpaceOnUse">` +
      `<rect width="30" height="20" fill="${C.jadeDD}"/>` +
      `<path d="M0,0 Q15,24 30,0" fill="${C.jadeD}" stroke="${C.jade}" stroke-width="2"/>` +
      `<path d="M-15,10 Q0,34 15,10 M15,10 Q30,34 45,10" fill="${C.jadeD}" stroke="${C.jade}" stroke-width="2"/>` +
      `</pattern>` +
      `<radialGradient id="back-glow" cx="0.5" cy="0.5" r="0.6"><stop offset="0" stop-color="${C.jadeDD}" stop-opacity="0"/><stop offset="1" stop-color="${C.night0}" stop-opacity="0.7"/></radialGradient></defs>` +
      `<rect width="120" height="160" fill="url(#scales)"/>` +
      `<rect width="120" height="160" fill="${C.night0}" opacity="0.3"/>` +
      `<rect width="120" height="160" fill="url(#back-glow)"/>` +
      `<g ${INK}>` +
      `<path d="M60,50 L84,80 L60,110 L36,80 Z" fill="${C.jadeDD}" stroke="${C.gold}" stroke-width="3.6"/>` +
      `<path d="M47,80 Q60,67 73,80 Q60,93 47,80 Z" fill="${C.goldL}" stroke="none"/>` +
      `<ellipse cx="60" cy="80" rx="2.6" ry="8" fill="${O}" stroke="none"/>` +
      `</g>`;
  }

  // ---- The Serpent — a stone face in the board frame -------------------------------------
  // state: 'calm' (all is well), 'warn' (a repeat was banned), 'rage' (the final countdown).
  // Drawn in a 260×120 box; its chin is the top edge of the board frame.
  function serpent(state = 'calm', countdown = '') {
    const S = { light: C.stoneD, mid: C.stoneDD, dark: C.slate, deep: C.slateD };
    const lit = state !== 'calm';
    const eyeFill = state === 'calm' ? S.deep : state === 'warn' ? C.gold : C.red;
    const glow = lit ? 'filter="url(#sglow)"' : '';
    const brow = state === 'rage' ? 'M34,30 C58,34 82,44 100,58' : state === 'warn' ? 'M36,38 C58,34 82,40 98,50' : 'M38,42 C58,34 82,36 96,46';
    const eye = `<path d="M46,52 C56,40 84,42 98,58 C86,66 58,66 46,52 Z" fill="${eyeFill}" ${glow}/>` +
      `<path d="M46,52 C56,40 84,42 98,58 C86,66 58,66 46,52 Z" fill="none"/>` +
      `<ellipse cx="74" cy="54" rx="${state === 'rage' ? 1.8 : 2.8}" ry="8.5" fill="${state === 'calm' ? S.dark : O}" stroke="none"/>` +
      (state === 'calm' ? `<path d="M46,52 C58,46 84,46 98,58" fill="none" stroke="${S.dark}" stroke-width="2.4"/>` : '') +
      `<path d="${brow}" fill="none" stroke="${O}" stroke-width="${state === 'rage' ? 7.5 : 6}"/>` +
      `<path d="M14,34 L2,26 L6,48 Z" fill="${S.dark}"/>`;
    const cracks = `<path d="M104,14 L110,26 L104,34 M44,72 L56,78 L54,88" fill="none" stroke="${state === 'rage' ? C.red : O}" stroke-width="${state === 'rage' ? 2.8 : 2}" ${state === 'rage' ? 'filter="url(#sglow)"' : ''}/>`;
    const jaw = 'M30,64 C60,86 100,104 130,108 C160,104 200,86 230,64';
    const mouth = state === 'rage'
      ? `<path d="${jaw} C206,96 166,122 130,124 C94,122 54,96 30,64 Z" fill="${C.blood}"/>` +
        `<path d="M108,104 L112,134 L120,108 Z M152,104 L148,134 L140,108 Z" fill="${C.boneL}" stroke-width="2.4"/>` +
        `<path d="M130,118 L130,132 M130,132 L123,140 M130,132 L137,140" fill="none" stroke="${C.red}" stroke-width="3.4"/>`
      : `<path d="${jaw}" fill="none" stroke-width="3.2"/>`;
    const gemFill = state === 'calm' ? S.deep : state === 'warn' ? C.gold : C.red;
    return `<svg class="serpent-face" viewBox="0 0 260 142" xmlns="http://www.w3.org/2000/svg">` +
      `<defs><filter id="sglow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>` +
      `<linearGradient id="stoneG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${S.light}"/><stop offset="1" stop-color="${S.mid}"/></linearGradient></defs>` +
      `<g ${INK}>` +
      // head: an arrowhead, wide at the back, the snout pointing at the player
      `<path d="M14,32 C50,6 210,6 246,32 C252,50 240,64 222,76 L162,112 C148,121 112,121 98,112 L38,76 C20,64 8,50 14,32 Z" fill="url(#stoneG)" stroke-width="3.6"/>` +
      // big head plates
      `<path d="M100,12 L130,34 L160,12 M130,34 L130,70 M112,88 L130,98 L148,88" fill="none" stroke="${S.dark}" stroke-width="3"/>` +
      eye + mirror(130, eye) + cracks +
      // nostrils near the snout
      `<path d="M116,104 C116,98 122,97 123,102 M144,104 C144,98 138,97 137,102" fill="none" stroke-width="3.2"/>` +
      mouth +
      // forehead gem (shows the countdown in rage)
      `<path d="M130,36 L143,50 L130,64 L117,50 Z" fill="${gemFill}" ${glow}/>` +
      (state === 'rage' && countdown !== '' ? `<text x="130" y="56.5" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="900" font-size="17" fill="${C.ink}" stroke="none">${countdown}</text>` : '') +
      `</g></svg>`;
  }

  const FIGURES = { '1': frog, '2': priestess, '3': mask, '5': leopard, '8': eagle, M: skull };
  const NAMES = { '1': 'Frog', '2': 'Priestess', '3': 'Mask', '5': 'Leopard', '8': 'Eagle', M: 'Manducat', G: 'Sun gold', back: 'Serpent scale' };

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
    target: `<circle cx="12" cy="12" r="8" fill="none" stroke="${C.boneL}" stroke-width="2.2"/><path d="M12,1 V7 M12,17 V23 M1,12 H7 M17,12 H23" stroke="${C.boneL}" stroke-width="2.2"/><circle cx="12" cy="12" r="2.4" fill="${C.boneL}"/>`,
    ban: `<circle cx="12" cy="12" r="9" fill="${C.blood}" stroke="${C.red}" stroke-width="2.4"/><path d="M7.5,7.5 L16.5,16.5 M16.5,7.5 L7.5,16.5" stroke="${C.goldL}" stroke-width="2.6" stroke-linecap="round"/>`,
  };
  const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">${ICONS[name]}</svg>`;

  window.MANDUCAT_ART = { C, TEAMS, NAMES, cardSVG, serpent, icon, ICONS };
})();
