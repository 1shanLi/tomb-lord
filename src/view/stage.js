// Turns the state of the game and what just happened into a picture. Reads the game, never writes to it (M20-01).
import * as THREE from 'three';
import data from '../core/data.json' with { type: 'json' };
import { hyp, turn, clamp, RAD } from '../core/geom.js';
import { hits } from '../core/floor.js';
import { uniforms, picture, FLASHES, lin } from './look.js';
import { createFolk, Actor } from './folk.js';
import { buildTomb } from './tomb.js';
import { createFx, INK } from './fx.js';
const { skills, mobs, boss, feel, powers } = data;
const rgb = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const WHITE = [1, 0.95, 0.85];
// which body, how big, how fast its feet go, and the blow: the motion, where in it to begin, the moment it lands, where it is over
const SLASH = { clip: '2H_Melee_Attack_Slice', from: 4, hit: 11.5, end: 17 }, CROSS = { clip: '1H_Melee_Attack_Slice_Diagonal', from: 6, hit: 12, end: 18 }, CHOP = { clip: '2H_Melee_Attack_Chop', from: 10, hit: 25, end: 31 }, SMASH = { clip: '1H_Melee_Attack_Jump_Chop', from: 6, hit: 22, end: 29 };
const BODY = {
  'MO-01': { kind: 'warrior', size: 0.86, walk: 'Walking_D_Skeletons', pace: 1.7, idle: 'Idle_Combat', blow: { clip: '1H_Melee_Attack_Chop', from: 3, hit: 17, end: 24 }, tint: [0.66, 0.64, 0.6] },
  'MO-02': { kind: 'archer', size: 0.84, walk: 'Walking_D_Skeletons', pace: 1.7, idle: 'Idle_Combat', blow: { clip: '2H_Ranged_Aiming', from: 0, hit: 14, end: 20 }, shot: true, tint: [0.62, 0.6, 0.7] },
  'MO-03': { kind: 'ghoul', size: 0.68, walk: 'Running_C', pace: 1.35, idle: 'Idle_B', blow: { clip: 'Dualwield_Melee_Attack_Slice', from: 4, hit: 17.5, end: 25 }, tint: [0.5, 0.78, 0.42] },
  'BO-01': { kind: 'lord', size: 1.95, walk: 'Walking_D_Skeletons', pace: 0.95, idle: 'Idle_Combat', blow: SLASH, tint: [0.72, 0.52, 0.66] },
};
const GIFT = { 'EA-01': rgb(0xffb13b), 'EA-02': rgb(0x4fc3ff), 'EA-03': rgb(0xe8e2ff), 'EA-04': rgb(0x7dff6b) };
export const RANK = ['#cfc8bb', '#7fa8ff', '#ffd34d', '#ff8a3c'], RANKC = RANK.map((h) => rgb(h));

