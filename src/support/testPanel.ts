/**
 * The review build's test panel (DIPLOFI_TEST=1, see vite.config.ts): pick any encounter and see it now, instead
 * of waiting minutes for it, or for the 1-in-25 roll. It changes to the encounter's scene, sets an hour and weather
 * in which it can happen (the listener's own, when they will do), starts the music if it is off, and begins it.
 *
 * Every other build leaves this file out altogether. For that reason it reaches into the scenes' private parts with
 * bracket access rather than asking them for hooks: nothing in the app itself knows that it exists.
 */
import type { DipLoFiAudioEngine } from '../audio/engine';
import { thunderWeather } from '../audio/thunder';
import { ENCOUNTER_IDS, RARE, type RareId } from '../encounters';
import type { Passport } from '../passport';
import { WORLDS, type DipLoFiConfig, type Store, type TimeOfDayId, type WeatherId, type WorldId } from '../state';
import type { DipLoFiUI } from '../ui/components';
import { BP_SPECS } from '../visuals/borderPost';
import type { FeKind } from '../visuals/fsEncounters';
import { SCENE_EVENTS, type EventWorld } from '../visuals/sceneEvents';
import { WORLD_INDEX, type WorldRenderer } from '../visuals/renderer';
import { SD_BOX, SD_FLAG, SD_MOLD, SD_MUG, SD_POUCH, SD_SUITCASE, SD_TRANSFORMER } from '../visuals/spaceDrift';
import { POOL_BOX, POOL_FIREWORKS, POOL_SUNBATHER } from '../visuals/poolside';
import { RANGE_FIREWORKS, RANGE_LAUNCH } from '../visuals/rangeSky';

interface Deps { store: Store; renderer: WorldRenderer; audio: DipLoFiAudioEngine; view: DipLoFiUI; passport: Passport }

/** The encounter ids' first part, and the scene that shows them. */
const SCENES: Readonly<Record<string, WorldId>> = {
  woods: 'pixelForest', space: 'deepField', range: 'endlessRange', pool: 'poolside', neon: 'neonCity', far: 'farStation', border: 'borderPost',
  window: 'studyWindow', train: 'nightTrain', residence: 'residence', corridor: 'rainCorridor', visa: 'visaWindow', packout: 'packout',
};

/** The panel's own, which the Passport does not file: one long story's chapters, the station's shadow, a corner of the avenue, the boats and camps, and the thunder. */
const EXTRAS: Readonly<Record<string, WorldId>> = {
  'sky:coast': 'cloudSea', 'sky:front': 'cloudSea', 'sky:mountains': 'cloudSea', 'sky:dawn': 'cloudSea', 'far:shadow': 'farStation', 'avenue:corner': 'rainCorridor',
  'water:boats': 'endlessRange', 'water:camp': 'endlessRange', thunder: 'studyWindow',
};
const SKY_KIND: Readonly<Record<string, number>> = { 'sky:coast': 1, 'sky:front': 2, 'sky:mountains': 3, 'sky:dawn': 4 };

/** Endless Range's boats and camps are part of the land, not events: a country and a point on the flight with some just ahead. */
const FLEETS: Readonly<Record<string, readonly [code: string, z: number]>> = { 'water:boats': ['boats18', 25], 'water:camp': ['camp8', 33.5] };

const SPACE: Readonly<Record<string, number>> = { box: SD_BOX, mold: SD_MOLD, suitcase: SD_SUITCASE, pouch: SD_POUCH, flag: SD_FLAG, mug: SD_MUG, transformer: SD_TRANSFORMER };
const POOL: Readonly<Record<string, number>> = { sunbather: POOL_SUNBATHER, box: POOL_BOX, fireworks: POOL_FIREWORKS };

