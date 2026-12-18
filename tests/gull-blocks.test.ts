// Gull, phase 3b: letters, text messages, quotes, verse, centred lines, page breaks and pictures inside a chapter, written
// as plain Markdown in the scene (::: letter ... :::) and made by the shared Kindle section, so sf, the app's Kindle file
// and Gull's preview show the same.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Kindle } from '../src/lib/kindle.js';
import { Prose, wordCount } from '../src/lib/prose.js';
import { epubFiles, inlineHtml, kindleFile } from '../src/lib/epub.ts';
import { buildIndex } from '../src/lib/vault-index.ts';
import { parseSchema } from '../src/lib/schema.ts';
import { insertion, pictureName } from '../src/gull/insert.ts';
import { chapterBlocks } from '../src/gull/data.ts';
import { DEMO, FsSource, hasVault, VAULT } from './helpers.ts';

const BOOK = 'Series/Ember Road/Books/1 Ash Bell';
const SCENE = BOOK + '/Scenes/S-001 The Crack.md';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const BLOCKS = [
  'She found the note under the door.',
  '::: letter\nDear Wren,\n\nYou owe me *three* silver.\n\n— Tam\n:::',
  '::: texts Wren\nWren: where are you\nTam: the inn\nTam: hurry\nWren: coming\n:::',
  '::: quote\nNever trust a ferry.\n\n— Old saying\n:::',
  '::: verse\nRoses are red,\nthe river is grey.\n\nThe end.\n:::',
  '::: center\nNO ENTRY\n:::',
  '::: page-break',
  '![](River-Map.png)',
  'She folded it twice.'
].join('\n\n');

test('a scene cuts into prose and blocks; an unknown kind or a block never closed stays as written', () => {
  const segs = Kindle.segments(BLOCKS);
  assert.deepEqual(segs.map((s) => s.type === 'block' ? s.kind : s.type), ['prose', 'letter', 'texts', 'quote', 'verse', 'center', 'page-break', 'picture', 'prose']);
  assert.deepEqual(segs[2], { type: 'block', kind: 'texts', opt: 'Wren', text: 'Wren: where are you\nTam: the inn\nTam: hurry\nWren: coming' });
  assert.deepEqual(segs[7], { type: 'picture', alt: '', file: 'River-Map.png' });
  assert.deepEqual(Kindle.segments('::: poster\nWords\n:::').map((s) => s.type), ['prose']);
  const open = Kindle.segments('Before.\n\n::: letter\nDear Wren,\n\nAfter.');
  assert.deepEqual(open.map((s) => s.type), ['prose']);
  assert.match((open[0] as { text: string }).text, /::: letter\nDear Wren,\n\nAfter\./, 'nothing is lost');
  assert.deepEqual(Kindle.pictureFiles(BLOCKS), ['River-Map.png']);
  assert.deepEqual(Kindle.pictureFiles('A line with ![](Map.png) inside it.'), [], 'a picture is a paragraph of its own');
});

