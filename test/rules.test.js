// Every test carries the number of the item of the document it checks.
import test from 'node:test'; import assert from 'node:assert/strict';
import data from '../src/core/data.json' with { type: 'json' };
import { createGame, newHero, train, need } from '../src/core/game.js';
import { buildFloor, route, clear, free, hits, slide, company, flow } from '../src/core/floor.js';
import { touches, hyp, RAD } from '../src/core/geom.js';
import { makeItem, rollRarities, sheet, middle, guardOf, compare, formed, baseOf, poolOf, RELICS, SLOTS } from '../src/core/items.js';
import * as camp from '../src/core/camp.js';
import { stream, u, range } from '../src/core/rng.js';
const { rules, skills, mobs, elite, boss } = data;

/** A bare hall, 40 m long and 28 wide, nobody in it: the hero stands at 20, 16. */
function hall(props = []) {
  const f = buildFloor({ seed: 3, depth: 1, first: true }); f.spawns = []; f.chests = []; f.props = props; const W = f.W; f.tile.fill(-1); for (let z = 1; z < 8; z++) for (let x = 1; x < 11; x++) f.tile[x + z * W] = 0; f.rooms = [{ id: 0, x: 1, z: 1, w: 10, h: 7, mid: [24, 18], doors: [] }]; f.start = 0; f.into = [20, 16]; f.out = [40, 28]; f.last = false; return f;
}
import { ground } from '../src/core/floor.js';
const arena = (hero = {}, { props = [], depth = 1, rage = 0 } = {}) => { const h = { ...newHero(), ...hero }; const f = hall(props); ground(f); const g = createGame({ hero: h, depth, floor: f, seed: 11 }); g.body.rage = rage; g.keepEvents = true; g.run = (n) => { for (let i = 0; i < n; i++) g.step(); return g; }; g.all = (t) => g.ev.filter((e) => e.type === t); return g; };
const all = (extra = {}) => ({ level: 10, skills: { 'SK-01': 1, 'SK-02': 1, 'SK-03': 1, 'SK-04': 1, 'SK-05': 1, 'SK-06': 1 }, ...extra });
const dummy = (g, dx, dz, more = {}) => { const o = g.foe('MO-01', 20 + dx, 16 + dz, 0, more); o.stunTo = 1e9; o.awake = false; o.wakeAt = 1e9; o.hp = o.max = more.life || 1e6; g.wakeless = true; return o; };
const bare = { armor: 0 };
const axe = (h, dmg) => { h.worn = { ...h.worn, weapon: { id: 900, slot: 'weapon', level: 1, rarity: 0, name: 't', affixes: [] } }; return dmg; };
const wearing = (h, power, slot) => { h.worn = { ...h.worn, [slot]: { id: 901, slot, level: 1, rarity: 3, name: 't', affixes: [], power } }; return h; };

test('the document gives the numbers: 57 core items and the 8 of the long line', () => { assert.equal(data.takes.filter((t) => t.kind === '核心').length, 57); assert.equal(data.takes.length, 65); });