/** Ids whose own word does not say enough. */
const LABELS: Readonly<Record<string, string>> = {
  thunder: 'Distant thunder', 'sky:coast': 'Coast', 'sky:front': 'Weather front', 'sky:mountains': 'Mountains', 'sky:dawn': 'Far dawn',
  'far:shadow': 'The shadow', 'far:ringglint': 'Ring glint', 'far:codel': 'CODEL',
  'woods:border': 'Border crossing', 'woods:bird': 'Messenger bird',
  'space:box': 'Moving box', 'space:mold': 'Box marked for mold', 'space:flag': 'Rock with a flag', 'range:launch': 'Rocket launch',
  'border:papers': 'Papers, please', 'border:flags': 'Flags lowered', 'border:consular': 'Consular case', 'border:sandstorm': 'Dust storm',
  'border:shift': 'Shift change', 'border:tea': 'Tea at the line', 'border:milkyway': 'Milky Way', 'border:plow': 'Snowplow',
  'pool:box': 'PCS box', 'pool:sunbather': 'Courier on a paddle board', 'neon:airship': 'Airship',
  'window:plane': 'Paper plane', 'train:diner': 'Dining car', 'residence:flicker': 'Lights dip', 'residence:dance': 'Two people dancing',
  'avenue:corner': 'Turn a corner', 'water:boats': 'Fishing boats', 'water:camp': 'Lit camp', 'corridor:nationalday': 'National Day', 'corridor:noodles': 'Noodle stall', 'visa:polisher': 'Floor polisher', 'visa:child': 'Child with a drawing',
  'visa:cello': 'Cellist', 'packout:card': 'Card under the door',
  'rare:pigeon': 'Pigeon', 'rare:visaCourier': 'Courier in the line', 'rare:inboxBurnBag': 'Courier with a burn bag', 'rare:bottle': 'Message in a bottle',
  'rare:answer': 'Answering light', 'rare:alien': 'Unidentified vessel', 'rare:windowCourier': 'Courier across the way', 'rare:trainTunnel': 'Tunnel',
  'rare:packoutCourier': 'Courier about box 42',
};

const label = (id: string): string => {
  const named = LABELS[id];
  if (named) return named;
  const w = id.slice(id.indexOf(':') + 1).replace(/([A-Z])/g, ' $1').toLowerCase();
  return w[0].toUpperCase() + w.slice(1);
};

const sceneOf = (id: string): WorldId => (id.startsWith('rare:') ? RARE[id.slice(5) as RareId] : EXTRAS[id] ?? SCENES[id.split(':')[0]]);

const HOURS: readonly TimeOfDayId[] = ['dawn', 'golden', 'twilight', 'midnight'];
const SKIES: readonly WeatherId[] = ['clear', 'rain', 'mist', 'starlight'];

/** For the scenes that keep their rules in code rather than in a table: the hours and the weather each can happen in. */
const NEEDS: Readonly<Record<string, { hours?: readonly TimeOfDayId[]; rain?: boolean }>> = {
  'woods:inn': { hours: ['twilight', 'midnight'] }, 'woods:paperLanterns': { hours: ['midnight'] },
  'woods:delivery': { hours: ['golden', 'dawn'] }, 'woods:duckConvoy': { hours: ['golden', 'dawn', 'twilight'] },
  'woods:shelter': { rain: true }, 'woods:steppingStones': { rain: true },
  'range:launch': { rain: false }, 'range:fireworks': { hours: ['midnight'], rain: false },
  'pool:sunbather': { hours: ['golden', 'dawn'], rain: false }, 'pool:box': { rain: false }, 'pool:fireworks': { hours: ['midnight', 'twilight'], rain: false },
  'rare:visaCourier': { hours: ['golden', 'dawn', 'twilight'] }, thunder: { rain: true },
  'far:shadow': { hours: ['golden', 'dawn'] }, // only in sunlight
  'water:boats': { hours: ['midnight', 'twilight'], rain: false }, 'water:camp': { hours: ['midnight', 'twilight'], rain: false }, // lamps are lit after dark
};

/** Can it happen at this hour, in this weather? */
function fits(id: string, hour: TimeOfDayId, sky: WeatherId): boolean {
  const td = HOURS.indexOf(hour);
  const rain = sky === 'rain';
  const event = SCENE_EVENTS[sceneOf(id) as EventWorld]?.find((e) => e.id === id);
  if (event) return event.ok({ td, rain });
  const crossing = Object.values(BP_SPECS).find((s) => s.id === id);
  if (crossing) return crossing.ok({ td, snow: rain, mist: sky === 'mist' });
  const need = NEEDS[id];
  return (!need?.hours || need.hours.includes(hour)) && (need?.rain === undefined || need.rain === rain);
}

/** The hour and weather to show it in: what is set now if that will do, else the nearest change that will. */
export function conditions(id: string, now: { timeOfDay: TimeOfDayId; weather: WeatherId }): { timeOfDay: TimeOfDayId; weather: WeatherId } | null {
  const hours = [now.timeOfDay, ...(NEEDS[id]?.hours ?? HOURS)];
  const skies = [now.weather, ...SKIES];
  for (const weather of skies) for (const timeOfDay of hours) if (fits(id, timeOfDay, weather)) return { timeOfDay, weather };
  return null;
}

