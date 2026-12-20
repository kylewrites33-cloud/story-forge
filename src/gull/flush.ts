// Saving what is still waiting when a Gull panel closes (Gull audit, 2026-12-19). A page's words saved after a pause in
// the typing, and that pause was cancelled when Kyle opened another part a moment later, so the last words were lost;
// and a field that saves when Kyle leaves it can miss that moment on iPad Safari when he taps another part. Each panel
// hands `useFlush` what saves its waiting words, and it runs when the panel closes and when the app is put away, as a
// scene's writing box does (SceneBox.tsx).
import { useEffect, useRef } from 'preact/hooks';

export function useFlush(fn: () => void): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const away = () => { if (document.visibilityState === 'hidden') ref.current(); };
    const gone = () => ref.current();
    document.addEventListener('visibilitychange', away);
    window.addEventListener('pagehide', gone);
    return () => { document.removeEventListener('visibilitychange', away); window.removeEventListener('pagehide', gone); ref.current(); };
  }, []);
}
