/** The original's easing helpers, unchanged */
export const cl = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** smootherstep on 0 … 1 */
export const sm = (x: number) => {
  x = cl(x);
  return x * x * x * (x * (x * 6 - 15) + 10);
};
/** smootherstep from a to b */
export const seg = (t: number, a: number, b: number) => sm((t - a) / (b - a));
/** cubic ease-out */
export const eo = (x: number) => 1 - Math.pow(1 - cl(x), 3);
/** cubic ease-in-out */
export const eio = (x: number) => {
  x = cl(x);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
/** 0 → 1 → 0 over a … b (half a sine) */
export const bump = (t: number, a: number, b: number) => Math.sin(Math.PI * cl((t - a) / (b - a)));
/** a damped spring 0 → 1 that lands exactly on 1 at x = 1 */
export const spr = (x: number, w = 9, z = 5) => {
  x = cl(x);
  return 1 - Math.exp(-z * x) * Math.cos(w * x) * (1 - x * x);
};
