// A tiny PDF writer (2026-12-19, for the words-over-time report Kyle asked for with "Build everything missing", after
// Vellum 4.2's daily progress report): pages of plain lines in Helvetica, no pictures, no other library. Text is kept to
// the Latin-1 letters the built-in fonts have; anything else becomes a plain stand-in.

/** One line on a page: its words, and whether it is a heading (larger, bold) or a table row (fixed columns). */
export interface PdfLine { text: string; heading?: boolean; bold?: boolean; columns?: string[] }

const PAGE_W = 612, PAGE_H = 792, MARGIN = 54;
/** Where each column of a table row starts, from the left margin. */
const COLS = [0, 120, 220, 330, 420];

function latin(s: string): string {
  return s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...')
    .replace(/[^\x20-\x7e\xa0-\xff]/g, '?');
}
const esc = (s: string) => latin(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

/** The lines laid out on pages: each page is the PDF drawing words for it. */
function pageStreams(lines: PdfLine[]): string[] {
  const pages: string[] = [];
  let cur: string[] = [], y = PAGE_H - MARGIN;
  const put = (font: string, size: number, x: number, text: string) => cur.push('BT /' + font + ' ' + size + ' Tf ' + x + ' ' + y + ' Td (' + esc(text) + ') Tj ET');
  lines.forEach((l) => {
    const h = l.heading ? 26 : 16;
    if (y - h < MARGIN) { pages.push(cur.join('\n')); cur = []; y = PAGE_H - MARGIN; }
    y -= h;
    if (l.columns) l.columns.forEach((c, i) => put(l.bold ? 'F2' : 'F1', 10, MARGIN + (COLS[i] ?? COLS[COLS.length - 1] + 90 * (i - COLS.length + 1)), c));
    else put(l.heading || l.bold ? 'F2' : 'F1', l.heading ? 16 : 11, MARGIN, l.text);
  });
  pages.push(cur.join('\n'));
  return pages;
}

/** A whole PDF file from lines, as bytes. */
export function linesPdf(lines: PdfLine[]): Uint8Array {
  const streams = pageStreams(lines);
  const objs: string[] = [];
  // 1 catalog, 2 pages, 3 Helvetica, 4 Helvetica-Bold, then a page and its drawing for each page.
  const kids = streams.map((_, i) => (5 + i * 2) + ' 0 R').join(' ');
  objs.push('<< /Type /Catalog /Pages 2 0 R >>');
  objs.push('<< /Type /Pages /Kids [' + kids + '] /Count ' + streams.length + ' >>');
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  objs.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  streams.forEach((s, i) => {
    objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + PAGE_W + ' ' + PAGE_H + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' + (6 + i * 2) + ' 0 R >>');
    objs.push('<< /Length ' + s.length + ' >>\nstream\n' + s + '\nendstream');
  });
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => { offsets.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
  const xref = out.length;
  out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offsets.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('');
  out += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
  return bytes;
}
