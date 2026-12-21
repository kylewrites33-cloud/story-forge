// Gull's look against Vellum (2026-12-19; Kyle: "proceed", for the vault's Docs/Sparrow/26 Gull Look Against Vellum.md):
// the Vellum look (a number over a short dark-red line, the title in bold capitals, a drop cap, Palatino, dark-red links,
// a numbered contents, the back pages together on one page with no heading over it and out of the contents).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Kindle } from '../src/lib/kindle.js';
import { epubFiles, kindleFile, matterPages } from '../src/lib/epub.ts';
import { buildIndex } from '../src/lib/vault-index.ts';
import { parseSchema } from '../src/lib/schema.ts';
import { bookParts, pageIdOf, spotOf } from '../src/gull/data.ts';
import { PAGED, DEVICE } from '../src/lib/lookinside.ts';
import { DEMO, FsSource, hasVault, VAULT } from './helpers.ts';

const BOOK = 'Series/Ember Road/Books/1 Ash Bell';
const td = new TextDecoder();
const text = (files: { name: string; data: string | Uint8Array }[], name: string) => {
  const f = files.find((x) => x.name === name);
  return f ? (typeof f.data === 'string' ? f.data : td.decode(f.data)) : '';
};
const vellum = () => Kindle.STYLES.find((s) => s.key === 'vellum')!.values;

