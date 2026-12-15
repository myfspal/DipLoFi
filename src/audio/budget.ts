/**
 * Memory budget for rendered instrument buffers.
 *
 * Phones get a hard ceiling per station cache (V4 pre-launch: 15 MB); laptops and desktops keep
 * the larger caches the stations were tuned with. The test runs once per page; it never changes
 * what is played, only how many rendered buffers are kept before the least recently used goes.
 */

/** Per-cache ceiling on a phone or tablet, in bytes. */
export const MOBILE_CACHE_BYTES = 15_000_000;

let mobile: boolean | null = null;

/** True on a phone or tablet: a touch-first device, or a mobile browser by its own report. */
export function isMobileDevice(): boolean {
  if (mobile !== null) return mobile;
  try {
    const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { userAgentData?: { mobile?: boolean } }) : undefined;
    if (!nav) return (mobile = false);
    if (nav.userAgentData?.mobile) return (mobile = true);
    if (/Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent)) return (mobile = true);
    // iPadOS reports a desktop user agent: a touch screen and no fine pointer gives it away.
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
    mobile = coarse && (nav.maxTouchPoints ?? 0) > 1;
  } catch {
    mobile = false;
  }
  return mobile;
}

/** The byte ceiling for one buffer cache: `desktopBytes` on a computer, at most 15 MB on a phone. */
export function cacheCapBytes(desktopBytes: number): number {
  return isMobileDevice() ? Math.min(desktopBytes, MOBILE_CACHE_BYTES) : desktopBytes;
}

/** Bytes an AudioBuffer holds (float32 per sample per channel). */
export const bufferBytes = (b: AudioBuffer): number => b.length * b.numberOfChannels * 4;

/**
 * Sample rate for an instrument's rendered note buffers: no higher than `cap`. A buffer of another
 * rate than the context's plays correctly (the source resamples it); piano and guitar partials stop
 * near 10 kHz, so 32 kHz loses nothing audible and saves a quarter of the memory and render time.
 */
export const renderRate = (ctx: BaseAudioContext, cap = 32000): number => Math.min(ctx.sampleRate, cap);
