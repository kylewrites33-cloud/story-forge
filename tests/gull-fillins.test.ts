// Pages every book makes for itself (Kyle, 2026-12-19: "make it so gull automatically creates these for each book";
// "bonus chapters will not need them"; "doesnt kyle writes get a url link to kyleheath.com"): the copyright page and the
// back pages are written once, with words in braces each book fills in; the publisher links to its website.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Kindle } from '../src/lib/kindle.js';

const every = `## Front: Copyright
{full title}

{series and number}

Copyright © {year} by {author}

Published by {publisher}

First Edition: {month and year}

## Back: Read the Next Book
[Click here](book:next) to {pre-order or buy} {next book}.

## Back: About the Author
Kyle Heath is an author.`;

const qd1 = { title: 'Quest Declined', number: 1, url: 'https://www.amazon.com/dp/A1', data: { title: 'Quest Declined', long_title: 'Quest Declined: A Level 99 Healer Retires to Farm', author: 'Kyle Heath', publisher: 'Kyle Writes', publisher_url: 'http://www.kyleheath.com', publishing_end: '2026-11-01' } };
const bonus = { title: "Doctor's Orders", number: 1, url: 'https://www.amazon.com/dp/B1', data: { title: "Doctor's Orders", bonus: true, author: 'Kyle Heath' } };
const qd2 = { title: 'Quest Declined 2', number: 2, url: 'https://www.amazon.com/dp/A2', data: { title: 'Quest Declined 2', author: 'Kyle Heath', publisher: 'Kyle Writes' } };
const qd3 = { title: 'Quest Declined 3', number: 3, url: '', data: { title: 'Quest Declined 3' } };
const books = [qd1, bonus, qd2, qd3];

test('the copyright page fills in from the book, with the publisher linked', () => {
  const pages = Kindle.bookMatter('', '', 'Quest Declined', books, qd1, every);
  const c = pages.find((p) => p.title === 'Copyright')!;
  assert.match(c.body, /^Quest Declined: A Level 99 Healer Retires to Farm\n\nQuest Declined, Book One\n\nCopyright © 2026 by Kyle Heath/);
  assert.match(c.body, /Published by \[Kyle Writes\]\(http:\/\/www\.kyleheath\.com\)/);
  assert.match(c.body, /First Edition: November 2026$/);
});

test('Read the Next Book goes to the next numbered book with a link, skipping bonus chapters, and says pre-order until it is out', () => {
  const pages = Kindle.bookMatter('', '', 'Quest Declined', books, qd1, every);
  assert.equal(pages.find((p) => p.title === 'Read the Next Book')!.body, '[Click here](book:Quest Declined 2) to pre-order Quest Declined, Book Two.');
  const out = Kindle.bookMatter('', '', 'Quest Declined', [qd1, { ...qd2, data: { ...qd2.data, publishing_end: '2027-01-01' } }], qd1, every);
  assert.match(out.find((p) => p.title === 'Read the Next Book')!.body, /to buy Quest Declined, Book Two/);
});

test('the next-book link says Pre-order until the next book is out (its stage done, or its publishing ended), then Read (Kyle, 2026-12-20)', () => {
  const page = '## Back: Read the Next Book\n[{Read or pre-order} {next title} on Amazon](book:next).';
  const body = (next: { title: string; number: number; url: string; data: Record<string, unknown> }) => Kindle.bookMatter('', '', 'Quest Declined', [qd1, next], qd1, page).find((p) => p.title === 'Read the Next Book')!.body;
  assert.equal(body({ ...qd2, data: { ...qd2.data, stage: 'publish' } }), '[Pre-order Quest Declined 2 on Amazon](book:Quest Declined 2).');
  assert.equal(body({ ...qd2, data: { ...qd2.data, stage: 'done' } }), '[Read Quest Declined 2 on Amazon](book:Quest Declined 2).');
  assert.equal(body({ ...qd2, data: { ...qd2.data, publishing_end: '2027-01-01' } }), '[Read Quest Declined 2 on Amazon](book:Quest Declined 2).');
  assert.match(Kindle.bookMatter('', '', 'Quest Declined', [qd1, { ...qd2, data: { ...qd2.data, stage: 'done' } }], qd1, every).find((p) => p.title === 'Read the Next Book')!.body, /to buy/);
});

test('a book with no next book on sale has no Read the Next Book page, and a line with nothing to fill is left out', () => {
  const pages = Kindle.bookMatter('', '', 'Quest Declined', books, qd2, every, new Date('2027-03-02T12:00:00Z'));
  assert.ok(!pages.some((p) => p.title === 'Read the Next Book'));
  const c = pages.find((p) => p.title === 'Copyright')!.body;
  assert.match(c, /^Quest Declined 2\n\nQuest Declined, Book Two/);
  assert.match(c, /Published by Kyle Writes\n/); // no website: no link
  assert.match(c, /March 2027/); // not out yet: this month
});

test('a bonus chapter gets only its own pages; a box set still gets them', () => {
  assert.deepEqual(Kindle.bookMatter('## Back: Thanks\nThank you.', '## Back: Also by Kyle Heath\nx', 'Quest Declined', books, bonus, every).map((p) => p.title), ['Thanks']);
  const box = { title: 'Box', number: 4, url: '', data: { title: 'Box', bonus: true, box_set: 'Quest Declined | Quest Declined 2', author: 'Kyle Heath' } };
  const pages = Kindle.bookMatter('', '', 'Quest Declined', books, box, every);
  assert.ok(pages.some((p) => p.title === 'Copyright'));
  assert.doesNotMatch(pages.find((p) => p.title === 'Copyright')!.body, /Book Four/);
});

test('the title page links the publisher to its website', () => {
  const html = Kindle.titlePage({ title: 'Quest Declined', author: 'Kyle Heath', publisher: 'Kyle Writes', publisherUrl: 'http://www.kyleheath.com' });
  assert.match(html, /<p class="publisher"><a href="http:\/\/www\.kyleheath\.com">Kyle Writes<\/a><\/p>/);
  assert.match(Kindle.titlePage({ title: 'T', publisher: 'Kyle Writes' }), /<p class="publisher">Kyle Writes<\/p>/);
});
