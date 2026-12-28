// One floor as it is seen. The pieces are laid by the map the rules walk on, put together by eight tiles square, and the torches
// are worked into one light map with the walls and pillars in their way. Walls the eye would have to look through are cut low.
import * as THREE from 'three';
import { TILE, clear, hits, roomAt } from '../core/floor.js';
import { stream, u, int, pick, mix } from '../core/rng.js';
import { LIGHT, uniforms } from './look.js';
const LOW = 1.15, CHUNK = 8, DOT = 4;

/** Plain triangles of a piece, as numbers in metres. */
function piece(pack, name) {
  const m = pack.meshes[name]; if (m.flat) return m.flat; const T = []; for (let i = 0; i < m.I.length; i += 3) { const t = []; for (let k = 0; k < 3; k++) { const v = m.I[i + k]; t.push({ x: m.P[v * 4] * m.scale, y: m.P[v * 4 + 1] * m.scale, z: m.P[v * 4 + 2] * m.scale, a: m.N[v * 4] / 127, b: m.N[v * 4 + 1] / 127, c: m.N[v * 4 + 2] / 127, u: m.U[v * 2], v: m.U[v * 2 + 1] }); } T.push(t); } return (m.flat = T);
}
/** The same piece h metres high: its foot, cut, with its own coping set back on. */
function cutLow(pack, name, h) {
  const m = pack.meshes[name]; m.low ||= {}; if (m.low[h]) return m.low[h]; const top = m.max[1], cope = 0.42, foot = h - cope, out = [];
  for (const t of piece(pack, name)) { const lo = Math.min(t[0].y, t[1].y, t[2].y); if (lo > top - cope - 0.02) { out.push(t.map((p) => ({ ...p, y: p.y - (top - h) }))); continue; } const P = []; for (let i = 0; i < 3; i++) { const a = t[i], b = t[(i + 1) % 3]; if (a.y <= foot) P.push(a); if ((a.y <= foot) !== (b.y <= foot)) { const k = (foot - a.y) / (b.y - a.y), q = {}; for (const c in a) q[c] = a[c] + (b[c] - a[c]) * k; P.push(q); } } for (let i = 1; i + 1 < P.length; i++) out.push([P[0], P[i], P[i + 1]]); }
  return (m.low[h] = out);
}

