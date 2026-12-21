// Vellum's newer features in Gull and Sparrow (2026-12-19; Kyle: "Build everything missing"): subheads and the
// contents, translated Chapter and Contents, series store links, the default author, words over time and its PDF.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Kindle } from '../src/lib/kindle.js';
import { storeLinkInsertion, insertion } from '../src/gull/insert.ts';
import { bookText, defaultAuthor } from '../src/lib/books.ts';
import { linesPdf } from '../src/lib/pdf.ts';
import { bookHistory, historyReport, historySums } from '../src/lib/wordhistory.ts';
import type { VaultIndex } from '../src/lib/types.ts';

test('subheads get anchors, and only the levels Look asks for go in the contents', () => {
  const r = Kindle.subheads('<p>a</p><h2 class="sub l1">One</h2><h3 class="sub l2">Two</h3><h4 class="sub l3">Three</h4>', { subhead_contents: '2' } as never);
  assert.match(r.html, /<h2 class="sub l1" id="sub1">One<\/h2>/);
  assert.deepEqual(r.entries.map((e) => [e.anchor, e.level, e.label]), [['sub1', 1, 'One'], ['sub2', 2, 'Two']]);
  assert.equal(Kindle.subheads('<h2 class="sub l1">One</h2>', { subhead_contents: 'none' } as never).entries.length, 0);
});

test('a subhead block becomes a heading one size per level', () => {
  assert.equal(Kindle.subheadLevel('2'), 2);
  assert.equal(Kindle.subheadLevel(''), 1);
});

test('Chapter, Contents and the special chapters are in the book\'s language', () => {
  assert.equal(Kindle.langWords('nl').contents, 'Inhoud');
  assert.equal(Kindle.langWords('en-GB').en, true);
  assert.equal(Kindle.chapterLabel(3, undefined, 'nl'), 'Hoofdstuk 3');
  assert.equal(Kindle.tocLabel('Epilogue', 'de'), Kindle.langWords('de').epilogue);
  assert.equal(Kindle.tocLabel('Epilogue', 'en'), 'Epilogue');
});

test('a series store link goes to the series page of that store, else its words stay', () => {
  const shelf = Kindle.shelfOf([], 'google', [{ name: 'Ember Road', data: { google_url: 'https://play.google.com/store/books/series?id=x' } }]);
  const on = Kindle.storeLinks('<p><a href="series:Ember Road">See</a></p>', 'google', shelf);
  assert.match(on.html, /href="https:\/\/play\.google\.com\/store\/books\/series\?id=x"/);
  const off = Kindle.storeLinks('<p><a href="series:Ember Road">See</a></p>', 'kobo', Kindle.shelfOf([], 'kobo', [{ name: 'Ember Road', data: {} }]));
  assert.equal(off.html, '<p>See</p>');
  assert.deepEqual(off.unlinked, ['Ember Road (the series)']);
});

test('Gull puts in series links and subheads', () => {
  const s = storeLinkInsertion('Hi there', 8, 8, 'Ember Road', true);
  assert.equal(s.text, '[See the whole Ember Road series](series:Ember Road)');
  const ins = insertion('subhead2', 'One.\n\nTwo.', 2, 2);
  assert.match(ins.text, /::: subhead 2\nThe subhead\n:::/);
});

test('a new book starts with the default author', () => {
  const books = [
    { seriesName: 'A', number: 1, author: 'Old Name' }, { seriesName: 'A', number: 2, author: 'Kyle Heath' },
    { seriesName: 'B', number: 1, author: 'Kyle Heath' }
  ];
  assert.equal(defaultAuthor('Pen Name', books, 'A'), 'Pen Name');
  assert.equal(defaultAuthor('', books, 'A'), 'Kyle Heath');
  assert.equal(defaultAuthor(undefined, books, 'New'), 'Kyle Heath');
  assert.equal(defaultAuthor('', [], 'New'), '');
  assert.match(bookText('T', 'S', 1, new Date(), 'Kyle Heath'), /\nauthor: Kyle Heath\n/);
  assert.doesNotMatch(bookText('T', 'S', 1, new Date()), /author/);
});

const day = (date: string, typed: number, minutes: number) => ({
  ['Writing Log/' + date + '.md']: { path: 'Writing Log/' + date + '.md', data: { type: 'writing-day', typed_books: ['1 Ash Bell: ' + typed, '2 Other: 50'], typing_books: ['1 Ash Bell: ' + minutes] }, body: '' }
});

test('words over time: a day for every day since the first, with a running total', () => {
  const index = { notes: { ...day('2026-12-15', 300, 20), ...day('2026-12-17', 500, 30) }, books: [], series: [] } as unknown as VaultIndex;
  const h = bookHistory(index, '1 Ash Bell', new Date(2026, 11, 18));
  assert.deepEqual(h.map((d) => [d.date, d.words, d.total]), [['2026-12-15', 300, 300], ['2026-12-16', 0, 300], ['2026-12-17', 500, 800], ['2026-12-18', 0, 800]]);
  const s = historySums(h);
  assert.equal(s.daysWritten, 2);
  assert.equal(s.perDay, 400);
  assert.equal(s.best!.date, '2026-12-17');
  assert.equal(s.perHour, 960);
  assert.deepEqual(bookHistory(index, '9 None', new Date(2026, 11, 18)), []);
});

