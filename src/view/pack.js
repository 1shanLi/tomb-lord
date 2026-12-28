// Opens art/tomb.json: the meshes, the pictures, and every motion worked out into the places of its joints, frame by frame.
export function openPack(json) {
  const raw = typeof atob === 'function' ? Uint8Array.from(atob(json.bin), (c) => c.charCodeAt(0)) : new Uint8Array(Buffer.from(json.bin, 'base64')); const buf = raw.buffer, J = json.joints.length;
  const meshes = {}; for (const [name, m] of Object.entries(json.meshes)) meshes[name] = { ...m, name, P: new Int16Array(buf, m.p, m.n * 4), N: new Int8Array(buf, m.nor, m.n * 4), O: new Int8Array(buf, m.out, m.n * 4), U: new Uint16Array(buf, m.uv, m.n * 2), J: m.j != null ? new Uint8Array(buf, m.j, m.n * 4) : null, W: m.w != null ? new Uint8Array(buf, m.w, m.n * 4) : null, I: new Uint16Array(buf, m.i, m.ni), L: m.lo != null ? new Uint16Array(buf, m.lo, m.nlo) : null };
  const inv = json.inverse, par = json.parent, clips = {};
  for (const [name, c] of Object.entries(json.clips)) {
    const R = new Int16Array(buf, c.r, c.f * J * 4), T = new Int16Array(buf, c.m, c.f * J * 3), out = new Float32Array(c.f * J * 12), grip = new Float32Array(c.f * 24), W = new Float32Array(J * 12); // three rows of four
    for (let f = 0; f < c.f; f++) for (let k = 0; k < J; k++) {
      const q = (f * J + k) * 4, t = (f * J + k) * 3, x = R[q] / 32767, y = R[q + 1] / 32767, z = R[q + 2] / 32767, w = R[q + 3] / 32767;
      const L = [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), T[t] / 8000, 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), T[t + 1] / 8000, 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), T[t + 2] / 8000];
      const p = par[k]; if (p < 0) W.set(L, k * 12); else for (let r = 0; r < 3; r++) for (let s = 0; s < 4; s++) W[k * 12 + r * 4 + s] = W[p * 12 + r * 4] * L[s] + W[p * 12 + r * 4 + 1] * L[4 + s] + W[p * 12 + r * 4 + 2] * L[8 + s] + (s === 3 ? W[p * 12 + r * 4 + 3] : 0);
      const i = inv[k], o = (f * J + k) * 12; for (let r = 0; r < 3; r++) for (let s = 0; s < 4; s++) out[o + r * 4 + s] = W[k * 12 + r * 4] * i[s * 4] + W[k * 12 + r * 4 + 1] * i[s * 4 + 1] + W[k * 12 + r * 4 + 2] * i[s * 4 + 2] + (s === 3 ? W[k * 12 + r * 4 + 3] : 0);
      if (json.joints[k] === 'handslot.r') grip.set(W.subarray(k * 12, k * 12 + 12), f * 24); if (json.joints[k] === 'handslot.l') grip.set(W.subarray(k * 12, k * 12 + 12), f * 24 + 12);
    }
    clips[name] = { name, frames: c.f, time: c.t, M: out, grip };
  }
  return { meshes, clips, pictures: json.pictures, joints: json.joints, J };
}
