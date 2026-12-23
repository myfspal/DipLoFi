/**
 * Every encounter a scene can show, by id, and the very rare ones.
 *
 * The Passport files each id the first time it is seen (never how to earn it), so this list is the
 * single source of what counts. Ids are `world:kind`; never rename one, or a filed encounter is lost.
 *
 * Very rare encounters (owner, 14 Dec 2026): one roll per page load, 1 in 25. On a hit one rare
 * encounter not yet seen is armed for this visit (any of them once all have been seen) and its scene
 * plays it the next time it would have shown an encounter, a few minutes after the world is opened.
 * Nothing is armed on a miss, and nothing carries over to the next load.
 */

import type { WorldId } from './state';

export const WOODS_KINDS = ['border', 'inn', 'relay', 'ferry', 'toll', 'shelter', 'sheep', 'bird', 'crossroads', 'teaCart', 'fallenLog', 'sealRepress', 'carriage', 'delivery',
  'pouchOverboard', 'mailBoat', 'duckConvoy', 'heron', 'paperLanterns', 'steppingStones'] as const; // on the brook (owner, 16 Dec 2026)
/** Deep Field: see visuals/spaceDrift.ts. */
export const SPACE_KINDS = ['box', 'mold', 'suitcase', 'pouch', 'flag', 'mug', 'transformer'] as const;
/** Seen only in a scene since retired (Orbital Horizon). A passport that holds one keeps it; none is asked for. */
export const RETIRED_IDS: readonly string[] = ['space:satellite', 'space:meteors'];
export const RANGE_KINDS = ['launch', 'fireworks'] as const;
export const POOL_KINDS = ['sunbather', 'box', 'fireworks'] as const;
export const NEON_KINDS = ['airship'] as const;
/** The Border (v6, Desert Acoustic): see visuals/borderPost.ts. */
export const BORDER_KINDS = ['papers', 'flags', 'consular', 'travellers', 'sandstorm', 'shift', 'bus', 'goats', 'tea', 'plow', 'courier', 'milkyway'] as const;
/** Embassy Window, Night Train and The Residence (v6): see visuals/sceneEvents.ts. */
export const WINDOW_KINDS = ['motorcade', 'fireworks', 'blackout', 'cat', 'plane'] as const;
export const TRAIN_KINDS = ['conductor', 'diner', 'lanterns'] as const;
export const RESIDENCE_KINDS = ['dog', 'gift', 'dance', 'balloon', 'flicker'] as const;
/** Rain Corridor (v6): see visuals/sceneEvents.ts. */
export const CORRIDOR_KINDS = ['courier', 'whale', 'noodles', 'drones', 'nationalday', 'umbrellas'] as const;
/** Visa Window's visitors (v6): see visuals/sceneEvents.ts. */
export const VISA_KINDS = ['cello', 'wedding', 'team', 'child', 'pigeon', 'polisher', 'guard'] as const;
/** Packout Day (v6): see visuals/sceneEvents.ts. */
export const PACKOUT_KINDS = ['cat', 'movers', 'kite', 'moth', 'card'] as const;
/** Far Station (v5 WO-1.4, step 4): see visuals/fsEncounters.ts. */
export const FAR_KINDS = ['pouch', 'courier', 'cable', 'relief', 'queue', 'reception', 'codel', 'aurora', 'ringglint', 'comet', 'lights'] as const;

export type RareId = 'pigeon' | 'visaCourier' | 'motorcade' | 'inboxBurnBag' | 'bottle' | 'oldStation' | 'alien' | 'answer' | 'crown' | 'snowLeopard' | 'exchange' | 'windowCourier' | 'trainTunnel' | 'packoutCourier';
/** Each rare encounter and the world that shows it. */
export const RARE: Record<RareId, WorldId> = {
  pigeon: 'pixelForest',
  visaCourier: 'visaWindow',
  motorcade: 'rainCorridor',
  inboxBurnBag: 'deskInbox', // the courier offers to help with inbox zero (owner, 16 Dec 2026)
  bottle: 'pixelForest', // a message in a bottle comes down the brook (owner, 16 Dec 2026)
  oldStation: 'farStation', // the old chancery passes close (v5 WO-1.4)
  alien: 'farStation', // an unidentified vessel: the rarest of all (owner, 19 Dec 2026)
  answer: 'farStation', // the answering light: another post blinks back at our beacon (owner, 19 Dec 2026)
  crown: 'borderPost', // one of the two gentlemen comes back over the pass, alone (v6)
  snowLeopard: 'borderPost', // it uses the crossing at its own convenience (v6)
  windowCourier: 'studyWindow', // the courier goes up the building across from the Embassy Window (owner, 22 Dec 2026)
  trainTunnel: 'nightTrain', // a tunnel, and the glass shows who else is in the compartment (owner, 22 Dec 2026)
  packoutCourier: 'packout', // the courier comes in about box 47 (v6)
  exchange: 'borderPost', // two people cross at once, in opposite directions, and nothing is logged (v6)
};
export const RARE_ODDS = 1 / 25;
/** The unidentified vessel is rarer still: on a hit it is in the running only one time in four. */
export const ALIEN_ODDS = 1 / 4;

export const ENCOUNTER_IDS: readonly string[] = [
  ...WOODS_KINDS.map((k) => `woods:${k}`),
  ...SPACE_KINDS.map((k) => `space:${k}`),
  ...RANGE_KINDS.map((k) => `range:${k}`),
  ...POOL_KINDS.map((k) => `pool:${k}`),
  ...NEON_KINDS.map((k) => `neon:${k}`),
  ...FAR_KINDS.map((k) => `far:${k}`),
  ...BORDER_KINDS.map((k) => `border:${k}`),
  ...WINDOW_KINDS.map((k) => `window:${k}`),
  ...TRAIN_KINDS.map((k) => `train:${k}`),
  ...RESIDENCE_KINDS.map((k) => `residence:${k}`),
  ...CORRIDOR_KINDS.map((k) => `corridor:${k}`),
  ...VISA_KINDS.map((k) => `visa:${k}`),
  ...PACKOUT_KINDS.map((k) => `packout:${k}`),
  ...(Object.keys(RARE) as RareId[]).map((k) => `rare:${k}`),
];

/** The roll at load: a rare encounter to arm for this visit, or null (24 times in 25). */
export function rollRare(seen: Readonly<Record<string, number>>, random: () => number = Math.random): RareId | null {
  if (import.meta.env.DEV) {
    // Development only (stripped from the build): ?rare=pigeon arms one for testing.
    const forced = new URLSearchParams(window.location.search).get('rare');
    if (forced && forced in RARE) return forced as RareId;
  }
  if (random() >= RARE_ODDS) return null;
  const alienOk = random() < ALIEN_ODDS;
  const all = (Object.keys(RARE) as RareId[]).filter((k) => k !== 'alien' || alienOk);
  const unseen = all.filter((k) => !(`rare:${k}` in seen));
  const pool = unseen.length ? unseen : all;
  return pool[Math.floor(random() * pool.length)] ?? null;
}