test('the day by day report is a PDF with a row for each day written', () => {
  const index = { notes: { ...day('2026-12-15', 300, 20), ...day('2026-12-17', 500, 30) }, books: [], series: [] } as unknown as VaultIndex;
  const lines = historyReport('Ash Bell', bookHistory(index, '1 Ash Bell', new Date(2026, 11, 18)), new Date(2026, 11, 18));
  assert.equal(lines.filter((l) => l.columns).length, 3);
  const pdf = new TextDecoder('latin1').decode(linesPdf(lines));
  assert.match(pdf, /^%PDF-1\.4/);
  assert.match(pdf, /\(Ash Bell: words day by day\) Tj/);
  assert.match(pdf, /\(800\) Tj/);
  assert.match(pdf, /startxref\n\d+\n%%EOF\n$/);
  const xref = Number(/startxref\n(\d+)/.exec(pdf)![1]);
  assert.equal(pdf.slice(xref, xref + 4), 'xref');
});

test('Kyle\'s back pages (2026-12-19): {next title}, a bold link, and the last screen lines up', async () => {
  const v = Kindle.fillValues('Quest Declined', [{ title: 'Quest Declined 2', number: 2, url: 'https://a.co/2', data: {} }], { title: 'Quest Declined', number: 1, data: {} });
  assert.equal(v['next title'], 'Quest Declined 2');
  const { inlineHtml } = await import('../src/lib/epub.ts');
  assert.equal(inlineHtml('Visit **[kyleheath.com](http://kyleheath.com)** now'), 'Visit <strong><a href="http://kyleheath.com">kyleheath.com</a></strong> now');
  const { PAGED, PAGED_END } = await import('../src/lib/lookinside.ts');
  assert.match(PAGED, /\.gull-end\{[^}]*break-before:column;height:1px/);
  assert.equal(PAGED_END, '<div class="gull-end"></div>');
});

test('a chapter that opens in italics still gets its drop cap, inside the italics, as Vellum (2026-12-19)', () => {
  const html = Kindle.dress('<h1 class="chapter"><span class="num">Chapter 2</span> <span class="ctitle">Slimes</span></h1><p class="first"><em>Ding!</em></p><p>An alert.</p>', { ...Kindle.LOOK_DEFAULT, first_paragraph: 'dropcap' } as never);
  assert.match(html, /<p class="first"><em><span class="dropcap dc-d">D<\/span>ing!<\/em><\/p>/);
  // Since 2026-12-21 the room above the number is padding on a block inside the heading, as Vellum nests them.
  assert.match(Kindle.lookCss({ ...Kindle.LOOK_DEFAULT, heading_style: 'vellum' } as never), /h1\.chapter\{font-size:1em;min-height:12\.5em;padding:0;margin:0 0 2em;/);
  assert.match(Kindle.lookCss({ ...Kindle.LOOK_DEFAULT, heading_style: 'vellum' } as never), /h1\.chapter span\.hc\{display:block;padding-top:4\.5em;\}/);
});

test('Kindle videos fixes (2026-12-21): Vellum\'s swirl in Vellum\'s boxes, the heading inside a block, a short title-page subtitle', () => {
  const look = { ...Kindle.LOOK_DEFAULT, heading_style: 'vellum', scene_break: 'ornament', ornament: 'swirl', ornamentImage: 'yes', contents: 'numbered', back_pages: 'together' };
  const html = Kindle.dress('<h1 class="chapter"><span class="num">Chapter 2</span> <span class="ctitle">Goals</span></h1><p class="first">One.</p>\n<p class="break">* * *</p>\n<p class="first">Two.</p>', look as never);
  assert.match(html, /<div class="ornamental-break"><div class="ornamental-break-block"><div class="ornamental-break-size-container"><img class="ornamental-break-image" src="look-ornament\.png" alt="" role="presentation"\/><\/div><\/div><\/div>/);
  assert.match(html, /<h1 class="chapter"><span class="hc"><span class="nb"><span class="num">[^<]*2<\/span> <\/span><span class="ctitle">Goals<\/span><\/span><\/h1>/);
  const css = Kindle.lookCss(look as never);
  assert.match(css, /div\.ornamental-break-size-container\{width:18\.8%;\}/);
  assert.match(css, /section\.contents li\{[^}]*font-size:90%;/);
  assert.match(css, /div\.together section\.matter h2\{[^}]*font-size:90%;line-height:1\.4;/);
  assert.equal(Kindle.lookAssets(look as never, '').find((a: { key: string }) => a.key === 'ornament_image')?.path, 'System/Look/Ornaments/swirl.png');
  const page = Kindle.titlePage({ title: 'Quest Declined 2', subtitle: 'A Level 99 Healer Retires to Farm (An OP MC Cozy Slice of Life LitRPG)', author: 'Kyle Heath', look } as never);
  assert.match(page, /<p class="subtitle">A LEVEL 99 HEALER RETIRES TO FARM<\/p>/);
  assert.equal(Kindle.STYLES.find((s) => s.key === 'vellum')?.values.ornament, 'swirl');
});
