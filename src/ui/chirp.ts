import { PREF, readPref, writePref } from '../lib/prefs.ts';
import { noteSoundTry, type SoundHow, type SoundTry } from '../lib/timer-sound.ts';
// The Pomodoro's two sounds (Kyle, 2026-10-22: "chirp at the end of 25, and a different chirp after 5"). Kyle didn't
// hear the first version on the iPad (2026-10-22), so they are short sound files made on the device and played through a
// plain audio player, which the iPad plays even on silent. The first chirps sounded like an alarm and bells weren't
// birds (Kyle, 2026-10-23: "i do kind of still want it to be bird chirps ... a soothing small bird sound"), so they are
// now soft songbird calls, twelve to pick from (see BIRDS). The iPad only lets a page play sound after a touch or key
// press, so each press quietly starts and stops the two picked players; after that the timer can play them on its own. The screen is also kept awake while a timer runs,
// because a sleeping iPad stops the page and nothing can play.

/** One bird syllable: [start s, length s, from Hz, to Hz, warble Hz]. */
type Note = [number, number, number, number, number];
const RATE = 22050;

/** Soft bird syllables as sound samples: a smooth swell and fade, a glide, a gentle warble, a faint overtone. */
function samples(notes: Note[], length: number, rate = RATE): Float32Array {
  const RATE_ = rate;
  const n = Math.round(length * RATE_);
  const data = new Float32Array(n);
  for (const [start, dur, from, to, warble] of notes) {
    const s0 = Math.round(start * RATE_);
    const len = Math.round(dur * RATE_);
    let phase = 0;
    for (let i = 0; i < len && s0 + i < n; i++) {
      const x = i / len;
      const t = i / RATE_;
      const f = from + (to - from) * x + warble * Math.sin(2 * Math.PI * 28 * t);
      phase += (2 * Math.PI * f) / RATE_;
      const env = Math.pow(Math.sin(Math.PI * x), 2);
      // The faint overtone only where the file can hold it (the timer's track uses a lower rate).
      data[s0 + i] += env * (0.9 * Math.sin(phase) + (2 * f < RATE_ / 2 ? 0.1 * Math.sin(2 * phase) : 0));
    }
  }
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(data[i]));
  const gain = peak ? 0.55 / peak : 1;
  for (let i = 0; i < n; i++) data[i] = Math.max(-1, Math.min(1, data[i] * gain));
  return data;
}

/** The samples as a WAV file, for the plain audio player. */
function wav(data: Float32Array): Blob {
  const n = data.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, data[i] * 32767, true);
  return new Blob([buf], { type: 'audio/wav' });
}

/** The twelve birds Kyle can pick from in Settings, Timer sound (Kyle, 2026-10-23: "give me 12 different bird options
 * in settings, and then I can choose ... what to select for end of writing and end of break"). The first two are the
 * ones he liked. All are made by the app: real recordings wait on network access to a free sound library. */
export interface Bird { id: string; name: string; line: string; notes: Note[] }

const trill = (start: number, count: number, gap: number, len: number, hi: number, lo: number): Note[] =>
  Array.from({ length: count }, (_, i) => [start + i * gap, len, i % 2 ? lo : hi, i % 2 ? lo - 200 : hi - 200, 0] as Note);

