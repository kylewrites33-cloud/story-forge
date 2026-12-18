// Gull's addresses (2026-12-17): the list of books, or a book with one of its parts open.
/** Where Gull is: the list of books, or a book with one of its parts open. */
export type Place = { book: string; part: string } | null;

export function readPlace(hash: string): Place {
  const m = /^#\/book\/([^/]+)(?:\/([^/]+))?/.exec(hash);
  if (!m) return null;
  try { return { book: decodeURIComponent(m[1]), part: m[2] ? decodeURIComponent(m[2]) : '' }; } catch { return null; }
}
export const placeHref = (book: string, part = '') => '#/book/' + encodeURIComponent(book) + (part ? '/' + encodeURIComponent(part) : '');
