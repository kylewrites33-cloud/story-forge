// Words over time on a book's Overview (2026-12-19, Kyle: "Build everything missing", after Vellum 4.2's Word Count
// Graph History mode and its daily progress report): a bar a day of the words Kyle typed in the book, or the running
// total, and the day-by-day report as a PDF.
import { useState } from 'preact/hooks';
import { bookOfPath, loadTyped, loadTyping } from '../lib/pomodoro.ts';
import { linesPdf } from '../lib/pdf.ts';
import { bookHistory, historyReport, historySums, lastDays, type HistoryDay } from '../lib/wordhistory.ts';
import type { BookEntry, VaultIndex } from '../lib/types.ts';
import { downloadFile } from './Home.tsx';
import { Icon } from './Icon.tsx';

const num = (n: number) => n.toLocaleString('en-US');
const short = (date: string) => { const [y, m, d] = date.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };

/** A round top for the axis: 1, 2 or 5 times a power of ten. */
function niceTop(max: number): number {
  if (max <= 0) return 10;
  const p = Math.pow(10, Math.floor(Math.log10(max)));
  return [1, 2, 5, 10].map((k) => k * p).find((v) => v >= max) || 10 * p;
}

function Chart({ days, total }: { days: HistoryDay[]; total: boolean }) {
  const W = 600, H = 200, L = 44, B = 22, T = 8;
  const vals = days.map((d) => (total ? d.total : d.words));
  const top = niceTop(Math.max(...vals, 0));
  const y = (v: number) => T + (H - T - B) * (1 - v / top);
  const step = (W - L) / Math.max(days.length, 1);
  const bw = Math.max(1, Math.min(24, step - 2));
  const ticks = [0, top / 2, top];
  const labelEvery = Math.ceil(days.length / 6);
  const line = days.map((d, i) => (i ? 'L' : 'M') + (L + step * i + step / 2).toFixed(1) + ' ' + y(d.total).toFixed(1)).join(' ');
  return (
    <svg class="wot-chart" viewBox={'0 0 ' + W + ' ' + H} role="img" aria-label={(total ? 'Words typed so far' : 'Words typed each day') + ', ' + short(days[0].date) + ' to ' + short(days[days.length - 1].date)}>
      {ticks.map((t) => (
        <g key={t}>
          <line class="wot-grid" x1={L} x2={W} y1={y(t)} y2={y(t)} />
          <text class="wot-axis" x={L - 6} y={y(t) + 4} text-anchor="end">{t >= 1000 ? (t / 1000) + 'k' : t}</text>
        </g>
      ))}
      {total
        ? <path class="wot-line" d={line} />
        : days.map((d, i) => d.words > 0 && (
          <rect key={d.date} class="wot-bar" x={L + step * i + (step - bw) / 2} y={y(d.words)} width={bw} height={Math.max(1, y(0) - y(d.words))} rx={Math.min(4, bw / 2)} />
        ))}
      {days.map((d, i) => (
        <g key={'h' + d.date}>
          <rect class="wot-hit" x={L + step * i} y={T} width={step} height={H - T - B}><title>{short(d.date) + ': ' + num(d.words) + ' words' + (d.minutes ? ' in ' + d.minutes + ' min' : '') + ', ' + num(d.total) + ' so far'}</title></rect>
          {i % labelEvery === 0 && <text class="wot-axis" x={L + step * i + step / 2} y={H - 6} text-anchor="middle">{short(d.date)}</text>}
        </g>
      ))}
    </svg>
  );
}

export function WordsOverTime({ index, book }: { index: VaultIndex; book: BookEntry }) {
  const [total, setTotal] = useState(false);
  const [all, setAll] = useState(false);
  const history = bookHistory(index, bookOfPath(book.path), new Date(), loadTyped(), loadTyping());
  if (!history.length) return null;
  const days = all ? history : lastDays(history, 30);
  const s = historySums(days);
  const report = () => {
    const bytes = linesPdf(historyReport(book.title, history, new Date())) as Uint8Array<ArrayBuffer>;
    downloadFile(bytes, book.title.replace(/[\\/:*?"<>|]/g, '') + ' words day by day.pdf', 'application/pdf');
  };
  return (
    <section class="ov-panel wot" aria-labelledby="ov-wot">
      <h2 id="ov-wot"><Icon name="pen" size={20} /> Words over time</h2>
      <div class="wot-controls">
        <div class="wot-seg" role="group" aria-label="What the bars show">
          <button type="button" class={total ? '' : 'on'} aria-pressed={!total} onClick={() => setTotal(false)}>Each day</button>
          <button type="button" class={total ? 'on' : ''} aria-pressed={total} onClick={() => setTotal(true)}>Running total</button>
        </div>
        {history.length > 30 && (
          <div class="wot-seg" role="group" aria-label="How many days">
            <button type="button" class={all ? '' : 'on'} aria-pressed={!all} onClick={() => setAll(false)}>30 days</button>
            <button type="button" class={all ? 'on' : ''} aria-pressed={all} onClick={() => setAll(true)}>All</button>
          </div>
        )}
      </div>
      <Chart days={days} total={total} />
      <p class="meta">{num(s.words)} words typed on {s.daysWritten} {s.daysWritten === 1 ? 'day' : 'days'} shown{s.best ? ', best ' + short(s.best.date) + ' (' + num(s.best.words) + ')' : ''}. Only the words you typed yourself count.</p>
      <p class="buttons"><button type="button" onClick={report}>Day by day report (PDF)</button></p>
    </section>
  );
}