export function buildTomb(floor, pack, pic) {
  const { W, tile } = floor, r = stream(mix(floor.seed, floor.depth, 55)), group = new THREE.Group(), chunks = new Map(), torches = [], glows = [], lids = [], open = (x, z) => x >= 0 && z >= 0 && x < W && z < W && tile[x + z * W] >= 0;
  const lay = (tris, x, y, z, turn = 0, s = 1, tone = 1) => {
    const key = Math.floor(x / TILE / CHUNK) + Math.floor(z / TILE / CHUNK) * 64; let c = chunks.get(key); if (!c) chunks.set(key, (c = { P: [], N: [], U: [], C: [] })); const cs = Math.cos(turn), sn = Math.sin(turn);
    for (const t of tris) { const n = t.map((p) => [p.a * cs + p.c * sn, p.b, -p.a * sn + p.c * cs]); if (n[0][2] < -0.5 && n[1][2] < -0.5 && n[2][2] < -0.5) continue; if (n[0][1] < -0.5 && n[1][1] < -0.5) continue; // never seen from where the eye is
      t.forEach((p, i) => { c.P.push(x + (p.x * cs + p.z * sn) * s, y + p.y * s, z + (-p.x * sn + p.z * cs) * s); c.N.push(n[i][0] * 127, n[i][1] * 127, n[i][2] * 127, tone * 100); c.U.push(p.u, p.v); }); }
  };
  const put = (name, ...a) => lay(piece(pack, name), ...a), q = Math.PI / 2;

  // ---- the ground
  for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) {
    if (!open(x, z)) continue; const id = tile[x + z * W], X = (x + 0.5) * TILE, Z = (z + 0.5) * TILE, k = u(r), lord = floor.last && id === floor.end, tone = 0.92 + u(r) * 0.14;
    if (id >= 100 || (!lord && k < 0.3)) for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const v = u(r); put(v < 0.1 ? 'floor_tile_small_broken_A' : v < 0.2 ? 'floor_tile_small_broken_B' : 'floor_tile_small', X + a, 0, Z + b, int(r, 0, 3) * q, 1, tone * (0.95 + u(r) * 0.1)); }
    else if (k > 0.97 && !lord) put('floor_dirt_large', X, 0, Z, int(r, 0, 3) * q, 1, tone); else put('floor_tile_large', X, 0, Z, int(r, 0, 3) * q, 1, tone);
  }
  // ---- the walls: whole at the far side, low on the others
  const back = [];
  for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) {
    if (!open(x, z)) continue; const id = tile[x + z * W], X = (x + 0.5) * TILE, Z = (z + 0.5) * TILE;
    if (!open(x, z - 1)) { const v = u(r); const name = id >= 100 ? 'wall' : v < 0.12 ? 'wall_cracked' : v < 0.2 ? 'wall_archedwindow_gated' : v < 0.26 ? 'wall_arched' : 'wall'; put(name, X, 0, Z - TILE / 2, 0); back.push({ x: X, z: Z - TILE / 2 + 0.5, room: id, plain: name === 'wall' }); }
    if (!open(x, z + 1)) lay(cutLow(pack, 'wall', LOW), X, 0, Z + TILE / 2, 0); if (!open(x - 1, z)) lay(cutLow(pack, 'wall', LOW), X - TILE / 2, 0, Z, q); if (!open(x + 1, z)) lay(cutLow(pack, 'wall', LOW), X + TILE / 2, 0, Z, q);
  }
  // ---- what hangs on them; every second one bears a torch
  const lit = (x, y, z, k = 1) => { torches.push({ x, z, k }); glows.push({ x, y, z, k }); }; let n = 0; const flag = { x: null };
  for (const b of back) { n++; if (n % 2 === (b.room >= 100 ? 9 : 0)) { put('torch_mounted', b.x, 1.75, b.z, 0, 1.15); lit(b.x, 2.45, b.z + 0.55); } else if (b.plain && b.room < 100) { const v = u(r); if (v < 0.3) put(pick(r, ['banner_patternA_red', 'banner_shield_red', 'banner_thin_red']), b.x, 0.1, b.z - 0.5, 0); else if (v < 0.42) put('sword_shield', b.x, 2.2, b.z + 0.02, 0, 0.8); else if (v < 0.5) put('trunk_medium_A', b.x + u(r) - 0.5, 0, b.z + 0.55, 0, 0.9); } } void flag;
  // ---- what stands in the rooms
  for (const p of floor.props) {
    if (p.kind === 'jamb') { put('column', p.x, 0, p.z, 0, 1.12); continue; }
    if (p.kind === 'pillar') { const fancy = u(r) < 0.4; lay(cutLow(pack, 'pillar', 2.6), p.x, 0, p.z, 0); if (fancy || floor.last) { put('torch_mounted', p.x, 1.35, p.z + 0.72, 0, 1); lit(p.x, 1.95, p.z + 1.25, 0.9); } continue; }
    const v = p.v || 0; if (p.kind === 'barrels') put(['barrel_large', 'barrel_small_stack', 'keg', 'barrel_small_stack'][v], p.x, 0, p.z, v * q, 0.88); else if (p.kind === 'crates') { put('box_large', p.x - 0.2, 0, p.z - 0.2, 0.1 * v, 0.95); put('box_large', p.x + 0.45, 0, p.z + 0.5, 0.5 + v, 0.5); if (v > 1) put('bottle_A_brown', p.x - 0.2, 1.42, p.z - 0.2, 0, 0.8); } else if (p.kind === 'rubble') put('rubble_half', p.x - 0.95, 0, p.z, 0, 0.5); else { put(v > 1 ? 'table_long_broken' : 'table_long_decorated_A', p.x, 0, p.z, v % 2 ? Math.PI : 0, 0.86); if (v < 2) lit(p.x, 1.35, p.z, 0.55); }
  }
  for (const [x, z] of floor.fires || []) { put('rubble_half', x - 0.5, -0.05, z, 0, 0.24); torches.push({ x, z, k: 0.95 }); for (const [a, b, y] of [[0, 0, 0.55], [0.25, 0.1, 0.4], [-0.25, 0.12, 0.4]]) glows.push({ x: x + a, y, z: z + b, k: y > 0.5 ? 1.7 : 1.1 }); }
  for (const c of floor.chests) { const kind = c.gold ? 'chest_gold' : 'chest'; put(kind, c.x, 0, c.z, 0, 0.95); lids.push({ kind, x: c.x, z: c.z }); }

  // ---- the light map
  const N = W * DOT, map = new Uint8Array(N * N * 4), glow = new Float32Array(N * N); const cell = (i) => ((i + 0.5) / DOT) * (TILE / 1) * (1 / 1);
  const S = (W * TILE) / N; for (const t of torches) { const R = 10, x0 = Math.max(0, Math.floor((t.x - R) / S)), x1 = Math.min(N - 1, Math.ceil((t.x + R) / S)), z0 = Math.max(0, Math.floor((t.z - R) / S)), z1 = Math.min(N - 1, Math.ceil((t.z + R) / S)); for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) { const x = (i + 0.5) * S, z = (j + 0.5) * S; if (!open(Math.floor(x / TILE), Math.floor(z / TILE))) continue; const d = Math.hypot(x - t.x, z - t.z); if (d > R) continue; const a = 1 - d / R; const v = t.k * a * a * (0.35 + 0.65 / (1 + d * d * 0.09)); if (v > 0.01 && (d < 1 || clear(floor, t.x, t.z, x, z))) glow[i + j * N] += v; } } void cell;
  const out = floor.out; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + 0.5) * S, z = (j + 0.5) * S, k = i + j * N; if (!open(Math.floor(x / TILE), Math.floor(z / TILE))) { map[k * 4 + 1] = 60; continue; } let g = 0, c = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = i + a, Z = j + b; if (X < 0 || Z < 0 || X >= N || Z >= N) continue; const w = a || b ? 1 : 2; g += glow[X + Z * N] * w; c += w; }
    map[k * 4] = Math.min(255, Math.sqrt(Math.min(1, g / c)) * 255); let ao = 0; for (const [a, b] of [[0.45, 0], [-0.45, 0], [0, 0.45], [0, -0.45], [0.8, 0.8], [-0.8, 0.8], [0.8, -0.8], [-0.8, -0.8]]) if (hits(floor, x + a, z + b, 0.28)) ao++; map[k * 4 + 1] = 255 * (hits(floor, x, z, 0.02) ? 0.3 : 1 - ao * 0.085); const e = Math.hypot(x - out[0], z - out[1]); map[k * 4 + 2] = floor.last ? 0 : Math.max(0, 1 - e / 5) ** 2 * 200; map[k * 4 + 3] = 255;
  }
  const light = new THREE.DataTexture(map, N, N, THREE.RGBAFormat); light.minFilter = light.magFilter = THREE.LinearFilter; light.needsUpdate = true; const seenData = new Uint8Array(W * W), seenNow = new Float32Array(W * W), want = new Float32Array(W * W), seen = new THREE.DataTexture(seenData, W, W, THREE.RedFormat); seen.minFilter = seen.magFilter = THREE.LinearFilter; seen.unpackAlignment = 1; seen.needsUpdate = true;

  const mat = new THREE.ShaderMaterial({ uniforms: { ...uniforms, uPic: { value: pic } }, vertexShader: 'attribute vec4 norm; varying vec2 vUv; varying vec3 vN, vP; varying float vT; void main() { vUv = uv; vN = norm.xyz; vT = norm.w * 1.27; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
    fragmentShader: `${LIGHT} uniform sampler2D uPic; uniform vec3 uCam; varying vec2 vUv; varying vec3 vN, vP; varying float vT;
    void main() { vec3 n = normalize(vN); vec3 to = uCam - uHero; float along = dot(vP - uHero, to) / dot(to, to); // what stands between the eye and the hero lets the eye through
      if (vP.y > 1.2 && vP.z > uHero.z + .3 && along > 0.02) { vec3 off = vP - uHero - to * along; float hole = smoothstep(1.7, .9, length(off - vec3(0., .6, 0.))); vec2 g = mod(gl_FragCoord.xy, 4.); float th = fract(dot(floor(g), vec2(.5, .3125)) + .0625); if (hole * .85 > th) discard; }
      vec3 a = texture2D(uPic, vUv).rgb; float grey = dot(a, vec3(.33)); a = mix(a, vec3(grey) * vec3(.93, .98, 1.1), .25) * vT; vec3 l = lit(vP + vec3(n.x, 0., n.z) * .75, n, 0.); float foot = .72 + .28 * smoothstep(0., 1.1, vP.y + step(.5, n.y) * 2.); gl_FragColor = vec4(grade(a * l * foot * 1.25), 1.); }` });
  for (const c of chunks.values()) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(c.P), 3)); g.setAttribute('norm', new THREE.BufferAttribute(new Int8Array(c.N), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(c.U), 2, true)); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; group.add(m); }
  const lidMeshes = lids.map((l) => { const h = pack.meshes[l.kind + '_lid'], T = piece(pack, l.kind + '_lid'), P = [], Nn = [], U = []; for (const t of T) for (const p of t) { P.push(p.x, p.y, p.z); Nn.push(p.a * 127, p.b * 127, p.c * 127, 100); U.push(p.u, p.v); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('norm', new THREE.BufferAttribute(new Int8Array(Nn), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(U), 2, true)); const m2 = mat.clone(); m2.uniforms = mat.uniforms; m2.vertexShader = mat.vertexShader.replace('vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);', 'vN = mat3(modelMatrix) * norm.xyz; vP = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);'); const m = new THREE.Mesh(g, m2); m.position.set(l.x + h.hinge[0] * 0.95, h.hinge[1] * 0.95, l.z + h.hinge[2] * 0.95); m.scale.setScalar(0.95); group.add(m); return m; });

  const reveal = (room, now = false) => { const mark = (id) => { for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) if (tile[x + z * W] === id) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (x + a >= 0 && z + b >= 0 && x + a < W && z + b < W) { want[x + a + (z + b) * W] = 1; if (now) seenNow[x + a + (z + b) * W] = 0.999; } }; if (room < 0) return; mark(room); for (const h of floor.halls) if (h.rooms.includes(room)) mark(100 + h.id); };
  return { group, light, seen, glows, torches, reveal, roomAt: (x, z) => roomAt(floor, x, z), seenAt: (x, z) => seenNow[Math.floor(x / TILE) + Math.floor(z / TILE) * W] || 0,
    openLid: (i) => { if (lidMeshes[i]) lidMeshes[i].userData.open = true; },
    tick(dt) { let any = false; for (let i = 0; i < want.length; i++) if (seenNow[i] < want[i]) { seenNow[i] = Math.min(1, seenNow[i] + dt * 2.2); seenData[i] = seenNow[i] * 255; any = true; } if (any) seen.needsUpdate = true; for (const m of lidMeshes) if (m.userData.open && m.rotation.x > -1.9) m.rotation.x -= dt * 6; },
    dispose() { group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); light.dispose(); seen.dispose(); } };
}
