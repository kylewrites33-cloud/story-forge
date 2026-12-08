import { useState } from 'preact/hooks';
import { GitHubSource } from '../lib/github.ts';
import { isConnected, normalise, phoneLink, type Settings } from '../lib/settings.ts';
import { qrSvg } from '../lib/qr.ts';
import { DEFAULT_RATES, loadRates, readingLine, saveRates } from '../lib/home.ts';
import { BIRDS, loadPick, playBird, savePick, type Moment } from './chirp.ts';
import { loadSoundTries, soundLine } from '../lib/timer-sound.ts';
import { AUTO, THEMES, loadTheme, saveTheme, type Theme } from '../lib/theme.ts';
import { AWAY_ADDRESS, HOME_ADDRESS, cleanAddress, lastPlace, loadDictation, saveDictation, tryServer } from '../lib/dictation.ts';
import { loadTopRoom, saveTopRoom, type TopRoom } from '../lib/topbar.ts';

const TOKEN_PAGE = 'https://github.com/settings/personal-access-tokens/new';

export function SettingsScreen(props: { settings: Settings; onSave: (s: Settings) => void; onForget: () => void }) {
  const [form, setForm] = useState<Settings>(props.settings);
  const [show, setShow] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const set = (k: keyof Settings) => (e: Event) => setForm({ ...form, [k]: (e.currentTarget as HTMLInputElement).value });

  const test = async () => {
    const s = normalise(form);
    if (!s.token) { setResult({ ok: false, text: 'Paste a token first.' }); return; }
    setTesting(true);
    setResult(null);
    try {
      setResult({ ok: true, text: await new GitHubSource(s).test() });
    } catch (e) {
      setResult({ ok: false, text: (e as Error).message });
    } finally {
      setTesting(false);
    }
  };

  const save = (e: Event) => {
    e.preventDefault();
    props.onSave(form);
    setResult({ ok: true, text: form.token ? 'Saved. Syncing with GitHub.' : 'Saved. With no token the app shows the demo vault.' });
  };

  return (
    <section>
      <h1>Settings</h1>
      <p class="settings-tool"><a href="./crow/">Open Crow</a>, the separate app for studying the characters and plot of finished stories. In this browser it uses this key; from its own home-screen icon it keeps its own.</p>
      <Colours />
      <TopOfScreen />
      <TimerSound />
      <h2>Vault</h2>
      <form class="settings" onSubmit={save}>
        <label>
          Token
          <span class="row">
            <input type={show ? 'text' : 'password'} value={form.token} onInput={set('token')} autocomplete="off" autocapitalize="off" spellcheck={false} placeholder="github_pat_…" />
            <button type="button" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
          </span>
          <span class="hint">
            The token stays in this browser and is only ever sent to GitHub. <a href={TOKEN_PAGE} target="_blank" rel="noopener noreferrer">Make a fine-grained token</a> for author-business with Contents set to read and write.
          </span>
        </label>
        <label>
          Owner
          <input value={form.owner} onInput={set('owner')} autocapitalize="off" spellcheck={false} />
        </label>
        <label>
          Repository
          <input value={form.repo} onInput={set('repo')} autocapitalize="off" spellcheck={false} />
        </label>
        <label>
          Branch
          <input value={form.branch} onInput={set('branch')} autocapitalize="off" spellcheck={false} />
        </label>
        <label>
          Vault folder
          <input value={form.root} onInput={set('root')} autocapitalize="off" spellcheck={false} placeholder="Leave empty when the vault is the whole repository" />
        </label>
        <p class="buttons">
          <button type="submit" class="primary">Save</button>
          <button type="button" onClick={test} disabled={testing}>{testing ? 'Testing…' : 'Test connection'}</button>
        </p>
        {result && <p class={result.ok ? 'ok' : 'error'} role="status">{result.text}</p>}
      </form>
      <AddPhone settings={props.settings} />
      <Dictation />
      <ReadingRates />
      <h2>Forget</h2>
      <p>Removes the token and the saved copy of the vault from this browser.</p>
      <p class="buttons">
        <button type="button" onClick={() => { setForm({ ...form, token: '' }); props.onForget(); setResult({ ok: true, text: 'Forgotten.' }); }}>Forget token</button>
      </p>
    </section>
  );
}

