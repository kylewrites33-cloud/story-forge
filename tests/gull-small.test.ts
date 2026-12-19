// Gull's small Vellum features (2026-12-19; Kyle: "build them all", build 3): the file's ISBN, language and credits;
// picture sizes, wrap and captions; a chapter's own heading picture; blocks kept on one page; find and replace.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Kindle } from '../src/lib/kindle.js';
import { kindleFile } from '../src/lib/epub.ts';
import { buildIndex } from '../src/lib/vault-index.ts';
import { parseSchema } from '../src/lib/schema.ts';
import { bookParts, findIn, replaceIn } from '../src/gull/data.ts';
import { pictureText, picturesIn } from '../src/gull/insert.ts';
import { DEMO, FsSource, hasVault, VAULT } from './helpers.ts';

const BOOK = 'Series/Ember Road/Books/1 Ash Bell';
const td = new TextDecoder();
const text = (files: { name: string; data: string | Uint8Array }[], name: string) => {
  const f = files.find((x) => x.name === name);
  return f ? (typeof f.data === 'string' ? f.data : td.decode(f.data)) : '';
};

test('the file\'s details: an ISBN that checks, a language code, credits by role', () => {
  assert.ok(Kindle.isbnOk('9780306406157'));
  assert.ok(!Kindle.isbnOk('9780306406158'));
  assert.ok(Kindle.isbnOk('080442957X'));
  const m = Kindle.bookMeta({ isbn: '978-0-306-40615-7', language: 'en-GB', contributors: 'Editor: Jane Doe | Cover: Sam Lee | Someone' });
  assert.deepEqual(m, { language: 'en-GB', isbn: '9780306406157', problems: [], contributors: [{ role: 'Editor', name: 'Jane Doe' }, { role: 'Cover', name: 'Sam Lee' }, { role: 'Contributor', name: 'Someone' }] });
  assert.equal(Kindle.metaXml(m, (s) => s), '<dc:identifier id="isbn">urn:isbn:9780306406157</dc:identifier>' +
    '<dc:contributor id="contrib1">Jane Doe</dc:contributor><meta refines="#contrib1" property="role" scheme="marc:relators">edt</meta>' +
    '<dc:contributor id="contrib2">Sam Lee</dc:contributor><meta refines="#contrib2" property="role" scheme="marc:relators">cov</meta>' +
    '<dc:contributor id="contrib3">Someone</dc:contributor><meta refines="#contrib3" property="role" scheme="marc:relators">ctb</meta>');
  const bad = Kindle.bookMeta({ isbn: '978-0-306-40615-8', language: 'English' });
  assert.equal(bad.language, 'en');
  assert.equal(bad.isbn, '');
  assert.equal(bad.problems.length, 2);
  assert.deepEqual(Kindle.bookMeta({}), { language: 'en', isbn: '', contributors: [], problems: [] });
});

test('a picture block: its size, its wrap and its caption, written and read back', () => {
  const segs = Kindle.segments('Before.\n\n::: picture half left\n![The ford](Ford.png)\nThe ford at *dawn*.\n:::\n\nAfter.');
  assert.deepEqual(segs[1], { type: 'picture', alt: 'The ford', file: 'Ford.png', size: 'half', wrap: 'left', caption: 'The ford at *dawn*.' });
  assert.equal(Kindle.blockHtml(segs[1], { inline: (t) => t.replace(/\*([^*]+)\*/g, '<em>$1</em>') }),
    '<div class="pic s-half w-left"><img src="pictures/Ford.png" alt="The ford"/><p class="caption">The ford at <em>dawn</em>.</p></div>');
  assert.equal((Kindle.segments('::: picture full right\n![](A.png)\n:::')[0] as { wrap?: string }).wrap, 'none', 'a full-width picture has nothing to wrap round it');
  assert.deepEqual(Kindle.pictureFiles('::: picture small\n![](A.png)\n:::\n\n![](B.jpg)'), ['A.png', 'B.jpg']);
  assert.equal(Kindle.segments('::: picture\nno picture here\n:::')[0].type, 'prose', 'a block with no picture stays as written');
  const t = 'Hi.\n\n![A river](River.png)\n\n::: letter\n![](Not.png)\n:::\n\n::: picture small right\n![Map](Map.png)\n:::';
  const spots = picturesIn(t);
  assert.deepEqual(spots.map((p) => p.file + ':' + p.size + ':' + p.wrap), ['River.png:full:none', 'Map.png:small:right']);
  assert.equal(pictureText({ ...spots[0], size: 'half', wrap: 'right', caption: 'The river.' }), '::: picture half right\n![A river](River.png)\nThe river.\n:::');
  assert.equal(pictureText({ ...spots[1], size: 'full', wrap: 'right', caption: '' }), '![Map](Map.png)', 'back to a plain line when it has no settings');
  assert.equal(pictureText({ ...spots[0], caption: 'Only a caption' }), '::: picture\n![A river](River.png)\nOnly a caption\n:::');
});