/** Everything the panel can play, scene by scene. */
export const TESTABLE: readonly string[] = [...Object.keys(EXTRAS), ...ENCOUNTER_IDS];

/**
 * Above the Weather: a chapter of the flight begins now instead of up to 40 minutes in. The deck chapters start four
 * minutes' flying ahead, so once one is under way it is moved to where the aircraft already is; the weather front
 * stops short of its wall, which then crosses about a minute later. The far dawn still rises over six minutes.
 */
function beginChapter(kind: number, R: WorldRenderer): boolean {
  const story = R['csStory'];
  if (!story || !story['seed']) return false;
  const i = story['idx'];
  const planned = story['chapter'](i);
  if (planned.kind !== kind || planned.start > story.sessionSec) {
    const like = [0, 1, 2, 3].map((n) => story['chapter'](n)).find((c) => c.kind === kind) ?? planned;
    story['list'][i] = { ...like, kind, start: story.sessionSec };
    story['act'] = -1;
    return false;
  }
  if (story['act'] < 0) return false; // its shader is still being built
  const ahead = story['zS'] - R['journey'].cloudSeaZ;
  const move = ahead - (kind === 2 ? -18 : -12);
  if (kind !== 4 && move > 0) { story['zS'] -= move; story['zE'] -= move; }
  return true;
}

/** Begins it. False: the scene is not ready for it yet, so ask again shortly. */
function begin(id: string, { renderer: R, audio }: Deps): boolean {
  const still = R['reducedMotion'];
  const [group, name] = id.split(':');

  if (id === 'thunder') {
    const thunder = audio['thunder'];
    if (!thunder || !audio.playing) return false;
    thunder.strike();
    return true;
  }
  if (id === 'rare:inboxBurnBag') {
    if (!R['desk']['desk'] || !audio.playing) return false;
    R.deskForceCourier();
    return true;
  }
  if (sceneOf(id) === 'rainCorridor') {
    const turns = R['journey'].rcTurns;
    const away = turns['bZ'] - turns['lastZ']; // blocks to the crossroads that is laid
    if (id === 'avenue:corner') {
      if (R['ev'].active.id || R['rcMot'].uni[0] > 0) return false; // as in the app: a corner never cuts an encounter short
      if (!turns.planned) { turns['nextAt'] = 0; return false; } // laid on the next frame
      if (away > 14) turns['bZ'] = Math.ceil(turns['lastZ']) + 14; // about 20 s off instead of a minute and a half
      return true;
    }
    if (turns.planned) {
      // nothing else plays through a corner: one still far off is put back until afterwards, a near one is flown first
      if (away < 16) return false;
      turns['bZ'] = 1e9;
      turns['nextAt'] = 0;
    }
  }
  if (FLEETS[id]) {
    const [code, z] = FLEETS[id];
    R['beginTransition']();
    R['journey'].setSeed(code); // the scene's country only: the listener's cable code and music stay as they are
    R['journey']['rangeZ'] = z;
    return true;
  }
  const event = SCENE_EVENTS[sceneOf(id) as EventWorld]?.find((e) => e.id === id);
  if (event) {
    R['ev'].cancel();
    R['ev']['start'](event, still);
    return true;
  }
  const crossing = Object.entries(BP_SPECS).find(([, s]) => s.id === id);
  if (crossing) {
    R['bp'].cancel();
    R['bp']['start'](Number(crossing[0]), still);
    return true;
  }
  if (id === 'rare:motorcade') { R['ev'].cancel(); R['rcMot'].force(); return true; }
  if (id === 'rare:visaCourier') {
    // the line makes way: everyone waiting goes, the courier is next through the door and the next one called
    const desk = R.vwDesk;
    for (const p of desk['people']) if (p.slot > 0) p.gone = true;
    desk.courierArmed = true;
    desk['arriveIn'] = 0;
    desk['phase'] = 'serving';
    desk['timer'] = 6;
    return true;
  }
  if (sceneOf(id) === 'farStation') {
    R['fsEnc'].cancelShadow();
    if (id === 'far:shadow') { R['fsEnc']['cur'] = null; R.fsForceShadow(); } else R.fsForce(name as FeKind);
    return true;
  }
  if (sceneOf(id) === 'pixelForest') {
    const woods = R['pfWalker']?.enc;
    if (!woods) return false;
    woods.freshVisit();
    woods.armRare(name as Parameters<typeof woods.armRare>[0]);
    woods['nextAt'] = 0;
    return true;
  }
  if (group === 'space') {
    const clock = R['sd']?.clock;
    if (!clock) return false;
    clock.cur = null;
    clock.next = SPACE[name];
    clock.nextAt = clock.sec;
    return true;
  }
  if (group === 'range') { R['rangeEv'].force(name === 'fireworks' ? RANGE_FIREWORKS : RANGE_LAUNCH); return true; }
  if (group === 'pool') { R.poolForce(POOL[name]); return true; }
  if (group === 'neon') { R.neonForce(); return true; }
  if (group === 'sky') return beginChapter(SKY_KIND[id], R);
  return false;
}

