/** Rain Corridor's Low Power switch, kept in the main bundle (the corridor's shader text is its own chunk). */

let rcLowPower = false;
/** The renderer sets this before (re)compiling the corridor: Low Power gets the RC_LOW variant. */
export function setRainCorridorLowPower(on: boolean): void {
  rcLowPower = on;
}
/** Preprocessor lines to put in front of RAIN_CORRIDOR. */
export function rainCorridorDefines(): string {
  return rcLowPower ? '#define RC_LOW 1\n' : '';
}
