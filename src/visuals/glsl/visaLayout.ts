/** Layout shared by the shader and the button's hit test (units: screen heights, origin at the centre, y up). */
export const VW_BASE_Y = -0.345; // where the button's base stands on the counter
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** 0 on a phone held upright, 1 on a desktop screen. */
export const vwLay = (aspect: number): number => smooth(0.5, 1.3, aspect);
/** The red button's face: centre and radii, for the given canvas aspect ratio. */
export function visaWindowButton(aspect: number): { x: number; y: number; rx: number; ry: number } {
  const bs = 0.78 + 0.22 * vwLay(aspect);
  const x = Math.min(0.5, aspect * 0.5 - 0.1 * bs - 0.016);
  return { x, y: VW_BASE_Y + 0.105 * bs, rx: 0.078 * bs, ry: 0.066 * bs };
}

/** The coffee cup, for its click: centre and half extents of its box, for the given canvas aspect ratio. */
export function visaWindowCup(aspect: number): { x: number; y: number; rx: number; ry: number } {
  const cs = 0.62 + 0.38 * vwLay(aspect);
  const x = -Math.min(0.52, aspect * 0.5 - 0.135 * cs - 0.018);
  return { x: x + 0.02 * cs, y: -0.335 + 0.17 * cs, rx: 0.175 * cs, ry: 0.19 * cs };
}

/** The line: head and tail of the queue on the floor (x, depth in metres), phone layout and desktop layout. */
export const VW_LINE = { head: [[0.75, 5.8], [1.3, 6.6]], tail: [[1.9, 9.4], [4.9, 8.6]], win: [[-0.2, 3.6], [-0.3, 3.6]], door: [[3.3, 10.1], [5.9, 10.1]] };