export const BIRDS: Bird[] = [
  { id: 'little-song', name: 'Little song', line: 'Two sweet notes, a soft trill, a falling note', notes: [
    [0, 0.11, 2900, 3500, 0], [0.18, 0.11, 2900, 3500, 0],
    [0.38, 0.05, 3800, 3500, 0], [0.45, 0.05, 3750, 3450, 0], [0.52, 0.05, 3700, 3400, 0], [0.59, 0.05, 3650, 3350, 0],
    [0.7, 0.24, 3500, 2700, 90]] },
  { id: 'tsweet', name: 'Two tsweets', line: 'Two slow, rising calls', notes: [[0, 0.26, 2400, 3300, 70], [0.55, 0.26, 2400, 3300, 70]] },
  { id: 'fee-bee', name: 'Fee-bee', line: 'A clear two-note whistle, high then lower', notes: [[0, 0.34, 3900, 3850, 0], [0.42, 0.38, 3300, 3200, 0]] },
  { id: 'cheer-up', name: 'Cheer-up', line: 'A robin\'s rolling carol', notes: [
    [0, 0.17, 2300, 2900, 110], [0.24, 0.15, 2900, 2450, 110], [0.5, 0.18, 2250, 2800, 110], [0.78, 0.16, 2750, 2350, 110]] },
  { id: 'birdy', name: 'Birdy birdy', line: 'Four bright downward slurs', notes: [0, 0.2, 0.4, 0.6].map((t) => [t, 0.14, 3900, 2100, 0] as Note) },
  { id: 'twitter', name: 'Twitter', line: 'A quick finch-like chatter', notes: trill(0, 10, 0.07, 0.045, 4200, 3700) },
  { id: 'wren', name: 'Wren trill', line: 'A trill that speeds up and rises', notes: [0, 0.13, 0.25, 0.36, 0.46, 0.55, 0.63, 0.7, 0.76, 0.81]
    .map((t, i) => [t, 0.05, 3000 + i * 90, 2700 + i * 90, 0] as Note) },
  { id: 'sweet-sweet', name: 'Sweet sweet', line: 'Three even notes, then a soft buzz', notes: [
    [0, 0.09, 3000, 3050, 0], [0.18, 0.09, 3000, 3050, 0], [0.36, 0.09, 3000, 3050, 0], [0.55, 0.38, 4000, 3500, 260]] },
  { id: 'chips', name: 'Potato chips', line: 'Four quick rising chips', notes: [0, 0.12, 0.24, 0.36].map((t) => [t, 0.07, 2800, 3700, 0] as Note) },
  { id: 'teacher', name: 'Tea-cher', line: 'Three soft two-part calls', notes: [0, 0.4, 0.8]
    .flatMap((t) => [[t, 0.13, 3000, 3600, 0], [t + 0.16, 0.15, 3500, 2800, 0]] as Note[]) },
  { id: 'tur-wee', name: 'Tur-wee', line: 'A low, gentle bluebird call', notes: [[0, 0.24, 1800, 2400, 60], [0.33, 0.3, 2400, 1900, 60]] },
  { id: 'duet', name: 'Morning duet', line: 'A high call and a lower answer', notes: [
    [0, 0.12, 3600, 4000, 0], [0.16, 0.16, 4000, 3400, 0], [0.55, 0.14, 2600, 2900, 50], [0.74, 0.2, 2900, 2300, 50]] },
];

export type Moment = 'work' | 'break';
const PICK_KEY = PREF.timerSounds;
const DEFAULT_PICK: Record<Moment, string> = { work: 'little-song', break: 'tsweet' };

/** Which bird plays at the end of writing and at the end of the break, on this device. */
export function loadPick(): Record<Moment, string> {
  try {
    const p = JSON.parse(readPref(PICK_KEY) || '{}') as Partial<Record<Moment, string>>;
    const ok = (id?: string) => !!id && BIRDS.some((b) => b.id === id);
    return { work: ok(p.work) ? p.work! : DEFAULT_PICK.work, break: ok(p.break) ? p.break! : DEFAULT_PICK.break };
  } catch { return { ...DEFAULT_PICK }; }
}

export function savePick(moment: Moment, id: string): void {
  const p = { ...loadPick(), [moment]: id };
  writePref(PICK_KEY, JSON.stringify(p));
}

const players = new Map<string, HTMLAudioElement>();
/** Each bird's sound file, kept apart from its player so the player can hold the silent file while it is unlocked. */
const songs = new Map<string, string>();
const sounds = new Map<string, Float32Array>();
const unlocked = new Set<string>();
let hush = '';

function birdSamples(id: string): Float32Array | null {
  const known = sounds.get(id);
  if (known) return known;
  const bird = BIRDS.find((b) => b.id === id);
  if (!bird) return null;
  const end = Math.max(...bird.notes.map(([t, d]) => t + d)) + 0.15;
  const data = samples(bird.notes, end);
  sounds.set(id, data);
  return data;
}

/** A tenth of a second of silence: what the unlock plays, so no bird can ever be heard from it. */
function silence(): string {
  if (!hush) hush = URL.createObjectURL(wav(new Float32Array(Math.round(0.1 * RATE))));
  return hush;
}

function player(id: string): HTMLAudioElement | null {
  const known = players.get(id);
  if (known) return known;
  if (typeof Audio === 'undefined' || typeof URL === 'undefined') return null;
  try {
    const data = birdSamples(id);
    if (!data) return null;
    const song = URL.createObjectURL(wav(data));
    songs.set(id, song);
    const a = new Audio(song);
    a.preload = 'auto';
    players.set(id, a);
    return a;
  } catch { return null; }
}

/** On a touch or key press, play the two picked players once with silence in them, so the iPad lets them play later.
 * The bird itself is never played here (Kyle, 2026-11-10: "Sometimes the bird sound randomly chirps 10 to 15 seconds
 * or so after I open the app": the old unlock played the real call muted, and the iPad sometimes let it be heard).
 * A player the device later refused is unlocked again at the next press (2026-12-07). */
function unlock(): void {
  const pick = loadPick();
  for (const id of [pick.work, pick.break]) {
    if (unlocked.has(id)) continue;
    const a = player(id);
    if (!a) continue;
    unlocked.add(id);
    const song = songs.get(id) || a.src;
    try {
      a.src = silence();
      a.play().catch(() => { unlocked.delete(id); })
        .finally(() => { if (a.src !== song) { a.pause(); a.src = song; a.load(); } });
    } catch { a.src = song; unlocked.delete(id); }
  }
}