/** Add my phone (2026-11-20): a square code holding Sparrow Pocket's address with the saved key after `#`, drawn on
 * this device (src/lib/qr.ts), so the phone's camera opens Pocket ready to use and the key never goes to a server. */
function AddPhone({ settings }: { settings: Settings }) {
  const [open, setOpen] = useState(false);
  const page = new URL('pocket/', location.href.replace(/#.*$/, '')).href;
  return (
    <>
      <h2>Your phone</h2>
      <div class="settings">
        <p class="hint">Sparrow Pocket goes through a chapter's change cards on your phone, one at a time. <a href={page}>Open Sparrow Pocket</a>.</p>
        {!isConnected(settings) ? <p class="hint">Save your key above first; the square code carries it to the phone.</p> : !open ? (
          <p class="buttons"><button type="button" class="primary" onClick={() => setOpen(true)}>Add my phone</button></p>
        ) : (
          <>
            <div class="phone-code" dangerouslySetInnerHTML={{ __html: qrSvg(phoneLink(settings, page), 'Square code for Sparrow Pocket') }} />
            <p class="hint">Point the phone's camera at the square and open the address it finds. Pocket keeps your key on the phone and wipes it from the address bar. Anyone who can see this square can use your key, so close it when you are done.</p>
            <p class="buttons"><button type="button" onClick={() => setOpen(false)}>Close the code</button></p>
          </>
        )}
      </div>
    </>
  );
}

/** Words per page and reading speed, for the pages and reading time shown beside word counts. Kept on this device. */
function ReadingRates() {
  const [rates, setRates] = useState(loadRates);
  const [page, setPage] = useState(String(rates.wordsPerPage));
  const [speed, setSpeed] = useState(String(rates.wordsPerMinute));
  const p = parseInt(page.replace(/[^0-9]/g, ''), 10), s = parseInt(speed.replace(/[^0-9]/g, ''), 10);
  const ok = p >= 50 && p <= 1000 && s >= 50 && s <= 1000;
  return (
    <>
      <h2>Pages and reading time</h2>
      <div class="settings">
        <p class="hint">The app shows "about 12 pages · 48 minutes to read" beside word counts. A paperback page holds about 250 to 300 words; most adults read about 240 words a minute. These stay on this device.</p>
        <label>
          Words per page
          <input type="text" inputMode="numeric" value={page} onInput={(e) => setPage((e.currentTarget as HTMLInputElement).value)} />
        </label>
        <label>
          Reading speed, in words a minute
          <input type="text" inputMode="numeric" value={speed} onInput={(e) => setSpeed((e.currentTarget as HTMLInputElement).value)} />
        </label>
        <p class="buttons">
          <button type="button" class="primary" disabled={!ok} onClick={() => { const r = { wordsPerPage: p, wordsPerMinute: s }; saveRates(r); setRates(r); }}>Save</button>
          <button type="button" onClick={() => { saveRates(DEFAULT_RATES); setRates(DEFAULT_RATES); setPage(String(DEFAULT_RATES.wordsPerPage)); setSpeed(String(DEFAULT_RATES.wordsPerMinute)); }}>Back to 250 and 250</button>
        </p>
        <p class="hint">{ok ? 'A 90,000-word book is ' + readingLine(90000, { wordsPerPage: p, wordsPerMinute: s }) + '.' : 'Use numbers between 50 and 1,000.'}{rates.wordsPerPage !== p || rates.wordsPerMinute !== s ? ' Press Save to use these.' : ''}</p>
      </div>
    </>
  );
}

/** The Pomodoro's bird calls: twelve to try, one picked for the end of writing and one for the end of the break. */
function TimerSound() {
  const [pick, setPick] = useState(loadPick);
  const choose = (moment: Moment, id: string) => { savePick(moment, id); setPick(loadPick()); playBird(id); };
  return (
    <>
      <h2>Timer sound</h2>
      <p class="hint">Pick a bird for the end of writing and one for the end of the break. Press a name to hear it. Each device keeps its own choice. Pressing Start also starts a silent track with the birds in it, so the call plays even with Sparrow beside another app or the screen locked. Music or a video stops that track; the bird then tries the usual way.</p>
      <ul class="bird-list">
        {BIRDS.map((b) => (
          <li key={b.id}>
            <button type="button" class="bird-play" onClick={() => playBird(b.id)}>
              <strong>{b.name}</strong><span>{b.line}</span>
            </button>
            <button type="button" class="bird-pick" aria-pressed={pick.work === b.id} onClick={() => choose('work', b.id)}>
              {pick.work === b.id ? '✓ ' : ''}End of writing
            </button>
            <button type="button" class="bird-pick" aria-pressed={pick.break === b.id} onClick={() => choose('break', b.id)}>
              {pick.break === b.id ? '✓ ' : ''}End of break
            </button>
          </li>
        ))}
      </ul>
      <SoundTries />
    </>
  );
}

/** What the bird did the last few times it was due on this device, newest first (2026-12-07). */
function SoundTries() {
  const tries = loadSoundTries().slice(-5).reverse();
  return (
    <>
      <h3>What the timer did lately</h3>
      {tries.length
        ? <ul class="sound-tries">{tries.map((t) => <li key={t.at + t.moment}>{soundLine(t)}</li>)}</ul>
        : <p class="hint">Nothing yet. After your next Pomodoro ends, this says whether the bird played on this device and, if not, why.</p>}
    </>
  );
}

/** The app's colours on this device: Match this device, eight light themes, six dark ones. Each card shows its own colours. */
function Colours() {
  const [choice, setChoice] = useState(loadTheme);
  const pick = (id: string) => { saveTheme(id); setChoice(id); };
  const card = (t: Theme) => (
    <button type="button" key={t.id} class="theme-card" data-theme={t.id} aria-pressed={choice === t.id} onClick={() => pick(t.id)}>
      <span class="theme-preview" aria-hidden="true">
        <span class="tp-rail"><i /><i /><i class="on" /><i /></span>
        <span class="tp-page"><b /><i /><i /><i class="short" /><em /></span>
      </span>
      <span class="theme-name">{choice === t.id ? '✓ ' : ''}{t.name}</span>
      <span class="theme-line">{t.line}</span>
    </button>
  );
  return (
    <>
      <h2>Colours</h2>
      <p class="hint">Changes the whole app on this device: sidebar, boards, the writing page and the panels beside it. Each device keeps its own choice.</p>
      <p class="buttons">
        <button type="button" class={choice === AUTO ? 'primary' : ''} aria-pressed={choice === AUTO} onClick={() => pick(AUTO)}>{choice === AUTO ? '✓ ' : ''}Match this device</button>
      </p>
      <p class="hint">Match this device uses Violet when the device is light and Violet Night when it is dark.</p>
      <h3 class="theme-group">Light</h3>
      <div class="theme-grid">{THEMES.filter((t) => t.mode === 'light').map(card)}</div>
      <h3 class="theme-group">Dark</h3>
      <div class="theme-grid">{THEMES.filter((t) => t.mode === 'dark').map(card)}</div>
    </>
  );
}

/** Room above the top bar for the iPad's clock bar, on this device: the app's own judgement, or set by hand (Kyle, 2026-10-22). */
function TopOfScreen() {
  const [choice, setChoice] = useState<TopRoom>(loadTopRoom);
  const pick = (c: TopRoom) => { saveTopRoom(c); setChoice(c); };
  const button = (c: TopRoom, label: string) => (
    <button type="button" class={choice === c ? 'primary' : ''} aria-pressed={choice === c} onClick={() => pick(c)}>{choice === c ? '✓ ' : ''}{label}</button>
  );
  const now = document.documentElement.classList.contains('ios-app');
  return (
    <>
      <h2>Top of the screen</h2>
      <p class="hint">On the iPad the clock and battery sit over the top of the app. If the buttons at the top are cut off, pick Leave room. If there is an empty strip above them, pick No room. Each device keeps its own choice.</p>
      <p class="buttons">
        {button('auto', 'Let the app decide')}
        {button('room', 'Leave room for the clock')}
        {button('none', 'No room')}
      </p>
      <p class="hint">{now ? 'Room is kept for the clock now.' : 'No room is kept now.'} Window {window.innerWidth} × {window.innerHeight}, screen {screen.width} × {screen.height}.</p>
    </>
  );
}

/** Dictation (2026-11-26, order C-006): the speech server on the Mac mini that the writing screen's mic button sends to.
 * The address and password stay on this device only; each device is set up once. */
function Dictation() {
  const [form, setForm] = useState(loadDictation);
  const [show, setShow] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [trying, setTrying] = useState(false);
  const save = (e: Event) => {
    e.preventDefault();
    saveDictation(form);
    setForm(loadDictation());
    setSaid({ ok: true, text: 'Saved on this device.' });
  };
  const tryIt = async () => {
    saveDictation(form);
    setForm(loadDictation());
    setTrying(true);
    setSaid(null);
    try { setSaid({ ok: true, text: await tryServer(loadDictation(), (u, i) => fetch(u, i as RequestInit), location.protocol, lastPlace()) }); }
    catch (e) { setSaid({ ok: false, text: (e as Error).message }); }
    finally { setTrying(false); }
  };
  return (
    <>
      <h2>Dictation</h2>
      <form class="settings" onSubmit={save}>
        <p class="hint">The mic button in the writing screen sends what you say to your speech server on the Mac mini and puts the words at the cursor. Type your dictation key once on each device; it stays on this device and goes only to the speech server. Each dictation tries the address that worked last, and switches to the other by itself if that one does not answer.</p>
        <label>
          Home address
          <input value={form.address} onInput={(e) => setForm({ ...form, address: (e.currentTarget as HTMLInputElement).value })} onBlur={() => setForm({ ...form, address: cleanAddress(form.address) })}
            inputMode="url" autocomplete="off" autocapitalize="off" spellcheck={false} placeholder={HOME_ADDRESS} />
          <span class="hint">On your home Wi-Fi.</span>
        </label>
        <label>
          Away address
          <input value={form.away} onInput={(e) => setForm({ ...form, away: (e.currentTarget as HTMLInputElement).value })} onBlur={() => setForm({ ...form, away: cleanAddress(form.away) })}
            inputMode="url" autocomplete="off" autocapitalize="off" spellcheck={false} placeholder={AWAY_ADDRESS} />
          <span class="hint">Through the VPN when you are away from home.</span>
        </label>
        <label>
          Dictation key
          <span class="row">
            <input type={show ? 'text' : 'password'} value={form.password} onInput={(e) => setForm({ ...form, password: (e.currentTarget as HTMLInputElement).value })} autocomplete="off" autocapitalize="off" spellcheck={false} />
            <button type="button" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
          </span>
        </label>
        <p class="buttons">
          <button type="submit" class="primary">Save</button>
          <button type="button" onClick={tryIt} disabled={trying || !form.password.trim()}>{trying ? 'Trying…' : 'Try it'}</button>
        </p>
        {said && <p class={said.ok ? 'ok' : 'error'} role="status">{said.text}</p>}
      </form>
    </>
  );
}
