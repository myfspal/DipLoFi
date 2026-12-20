import type { GenreId } from '../../state';
import type { StationBarInfo, StationHooks, Tone } from '../styles';
import type { StationStep } from './bossa';

/**
 * v6: station engines that load on first use instead of shipping inside the page's own script.
 *
 * Café Jazz and PCS Packout are the two biggest station files (a whole combo, a whole house of
 * strings), and the four v6 stations are new code nobody needs until they tune in. Each is its own
 * chunk, fetched from the page's own origin the first time its station is picked (the offline
 * worker precaches them, so they work with the network cable out). The sequencer waits for a
 * station's chunk before its first bar (Sequencer.holding), so a piece never starts without its band.
 *
 * Everything that decides *what* is played (forms, chords, chapter tempo) stays in the always-loaded
 * files, so a cable code composes the same notes whether or not its station's chunk is in yet.
 */

/** What a v6 station module exports. */
export interface StationModule {
  hooks: StationHooks;
  step?: (s: StationStep) => void;
}

const LOADERS = {
  jazz: () => import('./jazz'),
  packout: () => import('./packout'),
  chamber: () => import('./chamber'),
  desert: () => import('./desert'),
  amapiano: () => import('./amapiano'),
  binaural: () => import('./binaural'),
};

export type LazyStationId = keyof typeof LOADERS;
type Loaded = { [K in LazyStationId]: Awaited<ReturnType<(typeof LOADERS)[K]>> };

const mods: Partial<Loaded> = {};
const pending: Partial<Record<LazyStationId, Promise<void>>> = {};

export const isLazyStation = (g: GenreId): g is LazyStationId => Object.prototype.hasOwnProperty.call(LOADERS, g);

/** True when the station needs no chunk, or its chunk is in. */
export function stationReady(g: GenreId): boolean {
  return !isLazyStation(g) || mods[g] !== undefined;
}

/** The station's module, once loaded (undefined before). */
export function stationModule<K extends LazyStationId>(g: K): Loaded[K] | undefined {
  return mods[g] as Loaded[K] | undefined;
}

/** Loads a station's chunk (once; a failed load can be tried again). */
export function loadStation(g: GenreId): Promise<void> {
  if (!isLazyStation(g)) return Promise.resolve();
  if (mods[g]) return Promise.resolve();
  const p = pending[g] ?? (pending[g] = LOADERS[g]().then(
    (m) => { (mods as Record<string, unknown>)[g] = m; },
    (err) => { delete pending[g]; throw err; },
  ));
  return p;
}

/** Every lazy station (the offline audit, and an idle page warming up). */
export function preloadStations(): Promise<void> {
  return Promise.all((Object.keys(LOADERS) as LazyStationId[]).map((g) => loadStation(g).catch(() => undefined))).then(() => undefined);
}

/** A v6 station's module, typed as one. */
const v6 = (g: 'chamber' | 'desert' | 'amapiano' | 'binaural'): StationModule | undefined => stationModule(g) as StationModule | undefined;

/**
 * StationHooks that hand every call to a v6 station's module once it is in. Before that (it never
 * plays then: the sequencer holds) a layer is passed through and a tone is swallowed.
 */
export function lazyHooks(g: 'chamber' | 'desert' | 'amapiano' | 'binaural', ownSectionFx = true): StationHooks {
  return {
    out: (ctx, layer, out) => v6(g)?.hooks.out?.(ctx, layer, out) ?? out,
    wet: (ctx, layer, out, wet) => v6(g)?.hooks.wet?.(ctx, layer, out, wet) ?? wet,
    bar: (info: StationBarInfo) => v6(g)?.hooks.bar?.(info),
    tone: (ctx, tone: Tone, out, midi, time, dur, vel, pan, damp) => {
      const m = v6(g);
      return m ? m.hooks.tone?.(ctx, tone, out, midi, time, dur, vel, pan, damp) ?? false : true;
    },
    bus: (ctx, id, out) => v6(g)?.hooks.bus?.(ctx, id, out) ?? out,
    layers: (ctx, cfg) => v6(g)?.hooks.layers?.(ctx, cfg),
    teardown: (ctx) => v6(g)?.hooks.teardown?.(ctx),
    ownSectionFx,
  };
}

/** A v6 station's per-step voices, once its module is in. */
export function lazyStep(g: 'chamber' | 'desert' | 'amapiano' | 'binaural'): (s: StationStep) => void {
  return (s) => v6(g)?.step?.(s);
}
