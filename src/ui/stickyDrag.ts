// Moving a sticky by hand, for the board and for a chapter's beats. A finger drags it by its Move handle, which the
// page never scrolls from (as on the Chapter Grid); a mouse from anywhere on it. The page and the board scroll while the
// sticky is held near an edge, so it can travel to a chapter far down.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { StickyColour } from '../lib/stickies.ts';

export interface Ghost { x: number; y: number; text: string; colour: StickyColour }

export function useStickyDrag<F, D>(find: (x: number, y: number) => D | null, place: (from: F, to: D) => void) {
  const [drag, setDrag] = useState<(Ghost & { from: F }) | null>(null);
  const [drop, setDrop] = useState<D | null>(null);
  const held = useRef<{ from: F; text: string; colour: StickyColour; started: boolean; x: number; y: number; id: number } | null>(null);
  const to = useRef<D | null>(null);
  const swallow = useRef(0);
  const fns = useRef({ find, place });
  fns.current = { find, place };

  useEffect(() => {
    const look = (x: number, y: number) => { to.current = fns.current.find(x, y); setDrop(to.current); };
    const end = (e: PointerEvent, ok: boolean) => {
      const g = held.current;
      if (!g || e.pointerId !== g.id) return;
      held.current = null;
      const at = to.current;
      to.current = null;
      setDrop(null);
      setDrag(null);
      if (!g.started) return;
      swallow.current = Date.now() + 400;
      if (ok && at) fns.current.place(g.from, at);
    };
    const move = (e: PointerEvent) => {
      const g = held.current;
      if (!g || e.pointerId !== g.id) return;
      if (!g.started && Math.hypot(e.clientX - g.x, e.clientY - g.y) <= 6) return;
      g.started = true;
      g.x = e.clientX; g.y = e.clientY;
      setDrag({ from: g.from, x: g.x, y: g.y, text: g.text, colour: g.colour });
      look(g.x, g.y);
    };
    const up = (e: PointerEvent) => end(e, true);
    const cancel = (e: PointerEvent) => end(e, false);
    const click = (e: MouseEvent) => { if (Date.now() < swallow.current) { swallow.current = 0; e.preventDefault(); e.stopPropagation(); } };
    const t = setInterval(() => {
      const g = held.current;
      if (!g || !g.started) return;
      const edge = 60;
      const top = document.querySelector('.sk-tray');
      const from = top ? Math.max(0, top.getBoundingClientRect().bottom) : 0;
      let moved = false;
      if (g.y < edge + (from < window.innerHeight / 2 ? from : 0) && window.scrollY > 0) { window.scrollBy(0, -12); moved = true; }
      else if (g.y > window.innerHeight - edge) { window.scrollBy(0, 12); moved = true; }
      const wrap = document.querySelector('.sk-scroll') as HTMLElement | null;
      if (wrap) {
        const r = wrap.getBoundingClientRect();
        if (g.y > r.top && g.x < r.left + edge) { wrap.scrollLeft -= 12; moved = true; }
        else if (g.y > r.top && g.x > r.right - edge) { wrap.scrollLeft += 12; moved = true; }
      }
      if (moved) look(g.x, g.y);
    }, 30);
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', cancel);
    document.addEventListener('click', click, true);
    return () => {
      clearInterval(t);
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', cancel);
      document.removeEventListener('click', click, true);
    };
  }, []);

  const down = (from: F, text: string, colour: StickyColour, handle: boolean) => (e: PointerEvent) => {
    if (e.button > 0 || (!handle && e.pointerType !== 'mouse')) return;
    if (handle) e.preventDefault();
    held.current = { from, text, colour, started: false, x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  return { drag, drop, down };
}
