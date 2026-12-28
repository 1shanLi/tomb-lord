// One floor of the tomb: rooms on a lattice joined by straight passages, who waits in them, what stands in the way, and how to
// walk there. Everything comes from the seed. The way in and the way out are the two rooms farthest apart (M11-01).
import data from './data.json' with { type: 'json' };
import { stream, u, int, range, pick, shuffle, mix } from './rng.js';
import { hyp, clamp } from './geom.js';

export const TILE = 4, PITCH = 7, WALL = 0.5, CELL = 0.5;
const { rules, mobs, elite } = data;
const NEAR = [[1, 0], [0, 1], [-1, 0], [0, -1]];

const walks = (n, links, from) => { const d = Array(n).fill(Infinity); d[from] = 0; const q = [from]; while (q.length) { const a = q.shift(); for (const b of links[a]) if (d[b] === Infinity) { d[b] = d[a] + 1; q.push(b); } } return d; };

/** Who waits in a plain room: at most two kinds, worth what the depth allows (M05-04). `hunt`: a kind there must be. */
export function company(r, budget, seen = new Set(), hunt = null) {
  let best = null;
  for (let tries = 0; tries < 24; tries++) {
    const kinds = shuffle(r, Object.keys(mobs)).slice(0, u(r) < 0.35 ? 1 : 2);
    if (hunt && !kinds.includes(hunt)) kinds[0] = hunt;
    if (kinds.length === 1 && mobs[kinds[0]].shot) kinds.push('MO-01'); // archers never stand alone
    const list = []; let left = budget;
    for (const [i, k] of kinds.entries()) {
      const m = mobs[k], share = i === kinds.length - 1 ? left : left * range(r, 0.35, 0.65);
      if (m.pack) { let s = share; while (s >= m.pack[0] * m.threat) { const n = Math.min(int(r, ...m.pack), Math.floor(s / m.threat)); list.push([k, n]); s -= n * m.threat; left -= n * m.threat; } }
      else { const n = Math.min(k === 'MO-02' ? 5 : 99, Math.floor(share / m.threat)); if (n) { list.push([k, n]); left -= n * m.threat; } }
    }
    const key = list.map((x) => x.join()).sort().join('|'); const c = { list, key, left };
    if (list.length && left < 1.3 && !seen.has(key)) { seen.add(key); return c; }
    if (list.length && (!best || left < best.left)) best = c;
  }
  seen.add(best.key); return best;
}

/** plan: { seed, depth, last (the lord waits at the end), rift: { hunt } | null, first (a hero's very first floor) }. */
export function buildFloor(plan) {
  const r = stream(mix(plan.seed, plan.depth, plan.rift ? 77 : 1));
  for (let tries = 0; ; tries++) { const f = tryFloor(r, plan); if (f) return f; if (tries > 400) throw new Error('这一层排不出来'); }
}

