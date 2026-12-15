import { RAIN_CORRIDOR } from './rainCorridor';
import { rainCorridorDefines } from './rainCorridor'; // rainCorridor
import { COMMON, MAIN } from './common';
import { CLOUD_SEA } from './cloudSea';
import { DEEP_FIELD } from './deepField';
import { NIGHT_TRAIN } from './nightTrain';
import { PIXEL_FOREST } from './pixelForest';
import { POSTCARD_FN, POSTCARDS } from './postcards';
import { RANGE } from './range';
import { VISA_WINDOW } from './visaWindow'; // visaWindow
import { RESIDENCE } from './residence'; // residence
import { DESK_INBOX } from './deskInbox'; // deskInbox
import { PACKOUT } from './packout'; // packout
import { POOLSIDE } from './poolside'; // poolside

export { BLIT_FRAGMENT, VERTEX_SHADER } from './common';

export const WORLD_COUNT = 16;

/** Assembles the fragment shader for a single world (index as in WORLD_INDEX). */
export function buildFragmentShader(world: number): string {
  if (world === 13) return COMMON + RESIDENCE + MAIN('renderResidence'); // residence
  if (world >= 0 && world < 5) return COMMON + POSTCARDS[world] + MAIN(POSTCARD_FN[world]);
  if (world === 5) return COMMON + RANGE + MAIN('renderRange');
  if (world === 6) return COMMON + CLOUD_SEA + MAIN('renderCloudSea');
  if (world === 7) return COMMON + NIGHT_TRAIN + MAIN('renderNightTrain');
  if (world === 8) return COMMON + DEEP_FIELD + MAIN('renderDeepField');
  if (world === 9) return COMMON + rainCorridorDefines() + RAIN_CORRIDOR + MAIN('renderRainCorridor'); // rainCorridor: Low Power variant
  if (world === 11) return COMMON + VISA_WINDOW + MAIN('renderVisaWindow'); // visaWindow
  if (world === 12) return COMMON + DESK_INBOX + MAIN('renderDeskInbox'); // deskInbox
  if (world === 14) return COMMON + PACKOUT + MAIN('renderPackout'); // packout
  if (world === 15) return COMMON + POOLSIDE + MAIN('renderPoolside'); // poolside
  return COMMON + PIXEL_FOREST + MAIN('renderPixelForest');
}