// ------------------------------------------------------------------ the second player (2026-12-07)
// Web Audio, a separate way to make sound. The iPad lets it play once a press has started it, it mixes with other
// sound (so starting it never stops Kyle's music), and it is started again at every press, so it is ready even when
// the iPad has taken the plain player's permission away.

type Ctx = AudioContext;
let ctx: Ctx | null = null;

function startSecond(): void {
  try {
    if (!ctx) {
      const C = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
        || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!C) return;
      ctx = new C();
      // One silent sample, played inside the press: what older iPads need before the context will make sound.
      const b = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = b; src.connect(ctx.destination); src.start(0);
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => undefined);
  } catch { /* no second player on this device */ }
}

/** Play a bird through the second player; true when it started. */
async function playSecond(id: string): Promise<boolean> {
  if (!ctx) return false;
  try {
    if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 600))]);
    if (ctx.state !== 'running') return false;
    const data = birdSamples(id);
    if (!data) return false;
    const buf = ctx.createBuffer(1, data.length, RATE);
    buf.getChannelData(0).set(data);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start();
    return true;
  } catch { return false; }
}

// ------------------------------------------------------------------ playing, and what happened

/** Play a bird on the plain player; resolves to null when it started, or the device's reason for refusing it. */
function playPlain(id: string): Promise<string | null> {
  const a = player(id);
  if (!a) return Promise.resolve('no player');
  try {
    const song = songs.get(id);
    if (song && a.src !== song) a.src = song;
    a.muted = false;
    a.volume = 1;
    a.currentTime = 0;
    const started = a.play().then(() => null, (e: unknown) => (e as { name?: string })?.name || 'refused');
    // A play that neither starts nor fails in two seconds counts as refused.
    return Promise.race([started, new Promise<string>((r) => setTimeout(() => r('no answer'), 2000))])
      .then((why) => { if (why) unlocked.delete(id); return why; });
  } catch (e) { unlocked.delete(id); return Promise.resolve((e as { name?: string })?.name || 'refused'); }
}

/** Play one bird by its id (Settings uses this to try them, inside a press). */
export function playBird(id: string): void {
  unlocked.add(id);
  playPlain(id).then((why) => { if (why) playSecond(id); });
}

/** A call the device refused, played at the next press if that comes within two minutes. */
let owed: { id: string; until: number; t: SoundTry } | null = null;

function onPress(): void {
  unlock();
  startSecond();
  if (owed) {
    const o = owed;
    owed = null;
    if (Date.now() <= o.until) {
      unlocked.add(o.id);
      playPlain(o.id).then(async (why) => {
        if (!why || await playSecond(o.id)) noteSoundTry({ ...o.t, how: 'touch' });
      });
    }
  }
}

if (typeof window !== 'undefined') {
  // The iPad counts the end of a touch, a click and a key as presses that may start sound; the start of a touch is not one.
  for (const ev of ['touchend', 'click', 'keydown']) window.addEventListener(ev, onPress, { capture: true, passive: true });
}

// ------------------------------------------------------------------ the timer's track (2026-12-07)
// The surest way (Kyle, 2026-12-07: "is there really no way to make this foolproof? research it seriously"). The iPad
// lets a web app START a sound only while it is the app in use, but a sound that is already playing goes on when Kyle
// works in Chrome beside it, switches apps or locks the screen (WebKit bug 198277, fixed in iPadOS 15.4). So pressing
// Start (or Carry on, or Skip the break) starts one long track, silent but for the picked birds at the end of the
// writing and at the end of the break. Nothing has to start at the end. Pause and Stop end the track; Carry on makes a
// new one from the time left. If something else takes the sound (a video, a call), the track stops and the usual
// players above try at the end as before.

const TRACK_RATE = 11025;
let track: { a: HTMLAudioElement; url: string; due: number[]; offsets: number[]; refused?: string } | null = null;

/** A track of silence with the birds at these seconds, as a 16-bit WAV like the birds' own files (an 8-bit one was
 * refused by some players, NotSupportedError): about 1.3 MB a minute. */
