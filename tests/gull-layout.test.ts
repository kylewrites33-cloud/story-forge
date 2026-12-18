// Gull, phase 3a (story pages): the book's layout (prologue, epilogue, interlude, no number, subtitles, hidden headings,
// parts, teasers), a half title and a full-page picture, made the same by the app and by sf compile --epub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Kindle } from '../src/lib/kindle.js';
import { epubFiles, inlineHtml, kindleFile } from '../src/lib/epub.ts';
import { buildIndex } from '../src/lib/vault-index.ts';
import { parseSchema } from '../src/lib/schema.ts';
import { bookParts, pageIdOf } from '../src/gull/data.ts';
import { DEMO, FsSource, hasVault, VAULT } from './helpers.ts';

const BOOK = 'Series/Ember Road/Books/1 Ash Bell';
const LAYOUT = '---\ntype: book-layout\ntitle: "Book layout"\n---\n## Chapter CH-001\nkind: prologue\nsubtitle: Before the *bell*\n\n## Chapter CH-003\nheading: hidden\n\n' +
  '## Part: Part One\nstarts: CH-002\nsubtitle: The Ferry\n\nWhere it starts.\n\n## Teaser: Cinder Gate\nchapters: 1\n\nRead on.\n';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

function vaultWithLayout(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gull-layout-'));
  fs.cpSync(DEMO, dir, { recursive: true });
  fs.writeFileSync(path.join(dir, BOOK, 'Book Layout.md'), LAYOUT);
  const matter = path.join(dir, BOOK, 'Book Matter.md');
  fs.writeFileSync(matter, fs.readFileSync(matter, 'utf8').replace(/\n## Front: /, '\n## Front: Half title\n\n## Front: Map\n![The Ember Road](Map.png)\n\n## Front: '));
  fs.mkdirSync(path.join(dir, BOOK, 'Pictures'));
  fs.writeFileSync(path.join(dir, BOOK, 'Pictures', 'Map.png'), PNG);
  return dir;
}
async function load(dir: string) {
  const src = new FsSource(dir);
  const schema = parseSchema(fs.readFileSync(path.join(dir, 'System/schema.json'), 'utf8'));
  const { files } = await src.tree();
  return { src, schema, index: await buildIndex({ schema, files, read: (p) => src.read(p), phase: 6 }) };
}
const td = new TextDecoder();
const text = (files: { name: string; data: string | Uint8Array }[], name: string) => {
  const f = files.find((x) => x.name === name);
  return f ? (typeof f.data === 'string' ? f.data : td.decode(f.data)) : '';
};

test('a layout note reads back as written, and writes the same', () => {
  const l = Kindle.layoutOf(LAYOUT.replace(/^---[\s\S]*?---\n/, ''));
  assert.deepEqual(l.chapters['CH-001'], { kind: 'prologue', subtitle: 'Before the *bell*', heading: 'shown' });
  assert.equal(l.chapters['CH-003'].heading, 'hidden');
  assert.deepEqual(l.parts, [{ name: 'Part One', starts: 'CH-002', subtitle: 'The Ferry', body: 'Where it starts.' }]);
  assert.deepEqual(l.teasers, [{ book: 'Cinder Gate', chapters: 1, body: 'Read on.' }]);
  assert.deepEqual(Kindle.layoutOf(Kindle.layoutText(l)), l);
  assert.equal(Kindle.layoutOf('## Chapter CH-002\nkind: nonsense').chapters['CH-002'].kind, 'chapter');
});

test('prologue, numbering after it, subtitle, hidden heading, a part page and a nested contents', () => {
  const ch = (id: string, n: number, title: string) => ({ id, num: n, heading: 'Chapter ' + n + ': ' + title, parts: ['Words of ' + title + '.'] });
  const layout = Kindle.layoutOf('## Chapter CH-001\nkind: prologue\nsubtitle: Long ago\n## Chapter CH-003\nheading: hidden\n## Chapter CH-004\nkind: epilogue\n## Part: Part One\nstarts: CH-002');
  const made = epubFiles({ title: 'T', author: 'A', layout, manuscript: { chapters: [ch('CH-001', 1, 'Frost'), ch('CH-002', 2, 'Thaw'), ch('CH-003', 3, 'Ledger'), ch('CH-004', 4, 'After')], words: 8, scenes: 4 } });
  const c1 = text(made.files, 'OEBPS/ch001.xhtml');
  assert.match(c1, /<section epub:type="prologue"><h1 class="chapter"><span class="num">Prologue<\/span> <span class="ctitle">Frost<\/span> <span class="csub">Long ago<\/span><\/h1>/);
  assert.match(text(made.files, 'OEBPS/ch002.xhtml'), /<span class="num">Chapter 1<\/span> <span class="ctitle">Thaw/, 'counted on past the prologue');
  assert.doesNotMatch(text(made.files, 'OEBPS/ch003.xhtml'), /<h1/, 'hidden heading');
  assert.match(text(made.files, 'OEBPS/ch004.xhtml'), /epub:type="epilogue"[\s\S]*Epilogue/);
  assert.match(text(made.files, 'OEBPS/part1.xhtml'), /<h1 class="part"><span class="num">Part One<\/span><\/h1>/);
  const nav = text(made.files, 'OEBPS/nav.xhtml');
  assert.match(nav, /<li><a href="ch001\.xhtml">Prologue: Frost<\/a><\/li><li><a href="part1\.xhtml">Part One<\/a><ol><li><a href="ch002\.xhtml">Chapter 1: Thaw<\/a><\/li><li><a href="ch003\.xhtml">Chapter 2: Ledger<\/a><\/li><li><a href="ch004\.xhtml">Epilogue: After<\/a><\/li><\/ol><\/li>/);
  assert.deepEqual(made.pages.map((p) => p.kind), ['title', 'chapter', 'part', 'chapter', 'chapter', 'chapter']);
  // Without a layout the book is as before.
  const plain = epubFiles({ title: 'T', author: 'A', manuscript: { chapters: [ch('CH-001', 1, 'Frost')], words: 2, scenes: 1 } });
  assert.match(text(plain.files, 'OEBPS/ch001.xhtml'), /<section epub:type="chapter"><h1 class="chapter"><span class="num">Chapter 1<\/span> <span class="ctitle">Frost<\/span><\/h1>/);
  assert.equal(Kindle.check({ pages: made.pages, matter: [], cover: null, author: 'A' }).problems.filter((p) => /no chapter title/.test(p)).length, 0, 'a prologue is not a chapter with no title');
  assert.ok(inlineHtml);
});

test('Gull lists the part before its chapter and the teaser after the last; each finds its page', async () => {
  const dir = vaultWithLayout();
  try {
    const { schema, index } = await load(dir);
    const book = index.books.find((b) => b.folder === BOOK)!;
    const parts = bookParts(schema, index, book);
    const ids = parts.map((p) => p.id);
    assert.ok(ids.indexOf('part:0') === ids.indexOf('ch:CH-002') - 1, ids.join(' '));
    const ch1 = parts.find((p) => p.id === 'ch:CH-001')!;
    assert.equal(ch1.label.replace(/:.*/, ''), 'Prologue');
    assert.equal(parts.find((p) => p.id === 'ch:CH-002')!.label.replace(/:.*/, ''), 'Chapter 1');
    assert.equal(pageIdOf(parts, 'part:0'), 'part1');
    const t = parts.find((p) => p.kind === 'teaser')!;
    assert.equal(pageIdOf(parts, t.id), 'teaser1');
    assert.ok(ids.indexOf(t.id) > ids.lastIndexOf(ids.filter((i) => i.startsWith('ch:')).pop()!));
    assert.ok(parts.some((p) => p.kind === 'matter' && p.label === 'Half title' && p.inBook), 'a half title goes in with no words');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the app\'s Kindle file: half title, map, part, prologue and teaser, and sf compile --epub makes the same', async () => {
  const dir = vaultWithLayout();
  try {
    const { src, schema, index } = await load(dir);
    const book = index.books.find((b) => b.folder === BOOK)!;
    const k = await kindleFile(src, schema, index, book, new Date(2026, 11, 18));
    const names = k.files.map((f) => f.name);
    assert.ok(names.includes('OEBPS/pictures/Map.png'), names.join(' '));
    assert.match(text(k.files, 'OEBPS/content.opf'), /href="pictures\/Map\.png" media-type="image\/png"/);
    assert.match(text(k.files, 'OEBPS/front1.xhtml'), /<section class="matter half-title"><p class="noindent"><strong>Ash Bell<\/strong><\/p><\/section>/);
    assert.match(text(k.files, 'OEBPS/front2.xhtml'), /<section class="matter picture"><p class="pic"><img src="pictures\/Map\.png" alt="The Ember Road"\/><\/p><\/section>/);
    assert.match(text(k.files, 'OEBPS/ch001.xhtml'), /Prologue[\s\S]*Before the <em>bell<\/em>/);
    assert.match(text(k.files, 'OEBPS/teaser1.xhtml'), /<h2 class="teaser">Cinder Gate<\/h2>/);
    assert.doesNotMatch(text(k.files, 'OEBPS/nav.xhtml'), /Half title/, 'a half title stays out of the contents');
    assert.match(text(k.files, 'OEBPS/nav.xhtml'), />Map</, 'a map is in the contents, as in Vellum');
    if (!hasVault) return;
    execFileSync('node', [path.join(VAULT, 'System', 'Tools', 'sf.js'), 'compile', BOOK, '--epub', '--any-status'], { cwd: dir });
    const sfFile = (n: string) => execFileSync('unzip', ['-p', path.join(dir, BOOK, 'Exports/Ash Bell.epub'), n], { encoding: 'utf8' });
    for (const n of ['OEBPS/part1.xhtml', 'OEBPS/front1.xhtml', 'OEBPS/front2.xhtml', 'OEBPS/style.css']) assert.equal(sfFile(n), text(k.files, n), n + ' differs between sf and the app');
    const sfCh = sfFile('OEBPS/ch001.xhtml') + sfFile('OEBPS/ch002.xhtml');
    const h1 = (s: string) => (s.match(/<h1[^>]*>.*?<\/h1>/g) || []).join('|');
    assert.equal(h1(sfCh), h1(text(k.files, 'OEBPS/ch001.xhtml') + text(k.files, 'OEBPS/ch002.xhtml')));
    assert.ok(fs.readFileSync(path.join(dir, BOOK, 'Exports/Ash Bell.epub')).includes(Buffer.from('pictures/Map.png')), 'sf puts the map in too');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
