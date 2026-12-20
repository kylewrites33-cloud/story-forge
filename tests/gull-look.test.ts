// Gull, phase 2 (Styles): the named looks, fonts, ornaments and pictures, a book's own look over the series', and the
// preview showing the same fonts and pictures the file holds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Kindle } from '../src/lib/kindle.js';
import { bookLook, epubFiles, kindleFile, lookNotePath, lookPath, bookLookPath, type BookLook } from '../src/lib/epub.ts';
import { previewDoc } from '../src/lib/lookinside.ts';
import { buildIndex } from '../src/lib/vault-index.ts';
import { parseSchema } from '../src/lib/schema.ts';
import { DEMO, FsSource } from './helpers.ts';

async function demo() {
  const src = new FsSource(DEMO);
  const schema = parseSchema(fs.readFileSync(path.join(DEMO, 'System/schema.json'), 'utf8'));
  const { files } = await src.tree();
  return { src, schema, index: await buildIndex({ schema, files, read: (p) => src.read(p), phase: 6 }) };
}
const td = new TextDecoder();
const file = (files: { name: string; data: string | Uint8Array }[], name: string) => {
  const f = files.find((x) => x.name === name);
  return f ? (typeof f.data === 'string' ? f.data : td.decode(f.data)) : null;
};

test('every named look uses only choices the look knows, and has a name and a line about it', () => {
  assert.equal(Kindle.STYLES.length, 12);
  for (const s of Kindle.STYLES) {
    assert.ok(s.name && s.about, s.key);
    for (const [k, v] of Object.entries(s.values)) {
      if (!Kindle.LOOK_OPTIONS[k]) continue;
      assert.ok(Kindle.LOOK_OPTIONS[k].some((o) => o[0] === v), s.key + ': ' + k + ' = ' + v);
    }
    if (s.values.heading_font !== 'body') assert.ok(Kindle.FONTS[s.values.heading_font], s.key + ' font');
  }
});

test('a look note: its style, its pictures by plain file name only', () => {
  const l = Kindle.lookOf({ style: 'quest', heading_image: 'Heading.png', logo: '../secret.png', break_image: 'x.gif' });
  assert.equal(l.style, 'quest');
  assert.equal(l.heading_image, 'Heading.png');
  assert.equal(l.logo, '', 'no folders in a picture name');
  assert.equal(l.break_image, '', 'PNG or JPEG only');
  assert.equal(Kindle.lookOf({ style: 'nope' }).style, 'custom');
});

test('what a look needs, and the look made with only what was found', () => {
  const quest = Kindle.STYLES.find((s) => s.key === 'quest')!.values;
  const want = Kindle.lookAssets({ ...quest, heading_image: 'Heading.png', logo: 'Logo.jpg' }, 'Series/Ember Road');
  assert.deepEqual(want.map((a) => a.key), ['font', 'ornament_image', 'heading_image', 'logo']);
  assert.equal(want[1].path, 'System/Look/Ornaments/fleuron.png', 'ornaments are pictures, as Vellum 4.1.7 makes them');
  assert.equal(want[0].path, 'System/Look/Fonts/Cinzel.ttf');
  assert.equal(want[2].path, 'Series/Ember Road/Look/Heading.png');
  assert.equal(want[3].name, 'look-logo.jpg');
  const none = Kindle.lookReady({ ...quest, heading_image: 'Heading.png' }, []);
  assert.equal(none.heading_font, 'body', 'a missing font is the reader\'s own');
  assert.equal(none.heading_image, '', 'a missing picture is left out');
  assert.equal(none.ornamentImage, '', 'ornaments fall back to the reader\'s own symbols');
  const pic = Kindle.lookReady({ ...quest, ornament: 'picture', break_image: 'Ornament.png' }, ['font']);
  assert.equal(pic.ornament, 'fleuron', 'a missing ornament picture is the fleuron');
  assert.deepEqual(Kindle.lookAssets(Kindle.LOOK_DEFAULT, 'x'), [], 'the plain look needs nothing');
});