function trackWav(calls: { at: number; id: string }[], length: number): Blob {
  const n = Math.round(length * TRACK_RATE);
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o: number, x: string) => { for (let i = 0; i < x.length; i++) v.setUint8(o + i, x.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, TRACK_RATE, true); v.setUint32(28, TRACK_RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, n * 2, true);
  // A new buffer is all zeros, which is silence: only the birds are written.
  for (const { at, id } of calls) {
    const bird = BIRDS.find((b) => b.id === id);
    if (!bird) continue;
    const end = Math.max(...bird.notes.map(([t, d]) => t + d)) + 0.15;
    const data = samples(bird.notes, end, TRACK_RATE);
    const s0 = Math.round(at * TRACK_RATE);
    for (let i = 0; i < data.length && s0 + i < n; i++) v.setInt16(44 + (s0 + i) * 2, data[i] * 32767, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

function dropTrack(): void {
  if (!track) return;
  const t = track;
  track = null;
  try { t.a.pause(); t.a.removeAttribute('src'); t.a.load(); } catch { /* gone */ }
  URL.revokeObjectURL(t.url);
}

/** Call inside the press that starts, carries on, pauses or stops the timer, with the timer as it now is. */
export function syncTrack(timer: { phase: string; endsAt: number | null; breakMin: number }): void {
  dropTrack();
  if (timer.phase !== 'work' || timer.endsAt == null || typeof Audio === 'undefined' || typeof URL === 'undefined') return;
  try {
    const now = Date.now();
    const pick = loadPick();
    const work = Math.max(0, (timer.endsAt - now) / 1000);
    const brk = work + timer.breakMin * 60;
    const url = URL.createObjectURL(trackWav([{ at: work, id: pick.work }, { at: brk, id: pick.break }], brk + 2));
    const a = new Audio(url);
    a.preload = 'auto';
    track = { a, url, due: [timer.endsAt, timer.endsAt + timer.breakMin * 60000], offsets: [work, brk] };
    a.play().catch((e: unknown) => { if (track && track.a === a) track.refused = (e as { name?: string })?.name || 'refused'; });
    a.addEventListener('ended', () => { if (track && track.a === a) dropTrack(); });
    const ms = (navigator as unknown as { mediaSession?: { metadata: unknown } }).mediaSession;
    const Meta = (window as unknown as { MediaMetadata?: new (m: { title: string; artist: string }) => unknown }).MediaMetadata;
    if (ms && Meta) ms.metadata = new Meta({ title: 'Pomodoro', artist: 'Sparrow' });
  } catch { dropTrack(); }
}

/** Whether the track is playing the call due at this time: '' when it is, or why not ('none', 'stopped', 'behind'). */
function trackState(at: number): '' | 'none' | 'stopped' | 'behind' | 'refused' {
  if (!track) return 'none';
  const i = track.due.findIndex((d) => Math.abs(d - at) < 1500);
  if (i < 0) return 'none';
  if (track.refused) return 'refused';
  if (track.a.paused || track.a.ended || track.a.currentTime <= 0) return 'stopped';
  // Where the bird sits in the track, against where the track is: a track a few seconds behind still plays it.
  const left = track.offsets[i] - track.a.currentTime;
  return left < 15 && left > -5 ? '' : 'behind';
}

/** Play the bird picked for this moment, 'work' when the writing ends and 'break' when the break ends, and write down
 * what happened. `at` is when the time ran out; the app may get there late when the iPad paused the page. */
export async function chirp(moment: Moment, at: number = Date.now()): Promise<SoundHow> {
  const id = loadPick()[moment];
  const late = Math.max(0, Math.round((Date.now() - at) / 1000));
  const shown = typeof document === 'undefined' || document.visibilityState === 'visible';
  const active = typeof document === 'undefined' || document.hasFocus();
  const base: SoundTry = { at, moment, how: 'played', late, shown, active };
  const tr = trackState(at);
  if (!tr) { noteSoundTry({ ...base, how: 'track' }); return 'track'; }
  base.track = tr;
  if (tr === 'refused' && track?.refused) base.trackWhy = track.refused;
  const why = await playPlain(id);
  let how: SoundHow = 'played';
  if (why) how = (await playSecond(id)) ? 'second' : 'blocked';
  const t: SoundTry = why ? { ...base, how, why } : base;
  if (how === 'blocked') owed = { id, until: Date.now() + 120000, t };
  noteSoundTry(t);
  return how;
}

/** The time ran out while the page was asleep, too long ago to call now: written down so it is not a mystery. */
export function missedAsleep(moment: Moment, at: number): void {
  const late = Math.max(0, Math.round((Date.now() - at) / 1000));
  noteSoundTry({ at, moment, how: 'asleep', late, shown: true, active: true });
}

// ------------------------------------------------------------------ keep the screen awake

type Lock = { release: () => Promise<void>; released?: boolean };
let lock: Lock | null = null;
let wanted = false;

async function takeLock(): Promise<void> {
  const nav = navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<Lock> } };
  if (!nav.wakeLock || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
  try { lock = await nav.wakeLock.request('screen'); } catch { lock = null; }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (wanted) takeLock(); });
}

/** Keep the screen on while a timer runs (where the browser allows it), and let it sleep again after. */
export function keepAwake(on: boolean): void {
  wanted = on;
  if (on) { takeLock(); return; }
  if (lock) { const l = lock; lock = null; l.release().catch(() => undefined); }
}
