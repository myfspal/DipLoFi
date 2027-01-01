/**
 * v5 WO-0.2: "Copy diagnostics" in the guide's Trouble? section, and the bug report links.
 *
 * Plain text, shown in full before it is copied, under 1,500 characters. It holds what reproduces a
 * problem: the version, the browser, the audio and graphics state, the station, the world and the
 * settings, and (unless the box is unticked) the cable code, which is random, says nothing about the
 * listener and is the most useful thing for a musical bug. Never: pouch names, typed text, the page
 * address, the share link or anything from the Passport. Nothing is sent anywhere: the listener copies
 * it, or opens a pre-filled report on GitHub or in their own mail app and sends it themselves.
 */
import { DEFAULT_SPACE_LAYERS, GENRES, isSpa, SPACE_LAYER_ORDER, WORLDS, type AppState } from '../state';
import { versionLabel, APP_VERSION } from '../version';

export interface DiagnosticsSources {
  state: AppState;
  audio: { state: string; sampleRate: number; baseLatencyMs: number | null; outputLatencyMs: number | null; session: string | null };
  glRenderer: string | null;
}

export interface DiagnosticsOptions {
  includeCode: boolean;
  /** the graphics card's full name; otherwise only its maker */
  fullRenderer: boolean;
}

/** The maker of a graphics card from the browser's name for it: enough to group reports, never the model. */
export function rendererClass(r: string | null): string {
  if (!r) return 'none';
  const s = r.toLowerCase();
  if (/swiftshader|llvmpipe|software|basic render/.test(s)) return 'software';
  if (/apple/.test(s)) return 'apple';
  if (/intel/.test(s)) return 'intel';
  if (/nvidia|geforce|quadro|rtx/.test(s)) return 'nvidia';
  if (/amd|radeon|ati /.test(s)) return 'amd';
  if (/adreno|qualcomm/.test(s)) return 'adreno';
  if (/mali/.test(s)) return 'mali';
  if (/powervr|img /.test(s)) return 'powervr';
  return 'other';
}

/** The platform, coarsely: ios, android, mac, win, linux or other. */
export function platformClass(ua = navigator.userAgent, touch = navigator.maxTouchPoints): string {
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && touch > 1)) return 'ios'; // iPadOS reports itself as a Mac
  if (/android/i.test(ua)) return 'android';
  if (/macintosh|mac os x/i.test(ua)) return 'mac';
  if (/windows/i.test(ua)) return 'win';
  if (/linux|cros/i.test(ua)) return 'linux';
  return 'other';
}

/** How the page is shown: installed app, a browser tab, or the Mini player window. */
export function displayClass(): string {
  if ((window as Window & { documentPictureInPicture?: { window: Window | null } }).documentPictureInPicture?.window) return 'pip';
  try {
    if (window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone) return 'standalone';
  } catch {
    /* old browser */
  }
  return 'browser';
}