export async function createStage(canvas, pack, { phone = false, onNote = () => {} } = {}) {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: true, alpha: false }); gl.setClearColor(0x05060a, 1); gl.outputColorSpace = THREE.LinearSRGBColorSpace; gl.info.autoReset = false;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(34, 1, 4, 90), pics = {}; for (const [k, v] of Object.entries(pack.pictures)) pics[k] = await picture(v);
  const folk = createFolk(scene, pack, pics), fx = createFx(scene); let tomb = null, game = null, last = null; const bodies = new Map(), corpses = [], drops = new Map(), shots = new Map(), waves = [];
  const eye = { x: 0, z: 0, zoom: 1, shift: 0, shake: 0, shakeT: 0, amp: 0 }; let ratio = 1, W = 1, H = 1, stop = 0, time = 0, flashI = 0; const dir = new THREE.Vector3(0, 0.78, 0.626);

  // ---- things lying about, each a small mesh turning in its light
  const loot = new THREE.Group(); scene.add(loot); const pieceMesh = (name) => { const m = pack.meshes[name], g = new THREE.BufferGeometry(), P = new Float32Array(m.n * 3); for (let i = 0; i < m.n; i++) for (let c = 0; c < 3; c++) P[i * 3 + c] = m.P[i * 4 + c] * m.scale; g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(m.U, 2, true)); g.setIndex(new THREE.BufferAttribute(m.I, 1)); return g; };
  const shape = { potion: [pieceMesh('bottle_A_brown'), 'tomb', 0.75], gold: [pieceMesh('coin_stack_small'), 'tomb', 0.6], item: [pieceMesh('sword_shield_broken'), 'tomb', 0.5], ticket: [pieceMesh('key'), 'tomb', 0.9], low: [pieceMesh('stool'), 'tomb', 0.4], arrow: [pieceMesh('arrow'), 'bone', 1.5] }; const flat = (pic, glow) => new THREE.MeshBasicMaterial({ map: pics[pic], color: new THREE.Color(glow, glow, glow) });
  const mats = { tomb: flat('tomb', 0.85), bone: flat('bone', 1) }; const thing = (kind) => { const [g, p, s] = shape[kind] || shape.item; const m = new THREE.Mesh(g, mats[p]); m.scale.setScalar(s); return m; };
  const shaft = new THREE.CylinderGeometry(0.16, 0.3, 1, 10, 1, true); shaft.translate(0, 0.5, 0); const beam = (hex) => new THREE.ShaderMaterial({ uniforms: { uC: { value: lin(hex) }, uK: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 vU; varying vec3 vN; void main() { vU = uv; vN = normalMatrix * normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform vec3 uC; uniform float uK; varying vec2 vU; varying vec3 vN; void main() { float e = pow(abs(normalize(vN).z), 1.6); gl_FragColor = vec4(uC * pow(1. - vU.y, 1.5) * e * uK, 1.); }' });
  const beams = RANK.map((h) => beam(h)), wayBeam = beam(0x63f2b2);

  const flash = (x, y, z, r, c, life = 0.2, k = 1) => { const i = flashI++ % FLASHES; lights[i] = { x, y, z, r, c, life, t: 0, k }; }; const lights = Array(FLASHES).fill(null);
  const shake = (a, frames) => { if (a >= eye.amp * (1 - eye.shakeT / (eye.shake || 1))) { eye.amp = a; eye.shake = frames / 60; eye.shakeT = 0; } };
  const pause = (n) => { stop = Math.max(stop, n / 60); }; // only the picture holds its breath; the game goes on (M02-11)

  function resize() { const r = canvas.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height); gl.setPixelRatio(ratio); gl.setSize(W, H, false); cam.aspect = W / H; cam.updateProjectionMatrix(); }
  const ownBody = () => ({ actor: new Actor('2H_Melee_Idle'), flash: 0, x: 0, z: 0, yaw: 0, tilt: 0, hurt: 0 }); let hero = ownBody();
  const LOOK = { idle: '2H_Melee_Idle', run: 'Running_A' };

  function enter(g) {
    game = g; if (tomb) { scene.remove(tomb.group); tomb.dispose(); } for (const m of drops.values()) loot.remove(m.mesh, m.beam); drops.clear(); for (const m of shots.values()) loot.remove(m); shots.clear(); bodies.clear(); corpses.length = 0; fx.clear(); waves.length = 0; tomb = buildTomb(g.floor, pack, pics.tomb); scene.add(tomb.group); uniforms.uMap.value = tomb.light; uniforms.uSeen.value = tomb.seen; uniforms.uSize.value = g.floor.size; for (const r of g.seen) tomb.reveal(r, true); g.chests.forEach((c, i) => { if (c.open) tomb.openLid(i); }); hero = ownBody(); eye.x = g.body.x; eye.z = g.body.z; for (const d of g.drops) addDrop(d, true); last = null;
  }
  function addDrop(d, old = false) { if (drops.has(d.id)) return; const mesh = thing(d.kind === 'item' ? (d.item.slot === 'weapon' ? 'item' : 'item') : d.kind === 'high' ? 'low' : d.kind); const e = { d, mesh, t: old ? 9 : 0, beam: null }; if (d.kind === 'item' && d.item.rarity >= 2) { e.beam = new THREE.Mesh(shaft, beams[d.item.rarity]); e.beam.renderOrder = 5; e.high = d.item.rarity === 3 ? 7.5 : 2.4; loot.add(e.beam); } loot.add(mesh); drops.set(d.id, e); }

  // ---------------------------------------------------------------- what just happened
  const at = (id) => bodies.get(id);
  function on(e) {
    const B = game.body;
    switch (e.type) {
      case 'act': { const a = hero; a.act = { ...e, t: 0 }; if (e.id === 'EV-01') { fx.spark(8, e.x, 0.2, e.z, INK.dust, { v: 2, up: 1, size: 0.28, life: 0.5, soft: true, fall: 0.5 }); a.actor.go('Dodge_Forward', { fade: 0.04, loop: false, pace: 2, again: true }); } break; }
      case 'blow': { const own = e.id, kind = skills[own]; if (e.echo) { fx.ground(0, 0, 0, 0, 0, 0, 0, INK.echo, 0); waves.push({ kind: 'slam', x: e.x, z: e.z, yaw: e.yaw, r: e.r, arc: e.arc * RAD, t: 0, life: 0.38, ink: INK.echo }); rubble(e, 12, INK.echo); flash(e.x + Math.sin(e.yaw) * 2, 1, e.z + Math.cos(e.yaw) * 2, 7, [1.2, 0.6, 0.2], 0.25); break; }
        if (own === 'SK-01') { const s = hero.act?.step ? 1 : -1; fx.sweep(e.x, 1.05, e.z, e.yaw, e.r + 0.25, 2.2, s, [1, 0.82, 0.5], 0.2); } else if (own === 'SK-02') { waves.push({ kind: 'slam', x: e.x, z: e.z, yaw: e.yaw, r: e.r, arc: e.arc * RAD, t: 0, life: 0.45, ink: INK.own }); rubble(e, 22, INK.own); shake(0.09, 7); flash(e.x + Math.sin(e.yaw) * 2, 1, e.z + Math.cos(e.yaw) * 2, 8, [1.5, 0.8, 0.3], 0.28); } else if (own === 'SK-06') { waves.push({ kind: 'ring', x: e.x, z: e.z, r: e.r, t: 0, life: 0.55, ink: INK.own }, { kind: 'ring', x: e.x, z: e.z, r: e.r * 0.7, t: -0.08, life: 0.5, ink: INK.gold }); for (let i = 0; i < 18; i++) { const a = (i / 18) * 6.283; fx.spark(3, e.x + Math.sin(a) * e.r * 0.6, 0.2, e.z + Math.cos(a) * e.r * 0.6, INK.own, { v: 4, up: 7, size: 0.13, life: 0.7, yaw: a, wide: 0.4 }); } flash(e.x, 1.6, e.z, 15, [2.2, 1.1, 0.4], 0.45); shake(0.3, 12); } void kind; break; }
      case 'whirl': fx.sweep(e.x, 1.0, e.z, B.yaw + e.n * 2.1, 3.05, 6.1, 1, [1, 0.7, 0.38], 0.26, 0.85); if (e.n % 2) fx.spark(5, e.x, 0.2, e.z, INK.dust, { v: 5, up: 0.8, size: 0.24, life: 0.4, soft: true, fall: 1, spread: 1.4 }); break;
      case 'land': waves.push({ kind: 'ring', x: e.x, z: e.z, r: e.r, t: 0, life: 0.4, ink: INK.own }); fx.spark(24, e.x, 0.2, e.z, INK.own, { v: 6, up: 5, size: 0.1, life: 0.5 }); fx.spark(12, e.x, 0.2, e.z, INK.dust, { v: 4, up: 1.5, size: 0.4, life: 0.7, soft: true, fall: 1 }); flash(e.x, 1, e.z, 9, [1.4, 0.8, 0.35], 0.3); shake(0.16, 9); break;
      case 'pull': waves.push({ kind: 'pull', x: e.x, z: e.z, r: e.r, t: 0, life: 0.35, ink: INK.pull }); break;
      case 'cry': waves.push({ kind: 'ring', x: B.x, z: B.z, r: 4.2, t: 0, life: 0.5, ink: rgb(0xff6a3a) }); flash(B.x, 1.6, B.z, 9, [1.6, 0.5, 0.2], 0.5); fx.spark(20, B.x, 1.2, B.z, INK.foe, { v: 3, up: 4, size: 0.09, life: 0.7 }); break;
      case 'hit': { const o = at(e.id); if (o) { o.flash = Math.max(o.flash, (e.big ? feel['F-HIT-04'].flash : 2) + 1); o.hurt = 0.16; o.shove = e.from; } const h = o ? o.high : 1.4; const y = h * 0.6; fx.spark(e.crit ? 16 : 8, e.x, y, e.z, e.crit ? INK.gold : INK.bone, { v: e.crit ? 9 : 6.5, up: 3, size: e.crit ? 0.1 : 0.075, life: 0.32, yaw: e.from, wide: 0.9 }); fx.spark(1, e.x, y, e.z, [1, 0.9, 0.7], { v: 0, up: 0, size: e.crit ? 0.8 : 0.5, life: 0.09, fall: 0 }); const F = e.big ? feel['F-HIT-04'] : e.crit ? feel['F-HIT-02'] : feel['F-HIT-01']; pause(F.stop); if (F.shake) shake(...F.shake); fx.say(e.crit ? e.n + '!' : e.n, e.x, h + 0.35, e.z, e.crit ? [1, 0.82, 0.2] : e.echo ? [1, 0.72, 0.42] : e.weak ? [0.72, 0.9, 1] : WHITE, F.size * (e.skill === 'SK-03' ? 0.85 : 1)); break; }
      case 'immune': { const o = at(e.id); if (o && !(o.saidAt > time - 0.5)) { o.saidAt = time; fx.say('免疫', o.x, o.high + 0.4, o.z, [0.75, 0.72, 0.85], 0.9); } break; }
      case 'break': { const o = at(e.id); if (o) { fx.say('打断', o.x, o.high + 0.5, o.z, [0.7, 0.95, 1], 0.95); o.act = null; } break; }
      case 'dodged': fx.say('闪避', B.x, 2.5, B.z, [0.65, 1, 0.9], 1.05); break;
      case 'die': { const o = at(e.id); if (!o) break; bodies.delete(e.id); pause(e.lord ? 14 : feel['F-HIT-03'].stop); shake(...(e.lord ? [0.35, 26] : feel['F-HIT-03'].shake)); const far = e.lord ? 0.4 : 1 + Math.random(); const a = o.actor; a.go('Death_C_Skeletons', { fade: 0.05, loop: false, pace: e.lord ? 1 : 1.7, again: true }); corpses.push({ ...o, actor: a, vx: Math.sin(e.yaw) * far * 3.4, vz: Math.cos(e.yaw) * far * 3.4, t: 0, life: e.lord ? 5 : 1.7, flash: 2, bar: 0 }); fx.spark(e.elite || e.lord ? 30 : 12, o.x, 0.9, o.z, INK.bone, { v: 5, up: 5, size: 0.12, life: 0.7, yaw: e.yaw, wide: 1.6 }); if (e.lord) { flash(o.x, 2, o.z, 18, [2, 1.6, 2.4], 1.1); for (let i = 0; i < 3; i++) waves.push({ kind: 'ring', x: o.x, z: o.z, r: 5 + i * 2.4, t: -i * 0.12, life: 0.8, ink: INK.tomb }); } if (corpses.length > 60) corpses.shift(); break; }
      case 'swing': { const o = at(e.id); if (!o) break; if (e.shape?.form === 'sector' && (o.lord || o.elite)) fx.sweep(o.x, o.lord ? 1.7 : 1.1, o.z, e.shape.yaw, e.shape.r, e.shape.arc * RAD, -1, o.lord ? [0.85, 0.5, 1] : [1, 0.45, 0.3], 0.26, 1.1); else if (e.shape) fx.sweep(o.x, 0.9, o.z, e.shape.yaw, e.shape.r + 0.1, 1.5, 1, [1, 0.42, 0.3], 0.16, 0.6); if (e.name === '横扫') { shake(0.08, 6); } if (e.name === '冲锋') shake(0.14, 14); break; }
      case 'burst': { const ice = e.kind === 'ice', c = ice ? INK.ice : INK.tomb; waves.push({ kind: 'ring', x: e.x, z: e.z, r: e.r, t: 0, life: 0.35, ink: c }); fx.spark(26, e.x, 0.3, e.z, c, { v: 4, up: 8, size: 0.13, life: 0.6, spread: e.r * 0.8 }); flash(e.x, 1, e.z, 7, ice ? [0.4, 1.1, 1.7] : [1.1, 0.4, 1.7], 0.3); shake(0.07, 6); break; }
      case 'hurt': hero.flash = 3; hero.hurt = 0.2; fx.say(e.n, B.x, 2.3, B.z, [1, 0.32, 0.26], 1.15); fx.spark(8, B.x, 1.1, B.z, INK.blood, { v: 4, up: 3, size: 0.08, life: 0.4 }); if (e.n > game.sheet().life * 0.15) shake(0.12, 8); break;
      case 'frozen': fx.say('冻结', B.x, 2.6, B.z, [0.5, 0.88, 1], 1.2); break;
      case 'heal': if (e.n >= 1) fx.say('+' + Math.round(e.n), B.x, 2.4, B.z, [0.5, 1, 0.6], 0.95); break;
      case 'level': waves.push({ kind: 'ring', x: B.x, z: B.z, r: 3.4, t: 0, life: 0.9, ink: INK.gold }); fx.spark(40, B.x, 0.3, B.z, INK.gold, { v: 1.4, up: 7, size: 0.1, life: 1.1, spread: 0.8, fall: 4 }); flash(B.x, 1.5, B.z, 11, [1.8, 1.3, 0.5], 0.9); break;
      case 'summon': waves.push({ kind: 'ring', x: e.x, z: e.z, r: 4, t: 0, life: 0.6, ink: rgb(0x7dff6b) }); break;
      case 'stage': waves.push({ kind: 'ring', x: e.x, z: e.z, r: 8, t: 0, life: 0.9, ink: INK.tomb }); flash(e.x, 2, e.z, 16, [1.4, 0.4, 2], 1); shake(0.2, 20); break;
      case 'guard': waves.push({ kind: 'ring', x: e.x, z: e.z, r: 6, t: 0, life: 1.4, ink: INK.tomb }); break;
      case 'drop': { const d = game.drops.find((q) => q.id === e.id); if (d) addDrop(d); if (e.rarity === 3) flash(e.x, 1.5, e.z, 9, [2, 0.9, 0.25], 0.7); break; }
      case 'chest': tomb.openLid(game.chests.findIndex((c) => c.id === e.id)); fx.spark(18, e.x, 0.8, e.z, INK.gold, { v: 2.5, up: 5, size: 0.08, life: 0.8 }); break;
      case 'room': tomb.reveal(e.room); break;
      case 'shotEnd': if (!e.own) fx.spark(4, e.x, 1, e.z, INK.bone, { v: 2, up: 2, size: 0.05, life: 0.3 }); break;
      case 'respawn': bodies.clear(); hero = ownBody(); eye.x = B.x; eye.z = B.z; break;
    }
  }
  function rubble(e, n, ink) { for (let i = 0; i < n; i++) { const a = e.yaw + (Math.random() - 0.5) * e.arc * RAD, d = (0.25 + Math.random() * 0.75) * e.r; fx.spark(1, e.x + Math.sin(a) * d, 0.15, e.z + Math.cos(a) * d, i % 3 ? ink : INK.dust, { v: 1.5, up: 5 + Math.random() * 3, size: i % 3 ? 0.1 : 0.3, life: 0.55, soft: !(i % 3), fall: i % 3 ? 14 : 2 }); } }

  // ---------------------------------------------------------------- the hero's body, held to the frames the rules count
  const timed = (b, t, w) => (t < w ? b.from + ((b.hit - b.from) * t) / Math.max(1, w) : b.hit + Math.min(b.end - b.hit, (t - w) * 1.15)) / 30;
  const hold = (A, b, t, w, fade = 0.05) => { if (A.clip !== b.clip || A.own !== b.n) { A.go(b.clip, { fade, loop: false, again: true }); A.own = b.n; } A.t = timed(b, t, w); A.pace = 0; };
  function heroPose(dt, k) {
    const B = game.body, A = hero.actor, a = B.act; hero.x += (B.x - hero.x) * k; hero.z += (B.z - hero.z) * k; if (hyp(B.x - hero.x, B.z - hero.z) > 1.4) { hero.x = B.x; hero.z = B.z; } hero.yaw += turn(hero.yaw, B.yaw) * Math.min(1, dt * 26); let y = 0, lean = 0, yaw = hero.yaw, over = null; const moving = hyp(B.vx, B.vz) > 0.012;
    if (game.floor.camp) { A.go('Sit_Floor_Idle', { fade: 0 }); yaw = 1.15; } else if (game.phase === 'dead') { A.go('Death_A', { loop: false, fade: 0.08 }); } else if (B.frozen > game.frame) { A.pace = 0; } else if (a && a.id === 'SK-01') hold(A, { ...(a.step ? SLASH : CROSS), n: a.n }, a.t, a.w); else if (a && a.id === 'SK-02') hold(A, { ...CHOP, n: a.n }, a.t, a.w); else if (a && a.id === 'SK-06') { hold(A, { ...SMASH, n: a.n }, a.t, a.w); y = a.t < a.w ? Math.sin(Math.min(1, a.t / a.w) * Math.PI) * 1.5 : 0; }
    else if (a && a.id === 'SK-04') { const f = a.t - a.w, air = skills['SK-04'].air; if (f < 0) A.go('Jump_Start', { fade: 0.04, loop: false, at: 0.25, pace: 2 }); else { hold(A, { ...SMASH, n: a.n }, f, air, 0.08); y = f < air ? 4 * 2.2 * (f / air) * (1 - f / air) : 0; } }
    else if (a && a.id === 'SK-03') { if (a.t < a.w) A.go('2H_Melee_Attack_Spinning', { fade: 0.06, at: 0 }); A.go('2H_Melee_Attack_Spinning', { fade: 0.06 }); A.pace = a.end != null ? 0.6 : 1.45; }
    else if (a && a.id === 'EV-01') { lean = 0.35; }
    else { if (moving) { A.go(LOOK.run, { fade: 0.1 }); A.pace = (hyp(B.vx, B.vz) * 60) / 5.3; } else { A.go(LOOK.idle, { fade: 0.14 }); A.pace = 1; } if (a && a.id === 'SK-05') { const t = a.t + 6; over = { clip: 'Cheer', t: Math.min(0.75, t / 26), k: Math.min(1, a.t / 4) * (a.t > a.w + 6 ? Math.max(0, 1 - (a.t - a.w - 6) / 5) : 1) }; } }
    A.tick(dt, pack.clips); const cry = B.cry > game.frame, frost = B.frozen > game.frame, low = 0; void low; const alt = B.dodge > game.frame;
    folk.draw({ kind: 'hero', x: hero.x, y, z: hero.z, yaw, size: 0.9, clip: A.clip, t: A.t, from: A.from, ft: A.ft, mix: A.mix, over, lean, flash: hero.flash > 0 ? 0.65 * Math.min(1, hero.flash / 2) : 0, tint: frost ? [0.5, 0.9, 1.3] : [0.66, 0.62, 0.6], mark: hoverId === 'hero' ? WHITE : frost ? [0.12, 0.5, 0.8] : cry ? [0.75, 0.2, 0.04] : alt ? [0.1, 0.5, 0.45] : [0, 0, 0] });
    if (alt) { hero.ghost = (hero.ghost || 0) + 1; } if (cry && Math.random() < dt * 22) fx.spark(1, hero.x, 0.4, hero.z, INK.foe, { v: 0.7, up: 3, size: 0.09, life: 0.7, spread: 0.5, fall: -1 }); fx.ground(hero.x, hero.z, hero.yaw, 0.62, 0, 0, 0, cry ? INK.foe : [1, 0.86, 0.55], 0.55, 0.5, 0.9);
  }
  /** How far a lane goes before a wall ends it, looked up once. */
  const reach = (a) => { if (a.seenLen) return a.seenLen; const s = a.shape; let d = 0; while (d < s.len && !hits(game.floor, s.x + Math.sin(s.yaw) * d, s.z + Math.cos(s.yaw) * d, 0.05)) d += 0.25; return (a.seenLen = Math.max(0.5, Math.min(d, s.len))); };
  function foePose(o, dt, k) {
    let b = bodies.get(o.id); const K = BODY[o.kind]; const size = K.size * (o.elite ? 1.32 : 1) * (o.guard ? 0.82 : 1);
    if (!b) { b = { id: o.id, kind: o.kind, actor: new Actor(o.lord && !o.awake ? 'Idle_Combat' : K.idle), x: o.x, z: o.z, yaw: o.yaw, flash: 0, hurt: 0, late: 1, size, high: size * (o.lord ? 2.7 : 2.4), lord: o.lord, elite: o.elite, tint: K.tint.map((c) => c * (0.9 + ((o.id * 37) % 20) / 100)), mark: o.elite ? GIFT[o.elite[0]].map((c) => c * 0.32) : o.lord ? [0.16, 0.03, 0.22] : [0, 0, 0], body: K.kind, birth: o.born > game.frame ? 0 : 1 }; b.actor.t = (o.id * 0.37) % 1; bodies.set(o.id, b); }
    b.x += (o.x - b.x) * k; b.z += (o.z - b.z) * k; if (hyp(o.x - b.x, o.z - b.z) > 2) { b.x = o.x; b.z = o.z; } b.yaw += turn(b.yaw, o.yaw) * Math.min(1, dt * 14); const A = b.actor, a = o.act, sp = o.walked >= game.frame - 1 ? hyp(o.vx, o.vz) * 60 : 0; let y = 0, over = null, lean = 0, squash = 1, fade = 0;
    if (o.born > game.frame) { const q = 1 - (o.born - game.frame) / (o.guard ? 90 : 40); y = -2.4 * size * 0.5 * (1 - q); fade = 1 - q; if (Math.random() < dt * 30) fx.spark(1, o.x, 0.2, o.z, o.guard ? INK.tomb : rgb(0x7dff6b), { v: 1, up: 3, size: 0.1, life: 0.5, spread: 0.7 }); A.go(K.idle); }
    else if (o.shift > 0) { A.go('Taunt_Longer', { fade: 0.15, loop: false, pace: 1.6 }); A.loop = false; b.glow = 1; } else if (o.stunTo > game.frame) { A.pace = 0.25; }
    else if (a) { if (a.dash) { if (a.t < a.wind) { hold(A, { clip: '1H_Melee_Attack_Jump_Chop', from: 2, hit: 12, end: 13, n: a }, a.t, a.wind, 0.15); lean = 0.18 * (a.t / a.wind); } else { A.go('Running_C', { fade: 0.06 }); A.pace = 2.4; lean = 0.42; } } else if (a.shot) { A.go('2H_Ranged_Aiming', { fade: 0.18 }); A.pace = 1; } else hold(A, { ...K.blow, n: a }, a.t, a.wind, 0.1); b.after = { blow: K.blow, t: 0, w: a.wind, shot: !!a.shot, act: a }; }
    else if (b.after && o.rest > 0 && !b.after.act.dash) { b.after.t += dt * 60; if (b.after.shot) { A.go('2H_Ranged_Shoot', { fade: 0.03, loop: false, pace: 1.6 }); } else { A.t = timed(b.after.blow, b.after.w + b.after.t, b.after.w); A.pace = 0; } }
    else { b.after = null; if (sp > 0.4) { A.go(K.walk, { fade: 0.16 }); A.pace = (sp / 3) * K.pace * (o.kind === 'MO-03' ? 0.62 : 1) * (o.elite ? 0.8 : 1); } else { A.go(K.idle, { fade: 0.2 }); A.pace = 1; } }
    A.tick(dt, pack.clips); if (b.flash > 0) b.flash -= dt * 60; if (b.hurt > 0) { b.hurt -= dt; squash = 1 - 0.1 * Math.sin((b.hurt / 0.16) * Math.PI); lean -= 0.16 * (b.hurt / 0.16) * Math.cos(turn(b.yaw, b.shove || 0)) * -1; }
    const slow = o.slowTo > game.frame, stun = o.stunTo > game.frame, guard = o.shieldTo > game.frame && o.shield > 0; const pulse = o.lord ? 0.75 + 0.25 * Math.sin(time * 4) : 1; let mark = b.mark.map((c) => c * pulse * (o.lord ? o.stage : 1)); if (guard) mark = [0.42, 0.42, 0.6]; if (o.shift > 0) mark = [0.7, 0.2, 1]; if (o.id === hoverId) mark = mark.map((c) => c + 0.42); const wind = a && !a.shot ? a.t / a.wind : 0; if (wind > 0.55 && Math.floor(time * 18) % 2) mark = [0.7, 0.2, 0.06];
    folk.draw({ kind: b.body, x: b.x, y, z: b.z, yaw: b.yaw, size: b.size, clip: A.clip, t: A.t, from: A.from, ft: A.ft, mix: A.mix, over, lean, squash, tint: slow ? [0.45, 0.62, 0.95] : b.tint, flash: b.flash > 0 ? 0.8 : 0, mark, fade });
    // what it is about to strike
    if (a) { const s = a.shape, q = clamp((a.t + 1) / a.wind, 0, 1); if (a.shot) { if (tomb.seenAt(o.x, o.z) > 0.3) fx.ground(s.x, s.z, s.yaw, reach(a), 0.34, 2, q, INK.shot, 0.75, 0.8, 0.8); } else if (a.t <= a.wind) fx.ground(s.x, s.z, s.yaw, s.form === 'lane' ? reach(a) : s.r, s.form === 'lane' ? s.w : s.arc ? s.arc * RAD : 0, s.form === 'lane' ? 2 : s.form === 'sector' ? 1 : 0, q, INK.foe, o.lord || o.elite ? 1 : 0.78); }
    if (o.elite) fx.ground(b.x, b.z, 0, o.r + 0.35, 0, 0, 0, GIFT[o.elite[0]], 0.8, 0.4, 0.9, 1.6); if (o.elite?.[1]) fx.ground(b.x, b.z, 0, o.r + 0.55, 0, 0, 0, GIFT[o.elite[1]], 0.75, 0, 0.9); if (guard) fx.ground(b.x, b.z, 0, o.r + 0.75, 0, 0, 0, INK.shock, 0.7, 0.5, 1, -2);
    if (stun && Math.random() < dt * 9) fx.spark(1, b.x, b.high, b.z, INK.gold, { v: 0.8, up: 1, size: 0.09, life: 0.5, spread: 0.3 }); const part = Math.max(0, o.hp / o.max); b.late += (part - b.late) * Math.min(1, dt * 5); if (!o.lord && (part < 1 || o.elite) && o.awake) fx.life(b.x, b.high + 0.12, b.z, part, b.late, guard ? o.shield / (o.max * 0.3) : 0, o.elite ? [1, 0.62, 0.16] : [0.86, 0.2, 0.17], o.elite ? 0.062 : 0.034, o.elite ? 0.0072 : 0.0046);
  }

  function draw(dt, alpha = 1, paused = false) {
    if (!game) return; void alpha; const live = dt; let d = dt; if (stop > 0) { stop -= dt; d = dt * 0.06; } if (paused) d = 0; time += live; uniforms.uTime.value = time; const B = game.body; folk.begin(); fx.begin(); const k = d > 0 ? 1 - Math.exp(-dt * 34) : 0;
    if (hero.flash > 0) hero.flash -= dt * 60; heroPose(d, k); let far = 30; void far; const near = []; for (const o of game.foes) { if (Math.abs(o.x - B.x) < 24 * viewWide && o.z - B.z < 15 && B.z - o.z < 24) near.push(o); } for (const o of near) foePose(o, d, k); if (near.length < bodies.size) for (const id of bodies.keys()) if (!near.some((o) => o.id === id)) bodies.delete(id);
    folk.edges(near.length < (phone ? 45 : 130));
    for (let i = corpses.length - 1; i >= 0; i--) { const c = corpses[i]; c.t += d; if (c.t > c.life) { corpses.splice(i, 1); continue; } const e = Math.exp(-c.t * 5); c.x += c.vx * d * e; c.z += c.vz * d * e; c.actor.tick(d, pack.clips); if (c.flash > 0) c.flash -= d * 60; folk.draw({ kind: c.body, x: c.x, y: 0, z: c.z, yaw: c.yaw, size: c.size, clip: c.actor.clip, t: c.actor.t, from: c.actor.from, ft: c.actor.ft, mix: c.actor.mix, tint: c.tint, flash: c.flash > 0 ? 0.8 : 0, fade: clamp((c.t - c.life + 0.7) / 0.7, 0, 1) }); }
    // marks that wait on the ground
    for (const z of game.zones) { const q = clamp((game.frame - z.from + 1) / ((z.at || z.to) - z.from), 0, 1); if (z.kind === 'shock') fx.ground(z.x, z.z, 0, z.r, 0, 0, 0, INK.shock, 0.85 * Math.min(1, (z.to - game.frame) / 30), 0.9, 0.9, 1.4); else if (z.kind === 'echo') fx.ground(z.shape.x, z.shape.z, z.shape.yaw, z.shape.r, z.shape.arc * RAD, 1, q, INK.echo, 0.5, 0.6, 0.6); else fx.ground(z.x, z.z, 0, z.r, 0, 0, q, z.kind === 'ice' ? INK.ice : INK.tomb, 1); }
    if (B.act?.id === 'SK-04' && B.act.t < 36) fx.ground(B.act.x, B.act.z, 0, skills['SK-04'].r, 0, 0, clamp(B.act.t / 36, 0, 1), INK.own, 0.6);
    for (let i = waves.length - 1; i >= 0; i--) { const w = waves[i]; w.t += d; if (w.t > w.life) { waves.splice(i, 1); continue; } if (w.t < 0) continue; const q = w.t / w.life, e = 1 - (1 - q) ** 3; if (w.kind === 'pull') fx.ground(w.x, w.z, 0, w.r * (1 - q * 0.6), 0, 0, 0, w.ink, 0.7 * (1 - q), 0.3, 1, -9); else if (w.kind === 'slam') fx.ground(w.x, w.z, w.yaw, w.r * (0.35 + 0.65 * e), w.arc, 1, 1, w.ink, (1 - q) * 0.95, 1.5, 1.1); else fx.ground(w.x, w.z, 0, w.r * (0.15 + 0.85 * e), 0, 0, 1, w.ink, (1 - q) * 0.9, 0.7, 1.3); }
    for (const g of tomb.glows) if (Math.abs(g.x - B.x) < 26 * viewWide && Math.abs(g.z - B.z) < 26) { fx.flame(g.x, g.y, g.z, 0.95 * (0.6 + 0.4 * g.k), [1, 0.42, 0.1]); if (Math.random() < d * 1.5) fx.spark(1, g.x, g.y, g.z, [1, 0.5, 0.15], { v: 0.4, up: 1.6, size: 0.03, life: 1.2, fall: -0.4 }); }
    const way = game.rift ? game.out : (!game.floor.last || game.lordDown) && game.floor.out; if (way && tomb.seenAt(way[0], way[1]) > 0.5) { fx.ground(way[0], way[1], 0, 1.5, 0, 0, 0, INK.way, 1, 1, 1, 1.2); fx.ground(way[0], way[1], 0, 0.9, 0, 0, 0, INK.way, 0.8, 0.5, 1, -2); wayMesh.visible = true; wayMesh.position.set(way[0], 0, way[1]); } else wayMesh.visible = false;
    // loot
    const have = new Set(game.drops.map((q) => q.id)); for (const [id, e] of drops) if (!have.has(id)) { loot.remove(e.mesh); if (e.beam) loot.remove(e.beam); drops.delete(id); } for (const q of game.drops) if (!drops.has(q.id)) addDrop(q, true);
    for (const e of drops.values()) { e.t += d; const seen = tomb.seenAt(e.d.x, e.d.z) > 0.5; e.mesh.visible = seen; if (e.beam) e.beam.visible = seen; if (!seen) continue; const slow = e.d.item?.rarity === 3 ? 0.5 : 0.28, q = Math.min(1, e.t / slow), y = q < 1 ? 1.4 * (1 - q) * (1 + q * 2.2) : 0; e.mesh.position.set(e.d.x, 0.32 + y + (q >= 1 ? 0.05 * Math.sin(time * 2.4 + e.d.x) : 0), e.d.z); e.mesh.rotation.set(e.d.kind === 'item' ? -0.5 : 0, time * 1.1 + e.d.x, 0); if (e.beam) { e.beam.position.set(e.d.x, 0, e.d.z); e.beam.scale.set(1, e.high * q * (0.96 + 0.04 * Math.sin(time * 5)), 1); } if (e.d.kind === 'item') fx.ground(e.d.x, e.d.z, 0, 0.42 + e.d.item.rarity * 0.08, 0, 0, 0, RANKC[e.d.item.rarity], 0.9, e.d.item.rarity > 1 ? 1.4 : 0.4, 0.9); }
    // things in the air
    const flying = new Set(); for (const s of game.shots) { flying.add(s.id); if (s.own) { fx.sweep(s.x, 0.95, s.z, s.yaw, 0.95, 1.7, 1, [1, 0.72, 0.36], 0.09, 0.8); continue; } let m = shots.get(s.id); if (!m) { m = thing('arrow'); m.rotation.order = 'YXZ'; loot.add(m); shots.set(s.id, m); } m.position.set(s.x, 1.05, s.z); m.rotation.set(Math.PI / 2, s.yaw, 0); fx.spark(1, s.x, 1.05, s.z, INK.shot, { v: 0.1, up: 0, size: 0.06, life: 0.18, fall: 0 }); } for (const [id, m] of shots) if (!flying.has(id)) { loot.remove(m); shots.delete(id); }
    tomb.tick(live); folk.end(); fx.end(d);
    for (let i = 0; i < FLASHES; i++) { const l = lights[i], v = uniforms.uFlashC.value[i]; if (!l) { v.set(0, 0, 0); continue; } l.t += d; const q = 1 - l.t / l.life; if (q <= 0) { lights[i] = null; v.set(0, 0, 0); continue; } uniforms.uFlash.value[i].set(l.x, l.y, l.z, l.r); v.set(...l.c).multiplyScalar(q * q * 0.9); }
    // the eye: a circle of twelve metres about the hero stays on the screen (M01-07)
    eye.x += (hero.x - eye.x) * (1 - Math.exp(-dt * 9)); eye.z += (hero.z - eye.z) * (1 - Math.exp(-dt * 9)); let sx = 0, sz = 0; if (eye.shakeT < eye.shake && !paused) { eye.shakeT += dt; const q = 1 - eye.shakeT / eye.shake; sx = Math.sin(time * 91) * eye.amp * q * 1.6; sz = Math.sin(time * 77 + 1) * eye.amp * q * 1.6; }
    const D = eyeFar() * eye.zoom; cam.position.set(eye.x + eye.shift + sx + dir.x * D, dir.y * D, eye.z + sz + 0.4 + dir.z * D); cam.lookAt(eye.x + eye.shift + sx, 0, eye.z + sz + 0.4); uniforms.uHero.value.set(hero.x, 0, hero.z); uniforms.uCam.value.copy(cam.position); cam.updateMatrixWorld(); gl.info.reset(); gl.render(scene, cam);
  }
  let viewWide = 1, hoverId = null; function eyeFar() { const a = W / H; viewWide = Math.min(1.2, Math.max(0.6, a / 1.6)); return a > 1.2 ? 32 : 32 * Math.min(1.35, 1.2 / a * 0.92); }
  const wayMesh = new THREE.Mesh(shaft, wayBeam); wayMesh.scale.set(4.5, 5, 4.5); wayMesh.visible = false; wayMesh.renderOrder = 5; scene.add(wayMesh);
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), v3 = new THREE.Vector3();
  return { gl, cam, scene, folk, fx, eye, enter, on, draw, resize, setRatio(r) { ratio = r; resize(); }, ratio: () => ratio, bodies, hero: () => hero,
    hover(id) { hoverId = id; },
    /** Where on the ground a point of the screen is. */
    ground(px, py) { ray.setFromCamera({ x: (px / W) * 2 - 1, y: 1 - (py / H) * 2 }, cam); return ray.ray.intersectPlane(plane, v3) ? [v3.x, v3.z] : null; },
    screen(x, y, z) { v3.set(x, y, z).project(cam); return [((v3.x + 1) / 2) * W, ((1 - v3.y) / 2) * H, v3.z < 1]; }, seenAt: (x, z) => (tomb ? tomb.seenAt(x, z) : 0), stats: () => ({ calls: gl.info.render.calls, tris: gl.info.render.triangles, bodies: folk.count() }), note: onNote, mobs, boss, powers };
}