function tryFloor(r, plan) {
  const { depth, last, rift } = plan, L = 4, want = rift ? 13 : int(r, 6, 10);
  const at = new Map(), rooms = [], links = [];
  const put = (cx, cz) => { at.set(cx + cz * L, rooms.length); rooms.push({ id: rooms.length, cx, cz }); links.push([]); };
  put(int(r, 0, L - 1), int(r, 0, L - 1));
  while (rooms.length < want) {
    const a = u(r) < 0.55 ? rooms[rooms.length - 1] : pick(r, rooms); const [dx, dz] = pick(r, NEAR); const x = a.cx + dx, z = a.cz + dz;
    if (x < 0 || z < 0 || x >= L || z >= L || at.has(x + z * L)) { if (rooms.every((q) => NEAR.every(([i, j]) => { const X = q.cx + i, Z = q.cz + j; return X < 0 || Z < 0 || X >= L || Z >= L || at.has(X + Z * L); }))) return null; if (u(r) < 0.03) return null; continue; }
    put(x, z); const b = rooms.length - 1; links[a.id].push(b); links[b].push(a.id);
  }
  const spare = [];
  for (const a of rooms) for (const [dx, dz] of NEAR.slice(0, 2)) { const b = at.get(a.cx + dx + (a.cz + dz) * L); if (b != null && a.cx + dx < L && !links[a.id].includes(b)) spare.push([a.id, b]); }
  for (const [a, b] of shuffle(r, spare).slice(0, int(r, 0, 2))) { links[a].push(b); links[b].push(a); }
  const n = rooms.length, D = rooms.map((_, i) => walks(n, links, i)); let far = 0; for (const d of D) far = Math.max(far, ...d);
  const ends = []; for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (D[a][b] === far && (!last || links[b].length === 1)) ends.push([a, b]);
  if (!ends.length || far < 3) return null;
  const [start, end] = pick(r, ends);
  const side = rooms.filter((q) => D[start][q.id] + D[q.id][end] > far && links[q.id].length === 1).map((q) => q.id); // may be passed by
  if (!side.length) return null;

  // ---- the ground, tile by tile
  const W = L * PITCH + 2, tile = new Int16Array(W * W).fill(-1); // -1 stone; else the room, or 100 + the passage
  for (const q of rooms) {
    const lord = last && q.id === end; q.w = lord ? 6 : q.id === start ? 3 : int(r, 4, 5); q.h = lord ? 6 : q.id === start ? 3 : int(r, q.w === 5 ? 4 : 4, 5);
    q.x = 1 + q.cx * PITCH + ((PITCH - q.w) >> 1); q.z = 1 + q.cz * PITCH + ((PITCH - q.h) >> 1);
    for (let z = 0; z < q.h; z++) for (let x = 0; x < q.w; x++) tile[q.x + x + (q.z + z) * W] = q.id;
    q.mid = [(q.x + q.w / 2) * TILE, (q.z + q.h / 2) * TILE]; q.doors = [];
  }
  const halls = [];
  for (let a = 0; a < n; a++) for (const b of links[a]) if (a < b) {
    const A = rooms[a], C = rooms[b], flat = A.cz === C.cz; const [p, q] = (flat ? A.cx < C.cx : A.cz < C.cz) ? [A, C] : [C, A]; const hall = { id: halls.length, rooms: [a, b], tiles: [] };
    const lo = flat ? Math.max(p.z, q.z) : Math.max(p.x, q.x), hi = flat ? Math.min(p.z + p.h, q.z + q.h) - 1 : Math.min(p.x + p.w, q.x + q.w) - 1; const k = int(r, lo, hi);
    const from = flat ? p.x + p.w : p.z + p.h, to = flat ? q.x : q.z;
    for (let i = from; i < to; i++) { const x = flat ? i : k, z = flat ? k : i; tile[x + z * W] = 100 + hall.id; hall.tiles.push([x, z]); }
    p.doors.push({ to: q.id, x: flat ? from * TILE : (k + 0.5) * TILE, z: flat ? (k + 0.5) * TILE : from * TILE, dx: flat ? 1 : 0, dz: flat ? 0 : 1 });
    q.doors.push({ to: p.id, x: flat ? to * TILE : (k + 0.5) * TILE, z: flat ? (k + 0.5) * TILE : to * TILE, dx: flat ? -1 : 0, dz: flat ? 0 : -1 });
    halls.push(hall);
  }

  // ---- what stands in the rooms: pillars to hide behind, and what was left along the walls
  const props = [], block = (kind, x, z, w, d, extra) => props.push({ kind, x, z, w, d, ...extra });
  for (const q of rooms) {
    if (q.id === start) continue; const x0 = q.x * TILE, z0 = q.z * TILE, lord = last && q.id === end;
    const spots = lord ? [[1, 1], [5, 1], [1, 5], [5, 5]] : q.w === 5 && q.h === 5 ? pick(r, [[[1, 1], [4, 1], [1, 4], [4, 4]], [[2, 1], [3, 4]], [[1, 2], [4, 3]]]) : pick(r, [[[1, 1], [q.w - 1, q.h - 1]], [[q.w - 1, 1], [1, q.h - 1]], [[2, 2]], []]);
    for (const [i, j] of spots) block('pillar', x0 + i * TILE, z0 + j * TILE, 1.5, 1.5);
    const corners = shuffle(r, [[0, 0], [1, 0], [0, 1], [1, 1]]).slice(0, lord ? 0 : int(r, 1, 3));
    for (const [i, j] of corners) {
      const kind = pick(r, ['barrels', 'crates', 'rubble', 'barrels', 'table']), s = kind === 'table' ? [2, 3.6] : kind === 'rubble' ? [2.2, 2.2] : [1.7, 1.7];
      const x = i ? x0 + q.w * TILE - WALL - s[0] / 2 - 0.1 : x0 + WALL + s[0] / 2 + 0.1, z = j ? z0 + q.h * TILE - WALL - s[1] / 2 - 0.1 : z0 + WALL + s[1] / 2 + 0.1;
      if (q.doors.every((d) => Math.abs(d.x - x) > s[0] / 2 + 2 || Math.abs(d.z - z) > s[1] / 2 + 2)) block(kind, x, z, s[0], s[1], { v: int(r, 0, 3) });
    }
  }

  for (const q of rooms) for (const d of q.doors) for (const k of [-1.5, 1.5]) block('jamb', d.x + (d.dz ? k : 0), d.z + (d.dx ? k : 0), 0.8, 0.8); // the way through is 2.2 m

  const f = { seed: plan.seed, depth, plan, W, tile, rooms, halls, links, start, end, side, props, last: !!last, rift: !!rift, spawns: [], chests: [], size: W * TILE };
  ground(f);

  // ---- who waits in them
  const fights = rooms.filter((q) => q.id !== start && !(last && q.id === end)); const seen = new Set();
  const order = [...fights].sort((a, b) => D[start][a.id] - D[start][b.id]);
  const strong = new Set(rift ? shuffle(r, fights).slice(0, 7).map((q) => q.id) : [plan.first ? order[1].id : pick(r, order.slice(1)).id]); // the very first strong foe, and the gear it owes, is met in the second room
  if (!rift && depth % 3 === 0 && fights.length > 5) strong.add(pick(r, fights.filter((q) => !strong.has(q.id))).id);
  const budget = Math.min(rules.cap, rules.budget + Math.floor(depth / rules.per));
  for (const q of fights) {
    q.first = !!plan.first && q === order[0]; q.strong = strong.has(q.id);
    const gang = q.first ? { list: [['MO-01', 4]] } : company(r, q.strong ? Math.max(4, budget - elite.threat) : budget, seen, rift?.hunt);
    if (q.strong) gang.list = [[rift?.hunt || pick(r, Object.keys(mobs)), 1, true], ...gang.list];
    let g = 0;
    for (const [kind, count, best] of gang.list) {
      const hub = spot(f, r, q, 5.5, mobs[kind].shot ? 1 : 0); g++;
      for (let i = 0; i < count; i++) {
        let p = null; for (let t = 0; t < 40 && !p; t++) { const a = u(r) * 6.283, k = Math.sqrt(u(r)) * (mobs[kind].pack ? 2 : 4.5); const x = hub[0] + Math.sin(a) * k, z = hub[1] + Math.cos(a) * k; if (free(f, x, z, 1) && roomAt(f, x, z) === q.id && f.spawns.every((s) => hyp(s.x - x, s.z - z) > 0.9)) p = [x, z]; }
        p ||= spot(f, r, q, 4, 0); const s = { kind, x: p[0], z: p[1], room: q.id, yaw: u(r) * 6.283 };
        if (best) { s.elite = shuffle(r, Object.keys(elite.affixes)).slice(0, depth >= 3 ? 2 : 1).sort(); }
        f.spawns.push(s);
      }
    }
  }
  if (last) f.spawns.push({ kind: 'BO-01', x: rooms[end].mid[0], z: rooms[end].mid[1], room: end, yaw: 0 });
  for (const id of rift ? [] : side.slice(0, 2)) { const p = spot(f, r, rooms[id], 3.5, 1); f.chests.push({ x: p[0], z: p[1], room: id, gold: id === side[0] }); }
  f.into = [rooms[start].mid[0], rooms[start].mid[1]]; f.out = [...rooms[end].mid];
  if (f.props.some((p) => hyp(p.x - f.out[0], p.z - f.out[1]) < 2.4)) f.out = spot(f, r, rooms[end], 3, 0);
  return f;
}

