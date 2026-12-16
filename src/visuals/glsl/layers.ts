/** Parallax layers shared by the night train and 8-bit woods shaders and their scene scripts (kept out of the shader chunks). */

export const TRAIN_LAYERS = [
  { freq: 1.1, parallax: 0.012 }, // 0 far massif
  { freq: 1.7, parallax: 0.03 }, //  1 mid range
  { freq: 2.3, parallax: 0.07 }, //  2 wooded hills
  { freq: 14.0, parallax: 0.15 }, // 3 villages
  { freq: 5.0, parallax: 0.3 }, //   4 line-side trees
  { freq: 1.8, parallax: 0.55 }, //  5 poles and wires (v4: wider spacing, was 2.4)
  { freq: 1.0, parallax: 1.0 }, //   6 embankment
  { freq: 2.6, parallax: 1.7 }, //   7 brush against the glass
];

export const FOREST_LAYERS: ReadonlyArray<{ parallax: number; freq: number }> = [
  { parallax: 0.04, freq: 1.8 },  // 0: drifting pixel clouds
  { parallax: 0.11, freq: 2.2 },  // 1: distant pixel mountains & castle spires
  { parallax: 0.24, freq: 4.5 },  // 2: far misty woodland ridge
  { parallax: 0.46, freq: 3.4 },  // 3: mid-ground enchanted pines & ancient oaks
  { parallax: 0.78, freq: 2.6 },  // 4: foreground glade trees, shrines & mushrooms
  { parallax: 1.00, freq: 5.0 },  // 5: mossy footpath, grass tufts & shimmering brook
  { parallax: 0.62, freq: 2.0 },  // 6: drifting pixel firefly swarm
  { parallax: 0.34, freq: 1.5 },  // 7: dappled diagonal sunbeams / moonbeams
];