const STYLE = `
.testp { position: fixed; left: 12px; top: calc(12px + env(safe-area-inset-top)); z-index: 40; font: 13px/1.4 var(--font-sans); color: var(--ink-primary); }
.testp button, .testp select { font: inherit; color: inherit; min-height: 36px; border-radius: var(--radius-sm); border: 1px solid var(--hairline-strong); background: var(--night-2); padding: 0 12px; }
.testp button { cursor: pointer; }
.testp-bar { display: flex; flex-wrap: wrap; gap: 8px; max-width: calc(100vw - 24px); }
.testp-open { text-align: left; }
.testp button:hover { background: var(--night-3); }
.testp-box { width: min(280px, calc(100vw - 24px)); box-sizing: border-box; padding: 12px; border-radius: var(--radius-md); border: 1px solid var(--hairline-strong); background: var(--surface); box-shadow: var(--shadow-float); }
.testp-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; font-weight: 600; }
.testp-box select { width: 100%; }
.testp-row { display: flex; gap: 8px; margin: 8px 0; }
.testp-row .testp-go { flex: 1; background: var(--brass); color: var(--brass-ink); border-color: transparent; font-weight: 600; }
.testp-row .testp-go:hover { background: var(--brass-bright); }
.testp-say { min-height: 2.8em; margin: 0; color: var(--ink-secondary); }
.testp [hidden] { display: none; }
/* a phone's toast and stamp chip come in at the top: clear of both */
@media (max-width: 760px) { .testp { top: calc(144px + env(safe-area-inset-top)); } }
`;

/** The sharpness switch: the most pixels drawn per screen point. The app's own limit is 1.5; the others are there to compare. */
const SHARPNESS: readonly (readonly [name: string, cap: number])[] = [['as now', 1.5], ['softer', 1.2], ['softest', 1]];

const GIVE_UP_MS = 45_000;
/** A corner first lets the encounter on now finish, up to about a minute. */
const GIVE_UP_CORNER_MS = 110_000;