test('a chapter\'s own heading picture: read, written back, put over its heading in place of the look\'s', () => {
  const layout = Kindle.layoutOf('## Chapter CH-002\npicture: Tower.png\n\n## Chapter CH-003\npicture: ../x.png');
  assert.equal(layout.chapters['CH-002'].picture, 'Tower.png');
  assert.equal(layout.chapters['CH-003'].picture, undefined, 'a path is not a picture name');
  assert.equal(Kindle.layoutText(layout), '## Chapter CH-002\npicture: Tower.png\n');
  assert.deepEqual(Kindle.layoutPictureTexts(layout), ['![](Tower.png)']);
  const pages = Kindle.arrange([{ id: 'CH-001', num: 1, heading: 'Chapter 1: A', parts: ['One.'] }, { id: 'CH-002', num: 2, heading: 'Chapter 2: B', parts: ['Two.'] }], layout, [], { prose: (t) => '<p>' + t + '</p>', inline: (t) => t });
  assert.doesNotMatch(pages[0].html, /hpic/);
  assert.match(pages[1].html, /^<section epub:type="chapter"><div class="hpic cpic"><img src="pictures\/Tower.png" alt=""\/><\/div><h1/);
  const look = { ...Kindle.LOOK_DEFAULT, heading_image: 'Heading.png' };
  assert.equal((Kindle.dress(pages[1].html, look).match(/class="hpic/g) || []).length, 1, 'the chapter\'s own picture, not the look\'s as well');
  assert.match(Kindle.dress(pages[0].html, look), /class="hpic"/);
});

test('blocks kept on one page, as a look choice', () => {
  assert.equal(Kindle.LOOK_DEFAULT.blocks, 'split');
  assert.doesNotMatch(Kindle.lookCss({ ...Kindle.LOOK_DEFAULT }), /break-inside/);
  assert.match(Kindle.lookCss({ ...Kindle.LOOK_DEFAULT, blocks: 'keep' }), /div\.screen,div\.letter,[^{]*div\.pic\{page-break-inside:avoid;break-inside:avoid;\}/);
});

test('find and replace: capitals, whole words, curly quotes, one place or all', () => {
  const o = { matchCase: false, wholeWords: true };
  assert.deepEqual(replaceIn('Grey said grey. Greyson.', 'grey', o, 'Basil'), { text: 'Basil said Basil. Greyson.', count: 2 });
  assert.deepEqual(replaceIn('Grey said grey.', 'grey', { matchCase: true, wholeWords: false }, 'Basil'), { text: 'Grey said Basil.', count: 1 });
  assert.deepEqual(replaceIn('Don\u2019t go. Don\'t.', "Don't", { matchCase: true, wholeWords: false }, 'Do not'), { text: 'Do not go. Do not.', count: 2 });
  assert.deepEqual(replaceIn('a.b a.b', 'a.b', o, '$1', 4), { text: 'a.b $1', count: 1 }, 'only the one asked for; dots and dollars are plain');
  assert.deepEqual(replaceIn('x', '', o, 'y'), { text: 'x', count: 0 });
});

test('the demo book: found in its chapters; its file carries the details, the picture block and the chapter picture; sf makes the same', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gull-small-'));
  try {
    fs.cpSync(DEMO, dir, { recursive: true });
    const bookMd = path.join(dir, BOOK, 'Book.md');
    fs.writeFileSync(bookMd, fs.readFileSync(bookMd, 'utf8').replace('\n---\n', '\nisbn: "978-0-306-40615-7"\nlanguage: en-GB\ncontributors: "Editor: Jane Doe"\n---\n'));
    const scene = path.join(dir, BOOK, 'Scenes', 'S-001 The Crack.md');
    fs.writeFileSync(scene, fs.readFileSync(scene, 'utf8').replace(/\n*$/, '\n\n::: picture half right\n![The bell](Bell.png)\nThe bell, cracked.\n:::\n'));
    fs.mkdirSync(path.join(dir, BOOK, 'Pictures'), { recursive: true });
    fs.writeFileSync(path.join(dir, BOOK, 'Pictures', 'Bell.png'), fs.readFileSync(path.join(DEMO, 'System/Look/Fonts/GullFollow.ttf')).subarray(0, 10));
    fs.writeFileSync(path.join(dir, BOOK, 'Pictures', 'Tower.png'), 'x');
    fs.writeFileSync(path.join(dir, BOOK, 'Book Layout.md'), '---\ntype: book-layout\ntitle: "Book layout"\n---\n## Chapter CH-001\npicture: Tower.png\n');
    const src = new FsSource(dir);
    const schema = parseSchema(fs.readFileSync(path.join(dir, 'System/schema.json'), 'utf8'));
    const index = await buildIndex({ schema, files: (await src.tree()).files, read: (p) => src.read(p), phase: 6 });
    const book = index.books.find((b) => b.folder === BOOK)!;
    const hits = findIn(bookParts(schema, index, book), index, 'tobin', { matchCase: false, wholeWords: true });
    assert.ok(hits.length >= 2 && hits.every((h) => /tobin/i.test(h.match) && h.partId.startsWith('ch:')));
    const kin = await kindleFile(src, schema, index, book, new Date(2026, 11, 19));
    const opf = text(kin.files, 'OEBPS/content.opf');
    assert.match(opf, /xml:lang="en-GB"/);
    assert.match(opf, /<dc:language>en-GB<\/dc:language>/);
    assert.match(opf, /urn:isbn:9780306406157/);
    assert.match(opf, /<dc:contributor id="contrib1">Jane Doe<\/dc:contributor>/);
    const ch1 = text(kin.files, 'OEBPS/ch001.xhtml');
    assert.match(ch1, /lang="en-GB"/);
    assert.match(ch1, /<div class="hpic cpic"><img src="pictures\/Tower.png"/);
    assert.match(ch1, /<div class="pic s-half w-right"><img src="pictures\/Bell.png" alt="The bell"\/><p class="caption">The bell, cracked.<\/p><\/div>/);
    assert.ok(kin.files.some((f) => f.name === 'OEBPS/pictures/Tower.png'), 'the chapter\'s picture is in the file');
    if (!hasVault) return;
    execFileSync('node', [path.join(VAULT, 'System', 'Tools', 'sf.js'), 'compile', BOOK, '--epub', '--any-status'], { cwd: dir });
    const file = path.join(dir, BOOK, 'Exports/Ash Bell.epub');
    const sfFile = (n: string) => execFileSync('unzip', ['-p', file, n], { encoding: 'utf8' });
    assert.equal(sfFile('OEBPS/ch001.xhtml'), ch1, 'sf and the app make the same chapter');
    assert.equal(sfFile('OEBPS/content.opf').replace(/<meta property="dcterms:modified">[^<]*<\/meta>/, ''), opf.replace(/<meta property="dcterms:modified">[^<]*<\/meta>/, ''));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