/** A free place in a room, `off` m from its doors; edge 1 keeps to the walls' side. */
function spot(f, r, q, off, edge) {
  let best = null, top = -1;
  for (let t = 0; t < 60; t++) {
    const x = range(r, q.x * TILE + 1.6, (q.x + q.w) * TILE - 1.6), z = range(r, q.z * TILE + 1.6, (q.z + q.h) * TILE - 1.6); if (!free(f, x, z, 1)) continue;
    const near = Math.min(...q.doors.map((d) => hyp(d.x - x, d.z - z))); const k = Math.min(near, off) * 10 + (edge ? hyp(x - q.mid[0], z - q.mid[1]) : 0) + u(r);
    if (near >= off && !edge) return [x, z]; if (k > top) { top = k; best = [x, z]; }
  }
  return best || q.mid;
}

// ---------------------------------------------------------------- the ground: what is solid, where one may stand
/** Lays the solid boxes out by tile, and two maps of where a body may stand: 0 the hero, 1 the widest of the foes. */
export function ground(f) {
  const { W, tile } = f; f.boxes = Array.from({ length: W * W }, () => null);
  for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) {
    const list = [];
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Z = z + j; if (X < 0 || Z < 0 || X >= W || Z >= W || tile[X + Z * W] < 0) list.push([X * TILE - WALL, Z * TILE - WALL, (X + 1) * TILE + WALL, (Z + 1) * TILE + WALL]); }
    if (tile[x + z * W] >= 0) f.boxes[x + z * W] = list;
  }
  for (const p of f.props) { const box = [p.x - p.w / 2, p.z - p.d / 2, p.x + p.w / 2, p.z + p.d / 2]; for (let z = Math.floor((box[1] - 1.5) / TILE); z <= Math.floor((box[3] + 1.5) / TILE); z++) for (let x = Math.floor((box[0] - 1.5) / TILE); x <= Math.floor((box[2] + 1.5) / TILE); x++) f.boxes[x + z * W]?.push(box); }
  const N = (f.N = (W * TILE) / CELL); f.stand = [rules.heroR + 0.02, 0.67].map((rad) => { const g = new Uint8Array(N * N); for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) if (!hits(f, (x + 0.5) * CELL, (z + 0.5) * CELL, rad)) g[x + z * N] = 1; return g; });
}
const boxesAt = (f, x, z) => { const i = Math.floor(x / TILE), j = Math.floor(z / TILE); return i < 0 || j < 0 || i >= f.W || j >= f.W ? null : f.boxes[i + j * f.W]; };
/** Is a circle inside something solid? */
export function hits(f, x, z, r) { const list = boxesAt(f, x, z); if (!list) return true; for (const b of list) { const dx = x - clamp(x, b[0], b[2]), dz = z - clamp(z, b[1], b[3]); if (dx * dx + dz * dz < r * r - 1e-9) return true; } return false; }
export const free = (f, x, z, big = 0) => { const i = Math.floor(x / CELL), j = Math.floor(z / CELL); return i >= 0 && j >= 0 && i < f.N && j < f.N && f.stand[big][i + j * f.N] === 1; };
/** Moves a body by (dx, dz), sliding along what is solid. Steps are kept short, so nothing is jumped through. */
export function slide(f, b, dx, dz, r) {
  const n = Math.max(1, Math.ceil(hyp(dx, dz) / 0.2));
  for (let k = 0; k < n; k++) {
    let x = b.x + dx / n, z = b.z + dz / n; const list = boxesAt(f, x, z); if (!list) return;
    for (let t = 0; t < 3; t++) for (const o of list) {
      const cx = clamp(x, o[0], o[2]), cz = clamp(z, o[1], o[3]); let ex = x - cx, ez = z - cz; const d = hyp(ex, ez); if (d >= r) continue;
      if (d > 1e-6) { x = cx + (ex / d) * r; z = cz + (ez / d) * r; } else { const g = [x - o[0], o[2] - x, z - o[1], o[3] - z], m = g.indexOf(Math.min(...g)); if (m === 0) x = o[0] - r; else if (m === 1) x = o[2] + r; else if (m === 2) z = o[1] - r; else z = o[3] + r; }
    }
    if (!boxesAt(f, x, z) || hits(f, x, z, r - 0.01)) return; b.x = x; b.z = z;
  }
}
/** May a circle go straight from a to b? */
export function clear(f, ax, az, bx, bz, r = 0) {
  const x0 = Math.floor(Math.min(ax, bx) / TILE), x1 = Math.floor(Math.max(ax, bx) / TILE), z0 = Math.floor(Math.min(az, bz) / TILE), z1 = Math.floor(Math.max(az, bz) / TILE); const dx = bx - ax, dz = bz - az; const n = Math.max(1, Math.ceil(hyp(dx, dz) / 1));
  let was = -1;
  for (let k = 0; k <= n; k++) {
    const i = Math.floor((ax + (dx * k) / n) / TILE), j = Math.floor((az + (dz * k) / n) / TILE), at = i + j * f.W; if (at === was) continue; was = at;
    const list = i < 0 || j < 0 || i >= f.W || j >= f.W ? null : f.boxes[at]; if (!list) return false;
    for (const b of list) { let lo = 0, hi = 1; for (const [p, d, a, c] of [[ax, dx, b[0] - r, b[2] + r], [az, dz, b[1] - r, b[3] + r]]) { if (Math.abs(d) < 1e-9) { if (p <= a || p >= c) { lo = 2; break; } } else { let s = (a - p) / d, e = (c - p) / d; if (s > e) [s, e] = [e, s]; lo = Math.max(lo, s); hi = Math.min(hi, e); } } if (lo < hi) return false; }
  }
  return x0 <= x1 && z0 <= z1;
}
export const roomAt = (f, x, z) => { const i = Math.floor(x / TILE), j = Math.floor(z / TILE); return i < 0 || j < 0 || i >= f.W || j >= f.W ? -1 : f.tile[i + j * f.W]; };