test('the file holds the look\'s font, ornaments and pictures, each in the manifest, and the pages use them', async () => {
  const { src, schema, index } = await demo();
  const quest = Kindle.STYLES.find((s) => s.key === 'quest')!.values as BookLook;
  const k = await kindleFile(src, schema, index, index.books[0], new Date(2026, 11, 18), quest);
  const names = k.files.map((f) => f.name);
  assert.ok(names.includes('OEBPS/fonts/Cinzel.ttf') && names.includes('OEBPS/look-ornament.png'), names.join(' '));
  const opf = file(k.files, 'OEBPS/content.opf')!;
  assert.match(opf, /href="fonts\/Cinzel\.ttf" media-type="font\/ttf"/);
  assert.match(opf, /href="look-ornament\.png" media-type="image\/png"/);
  const css = file(k.files, 'OEBPS/style.css')!;
  assert.match(css, /@font-face\{[^}]*font-family:"Cinzel"[^}]*url\(fonts\/Cinzel\.ttf\)/);
  assert.match(css, /h1\.chapter[^{]*\{[^}]*Cinzel/);
  const ch = file(k.files, 'OEBPS/ch001.xhtml')!;
  assert.match(ch, /Chapter One/);
  assert.match(ch, /class="dropcap dc-/);
  if (/\* \* \*|class="break"/.test(ch)) assert.doesNotMatch(ch, /<span class="orn">/, 'the ornament is the picture');
  // The preview shows the same fonts with nothing to fetch.
  const doc = previewDoc(k, 'light', 'large');
  assert.match(doc, /url\(data:font\/ttf;base64,/);
  assert.doesNotMatch(doc, /url\(fonts\//);
});

test('a heading picture, a logo on the title page and a picture ornament', () => {
  const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
  const want = { ...Kindle.LOOK_DEFAULT, heading_image: 'Heading.png', logo: 'Logo.png', scene_break: 'ornament', ornament: 'picture', break_image: 'Ornament.png' };
  const assets = Kindle.lookAssets(want, 'S').map((a) => ({ ...a, data: png }));
  const look = Kindle.lookReady(want, assets.map((a) => a.key)) as BookLook;
  const made = epubFiles({ title: 'T', author: 'A', matter: [], look, assets,
    manuscript: { chapters: [{ heading: 'Chapter 1: One', parts: ['First.', 'Second.'] }], words: 2, scenes: 2 } }, new Date(2026, 11, 18));
  assert.ok(made.files.some((f) => f.name === 'OEBPS/look-heading.png'));
  const ch = file(made.files, 'OEBPS/ch001.xhtml')!;
  assert.match(ch, /<div class="hpic"><img src="look-heading\.png" alt=""\/><\/div>/);
  assert.match(ch, /<img class="orn" src="look-break\.png"/);
  assert.match(file(made.files, 'OEBPS/title.xhtml')!, /<p class="logo"><img src="look-logo\.png"/);
  const doc = previewDoc(made, 'light', 'small');
  assert.match(doc, /src="data:image\/png;base64,/);
});

test('a book\'s own look wins over the series\', unless it says to use the series\'', async () => {
  const { index } = await demo();
  const book = index.books[0];
  assert.equal(lookNotePath(index, book), lookPath(book));
  assert.equal(bookLook(index, book).first_paragraph, 'dropcap', 'the demo series look');
  const own = { path: bookLookPath(book), data: { type: 'book-look', first_paragraph: 'smallcaps', use: 'own' } };
  const withOwn = { ...index, notes: { ...index.notes, [own.path]: own } } as typeof index;
  assert.equal(lookNotePath(withOwn, book), bookLookPath(book));
  assert.equal(bookLook(withOwn, book).first_paragraph, 'smallcaps');
  const back = { ...index, notes: { ...index.notes, [own.path]: { ...own, data: { ...own.data, use: 'series' } } } } as typeof index;
  assert.equal(bookLook(back, book).first_paragraph, 'dropcap');
});