test('the Vellum look is first among the named looks and sets what Kyle\'s Vellum books have', () => {
  assert.equal(Kindle.STYLES[0].key, 'vellum');
  const v = vellum();
  assert.equal(v.chapter_number, 'bare');
  assert.equal(v.heading_style, 'vellum');
  assert.equal(v.first_paragraph, 'dropcap');
  assert.equal(v.back_pages, 'together');
  const css = Kindle.lookCss(v);
  assert.match(css, /h1\.chapter \.num\{display:inline-block;min-width:4em;padding-bottom:0\.4em;border-bottom:1px solid rgb\(111,46,46\)/);
  assert.match(css, /h1\.chapter \.ctitle\{[^}]*text-transform:uppercase;/);
  assert.match(css, /body\{font-family:Palatino/);
  assert.match(css, /a\{color:rgb\(93,31,52\);\}/);
  // The plain look is unchanged.
  for (const k of ['body_font', 'links', 'contents', 'back_pages']) assert.equal(Kindle.lookOf({})[k], Kindle.LOOK_DEFAULT[k]);
  assert.doesNotMatch(Kindle.lookCss(Kindle.LOOK_DEFAULT), /Palatino|together|nav#toc/);
});

test('a numbered contents lists "5. The Farmstead"; other entries stay as they are', () => {
  const entries = [{ href: 'ch001.xhtml', label: 'Chapter 1: Retired', level: 0 }, { href: 'ch002.xhtml', label: 'Prologue: Before', level: 0 }, { href: 'ch003.xhtml', label: 'Chapter 2', level: 0 }];
  // The Go To list: the whole label is the link, as Vellum's toc.xhtml.
  const html = Kindle.navList(entries, (s) => s, vellum());
  assert.match(html, /<li><a href="ch001\.xhtml">1\. Retired<\/a><\/li>/);
  assert.match(html, /<li><a href="ch002\.xhtml">Prologue: Before<\/a><\/li>/);
  assert.match(html, /<a href="ch003\.xhtml">2\. Chapter 2<\/a>/);
  // The contents page: the number outside the link, as Vellum's contents.xhtml (Gull audit, 2026-12-19).
  const page = Kindle.navList(entries, (s) => s, vellum(), 'en', true);
  assert.match(page, /<li><span class="tn">1\. <\/span><a href="ch001\.xhtml">Retired<\/a><\/li>/);
  assert.match(page, /<li><a href="ch002\.xhtml">Prologue: Before<\/a><\/li>/);
  assert.match(Kindle.navList(entries, (s) => s), /<a href="ch001\.xhtml">Chapter 1: Retired<\/a>/, 'without the look, as before');
});

test('the back pages together: one page, a small heading each, none over the page, out of the contents; a picture page alone', () => {
  const back = '## Back: Read the Next Book\nClick here.\n\n## Back: About the Author\nKyle writes.\n\n## Back: Map\n![The map](Map.png)\n\n## Back: Thanks\nThank you.';
  const m = { chapters: [{ num: 1, heading: 'Chapter 1: Retired', parts: ['The sun shed its last rays.'] }], words: 6, scenes: 1 };
  // The next book with the back pages here; under the story is the next test.
  const look = { ...vellum(), next_book: 'back' };
  assert.deepEqual(Kindle.backGroups(matterPages(back), look), [[0, 1], [2], [3]]);
  assert.deepEqual(Kindle.backGroups(matterPages(back), null), [[0], [1], [2], [3]]);
  const made = epubFiles({ title: 'B', author: 'A', manuscript: m, matter: matterPages(back), look });
  const b1 = text(made.files, 'OEBPS/back1.xhtml');
  assert.match(b1, /<div class="together"><section class="matter top"><h2>Read the Next Book<\/h2>[\s\S]*<section class="matter"><h2>About the Author<\/h2>/);
  assert.ok(!made.files.some((f) => f.name === 'OEBPS/back4.xhtml'), 'three pages, not four');
  const nav = text(made.files, 'OEBPS/nav.xhtml');
  assert.doesNotMatch(nav, /Read the Next Book|About the Author|Thanks/);
  assert.match(nav, /<a href="ch001\.xhtml">1\. Retired<\/a>/);
  assert.match(text(made.files, 'OEBPS/contents.xhtml'), /<span class="tn">1\. <\/span><a href="ch001\.xhtml">Retired<\/a>/);
  assert.match(text(made.files, 'OEBPS/toc.ncx'), /<text>1\. Retired<\/text>/, 'the NCX says the same as the Go To list');
  assert.match(text(made.files, 'OEBPS/ch001.xhtml'), /<span class="nb"><span class="num">1<\/span> <\/span><span class="ctitle">Retired<\/span>/);
  assert.match(text(made.files, 'OEBPS/ch001.xhtml'), /<span class="dropcap dc-t">T<\/span>he sun/);
  // Without the look the pages stay apart and in the contents, as before.
  const apart = epubFiles({ title: 'B', author: 'A', manuscript: m, matter: matterPages(back) });
  assert.ok(apart.files.some((f) => f.name === 'OEBPS/back4.xhtml'));
  assert.match(text(apart.files, 'OEBPS/contents.xhtml'), /About the Author/);
});

test('The End and the next book right under the story, on the last chapter\'s page (Kyle, 2026-12-20: "like a1")', () => {
  const v = vellum();
  assert.equal(v.the_end, 'italic');
  assert.equal(v.next_book, 'all');
  assert.equal(Kindle.LOOK_DEFAULT.the_end, 'none');
  assert.equal(Kindle.LOOK_DEFAULT.next_book, 'back');
  const back = '## Back: Read the Next Book\n[Read Book 2 on Amazon](https://www.amazon.com/dp/B0TEST).\n\n## Back: About the Author\nKyle writes.';
  const m = { chapters: [{ num: 1, heading: 'Chapter 1: Retired', parts: ['The sun rose.'] }, { num: 2, heading: 'Chapter 2: Home', parts: ['He went home.'] }], words: 6, scenes: 2 };
  const made = epubFiles({ title: 'B', author: 'A', manuscript: m, matter: matterPages(back), look: { ...v, next_book: 'end' } });
  const ch2 = text(made.files, 'OEBPS/ch002.xhtml');
  assert.match(ch2, /e went home\.<\/p><\/section><p class="theend">The End<\/p><div class="endnext"><section class="matter"><h2>Read the Next Book<\/h2><p class="noindent"><a href="https:\/\/www\.amazon\.com\/dp\/B0TEST">Read Book 2 on Amazon<\/a>\.<\/p><\/section><\/div>/);
  assert.doesNotMatch(text(made.files, 'OEBPS/ch001.xhtml'), /theend/);
  const b1 = text(made.files, 'OEBPS/back1.xhtml');
  assert.doesNotMatch(b1, /Read the Next Book/, 'not twice');
  assert.match(b1, /About the Author/);
  assert.match(text(made.files, 'OEBPS/style.css'), /p\.theend\{[^}]*font-style:italic;font-size:1\.5em/);
  // Every back page under the story (Kyle, 2026-12-20: "also, cant the other headers and links follow on the same
  // chapter"), Read the Next Book first; a picture page stays a page of its own.
  const withMap = '## Back: Thanks\nThank you.\n\n' + back + '\n\n## Back: Map\n![The map](Map.png)';
  assert.deepEqual(Kindle.endPages(matterPages(withMap), v), [1, 0, 2]);
  const all = epubFiles({ title: 'B', author: 'A', manuscript: m, matter: matterPages(withMap), look: v });
  assert.match(text(all.files, 'OEBPS/ch002.xhtml'), /<p class="theend">The End<\/p><div class="endnext"><section class="matter"><h2>Read the Next Book<\/h2>[\s\S]*<h2>Thanks<\/h2>[\s\S]*<h2>About the Author<\/h2>[\s\S]*<\/div><\/body>/);
  assert.match(text(all.files, 'OEBPS/back1.xhtml'), /The map/);
  assert.ok(!all.files.some((f) => f.name === 'OEBPS/back2.xhtml'), 'only the picture page is left at the back');
  // The End alone when there is no next book; nothing at all without the look.
  const alone = epubFiles({ title: 'B', author: 'A', manuscript: m, matter: [], look: v });
  assert.match(text(alone.files, 'OEBPS/ch002.xhtml'), /<p class="theend">The End<\/p><\/body>/);
  const plain = epubFiles({ title: 'B', author: 'A', manuscript: m, matter: matterPages(back) });
  assert.doesNotMatch(text(plain.files, 'OEBPS/ch002.xhtml'), /theend|endnext/);
  assert.match(text(plain.files, 'OEBPS/back1.xhtml'), /Read the Next Book/);
  // In the book's language.
  const nl = epubFiles({ title: 'B', author: 'A', manuscript: m, matter: [], look: v, meta: { language: 'nl' } } as never);
  assert.match(text(nl.files, 'OEBPS/ch002.xhtml'), /<p class="theend">Einde<\/p>/);
});

test('Gull shows each back page on the page it shares, and sf makes the same file', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gull-vellum-'));
  try {
    fs.cpSync(DEMO, dir, { recursive: true });
    const lookNote = '---\ntype: book-look\ntitle: "Book look"\n' + Object.entries({ ...vellum(), style: 'vellum' }).map(([k, v]) => k + ': ' + v).join('\n') + '\n---\n';
    fs.writeFileSync(path.join(dir, 'Series/Ember Road/Book Look.md'), lookNote);
    fs.writeFileSync(path.join(dir, 'Book Matter.md'), '---\ntype: book-matter\ntitle: "Book matter"\n---\n## Back: Read the Next Book\nRead it.\n\n## Back: News\nJoin the list.\n\n## Back: About the Author\nA writer.\n');
    const src = new FsSource(dir);
    const schema = parseSchema(fs.readFileSync(path.join(dir, 'System/schema.json'), 'utf8'));
    const index = await buildIndex({ schema, files: (await src.tree()).files, read: (p) => src.read(p), phase: 6 });
    const book = index.books.find((b) => b.folder === BOOK)!;
    const parts = bookParts(schema, index, book);
    const look = Kindle.lookOf({ ...vellum() });
    const backs = parts.filter((p) => p.kind === 'matter' && p.page.place === 'back' && p.inBook);
    assert.ok(backs.length >= 2);
    // With next_book: end, Read the Next Book shows on the last chapter's page and the rest share back1; with all
    // (the Vellum style, 2026-12-20), every back page is on the last chapter's page.
    const lastCh = 'ch' + String(parts.filter((p) => p.kind === 'chapter' && p.chapter.parts.length).length).padStart(3, '0');
    for (const p of backs) assert.equal(pageIdOf(parts, p.id, { ...look, next_book: 'end' }), p.label === 'Read the Next Book' ? lastCh : 'back1');
    for (const p of backs) assert.equal(pageIdOf(parts, p.id, look), lastCh);
    assert.ok(backs.some((p) => p.label === 'Read the Next Book'));
    const kin = await kindleFile(src, schema, index, book, new Date(2026, 11, 19));
    assert.ok(!kin.files.some((f) => f.name === 'OEBPS/back1.xhtml'), 'no back page left');
    assert.match(text(kin.files, 'OEBPS/' + lastCh + '.xhtml'), /<p class="theend">The End<\/p><div class="endnext">[\s\S]*Read the Next Book[\s\S]*About the Author[\s\S]*News/);
    // The preview turns to each back page's own section on that page (Kyle, 2026-12-21: "when I tap here, it does not
    // take me to the section").
    const under = text(kin.files, 'OEBPS/' + lastCh + '.xhtml').split('<div class="endnext">')[1].split('<section').slice(1);
    for (const p of backs) {
      const m = /^\.endnext > section:nth-of-type\((\d+)\)$/.exec(spotOf(parts, p.id, look));
      assert.ok(m, p.label + ' has a spot');
      assert.match(under[+m![1] - 1], new RegExp('<h2>' + p.label + '</h2>'));
    }
    const shared = { ...look, next_book: 'none', back_pages: 'together' };
    backs.forEach((p, i) => assert.equal(spotOf(parts, p.id, shared), '.together > section:nth-of-type(' + (i + 1) + ')'));
    assert.equal(spotOf(parts, backs[0].id, { ...look, next_book: 'none', back_pages: 'apart' }), '', 'a page of its own needs no spot');
    if (!hasVault) return;
    execFileSync('node', [path.join(VAULT, 'System', 'Tools', 'sf.js'), 'compile', BOOK, '--epub', '--any-status'], { cwd: dir });
    const file = path.join(dir, BOOK, 'Exports/Ash Bell.epub');
    const sfFile = (n: string) => execFileSync('unzip', ['-p', file, n], { encoding: 'utf8' });
    assert.equal(sfFile('OEBPS/' + lastCh + '.xhtml'), text(kin.files, 'OEBPS/' + lastCh + '.xhtml'), 'sf and the app make the same last page');
    assert.equal(sfFile('OEBPS/nav.xhtml'), text(kin.files, 'OEBPS/nav.xhtml'), 'and the same contents');
    assert.equal(sfFile('OEBPS/style.css'), text(kin.files, 'OEBPS/style.css'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the preview\'s Kindle Fire: a 5 by 8 page, its pages a screen wide side by side', () => {
  assert.equal(DEVICE.kindle.w / DEVICE.kindle.h, 0.625);
  assert.equal(DEVICE.kindle.storeName + ': ' + DEVICE.kindle.name, 'Kindle: Fire');
  // Vellum's whole device list, each reading its own store's file (Kyle, 2026-12-19).
  assert.deepEqual(Object.values(DEVICE).map((d) => d.storeName + ': ' + d.name), ['Kindle: Fire', 'Kindle: Amazon previewer', 'Kindle: Paperwhite', 'Apple Books: iPad', 'Apple Books: iPhone', 'Nook: Simple Touch', 'Kobo: Clara', 'Google Play: Android Tablet']);
  assert.deepEqual([...new Set(Object.values(DEVICE).map((d) => d.store))], ['kindle', 'apple', 'nook', 'kobo', 'google']);
  assert.match(PAGED, /column-width:80vw;/);
  assert.match(PAGED, /margin:0 10vw;/);
});