/** The free cell nearest a point, that the hero can walk to. */
export function nearest(f, x, z, fine = true) {
  if (free(f, x, z)) return [x, z]; const N = f.N, ci = clamp(Math.floor(x / CELL), 0, N - 1), cj = clamp(Math.floor(z / CELL), 0, N - 1); let best = null, top = Infinity;
  for (let k = 1; k < N; k++) { if (best && (k - 1) * CELL > Math.sqrt(top)) break; for (let i = -k; i <= k; i++) for (const [a, b] of [[i, -k], [i, k], [-k, i], [k, i]]) { const X = ci + a, Z = cj + b; if (X < 0 || Z < 0 || X >= N || Z >= N || !f.stand[0][X + Z * N]) continue; const px = (X + 0.5) * CELL, pz = (Z + 0.5) * CELL, d = (px - x) ** 2 + (pz - z) ** 2; if (d < top) { top = d; best = [px, pz]; } } }
  if (!best || !fine) return best; let [px, pz] = best; const d = Math.sqrt(top); for (let s = CELL; s > 0.01; s /= 2) { const k = Math.min(1, s / d), X = px + (x - px) * k, Z = pz + (z - pz) * k; if (!hits(f, X, Z, rules.heroR + 0.001)) { px = X; pz = Z; } } return [px, pz];
}