test('each block as the ebook shows it', () => {
  const html = (s: string) => Kindle.blockHtml(Kindle.segments(s)[0], { inline: inlineHtml });
  assert.equal(html('::: letter\nDear Wren,\n\nYou owe me *three* silver.\n\n— Tam\n:::'), '<div class="letter"><p>Dear Wren,</p><p>You owe me <em>three</em> silver.</p><p class="sign">— Tam</p></div>');
  assert.equal(html('::: texts Wren\nWren: where are you\nTam: the inn\nTam: hurry\n:::'),
    '<div class="texts"><p class="msg me"><span class="who">Wren</span>where are you</p><p class="msg them"><span class="who">Tam</span>the inn</p><p class="msg them">hurry</p></div>');
  assert.match(html('::: texts\nTam: hi\nWren: hello\n:::'), /msg me"><span class="who">Tam/, 'without a name, whoever speaks first is on the right');
  assert.equal(html('::: quote\nNever trust a ferry.\n\n-- Old saying\n:::'), '<blockquote class="quote"><p>Never trust a ferry.</p><p class="cite">— Old saying</p></blockquote>');
  assert.equal(html('::: verse\nRoses are red,\nthe river is grey.\n\nThe end.\n:::'), '<div class="verse"><p>Roses are red,</p><p>the river is grey.</p><p class="sp">The end.</p></div>');
  assert.equal(html('::: center\nNO ENTRY\n:::'), '<div class="center"><p>NO ENTRY</p></div>');
  assert.equal(html('::: page-break'), '<hr class="pagebreak"/>');
  assert.equal(html('![A river](River-Map.png)'), '<div class="pic"><img src="pictures/River-Map.png" alt="A river"/></div>');
  assert.match(Kindle.CSS, /div\.letter\{/);
});

test('the ::: lines are not words, and the writing box count leaves them out', () => {
  assert.equal(wordCount(Prose.proseText('::: letter\nDear Wren,\n:::\n\n::: page-break')), 2);
});

test('a chapter with blocks in the ebook: the first paragraph after a block is not a chapter opening, and the ready check names a lost picture', () => {
  const made = epubFiles({ title: 'T', author: 'A', manuscript: { chapters: [{ id: 'CH-001', num: 1, heading: 'Chapter 1: Note', parts: [BLOCKS] }], words: 40, scenes: 1 } });
  const ch = made.files.find((f) => f.name === 'OEBPS/ch001.xhtml')!.data as string;
  assert.match(ch, /<p class="first">She found the note[\s\S]*<div class="letter">[\s\S]*<hr class="pagebreak"\/>[\s\S]*<div class="pic"><img src="pictures\/River-Map\.png" alt=""\/><\/div>\s*<p>She folded it twice\.<\/p>/);
  const lost = Kindle.check({ pages: made.pages, matter: [], cover: null, author: 'A', pictures: [] }).problems;
  assert.ok(lost.some((p) => /picture that is not in the Pictures folder: River-Map\.png/.test(p)), lost.join('\n'));
  const found = Kindle.check({ pages: made.pages, matter: [], cover: null, author: 'A', pictures: ['pictures/River-Map.png'] }).problems;
  assert.ok(!found.some((p) => /Pictures folder/.test(p)));
  const stray = Kindle.check({ pages: epubFiles({ title: 'T', author: 'A', manuscript: { chapters: [{ heading: 'Chapter 1: X', parts: ['::: letter\nnever closed'] }], words: 2, scenes: 1 } }).pages, matter: [], cover: null, author: 'A' }).problems;
  assert.ok(stray.some((p) => /stray writing mark/.test(p)), 'a block never closed is named');
});

test('Gull\'s jump between text and preview counts one place per block', () => {
  const blocks = chapterBlocks({ parts: [{ path: 'a.md', prose: BLOCKS }] } as unknown as Parameters<typeof chapterBlocks>[0]);
  assert.deepEqual(blocks.map((b) => b.text.split('\n')[0]), ['She found the note under the door.', 'Dear Wren,', 'Wren: where are you', 'Never trust a ferry.', 'Roses are red,', 'NO ENTRY', '![](River-Map.png)', 'She folded it twice.']);
});

test('the Insert row: a block of its own between blank lines, selected words go inside, the first words are selected', () => {
  const t = 'One.\n\nTwo.';
  const at = t.indexOf('\n\nTwo');
  const i = insertion('letter', t, at, at);
  const after = t.slice(0, i.start) + i.text + t.slice(i.end);
  assert.equal(after, 'One.\n\n::: letter\nDear name,\n\nThe letter\'s words.\n\n— Who wrote it\n:::\n\nTwo.');
  assert.equal(after.slice(i.select[0], i.select[1]), 'Dear name,');
  const w = insertion('verse', 'A\nB', 0, 3);
  assert.equal(w.text, '::: verse\nA\nB\n:::');
  assert.equal(('::: verse\nA\nB\n:::').slice(w.select[0], w.select[1]), 'A\nB');
  const put = (k: Parameters<typeof insertion>[0], t: string, at: number) => { const x = insertion(k, t, at, at, 'Map.png'); return t.slice(0, x.start) + x.text + t.slice(x.end); };
  assert.equal(put('page-break', 'Ab cd.\n\nEf.', 2), 'Ab cd.\n\n::: page-break\n\nEf.', 'after the paragraph, never inside a sentence');
  const inLetter = 'One.\n\n::: letter\nDear Wren,\n:::\n\nTwo.';
  assert.equal(put('picture', inLetter, inLetter.indexOf('Wren')), 'One.\n\n::: letter\nDear Wren,\n:::\n\n![](Map.png)\n\nTwo.', 'never inside another block');
  assert.equal(put('quote', 'Last line', 3), 'Last line\n\n::: quote\nThe words quoted.\n\n— Who said them\n:::');
  assert.equal(insertion('picture', '', 0, 0, 'Map.png').text, '![](Map.png)');
  assert.equal(pictureName('My river map!.JPG', 'image/jpeg'), 'My-river-map.jpg');
  assert.equal(pictureName('.png', 'image/png'), 'Picture.png');
});

test('the app\'s Kindle file finds a chapter\'s picture in Pictures/, and sf compile --epub makes the same chapter', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gull-blocks-'));
  try {
    fs.cpSync(DEMO, dir, { recursive: true });
    fs.appendFileSync(path.join(dir, SCENE), '\n' + BLOCKS + '\n');
    fs.mkdirSync(path.join(dir, BOOK, 'Pictures'));
    fs.writeFileSync(path.join(dir, BOOK, 'Pictures', 'River-Map.png'), PNG);
    const src = new FsSource(dir);
    const schema = parseSchema(fs.readFileSync(path.join(dir, 'System/schema.json'), 'utf8'));
    const index = await buildIndex({ schema, files: (await src.tree()).files, read: (p) => src.read(p), phase: 6 });
    const book = index.books.find((b) => b.folder === BOOK)!;
    const k = await kindleFile(src, schema, index, book, new Date(2026, 11, 18));
    assert.ok(k.files.some((f) => f.name === 'OEBPS/pictures/River-Map.png'));
    assert.ok(!k.check.problems.some((p) => /Pictures folder/.test(p)), k.check.problems.join('\n'));
    const ch = k.files.find((f) => f.name === 'OEBPS/ch001.xhtml')!.data as string;
    assert.match(ch, /<div class="texts">/);
    if (!hasVault) return;
    execFileSync('node', [path.join(VAULT, 'System', 'Tools', 'sf.js'), 'compile', BOOK, '--epub', '--any-status'], { cwd: dir });
    const sfFile = (n: string) => execFileSync('unzip', ['-p', path.join(dir, BOOK, 'Exports/Ash Bell.epub'), n], { encoding: 'utf8' });
    const part = (s: string) => s.slice(s.indexOf('She found the note'), s.indexOf('She folded it twice.') + 30);
    assert.equal(part(sfFile('OEBPS/ch001.xhtml')), part(ch), 'sf and the app make the blocks the same');
    assert.equal(sfFile('OEBPS/style.css'), k.files.find((f) => f.name === 'OEBPS/style.css')!.data);
    assert.ok(fs.readFileSync(path.join(dir, BOOK, 'Exports/Ash Bell.epub')).includes(Buffer.from('pictures/River-Map.png')), 'sf puts the picture in too');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
