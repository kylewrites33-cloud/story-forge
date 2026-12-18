// Makes Gull's icons (2026-12-17) from scripts/gull-icon.svg, the same gull as src/gull/Mark.tsx: a white gull gliding
// on a sea-blue square. Uses the Playwright that cloud sessions have (it is not a dependency of the app):
// `node scripts/make-gull-icons.mjs`. The output in public/gull/icons is committed.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, '..', 'public', 'gull', 'icons');
const svg = fs.readFileSync(path.join(here, 'gull-icon.svg'), 'utf8');
const { chromium } = createRequire(import.meta.url)('playwright');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'icon.svg'), svg);
const browser = await chromium.launch();
const shot = async (size, name, page) => {
  const p = await browser.newPage({ viewport: { width: size, height: size } });
  await p.setContent('<html><body style="margin:0">' + page + '</body></html>');
  await p.screenshot({ path: path.join(out, name), omitBackground: true });
  await p.close();
};
const full = (size) => svg.replace('<svg ', '<svg width="' + size + '" height="' + size + '" style="display:block" ');
// The home-screen icons are square: the device rounds the corners itself.
const square = (size) => full(size).replace('rx="112"', 'rx="0"');
await shot(180, 'apple-touch-icon.png', square(180));
await shot(192, 'icon-192.png', full(192));
await shot(512, 'icon-512.png', full(512));
// A maskable icon keeps the bird inside the middle 80%.
await shot(512, 'icon-512-maskable.png', '<div style="width:512px;height:512px;background:#2b6f8c;display:flex;align-items:center;justify-content:center">' + square(410) + '</div>');
await browser.close();
console.log('Made Gull\'s icons in ' + out);