/** The hero's way to a point: A* over the cells, then pulled straight. A list of points, the last the goal. */
export function route(f, ax, az, bx, bz) {
  const R = rules.heroR + 0.01; if (clear(f, ax, az, bx, bz, R)) return [[bx, bz]];
  const N = f.N, S = f.stand[0], cell = (x, z) => { const p = nearest(f, x, z, false); return Math.floor(p[0] / CELL) + Math.floor(p[1] / CELL) * N; }; const from = cell(ax, az), to = cell(bx, bz), tx = to % N, tz = (to / N) | 0;
  const g = (f._g ||= new Float32Array(N * N)), back = (f._b ||= new Int32Array(N * N)); g.fill(Infinity); g[from] = 0; back[from] = -1;
  const heap = [[0, from]], push = (e) => { let i = heap.push(e) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c; } } return t; };
  const est = (c) => { const dx = Math.abs((c % N) - tx), dz = Math.abs(((c / N) | 0) - tz); return Math.max(dx, dz) + 0.4142 * Math.min(dx, dz); }; let done = false;
  while (heap.length) {
    const [k, c] = pop(); if (c === to) { done = true; break; } if (k > g[c] + est(c) + 1e-3) continue; const cx = c % N, cz = (c / N) | 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { if (!i && !j) continue; const X = cx + i, Z = cz + j, m = X + Z * N; if (!S[m] || (i && j && (!S[cx + i + cz * N] || !S[cx + Z * N]))) continue; const v = g[c] + (i && j ? 1.4142 : 1); if (v < g[m] - 1e-4) { g[m] = v; back[m] = c; push([v + est(m), m]); } }
  }
  if (!done) return null; const cells = []; for (let c = to; c !== -1; c = back[c]) cells.push([((c % N) + 0.5) * CELL, (((c / N) | 0) + 0.5) * CELL]); cells.reverse(); cells.push([bx, bz]);
  const out = []; let x = ax, z = az, i = 0; while (i < cells.length) { let k = Math.min(cells.length - 1, i + 60); while (k > i && !clear(f, x, z, cells[k][0], cells[k][1], R)) k--; out.push(cells[k]); [x, z] = cells[k]; i = k + 1; } return out;
}

