/** The loop's length in seconds */
export const DURATION = 10;
/** The reduced-motion still: Music open under the cursor, its label up */
export const STILL_AT = 6.9;

/* dock geometry, in stage px (before the scene's 1.32 zoom) */
export const BASE = 104; // icon size at rest
export const GAP = 22; // between icons
export const PAD = 24; // dock padding each side
export const CX = 540; // dock centre x
export const DOCKY = 700; // dock top; icon baseline = DOCKY + 128
export const MAGNIFY = 0.42; // extra scale right under the pointer
export const FALLOFF = 150; // px: Gaussian width of the magnification
export const LIFT = 34; // px of rise per unit of extra scale

/** The pointer's path: [t, x, y] keys in stage coords, eased in-out between keys */
export const PATH: [number, number, number][] = [
  [0, 720, 1060],
  [0.9, 720, 1060],
  [1.3, 330, 790],
  [2.7, 760, 790],
  [3.2, 322, 790],
  [3.75, 322, 790],
  [5.5, 330, 790],
  [6.0, 545, 790],
  [6.6, 545, 790],
  [8.15, 545, 790],
  [8.5, 430, 790],
  [8.95, 430, 790],
  [9.6, 720, 1060],
  [10, 720, 1060],
];

/** Click times and the icon each one opens: Files at 3.5, Music at 6.3, Messages at 8.65 */
export const CLICKS = [3.5, 6.3, 8.65];
export const CLICKED = [0, 2, 1];
