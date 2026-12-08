// What the Pomodoro's bird did each time it was due, kept on the device so a missed call can be explained (Kyle,
// 2026-12-07: "the ending tone for the pomdoro didnt play ... to fix it, you must diagnose why it didnt play"). The app
// tried at the right second that evening, with Sparrow open in split view beside Chrome, and nothing showed what the
// iPad did with it. Now each try is written down, and Settings, Timer sound shows the last few in plain sentences.
import { PREF, readJson, writeJson } from './prefs.ts';

export type SoundMoment = 'work' | 'break';
/** track: the timer's track, started at the press, played it. played: the usual player started. second: the usual one was refused and the second player (Web Audio) sounded it.
 * touch: refused at first, then played at Kyle's next touch. blocked: every player was refused. asleep: the time ran
 * out while the page was asleep, too long ago to call. */
export type SoundHow = 'track' | 'played' | 'second' | 'touch' | 'blocked' | 'asleep';

export interface SoundTry {
  /** When the bird was due (ms). */
  at: number;
  moment: SoundMoment;
  how: SoundHow;
  /** Seconds after the due time that the app got to it (a page put to sleep wakes late). */
  late: number;
  /** Whether Sparrow was on screen, and whether it was the side in use (in split view only one side is). */
  shown: boolean;
  active: boolean;
  /** The browser's reason for a refusal, such as NotAllowedError. */
  why?: string;
  /** Why the timer's track did not play it: refused (the device would not start it at the press), none (no track: the page was reloaded, or an older version started the
   * timer), stopped (music, a video or a call took the sound), behind (the track was held up). */
  track?: 'none' | 'stopped' | 'behind' | 'refused';
  /** The device's reason for refusing the track when it was started. */
  trackWhy?: string;
}

const KEEP = 12;

export function loadSoundTries(): SoundTry[] {
  const v = readJson(PREF.timerSoundLog);
  return Array.isArray(v) ? (v as SoundTry[]).filter((t) => t && typeof t.at === 'number') : [];
}

/** Add or update the try for this due time (a refusal later sounded at a touch updates its own line). */
export function noteSoundTry(t: SoundTry): void {
  const list = loadSoundTries().filter((x) => !(x.at === t.at && x.moment === t.moment));
  list.push(t);
  list.sort((a, b) => a.at - b.at);
  writeJson(PREF.timerSoundLog, list.slice(-KEEP));
}

const timeOf = (ms: number) => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const dayOf = (ms: number, now: number) => {
  const d = new Date(ms);
  const n = new Date(now);
  if (d.toDateString() === n.toDateString()) return '';
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) + ', ';
};

/** One plain sentence for a try: "7:11 PM, end of writing: the bird played." */
export function soundLine(t: SoundTry, now = Date.now()): string {
  const head = dayOf(t.at, now) + timeOf(t.at) + ', end of ' + (t.moment === 'work' ? 'writing' : 'break') + ': ';
  const where = !t.shown ? ' Sparrow was not on screen.' : !t.active ? ' Sparrow was not the side in use (split view or another app in front).' : '';
  const late = t.late >= 5 ? ' The iPad had paused the page, so it came ' + (t.late < 120 ? t.late + ' seconds' : Math.round(t.late / 60) + ' minutes') + ' late.' : '';
  const tr = t.track === 'stopped' ? ' The timer\'s track had been stopped (music, a video or a call takes the sound).'
    : t.track === 'behind' ? ' The timer\'s track was running behind.'
    : t.track === 'refused' ? ' The device would not start the timer\'s track when you pressed' + (t.trackWhy ? ' (' + t.trackWhy + ')' : '') + '.'
    : t.track === 'none' && t.how !== 'asleep' ? ' The timer\'s track was not running (the page reloaded since you pressed Start).' : '';
  switch (t.how) {
    case 'track': return head + 'the bird played from the timer\'s track.' + where;
    case 'played': return head + 'the bird played.' + late + where + tr;
    case 'second': return head + 'the usual player was refused' + (t.why ? ' (' + t.why + ')' : '') + ', so the second player sounded it.' + late + where + tr;
    case 'touch': return head + 'the sound was refused' + (t.why ? ' (' + t.why + ')' : '') + ' and played at your next touch.' + late + where + tr;
    case 'blocked': return head + 'the device refused the sound' + (t.why ? ' (' + t.why + ')' : '') + '.' + late + where + tr;
    case 'asleep': return head + 'no sound: the page was asleep when the time ran out and woke ' + Math.round(t.late / 60) + ' minutes later.';
  }
}