/** How far every cell near the hero is from the hero: the foes walk down it. */
export function flow(f, x, z, reach = 34) {
  const N = f.N, S = f.stand[1], d = (f._d ||= new Uint16Array(N * N)); d.fill(65535); const p = free(f, x, z, 1) ? [x, z] : nearBig(f, x, z); if (!p) return d; let q = [Math.floor(p[0] / CELL) + Math.floor(p[1] / CELL) * N]; d[q[0]] = 0;
  for (let k = 1; q.length && k < reach / CELL; k++) { const next = []; for (const c of q) for (const m of [c + 1, c - 1, c + N, c - N]) if (S[m] && d[m] === 65535) { d[m] = k; next.push(m); } q = next; } return d;
}
const nearBig = (f, x, z) => { for (let k = 1; k < 8; k++) for (let i = -k; i <= k; i++) for (const [a, b] of [[i, -k], [i, k], [-k, i], [k, i]]) if (free(f, x + a * CELL, z + b * CELL, 1)) return [x + a * CELL, z + b * CELL]; return null; };
/** Which way down the map from here. */
export function downhill(f, d, x, z) {
  const N = f.N, i = Math.floor(x / CELL), j = Math.floor(z / CELL); let best = d[i + j * N], to = null;
  for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const c = i + a + (j + b) * N; if (d[c] < best) { best = d[c]; to = [(i + a + 0.5) * CELL - x, (j + b + 0.5) * CELL - z]; } }
  if (!to) return [0, 0]; const l = hyp(...to) || 1; return [to[0] / l, to[1] / l];
}