export function initTestPanel(deps: Deps): void {
  const { store, renderer: R, view, passport } = deps;
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: STYLE }));

  const root = document.createElement('div');
  root.className = 'testp';
  root.innerHTML = `<div class="testp-bar"><button type="button" class="testp-open" aria-expanded="false">Test</button><button type="button" class="testp-skip" hidden>Next</button><button type="button" class="testp-sharp"></button></div>
<section class="testp-box" aria-label="Test panel" hidden>
<div class="testp-head"><span>Test an encounter</span><button type="button" class="testp-close">Close</button></div>
<select aria-label="Encounter"></select>
<div class="testp-row"><button type="button" class="testp-go">Play it now</button><button type="button" class="testp-next">Next one</button></div>
<p class="testp-say" role="status"></p></section>`;
  document.body.appendChild(root);
  const $ = <T extends HTMLElement>(q: string): T => root.querySelector<T>(q)!;
  const open = $('.testp-open');
  const bar = $('.testp-bar');
  const box = $('.testp-box');
  const list = $<HTMLSelectElement>('select');
  /** `short` goes on the small bar that is left once the panel is out of the scene's way. */
  const say = (text: string, short: string): void => { $('.testp-say').textContent = text; open.textContent = `Test · ${short}`; };

  for (const world of Object.keys(WORLDS) as WorldId[]) {
    const ids = TESTABLE.filter((id) => id !== 'thunder' && sceneOf(id) === world);
    if (!ids.length) continue;
    const group = document.createElement('optgroup');
    group.label = WORLDS[world].name;
    for (const id of ids) group.append(new Option(label(id) + (id.startsWith('rare:') ? ' (very rare)' : ''), id));
    list.append(group);
  }
  list.prepend(new Option(`${label('thunder')} (any scene with rain)`, 'thunder'));
  list.selectedIndex = 0;

  const show = (on: boolean): void => {
    box.hidden = !on;
    bar.hidden = on;
    open.setAttribute('aria-expanded', String(on));
    (on ? list : open).focus({ preventScroll: true });
  };
  open.addEventListener('click', () => show(true));
  $('.testp-close').addEventListener('click', () => show(false));

  const sharp = $<HTMLButtonElement>('.testp-sharp');
  let level = 0;
  const bounds = R['scaleBounds'].bind(R);
  R['scaleBounds'] = () => {
    const b = bounds();
    const max = Math.min(b.max, SHARPNESS[level][1]);
    return { ...b, max, start: Math.min(b.start, max) };
  };
  const nameSharp = (): void => { sharp.textContent = `Sharpness: ${SHARPNESS[level][0]}`; };
  nameSharp();
  sharp.addEventListener('click', () => {
    level = (level + 1) % SHARPNESS.length;
    nameSharp();
    R['resetScale']();
    R['setScale'](R['scaleBounds']().max, performance.now()); // the difference at once; a phone that can't keep up still lowers it
  });

  let playing = '';
  /** The listener's own background, while the thunder has turned the rain on; the next encounter puts it back. */
  let ownSound: Pick<DipLoFiConfig, 'ambienceMode' | 'rain'> | null = null;
  let timer = 0;
  /** The boats and camps are shown in a country of their own. */
  let borrowed = false;
  // what is filed in the Passport has been plainly seen
  const file = passport.encountered.bind(passport);
  passport.encountered = (id) => {
    if (id === playing) say(`${label(id)}: on screen, and filed in the Passport.`, `${label(id)}: seen`);
    return file(id);
  };

  const play = (id: string): void => {
    window.clearTimeout(timer);
    playing = '';
    const now = store.get().config;
    if (borrowed) { R['journey'].setSeed(now.seed); borrowed = false; } // back to the listener's own country
    const patch: Partial<DipLoFiConfig> = { skyDrift: false, ...(ownSound ?? {}) };
    let world = sceneOf(id);
    if (id === 'thunder') {
      ownSound ??= { ambienceMode: now.ambienceMode, rain: now.rain };
      Object.assign(patch, { ambienceMode: 'rain', rain: Math.max(0.5, now.rain) });
      if (thunderWeather({ ...now, ...patch, weather: 'rain' })) world = now.world;
    } else ownSound = null;
    const when = conditions(id, now);
    if (!when) { say(`${label(id)}: no hour or weather suits it.`, `${label(id)}: can’t play`); return; }
    if (store.get().audioOnly) store.updateUI({ audioOnly: false });
    store.updateConfig({ ...patch, ...when, world });
    if (!store.get().isPlaying) void view.togglePlayback();
    say(`${label(id)}: getting ${WORLDS[world].name} ready.`, `${label(id)}: loading`);
    $('.testp-skip').hidden = false;
    if (!box.hidden) show(false); // out of the way of what it is about to show

    const from = performance.now();
    const index = WORLD_INDEX[world];
    const attempt = (): void => {
      const drawn = R['activeWorld'] === index && !!R['programs'].get(index) && R['skySettled'];
      if (drawn && begin(id, deps)) {
        playing = id;
        borrowed = id in FLEETS;
        const stillOnly = R['reducedMotion'] && !(id in FLEETS) && (world === 'poolside' || world === 'neonCity' || world === 'endlessRange');
        if (stillOnly) say(`${label(id)} never plays while your device asks for reduced motion.`, `${label(id)}: needs motion`);
        else say(`${label(id)}: started, ${when.timeOfDay === 'golden' ? 'golden hour' : when.timeOfDay}, ${when.weather}. ${id === 'sky:dawn' ? 'It rises slowly, over about six minutes.' : id === 'avenue:corner' ? 'The corner is about 20 seconds ahead.' : id in FLEETS ? 'They are just ahead.' : 'It can take up to a minute to come into view.'}`, `${label(id)}: started`);
        return;
      }
      if (drawn && id === 'avenue:corner' && R['ev'].active.id) say('Turn a corner: waiting for the encounter on now to finish.', 'Turn a corner: waiting');
      if (performance.now() - from > (id === 'avenue:corner' ? GIVE_UP_CORNER_MS : GIVE_UP_MS)) { say(`${label(id)} did not start. Is the scene showing and the music on?`, `${label(id)}: did not start`); show(true); return; }
      timer = window.setTimeout(attempt, 200);
    };
    timer = window.setTimeout(attempt, 200);
  };
  $('.testp-go').addEventListener('click', () => play(list.value));
  const next = (): void => {
    list.selectedIndex = (list.selectedIndex + 1) % list.length;
    play(list.value);
  };
  $('.testp-next').addEventListener('click', next);
  $('.testp-skip').addEventListener('click', next);
}
