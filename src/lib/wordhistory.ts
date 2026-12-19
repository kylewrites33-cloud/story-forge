// A book's words over time (2026-12-19, Kyle: "Build everything missing", after Vellum 4.2's Word Count Graph History
// mode and daily progress report): the words Kyle typed in the book each day and his minutes of typing, from the Writing
// Log's per-book lists (typed_books, typing_books), with this device's words not yet sent added to today.
import { bookDay, logPath, wordsAnHour, ymd, type TypedWaiting, type TypingWaiting } from './pomodoro.ts';
import type { PdfLine } from './pdf.ts';
import type { VaultIndex } from './types.ts';

export interface HistoryDay {
  /** YYYY-MM-DD. */
  date: string;
  words: number;
  minutes: number;
  /** Words typed in the book up to and including this day. */
  total: number;
}

const DAY_FILE = /^Writing Log\/(\d{4}-\d{2}-\d{2})\.md$/;

function dateOf(s: string): Date { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }

/** Every day from the first day Kyle typed in the book to today, days without typing included as nothing. */
export function bookHistory(index: VaultIndex, book: string, today: Date, typed?: TypedWaiting, typing?: TypingWaiting): HistoryDay[] {
  const days = Object.keys(index.notes).map((p) => DAY_FILE.exec(p)).filter(Boolean).map((m) => m![1]).sort();
  const end = ymd(today);
  const has = (date: string) => { const d = bookDay(index, book, dateOf(date), date === end ? typed : undefined, date === end ? typing : undefined); return d.typed > 0 || d.typing > 0; };
  const first = days.find((d) => d <= end && has(d)) || (has(end) ? end : null);
  if (!first) return [];
  const out: HistoryDay[] = [];
  let total = 0;
  for (let d = dateOf(first); ymd(d) <= end; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    const date = ymd(d);
    const day = index.notes[logPath(date)] || date === end ? bookDay(index, book, d, date === end ? typed : undefined, date === end ? typing : undefined) : { typed: 0, typing: 0 };
    total += day.typed;
    out.push({ date, words: day.typed, minutes: Math.round(day.typing), total });
  }
  return out;
}

/** The last n days of the history (all of it when shorter). */
export function lastDays(h: HistoryDay[], n: number): HistoryDay[] { return h.slice(Math.max(0, h.length - n)); }

export interface HistorySums { words: number; minutes: number; daysWritten: number; perDay: number; best: HistoryDay | null; perHour: number | null }

export function historySums(h: HistoryDay[]): HistorySums {
  const written = h.filter((d) => d.words > 0);
  const words = h.reduce((n, d) => n + d.words, 0), minutes = h.reduce((n, d) => n + d.minutes, 0);
  const best = written.reduce<HistoryDay | null>((b, d) => (!b || d.words > b.words ? d : b), null);
  return { words, minutes, daysWritten: written.length, perDay: written.length ? Math.round(words / written.length) : 0, best, perHour: wordsAnHour(words, minutes) };
}

const num = (n: number) => n.toLocaleString('en-US');
const hours = (m: number) => (m < 60 ? m + ' minutes' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min');
const long = (date: string) => dateOf(date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

/** The day-by-day report's lines (Vellum's daily progress report): totals, then one row a day, newest first. */
export function historyReport(title: string, h: HistoryDay[], made: Date): PdfLine[] {
  const s = historySums(h);
  const lines: PdfLine[] = [
    { text: title + ': words day by day', heading: true },
    { text: 'Made ' + made.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) + ' in Sparrow, from the Writing Log. Only the words you typed yourself count.' },
    { text: '' },
    { text: num(s.words) + ' words typed on ' + s.daysWritten + (s.daysWritten === 1 ? ' day' : ' days') + (h.length ? ', ' + long(h[0].date) + ' to ' + long(h[h.length - 1].date) : '') + '.', bold: true },
    { text: s.daysWritten ? num(s.perDay) + ' words on an average writing day' + (s.best ? '; the best day was ' + long(s.best.date) + ', with ' + num(s.best.words) + '.' : '.') : 'No words typed yet.' },
    { text: s.minutes ? hours(s.minutes) + ' of typing' + (s.perHour ? ', ' + num(s.perHour) + ' words an hour.' : '.') : '' },
    { text: '' },
    { text: '', columns: ['Day', 'Words', 'Minutes', 'Words an hour', 'Total so far'], bold: true }
  ];
  h.slice().reverse().filter((d) => d.words || d.minutes).forEach((d) => {
    const ph = wordsAnHour(d.words, d.minutes);
    lines.push({ text: '', columns: [long(d.date), num(d.words), String(d.minutes), ph == null ? '-' : num(ph), num(d.total)] });
  });
  return lines.filter((l, i) => l.text || l.columns || (lines[i - 1] && (lines[i - 1].text || lines[i - 1].columns)));
}
