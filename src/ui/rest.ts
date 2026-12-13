/**
 * The resting line. After a few seconds without input the playing bar dims to a slim line that only
 * says what is playing; any pointer movement, touch, key press or focus brings the bar back.
 *
 * The bar never rests while `mayRest()` says no (a panel or dialog is open, nothing is playing) or
 * while keyboard focus is inside the bar. CSS does the rest from `body.is-resting`.
 */

const REST_AFTER_MS = 6000;

export interface RestController {
  /** Something changed that may allow or forbid resting: start the wait again. */
  poke(): void;
  /** True when the last thing the listener did was press a key (as opposed to a mouse or a finger). */
  lastInputWasKeyboard(): boolean;
}

export function initRest(bar: HTMLElement, mayRest: () => boolean): RestController {
  let timer: number | null = null;
  let keyboard = false;

  const rest = (): void => {
    timer = null;
    if (!mayRest() || bar.contains(document.activeElement)) return;
    document.body.classList.add('is-resting');
  };

  const poke = (): void => {
    document.body.classList.remove('is-resting');
    if (timer !== null) window.clearTimeout(timer);
    timer = mayRest() ? window.setTimeout(rest, REST_AFTER_MS) : null;
  };

  const opts: AddEventListenerOptions = { passive: true, capture: true };
  for (const type of ['pointermove', 'pointerdown', 'touchstart', 'wheel', 'focusin'] as const) {
    window.addEventListener(type, poke, opts);
  }
  window.addEventListener('pointerdown', () => (keyboard = false), opts);
  window.addEventListener(
    'keydown',
    () => {
      keyboard = true;
      poke();
    },
    opts
  );
  // Focus leaving the bar (to the page, by a click on the scene) lets the wait begin.
  bar.addEventListener('focusout', () => window.setTimeout(poke, 0));

  poke();
  return { poke, lastInputWasKeyboard: () => keyboard };
}
