import { COMMON, MAIN } from './common';
import { STORM } from './storm';
import { rainCorridorDefines } from './rcFlags'; // rainCorridor

export { BLIT_FRAGMENT, VERTEX_SHADER } from './common';

/** One past the highest world number. 4 was Orbital Horizon (retired) and is not used again. */
export const WORLD_COUNT = 18;

/**
 * Each world's shader text is its own chunk, fetched the first time the world is wanted
 * (the four postcards share one). Nothing is fetched in Audio only: the renderer asks only
 * when it is about to build a program.
 */
type Source = (world: number) => string;
const loaded = new Map<number, Source>();
const pending = new Map<number, Promise<boolean>>();

function chunk(world: number): Promise<Source> {
  if (world >= 0 && world < 4) return import('./postcards').then((m) => (w: number) => COMMON + STORM + m.POSTCARDS[w] + MAIN(m.POSTCARD_FN[w]));
  switch (world) {
    case 5: return import('./range').then((m) => () => COMMON + STORM + m.RANGE + MAIN('renderRange'));
    case 6: return import('./cloudSea').then((m) => () => COMMON + STORM + m.CLOUD_SEA + MAIN('renderCloudSea'));
    case 7: return import('./nightTrain').then((m) => () => COMMON + STORM + m.NIGHT_TRAIN + MAIN('renderNightTrain'));
    case 8: return import('./deepField').then((m) => () => COMMON + STORM + m.DEEP_FIELD + MAIN('renderDeepField'));
    case 9: return import('./rainCorridor').then((m) => () => COMMON + STORM + rainCorridorDefines() + m.RAIN_CORRIDOR + MAIN('renderRainCorridor')); // rainCorridor: Low Power variant
    case 11: return import('./visaWindow').then((m) => () => COMMON + STORM + m.VISA_WINDOW + MAIN('renderVisaWindow')); // visaWindow
    case 12: return import('./deskInbox').then((m) => () => COMMON + STORM + m.DESK_INBOX + MAIN('renderDeskInbox')); // deskInbox
    case 13: return import('./residence').then((m) => () => COMMON + STORM + m.RESIDENCE + MAIN('renderResidence')); // residence
    case 14: return import('./packout').then((m) => () => COMMON + STORM + m.PACKOUT + MAIN('renderPackout')); // packout
    case 15: return import('./poolside').then((m) => () => COMMON + STORM + m.POOLSIDE + MAIN('renderPoolside')); // poolside
    case 17: return import('./borderPost').then((m) => () => COMMON + STORM + m.BORDER_POST + MAIN('renderBorderPost')); // v6: Desert Acoustic
    case 16: return import('./farStation').then((m) => () => COMMON + STORM + m.FAR_STATION + MAIN('renderFarStation')); // farStation
    default: return import('./pixelForest').then((m) => () => COMMON + STORM + m.PIXEL_FOREST + MAIN('renderPixelForest'));
  }
}

/** The key a world's chunk is kept under (the postcards share one). */
const key = (world: number): number => (world >= 0 && world < 4 ? 0 : world >= 5 && world < WORLD_COUNT ? world : 10);

/** True once the world's shader text is here and buildFragmentShader can be called. */
export function worldShaderReady(world: number): boolean {
  return loaded.has(key(world));
}

/**
 * Fetch a world's shader text. Resolves true once it is here, false if the fetch failed (offline before
 * the chunk was ever cached); a later call tries again.
 */
export function loadWorldShader(world: number): Promise<boolean> {
  const k = key(world);
  if (loaded.has(k)) return Promise.resolve(true);
  let p = pending.get(k);
  if (!p) {
    p = chunk(world).then(
      (src) => {
        loaded.set(k, src);
        pending.delete(k);
        return true;
      },
      () => {
        pending.delete(k);
        return false;
      }
    );
    pending.set(k, p);
  }
  return p;
}

/** Assembles the fragment shader for a single world (index as in WORLD_INDEX); its chunk must be loaded. */
export function buildFragmentShader(world: number): string {
  const src = loaded.get(key(world));
  if (!src) throw new Error(`world ${world}: shader not loaded`);
  return src(world);
}
