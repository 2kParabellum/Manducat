// App icons for the PWA (and later the store apps): the Serpent's stone head from the game art on the night sky.
// Usage: npx tsx tools/make-icons.mjs  →  apps/client/public/icons/*.svg, *.png
// Rendering the PNGs needs Playwright with Chromium (not a project dependency; preinstalled in Claude's cloud sessions,
// elsewhere `npx playwright install chromium`).
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { C, artDefs, serpent } from '../apps/client/src/ui/art.ts';

const OUT = 'apps/client/public/icons';

/** The icon as SVG. scale: size of the head; bleed: the background fills the square (false = rounded tile). */
function iconSVG({ scale, bleed }) {
  const face = serpent('warn').replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
  // The head's drawing (with its petal collar) is centered near (150, 92) in its 300×180 box.
  const head = `<g transform="translate(256 ${256 + 6 * scale}) scale(${scale}) translate(-150 -92)">${face}</g>`;
  const bg = `<rect width="512" height="512" ${bleed ? '' : 'rx="112"'} fill="url(#ic-sky)"/>` +
    `<circle cx="256" cy="262" r="${150 * scale / 1.9}" fill="url(#ic-halo)"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512"><defs>${artDefs()}` +
    `<radialGradient id="ic-sky" cx="0.5" cy="0.45" r="0.75"><stop offset="0" stop-color="${C.night2}"/><stop offset="1" stop-color="${C.night0}"/></radialGradient>` +
    `<radialGradient id="ic-halo"><stop offset="0" stop-color="${C.ochre}" stop-opacity=".55"/><stop offset="1" stop-color="${C.ochre}" stop-opacity="0"/></radialGradient>` +
    `</defs>${bg}${head}</svg>`;
}

const icons = {
  'icon.svg': { scale: 2.05, bleed: false },          // favicon, "any" purpose
  'icon-full.svg': { scale: 2.05, bleed: true },      // square, for PNGs the OS rounds itself
  'icon-maskable.svg': { scale: 1.6, bleed: true },   // Android adaptive: the head inside the central safe circle
};
mkdirSync(OUT, { recursive: true });
for (const [name, opts] of Object.entries(icons)) writeFileSync(`${OUT}/${name}`, iconSVG(opts));

const pngs = [
  ['icon-192.png', 'icon.svg', 192],
  ['icon-512.png', 'icon.svg', 512],
  ['icon-maskable-512.png', 'icon-maskable.svg', 512],
  ['apple-touch-icon.png', 'icon-full.svg', 180],
];
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [out, src, size] of pngs) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${iconSVG(icons[src]).replace('width="512" height="512"', `width="${size}" height="${size}"`)}</body></html>`);
  await page.locator('svg').first().screenshot({ path: `${OUT}/${out}`, omitBackground: true });
}
await browser.close();
console.log(`icons written to ${OUT}`);