test('M01-01 ten metres in 123 ± 3 frames, no overshoot, and a stop is a stop', () => {
  const g = arena(); g.moveTo(30, 16); let n = 0, far = 0; while (hyp(g.body.x - 30, g.body.z - 16) > 0.02 && n < 200) { g.step(); n++; far = Math.max(far, g.body.x); } assert.ok(Math.abs(n - 123) <= 3, `${n}`); assert.ok(far <= 30.001);
  const h = arena(); h.steer(1, 0); h.run(60); h.steer(0, 0); h.step(); const x = h.body.x; h.run(30); assert.ok(Math.abs(h.body.x - x) <= 0.05);
});
test('M01-02 round a wall, and as near as may be to where nobody can go', () => {
  const g = arena({}, { props: [{ x: 24, z: 16, w: 1, d: 10 }, { x: 34, z: 16, w: 6, d: 6 }] }); g.moveTo(28, 16); g.run(400); assert.ok(hyp(g.body.x - 28, g.body.z - 16) < 0.1); g.moveTo(34, 16); g.run(500); assert.ok(hits(g.floor, g.body.x, g.body.z, 0.52), 'at its edge'); assert.ok(!hits(g.floor, g.body.x, g.body.z, 0.4)); assert.ok(g.all('far').length);
  const r = stream(4), over = []; for (let s = 1; s <= 20; s++) { const f = buildFloor({ seed: s, depth: 1 }); const p = route(f, ...f.into, ...f.out); assert.ok(p); let [x, z] = f.into; for (const [a, b] of p) { assert.ok(clear(f, x, z, a, b, 0.4), 'every leg is open'); x = a; z = b; } over.push(p.length); } void r; void over;
});
test('M01-03 thirty about the hero: nobody inside another, nobody in a wall', () => {
  const g = arena({ level: 90 }); for (let i = 0; i < 30; i++) { const o = g.foe('MO-01', 20 + Math.sin(i) * 6, 16 + Math.cos(i) * 6, 0); o.awake = true; o.dmg = 0; } g.run(240); let deep = 0; for (const a of g.foes) { assert.ok(!hits(g.floor, a.x, a.z, a.r - 0.02)); for (const b of g.foes) if (a.id < b.id) deep = Math.max(deep, a.r + b.r - hyp(a.x - b.x, a.z - b.z)); deep = Math.max(deep, a.r + 0.4 - hyp(a.x - g.body.x, a.z - g.body.z)); } assert.ok(deep < 0.05, `${deep}`);
  const x = g.body.x; g.dodge(1, 0); g.run(13); assert.ok(g.body.x - x > 2, 'a dodge goes through them');
});
test('M01-04 nine frames safe, three metres in twelve, ready again after three hundred', () => {
  for (const [t, safe] of [[8, true], [9, false]]) { const g = arena(); g.run(2); g.dodge(1, 0); g.step(); const at = g.frame; g.run(t); assert.equal(g.frame - at, t); const hp = g.body.hp; g.hurt(5, 'melee', null, 't'); assert.equal(g.body.hp === hp, safe, `T+${t}`); }
  const g = arena(); g.dodge(1, 0); g.step(); const at = g.frame; g.run(12); assert.ok(Math.abs(g.body.x - 23) < 0.01, `${g.body.x}`); g.run(299 - (g.frame - at)); g.dodge(1, 0); assert.equal(g.all('deny').length, 1); g.step(); g.dodge(1, 0); assert.equal(g.all('deny').length, 1);
});
test('M01-06 one command does one thing; a thing is taken once, and never by walking over it', () => {
  const g = arena(); const d = g.dropItem(makeItem(stream(1), 5, 1, 1)); g.moveTo(d.x, d.z); g.run(60); assert.equal(g.hero.bag.length, 0); g.take(d.id); g.run(60); g.take(d.id); g.run(10); assert.equal(g.hero.bag.length, 1); assert.equal(g.drops.length, 0);
});
test('M02-01 a slam pays at its first judged frame; broken before that, it costs nothing', () => {
  const g = arena(all(), { rage: 30 }); const o = dummy(g, 2, 0); g.cast('SK-02', 22, 16); g.run(10); assert.equal(g.body.act.id, 'SK-02'); g.freeze(5); assert.equal(g.body.rage, 30); g.run(30); assert.equal(o.hp, 1e6);
  g.cast('SK-02', 22, 16); g.step(); const at = g.frame; g.run(14); assert.equal(g.body.rage, 30); g.step(); assert.equal(g.frame - at, 15); assert.equal(g.body.rage, 0); g.run(30); assert.equal(g.all('hit').length, 1);
});
test('M02-02 a press waits twelve frames and no more; the last one pressed is the one kept', () => {
  for (const [early, goes] of [[13, false], [12, true], [5, true]]) { const g = arena(all(), { rage: 100 }); dummy(g, 2, 0); g.cast('SK-02', 22, 16); g.step(); const T = g.frame + 15 + 2 + 10; while (g.frame < T - early) g.step(); g.cast('SK-01', 22, 16); g.run(early + 1); assert.equal(g.body.act?.id === 'SK-01', goes, `${early}`); if (goes) assert.equal(g.all('act').at(-1).frame, T); }
  const g = arena(all(), { rage: 100 }); g.cast('SK-02', 22, 16); g.run(20); g.cast('SK-01', 22, 16); g.cast('SK-05', 22, 16); g.run(30); assert.deepEqual(g.all('act').map((e) => e.id), ['SK-02', 'SK-05']);
});
test('M02-03 haste: 8/2/12/6 becomes 7/2/10/5, 164 blows a minute becomes 190', () => {
  for (const [haste, want, n] of [[0, [8, 2, 12, 6], 164], [0.25, [7, 2, 10, 5], 190]]) { const h = newHero(); h.worn.hands = { ...h.worn.hands, affixes: haste ? [{ id: 'AF-05', v: haste }] : [] }; const g = arena(h); dummy(g, 1.5, 0); g.cast('SK-01', 22, 16); g.step(); const a = g.body.act; assert.deepEqual([a.w, a.s.active, a.rest, a.cancel], want); const per = a.w + a.s.active + a.rest; assert.equal(Math.floor((3599 - a.w) / per) + 1, n); }
});
test('M02-04 a shape hits what its edge touches, in that one frame', () => {
  const c = { form: 'circle', x: 0, z: 0, r: 3 }; assert.ok(touches(c, 3.49, 0, 0.5)); assert.ok(!touches(c, 3.51, 0, 0.5)); const r = stream(9); let wrong = 0;
  for (let i = 0; i < 10000; i++) { const s = u(r) < 0.5 ? { form: 'sector', x: 0, z: 0, yaw: range(r, -3, 3), arc: range(r, 40, 170), r: range(r, 1, 6) } : { form: 'lane', x: 0, z: 0, yaw: range(r, -3, 3), len: range(r, 2, 10), w: range(r, 0.5, 3) }; const x = range(r, -8, 8), z = range(r, -8, 8), rad = range(r, 0.2, 1.2); let min = Infinity;
    for (let a = 0; a <= 90; a++) for (let b = 0; b <= 40; b++) { let px, pz; if (s.form === 'sector') { const t = s.yaw + (a / 90 - 0.5) * s.arc * RAD, k = (b / 40) * s.r; px = Math.sin(t) * k; pz = Math.cos(t) * k; } else { const l = (a / 90) * s.len, k = (b / 40 - 0.5) * s.w; px = Math.sin(s.yaw) * l + Math.cos(s.yaw) * k; pz = Math.cos(s.yaw) * l - Math.sin(s.yaw) * k; } const d = hyp(px - x, pz - z); if (d < min) min = d; } if (Math.abs(min - rad) > 0.16 && min <= rad !== touches(s, x, z, rad)) wrong++; if (i > 1500) break; } assert.equal(wrong, 0);
});
test('M02-05 the split cut’s waves go through everything in their line, and stop at a wall', () => {
  const g = arena(wearing(newHero(), 'PW-05', 'weapon'), { props: [{ x: 20 + 4.6 * Math.sin(120 * RAD), z: 16 + 4.6 * Math.cos(120 * RAD), w: 0.6, d: 3 }] }); const at = (a, d) => dummy(g, Math.sin(a * RAD) * d, Math.cos(a * RAD) * d, {}); const line = [3, 4, 5].map((d) => at(60, d)); const shut = at(120, 5.6); g.cast('SK-01', 25, 16); g.run(60); for (const o of line) assert.ok(o.hp < 1e6); assert.equal(shut.hp, 1e6);
});
test('M02-06 M04-03 the whirl: a hit and five rage every fifteen frames, at 3.5 m/s; letting go ends it', () => {
  const g = arena(all(), { rage: 100 }); const o = dummy(g, 1.5, 0); g.cast('SK-03', 22, 16); g.steer(0, -1); g.run(1 + 6); const z = g.body.z; g.run(60); assert.equal(g.all('whirl').length, 4); assert.equal(g.body.rage, 80); assert.ok(Math.abs(z - g.body.z - 3.5) < 0.12, `${z - g.body.z}`); g.release('SK-03'); g.run(40); assert.equal(g.body.rage, 80); assert.equal(g.body.act, null); assert.ok(o.hp < 1e6);
  const h = arena(all(), { rage: 10 }); h.cast('SK-03', 22, 16); h.run(80); assert.equal(h.all('whirl').length, 2);
});
test('M03-01 a flask gives 35%, once a second; a full belt leaves it on the ground', () => {
  const g = arena(); g.body.hp = 80; assert.ok(g.drink()); assert.equal(g.body.hp, 100); assert.equal(g.body.potions, 2); g.step(); g.body.hp = 60; g.run(58); assert.ok(!g.drink()); g.step(); assert.ok(g.drink()); assert.equal(g.body.hp, 95); assert.equal(g.body.potions, 1);
});
test('M03-02 a foe dies once', () => { const g = arena(); const o = dummy(g, 1, 0, { life: 10 }); axe(g.hero); g.refresh(); g.wound(o, 'SK-01', 1, {}); g.wound(o, 'SK-01', 1, {}); assert.equal(g.all('die').length, 1); assert.equal(g.kills, 1); });
test('M03-03 M03-04 sums add, products multiply, a crit and one weakness multiply once', () => {
  const g = arena(all()); const s = g.sheet(); const o = dummy(g, 1, 0); const hit = (set) => { Object.assign(s, { weapon: 100, crit: 0, critBy: 1.5, tag: {}, vuln: 1, elite: 0 }, set); g.wound(o, 'SK-01', 1, {}); return g.all('hit').at(-1).n; };
  assert.equal(hit({ tag: { basic: 0.3, physical: 0.3 } }), 160); g.body.cry = 1e9; assert.equal(hit({ tag: { basic: 0.3 } }), 156); g.body.cry = 0; assert.equal(hit({ weapon: 0.3 }), 1); o.vulnTo = 1e9; g.zones.push({ kind: 'shock', x: o.x, z: o.z, r: 3, to: 1e9 }); assert.equal(hit({ crit: 1 }), 180); assert.equal(hit({}), 120);
});
test('M03-05 armour: 0, 50 and at most 85 in a hundred', () => { assert.deepEqual([0, 100, 10000].map((a) => guardOf(a, 2)), [0, 0.5, 0.85]); });
test('M03-10 the stronger slow stays and is renewed; a stun is 30, 15 and 0 frames', () => {
  for (const [kind, e, want] of [['MO-01', null, 30], ['MO-01', ['EA-01'], 15], ['BO-01', null, 0]]) { const g = arena(all(), { depth: 3 }); const o = g.foe(kind, 21.5, 16, 0, { elite: e }); o.hp = o.max = 1e6; g.wound(o, 'SK-04', 1, {}); assert.equal(Math.max(0, o.stunTo - g.frame), want); g.wound(o, 'SK-02', 1, {}); assert.equal(o.slow, o.lord ? 0.15 : 0.3); }
});
test('M04-01 M04-02 ten rage for a blow that lands, none for one that does not, and it runs down after four seconds', () => {
  const g = arena(all()); g.cast('SK-01', 22, 16); g.run(30); assert.equal(g.body.rage, 0); for (let i = 0; i < 5; i++) dummy(g, 1.4, i * 0.5 - 1); g.cast('SK-01', 22, 16); g.run(30); assert.equal(g.body.rage, 10); assert.equal(g.cast('SK-02', 22, 16), '怒气不够');
  const h = arena(all(), { rage: 95 }); h.body.calm = 0; h.gain(10); assert.equal(h.body.rage, 100); h.run(239); assert.equal(h.body.rage, 100); h.step(); assert.equal(h.body.rage, 95); const k = arena(all()); k.cast('SK-05', 22, 16); k.run(10); assert.equal(k.body.rage, 20);
});
test('M05-02 ten metres wakes a foe and its room; a wall between does not', () => {
  const g = arena({}, { props: [{ x: 20, z: 10, w: 30, d: 1 }] }); const a = g.foe('MO-01', 30.2, 16, 0), b = g.foe('MO-01', 38, 20, 0), c = g.foe('MO-01', 20, 6.5, 5); g.run(20); assert.ok(!a.awake); g.steer(1, 0); g.run(8); g.steer(0, 0); g.run(40); assert.ok(a.awake && b.awake); assert.ok(!c.awake);
});
test('M05-03 an archer too near gives up its shot and falls back', () => {
  const g = arena(); const o = g.foe('MO-02', 25, 16, 0); o.awake = true; o.ready = 0; g.run(8); assert.ok(o.act?.shot); g.body.x = 21.2; g.step(); assert.equal(o.act, null); g.run(121); const d = hyp(o.x - g.body.x, o.z - g.body.z); assert.ok(d >= 6 && d <= 10.2, `${d}`);
});
test('M05-04 M11-01 M11-02 a floor: its rooms, its ends, its company, and a way through', () => {
  for (let s = 1; s <= 40; s++) for (let d = 1; d <= 3; d++) { const f = buildFloor({ seed: s, depth: d, last: d === 3 }); const n = f.rooms.length; assert.ok(n >= 6 && n <= 10); const loops = f.halls.length - (n - 1); assert.ok(loops >= 0 && loops <= 2); assert.ok(f.side.length >= 1); assert.ok(f.spawns.some((x) => x.elite)); assert.ok(route(f, ...f.into, ...f.out)); if (d === 3) assert.equal(f.spawns.at(-1).room, f.end);
    const field = flow(f, ...f.rooms[f.end].mid, 400); for (const x of f.spawns) { assert.ok(free(f, x.x, x.z, 1), '不在墙里'); assert.ok(field[Math.floor(x.x / 0.5) + Math.floor(x.z / 0.5) * f.N] < 65535, '走得到'); }
    for (const q of f.rooms) { const own = f.spawns.filter((x) => x.room === q.id && !x.elite && x.kind !== 'BO-01'); if (!own.length || q.first) continue; assert.ok(new Set(own.map((x) => x.kind)).size <= 2); const t = own.reduce((a, x) => a + mobs[x.kind].threat, 0); assert.ok(t <= (q.strong ? 4.01 : 10.01), `${t}`); if (!q.strong) assert.ok(t > 7, `${s}/${d}: ${t}`); } }
  for (const [d, want] of [[4, 10], [5, 11], [30, 16]]) assert.equal(Math.min(rules.cap, rules.budget + Math.floor(d / rules.per)), want); void company; void slide;
});
test('M06-02 the four gifts of an elite', () => {
  assert.equal(elite.affixes['EA-01'].speed, 1.4); assert.equal(elite.affixes['EA-02'].wait, 72); assert.equal(elite.affixes['EA-03'].frames, 240); const g = arena(all()); const o = g.foe('MO-01', 22, 16, 0, { elite: ['EA-04'] }); o.awake = true; o.hp = o.max * 0.51; Object.assign(g.sheet(), { weapon: o.max * 0.05 }); g.wound(o, 'SK-01', 1, {}); g.wound(o, 'SK-01', 1, {}); assert.equal(g.foes.filter((q) => q.called).length, 4);
});
test('M06-04 the lord turns twice, untouchable ninety frames each time, even when struck past both', () => {
  const g = arena(all(), { depth: 3 }); const o = g.foe('BO-01', 24, 16, 0); assert.equal(o.max, 1500); o.awake = true; Object.assign(g.sheet(), { weapon: 1200, crit: 0 }); g.wound(o, 'SK-01', 1, {}); assert.equal(o.stage, 2); assert.equal(g.wound(o, 'SK-01', 1, {}), 0); g.run(90); assert.equal(o.stage, 3); assert.equal(g.wound(o, 'SK-01', 1, {}), 0); g.run(89); assert.ok(o.shift > 0); g.step(); assert.equal(o.shift, 0); assert.deepEqual(boss.tomb.n, [3, 5]);
});
test('M06-05 what is drawn on the ground is what is struck: 48, 60 and 90 frames later', () => {
  for (const [turn, wind] of [[0, 48], [1, 60]]) { const g = arena({ level: 30 }, { depth: 3 }); const o = g.foe('BO-01', 23.4, 16, 0); o.awake = true; o.turn = turn; o.ready = 0; g.run(1); assert.equal(o.act.wind, wind); const at = g.frame; while (!g.all('hurt').length && g.frame - at < 200) g.step(); assert.equal(g.frame - at, wind); }
});
test('M06-01 M12-02 after death: whole again at the way in, the dead stay dead, the lord starts over', () => {
  const h = newHero(); h.runs = 1; const g = createGame({ hero: h, seed: 4, depth: 3 }); const n = g.foes.length; g.keepEvents = true; const m = g.foes[0]; m.hp = 1; g.wound(m, 'SK-01', 1, {}); const d = g.dropItem(makeItem(stream(2), 1, 1, 2)); const lord = g.foes.find((o) => o.lord); Object.assign(lord, { hp: 100, stage: 3 }); g.zones.push({ kind: 'tomb', x: g.body.x, z: g.body.z, r: 3, at: g.frame + 5, to: g.frame + 6, part: 0.4 });
  g.hurt(1e5, 'true', null, 't'); assert.equal(g.phase, 'dead'); g.respawn(); assert.equal(g.foes.length, n - 1); const again = g.foes.find((o) => o.lord); assert.equal(again.hp, again.max); assert.equal(again.stage, 1); assert.equal(g.zones.length, 0); assert.ok(g.drops.includes(d)); assert.equal(g.body.hp, g.sheet().life); assert.equal(g.body.potions, 3);
});
test('M07-01 a level gives one point; the whirl is learnt at five, not at four', () => {
  const g = arena(); g.learn(99); assert.equal(g.hero.level, 1); g.learn(1); assert.equal(g.hero.level, 2); assert.equal(g.hero.points, 1); assert.equal(need(2), 125); const h = { ...newHero(), level: 4, points: 1 }; assert.match(train(h, 'SK-03'), /5 级/); h.level = 5; assert.equal(train(h, 'SK-03'), ''); for (let l = 1; l <= 5; l++) assert.ok(Object.values(skills).some((s) => s.unlock === l));
});
test('M08-01 M08-05 M10-04 the five powers, and nothing of them once they are off', () => {
  let g = arena(wearing(newHero(), 'PW-01', 'ring'), { rage: 100 }); g.hero.skills['SK-02'] = 1; Object.assign(g.sheet(), { crit: 0, weapon: 100 }); dummy(g, 2, 0); g.cast('SK-02', 22, 16); g.run(80); const [a, b] = g.all('hit'); assert.equal(b.frame - a.frame, 30); assert.equal(b.n, a.n / 2); assert.equal(g.all('hit').length, 2);
  g = arena(wearing(all(), 'PW-02', 'neck'), { rage: 100 }); const o = dummy(g, 4.5, 0); g.cast('SK-03', 22, 16); g.run(1 + 6 + 75); assert.ok(Math.abs(o.x - 23.5) < 0.05, `${o.x}`);
  g = arena(wearing(all(), 'PW-03', 'feet')); const q = dummy(g, 4, 0); Object.assign(g.sheet(), { crit: 0, weapon: 100 }); g.cast('SK-04', 23, 16); g.run(40); assert.equal(g.zones[0].kind, 'shock'); g.wound(q, 'SK-01', 1, {}); assert.equal(g.all('hit').at(-1).n, 120); g.sheet().vuln = 1.1; g.wound(q, 'SK-01', 1, {}); assert.equal(g.all('hit').at(-1).n, 132); g.run(180); g.sheet().vuln = 1.1; g.wound(q, 'SK-01', 1, {}); assert.equal(g.all('hit').at(-1).n, 100);
  g = arena(wearing(all(), 'PW-04', 'neck'), { rage: 100 }); dummy(g, 10, 0).awake = true; g.body.cd['SK-04'] = 1000; g.cast('SK-03', 22, 16); g.run(1 + 6 + 300); assert.equal(g.body.cd['SK-04'], 880);
});
test('M08-02 M08-03 M08-04 gear by slot, level and rarity', () => {
  const r = stream(8); assert.equal(baseOf({ slot: 'chest', level: 10 }), 60); assert.equal(baseOf({ slot: 'head', level: 10 }), 40); assert.ok(Math.abs(baseOf({ slot: 'weapon', level: 8 }) / baseOf({ slot: 'weapon', level: 7 }) - 1.12) < 1e-9);
  for (let i = 0; i < 4000; i++) { const q = i % 4, it = makeItem(r, i, 1 + (i % 20), q); const n = it.affixes.length; assert.ok([n === 0, n >= 1 && n <= 2, n >= 3 && n <= 4, n === 3][q]); assert.equal(!!it.power, q === 3); assert.equal(new Set(it.affixes.map((a) => a.id)).size, n); for (const a of it.affixes) { assert.ok(poolOf(it.slot).includes(a.id)); if (a.id !== 'AF-22') { const m = middle(a.id, it.level); assert.ok(a.v >= m * 0.9 - 1e-9 && a.v <= m * 1.1 + 1e-9); } } }
  const h = newHero(); h.bag.push(makeItem(r, 77, 1, 1, { slot: 'head' })); assert.ok(camp.wear(h, 77, 'chest')); assert.equal(h.bag.length, 1); assert.equal(camp.wear(h, 77), ''); assert.equal(h.worn.head.id, 77); assert.equal(h.bag.length, 1);
});
test('M09-02 M09-03 what falls: the odds, the promises, and the hour without', () => {
  const r = stream(12); let n = 0; for (let i = 0; i < 40000; i++) n += rollRarities(r, 'mob').length; assert.ok(Math.abs(n / 40000 - 0.08) < 0.006); for (let i = 0; i < 2000; i++) { const e = rollRarities(r, 'elite'), b = rollRarities(r, 'boss'); assert.ok(e.length === 2 && Math.max(...e) >= 2 && Math.min(...e) >= 1); assert.ok(b.length === 4 && Math.max(...b) === 3); }
  for (const [dry, want] of [[3599, 0], [3600, 1]]) { const h = newHero(); h.runs = 1; const g = arena(h, { depth: 2 }); const o = dummy(g, 1, 0, { life: 1 }); g.R.loot.s = 1; h.dry = dry; let got = 0; for (let t = 0; t < 40; t++) { g.hero.dry = dry; const q = dummy(g, 1, 0, { life: 1 }); const was = g.drops.filter((d) => d.item).length; g.wound(q, 'SK-01', 1, {}); got += g.drops.filter((d) => d.item).length - was; } void o; assert.ok(want ? got >= 40 : got < 14, `${dry}: ${got}`); }
  const h = newHero(); const g = arena(h); g.taught = true; const e = g.foe('MO-01', 21, 16, 0, { elite: ['EA-01'] }); e.hp = 1; g.wound(e, 'SK-01', 1, {}); const got = g.drops.filter((d) => d.item); assert.equal(got.length, 2); assert.ok(got.some((d) => d.item.rarity === 3 && d.item.power === 'PW-05'));
});
test('M09-04 a tenth more bite for a tenth less life is worth 0.02', () => { assert.ok(Math.abs(rules.score[0] * 0.1 - rules.score[1] * 0.1 - 0.02) < 1e-9); const h = newHero(); assert.ok(compare(h, makeItem(stream(3), 1, 4, 1, { slot: 'weapon' })).score > 0); assert.ok(Math.abs(compare(h, h.worn.weapon).score) < 1e-9); });
test('M09-08 a relic comes from its own foe and no other', () => {
  const from = {}; for (const kind of ['MO-01', 'MO-02', 'MO-03']) { const h = { ...newHero(), runs: 2 }; const g = arena(h, { depth: 5 }); for (let i = 0; i < 1500; i++) { const o = g.foe(kind, 21, 16, 0); o.hp = 1; h.dry = 0; g.wound(o, 'SK-01', 1, {}); } for (const d of g.drops) if (d.item?.relic) (from[d.item.name] ||= new Set()).add(kind); } for (const k of ['MO-01', 'MO-02', 'MO-03']) assert.deepEqual([...from[RELICS[k].name]], [k]);
});
test('M10-03 a build is formed when it is worn and its skill is known', () => {
  const h = all(); Object.assign(h, { ...newHero(), ...h }); const w = { ...h.worn }; h.worn = { ...w, neck: { id: 1, slot: 'neck', level: 1, rarity: 3, affixes: [], power: 'PW-02' }, weapon: { ...w.weapon, affixes: [{ id: 'AF-07', v: 0.1 }] }, head: { ...w.head, affixes: [{ id: 'AF-14', v: 5 }] } }; assert.deepEqual(formed(h), ['A']); delete h.skills['SK-03']; assert.deepEqual(formed(h), []);
});
test('M10-17 a saved plan comes back whole, or not at all', () => {
  const h = { ...newHero(), stash: [], points: 3, level: 5 }; train(h, 'SK-02'); camp.savePlan(h, 0); const old = h.worn.weapon.id; h.bag.push(makeItem(stream(5), 50, 3, 2, { slot: 'weapon' })); camp.wear(h, 50); h.gold = 10; assert.equal(camp.respec(h), ''); train(h, 'SK-04'); camp.savePlan(h, 1); const count = () => Object.values(h.worn).filter(Boolean).length + h.bag.length + h.stash.length; const n = count();
  assert.equal(camp.sell(h, old), '保存的方案里要用它'); assert.deepEqual(camp.loadPlan(h, 0), []); assert.equal(h.worn.weapon.id, old); assert.deepEqual(h.skills, { 'SK-01': 1, 'SK-02': 1 }); assert.equal(count(), n); const lost = h.bag.splice(h.bag.findIndex((i) => i.id === 50), 1); const was = JSON.stringify(h); assert.deepEqual(camp.loadPlan(h, 1), ['武器']); assert.equal(JSON.stringify(h), was); h.bag.push(...lost); assert.deepEqual(camp.loadPlan(h, 1), []); assert.equal(h.points + 1, 3);
});
test('M12-01 depth: life by 1.15, harm by 1.10, the lord’s from the third floor', () => {
  for (const d of [1, 2, 50]) { const g = arena({}, { depth: d }); const o = g.foe('MO-01', 21, 16, 0); assert.ok(Math.abs(o.max / 30 / 1.15 ** (d - 1) - 1) < 1e-9); assert.ok(Math.abs(o.dmg / 5 / 1.1 ** (d - 1) - 1) < 1e-9); } assert.ok(Math.abs(arena({}, { depth: 6 }).foe('BO-01', 21, 16, 0).max / 1500 / 1.15 ** 3 - 1) < 1e-9);
});
test('M13-03 M14-01 three make one; a price is paid whole or not at all', () => {
  for (const [n, made, left] of [[2, 0, 2], [3, 1, 0], [4, 1, 1]]) { const h = newHero(); h.low = n; assert.deepEqual(camp.fuse(h, 1), { made, left }); assert.equal(h.high, made); }
  const h = { ...newHero(), gold: 100, low: 1 }; camp.earn(h, { gold: 30 }, 'x'); assert.ok(camp.pay(h, { gold: 80 }, 'x')); assert.ok(!camp.pay(h, { gold: 51 }, 'x')); assert.ok(!camp.pay(h, { gold: 50, low: 2 }, 'x')); assert.deepEqual([h.gold, h.low], [50, 1]);
});
test('M15-01 a thirty-first thing stays on the ground', () => {
  const h = newHero(); for (let i = 0; i < 29; i++) h.bag.push(makeItem(stream(i), 200 + i, 1, 0)); const g = arena(h); const a = g.dropItem(makeItem(stream(1), 1, 1, 3)), b = g.dropItem(makeItem(stream(2), 2, 1, 3)); g.takeUp(a); assert.equal(h.bag.length, 30); assert.equal(g.takeUp(b), false); assert.ok(g.drops.includes(b)); assert.ok(g.all('full').length); h.bag.pop(); assert.ok(g.takeUp(b)); assert.equal(h.bag.at(-1), b.item);
});
test('M16-01 M16-12 M16-15 the rift: one guard, a ticket gone for good, and always a free way back', () => {
  const w = camp.newWorld(5); assert.match(camp.startRift(w, 'even'), /领主/); w.hero.best = 3; w.hero.runs = 1; assert.match(camp.startRift(w, 'even'), /没有门票/); w.hero.tickets = 1; assert.equal(camp.startRift(w, 'even'), ''); assert.equal(w.hero.tickets, 0); let g = camp.open(w); g.keepEvents = true; assert.equal(camp.open(w).rift.points, 0); assert.equal(w.hero.tickets, 0, '重进不再扣');
  g.rift.points = 99; const [a, b] = g.foes; a.hp = b.hp = 1; g.wound(a, 'SK-01', 1, {}); g.wound(b, 'SK-01', 1, {}); assert.equal(g.foes.filter((o) => o.guard).length, 1); assert.equal(g.rift.points, 100); const q = g.foes.find((o) => o.guard); q.born = 0; q.stage = 3; q.hp = 1; g.wound(q, 'SK-01', 1, {}); assert.ok(g.rift.done && g.out); assert.equal(camp.onward(w, g), null); assert.equal(w.last.gives.gold, 15);
  w.hero.tickets = 0; assert.equal(camp.startRift(w, 'free'), ''); g = camp.open(w); camp.giveUp(w, g); assert.equal(w.hero.tickets, 0); assert.equal(camp.startRift(w, 'free'), ''); camp.onward(w, camp.open(w)); assert.equal(w.hero.tickets, 1);
});
test('M18-01 a save cut short leaves the one before it', () => {
  const m = new Map(), store = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; const k = camp.createKeeper(store); const w = camp.newWorld(1); k.save(w, 1); w.hero.gold = 5; k.save(w, 2); w.hero.gold = 9; const cut = { ...store, setItem: (a, v) => m.set(a, v.slice(0, 200)) }; camp.createKeeper(cut).save(w, 3); const back = camp.createKeeper(store).load(); assert.equal(back.world.hero.gold, 5); assert.equal(back.at, 2);
  const x = camp.newWorld(3); const g = camp.startRun(x); g.step(); const i = g.foes[0].id; g.foes[0].hp = 1; g.wound(g.foes[0], 'SK-01', 1, {}); g.dropItem(makeItem(stream(1), 9, 1, 3)); x.floor = g.snapshot(); const y = JSON.parse(JSON.stringify(x)); const h = camp.open(y); assert.equal(h.foes.length, g.foes.filter((o) => o.hp > 0).length); assert.equal(h.drops.length, g.drops.length); void i;
});
test('M20-01 the same seed and the same hands: the same run', () => {
  const run = () => { const h = all(); const g = createGame({ hero: { ...newHero(), ...h }, seed: 21, depth: 1 }); let log = 0; const r = stream(2); for (let i = 0; i < 3600; i++) { if (i % 40 === 0) g.moveTo(range(r, 5, 110), range(r, 5, 110)); if (i % 25 === 0) g.cast(['SK-01', 'SK-02', 'SK-04', 'SK-05'][Math.floor(u(r) * 4)], g.body.x + range(r, -3, 3), g.body.z + range(r, -3, 3)); if (g.phase === 'dead') g.respawn(); for (const e of g.step()) log = (Math.imul(log, 31) + JSON.stringify(e).length + (e.n || 0) * 7) | 0; } return JSON.stringify([log, g.body.x, g.body.z, g.kills, g.hero.bag, g.foes.map((o) => [o.x, o.hp])]); }; assert.equal(run(), run());
});
test('M20-02 M20-14 the first room is won with a weapon to wear; what was won goes on', () => {
  const w = camp.newWorld(9); const g = camp.startRun(w); g.keepEvents = true; const first = g.floor.rooms.find((q) => q.first); assert.equal(g.foes.filter((o) => o.room === first.id).length, 4); const o = g.foes.find((q) => q.room === first.id); o.hp = 1; g.wound(o, 'SK-01', 1, {}); const it = g.drops.find((d) => d.item).item; assert.equal(it.slot, 'weapon'); assert.ok(compare(w.hero, it).score > 0);
  let h = g; for (const d of [2, 3]) { h = camp.onward(w, h); assert.equal(h.depth, d); } assert.ok(h.foes.some((q) => q.lord)); assert.equal(camp.onward(w, h), null); assert.equal(w.hero.best, 3); assert.deepEqual(camp.starts(w.hero), [1, 4]); void SLOTS; void bare; void sheet;
});

test('M04-01 两步之间说的话不会丢：怒气不够的提示随下一步送出，只送一次', () => {
  const g = createGame({ hero: { ...newHero(), level: 5, skills: { 'SK-01': 1, 'SK-02': 1 } }, seed: 3 }); g.step(); g.cast('SK-02', 0, 0);
  assert.equal(g.step().filter((e) => e.type === 'deny').length, 1); assert.equal(g.step().filter((e) => e.type === 'deny').length, 0);
});

test('M19-01 新档第一层：第一间四个步兵，第二间就有精英', () => {
  for (let seed = 1; seed <= 40; seed++) { const g = createGame({ seed: seed * 131, depth: 1 }), rooms = [...new Set(g.foes.map((o) => o.room))], e = g.foes.filter((o) => o.elite); assert.equal(e.length, 1); assert.ok(g.floor.rooms[e[0].room].strong); assert.ok(rooms.length > 1);
    const far = { [g.floor.start]: 0 }, q = [g.floor.start]; while (q.length) { const k = q.shift(); for (const n of g.floor.links[k]) if (!(n in far)) { far[n] = far[k] + 1; q.push(n); } } assert.ok(far[e[0].room] <= 2); }
});
