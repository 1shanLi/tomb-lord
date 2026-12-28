// Shapes on the ground, in metres. A blow lands on whatever circle its shape touches (M02-04).
export const TAU = Math.PI * 2, RAD = Math.PI / 180;
export const hyp = (x, z) => Math.sqrt(x * x + z * z);
export const turn = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export const yawTo = (ax, az, bx, bz) => Math.atan2(bx - ax, bz - az);
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const toSeg = (px, pz, bx, bz) => { const k = clamp((px * bx + pz * bz) / (bx * bx + bz * bz || 1), 0, 1); return hyp(px - bx * k, pz - bz * k); };
/** Does a circle of radius r at (x, z) touch the shape { form, x, z, yaw, r, arc | len, w }? The edge counts. */
export function touches(s, x, z, r) {
  const px = x - s.x, pz = z - s.z, d = hyp(px, pz), E = 1e-9;
  if (s.form === 'circle') return d <= s.r + r + E;
  if (s.form === 'sector') {
    if (d <= r + E) return true;
    const half = (s.arc / 2) * RAD;
    if (Math.abs(turn(s.yaw, Math.atan2(px, pz))) <= half + 1e-12) return d <= s.r + r + E;
    for (const k of [-half, half]) if (toSeg(px, pz, Math.sin(s.yaw + k) * s.r, Math.cos(s.yaw + k) * s.r) <= r + E) return true;
    return false;
  }
  const sn = Math.sin(s.yaw), cs = Math.cos(s.yaw), along = px * sn + pz * cs, side = px * cs - pz * sn; // a lane, from its near end
  return hyp(along - clamp(along, 0, s.len), side - clamp(side, -s.w / 2, s.w / 2)) <= r + E;
}
