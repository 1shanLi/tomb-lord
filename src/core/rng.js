// Seeded streams, one for each thing that rolls (map, minds, blows, drops, forge), so that one never disturbs another and a
// run can be played again exactly. A stream is a plain object: it goes into the save as it is.
export const stream = (seed) => ({ s: (seed ^ 0x9e3779b9) >>> 0 });
export function u(r) {
  r.s = (r.s + 0x6d2b79f5) >>> 0; let t = r.s;
  t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const int = (r, lo, hi) => lo + Math.floor(u(r) * (hi - lo + 1));
export const range = (r, lo, hi) => lo + u(r) * (hi - lo);
export const pick = (r, list) => list[Math.floor(u(r) * list.length)];
export const weigh = (r, w) => { let x = u(r) * w.reduce((a, b) => a + b, 0); for (let i = 0; i < w.length; i++) if ((x -= w[i]) < 0) return i; return w.length - 1; };
export const shuffle = (r, list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(u(r) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const mix = (...n) => { let h = 2166136261; for (const v of n) { h ^= v >>> 0; h = Math.imul(h, 16777619); h ^= h >>> 13; } return h >>> 0; };