/** The browser's name and major version, from the user-agent string (no client hints: nothing extra is asked for). */
export function browserLabel(ua = navigator.userAgent): string {
  const m =
    /(Edg|OPR|SamsungBrowser|Firefox|FxiOS|CriOS|Chrome)\/(\d+)/.exec(ua) ||
    (/Safari\//.test(ua) && /Version\/(\d+(?:\.\d+)?)/.exec(ua) ? ['', 'Safari', /Version\/(\d+(?:\.\d+)?)/.exec(ua)![1]] : null);
  const names: Record<string, string> = { Edg: 'Edge', OPR: 'Opera', SamsungBrowser: 'Samsung Internet', FxiOS: 'Firefox (iOS)', CriOS: 'Chrome (iOS)' };
  const os =
    /OS (\d+[_.]\d+)/.exec(ua)?.[1]?.replace('_', '.') ?? /Android (\d+(?:\.\d+)?)/.exec(ua)?.[1] ?? /Mac OS X (\d+[_.]\d+)/.exec(ua)?.[1]?.replace('_', '.') ?? /Windows NT (\d+\.\d+)/.exec(ua)?.[1] ?? '';
  return `${m ? `${names[m[1]] ?? m[1]} ${m[2]}` : 'unknown browser'} on ${platformClass(ua)}${os ? ` ${os}` : ''}`;
}

const pct = (v: number) => `${Math.round(v * 100)}%`;
const onOff = (v: boolean) => (v ? 'on' : 'off');

export function buildDiagnostics(src: DiagnosticsSources, opts: DiagnosticsOptions): string {
  const { state, audio } = src;
  const c = state.config;
  const g = GENRES[c.genre];
  let reduced = false;
  try {
    reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    /* old browser */
  }
  const v6Parts: string[] = [];
  if (c.genre === 'desert') v6Parts.push(`voices ${c.desertVoice ?? 'journey'}`);
  if (c.genre === 'ambient') {
    const lab = { ...DEFAULT_SPACE_LAYERS, ...(c.spaceLayers ?? {}) };
    const on = SPACE_LAYER_ORDER.filter((id) => lab[id]);
    v6Parts.push(`lab ${on.length ? on.join(',') : 'none'}`);
  }
  if (c.genre === 'zen') v6Parts.push(`mood ${isSpa(c) ? 'spa' : 'temple'}`);
  if (c.genre !== 'desert' && c.genre !== 'ambient' && c.choirVoice && c.choirVoice !== 'classic') v6Parts.push(`choir ${c.choirVoice}`);
  const lines = [
    versionLabel(),
    `Build: ${__DIPLOFI_ANALYTICS__ ? 'myfspal.com' : 'standalone'}`,
    `Browser: ${browserLabel()}`,
    `Display: ${displayClass()}, ${window.innerWidth}x${window.innerHeight} at ${Math.round((window.devicePixelRatio || 1) * 100) / 100}x`,
    `Audio: ${audio.state}${audio.sampleRate ? `, ${audio.sampleRate} Hz` : ''}${audio.baseLatencyMs !== null ? `, base latency ${audio.baseLatencyMs} ms` : ''}${audio.outputLatencyMs !== null ? `, output ${audio.outputLatencyMs} ms` : ''}, session ${audio.session ?? 'n/a'}`,
    `Graphics: ${opts.fullRenderer && src.glRenderer ? src.glRenderer.slice(0, 120) : rendererClass(src.glRenderer)}`,
    `Station: ${g.name} (${c.genre}), ${state.isPlaying ? 'playing' : 'paused'}${state.muted ? ', muted' : ''}${state.taskingId ? `, tasking ${state.taskingId}` : ''}`,
    `World: ${WORLDS[c.world]?.name ?? c.world} (${c.world}), ${c.timeOfDay}, ${c.weather}`,
    `Settings: Laptop saver ${onOff(c.lowPower)}, Audio only ${onOff(state.audioOnly)}, reduced motion ${reduced ? 'yes' : 'no'}, volume ${pct(state.volume)}, Energy ${pct(c.energy)}, Journey ${pct(c.journey)}, Tempo ${Math.round(c.bpm)}${v6Parts.length ? `, ${v6Parts.join(', ')}` : ''}`,
    `Sprint: ${state.timer.running ? `${state.timer.mode}, ${state.timer.focusMinutes}/${state.timer.breakMinutes}` : 'not running'}; Quiet hours ${onOff(state.quietHours.active)}`,
  ];
  if (opts.includeCode) lines.push(`Cable code: ${c.seed}`);
  return lines.join('\n').slice(0, 1500);
}

/** The repository's issue form, pre-filled with the diagnostics (.github/ISSUE_TEMPLATE/bug.yml). */
export const REPO_URL = 'https://github.com/myfspal/DipLoFi';
export function githubIssueUrl(diag: string): string {
  const q = new URLSearchParams({ template: 'bug.yml', title: `v${APP_VERSION}: `, diagnostics: diag });
  return `${REPO_URL}/issues/new?${q.toString()}`;
}

/**
 * The address problem reports go to by e-mail: myFSpal's own alias, never a .gov address (owner, 18 Dec 2026).
 * Set it to '' to hide the Email link again.
 */
export const REPORT_EMAIL = 'hello@myfspal.com';
export function mailtoUrl(diag: string): string {
  const subject = `DipLoFi v${APP_VERSION} problem`;
  const body = `What happened, and what you expected:\n\n\n---\n${diag}\n`;
  return `mailto:${REPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
