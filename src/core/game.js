// The game, sixty steps a second, with nothing of how it looks. Commands come in between steps, facts go out as events; the
// same seed and the same commands give the same run (M20-01). Numbers: data.json, read from the document.
import data from './data.json' with { type: 'json' };
import { stream, u, int, range, pick, mix } from './rng.js';
import { hyp, turn, yawTo, clamp, touches, RAD } from './geom.js';
import { buildFloor, slide, hits, free, clear, route, nearest, flow, downhill, roomAt } from './floor.js';
import { sheet, makeItem, rollRarities, starter, guardOf, levelOf, multOf, RELICS, formed } from './items.js';

const { rules, skills, mobs, elite, boss, powers, feel } = data;
const EV = 'EV-01', LEAP = 'SK-04', WHIRL = 'SK-03';
export const need = (level) => Math.ceil(rules.xp0 * rules.xpBy ** (level - 1));

export function newHero() {
  return { level: 1, xp: 0, points: 0, skills: { 'SK-01': 1 }, worn: starter(), bag: [], gold: 0, low: 0, high: 0, tickets: 0, made: 100, best: 0, runs: 0, plans: [null, null], log: [], hunted: null, relics: {}, formed: [], firsts: {}, dry: 0 };
}

export function createGame({ hero = newHero(), seed = 1, depth = 1, rift = null, saved = null, floor = null } = {}) {
  const g = { frame: 0, seed, depth, rift: rift && { ...rift, points: 0, guard: false, done: false }, hero, ev: [], foes: [], shots: [], zones: [], drops: [], serial: 1, phase: 'play', kills: 0, deaths: 0, fallen: [], ledger: { in: {}, out: {} }, clock: { fight: 0, walk: 0 } };
  const R = { mind: stream(mix(seed, depth, 2)), blow: stream(mix(seed, depth, 3)), loot: stream(mix(seed, depth, 4, hero.runs)) };
  let told = false; // a list that was handed out is not added to: what a command says between two steps comes with the next one
  const anew = () => { if (told && !g.keepEvents) g.ev = []; told = false; };
  const emit = (type, e = {}) => { anew(); g.ev.push({ type, frame: g.frame, ...e }); };
  g.R = R; g.emit = emit;
  const H = (g.body = { x: 0, z: 0, yaw: 0, vx: 0, vz: 0, hp: 0, rage: 0, potions: rules.potions, potionAt: 0, cd: {}, act: null, buf: null, path: null, goal: null, target: null, pick: null, use: null, cry: 0, frozen: 0, thaw: 0, dodge: 0, calm: 0, spent: 0, combat: false, dead: false, still: 0 });
  let S = sheet(hero); g.sheet = () => S;
  g.refresh = () => { const was = S; S = sheet(hero); if (H.hp > 0) H.hp = clamp(H.hp + Math.max(0, S.life - was.life), 1, S.life); H.rage = Math.min(H.rage, S.rageMax); };

  // ---------------------------------------------------------------- the floor
  const f = (g.floor = floor || buildFloor({ seed, depth, last: !rift && depth % 3 === 0, rift, first: !rift && hero.runs === 0 && depth === 1 }));
  const seen = (g.seen = new Set([f.start])), done = (g.done = new Set());
  function foe(kind, x, z, room, more = {}) {
    const lord = kind === 'BO-01', base = lord ? boss : mobs[more.like || kind], tough = lord ? rules.upHp ** (depth - 3) : rules.upHp ** (depth - 1), e = more.elite || null;
    const hp = Math.max(1, base.hp * tough * (e ? elite.hp : 1) * (more.hp || 1));
    const o = { id: g.serial++, kind, name: base.name, x, z, yaw: more.yaw || 0, r: base.r * (e ? elite.r : 1), wide: Math.min(0.95, base.r * (e ? elite.r : 1)), hp, max: hp, dmg: base.dmg * (lord ? rules.upDmg ** (depth - 3) : rules.upDmg ** (depth - 1)) * (e ? elite.dmg : 1), room, home: [x, z], elite: e, lord, spawn: more.spawn ?? -1, awake: false, wakeAt: 0, act: null, ready: 0, slow: 0, slowTo: 0, vulnTo: 0, stunTo: 0, push: null, shield: 0, shieldTo: 0, flee: 0, born: more.born || 0, called: !!more.called, guard: !!more.guard, vx: 0, vz: 0 };
    if (e) { o.name = e.map((k) => elite.affixes[k].name).join('·') + '的' + base.name; o.ice = 120; o.wall = 180; } if (more.name) o.name = more.name;
    if (lord) { o.stage = 1; o.turn = 0; o.callAt = 0; o.tombAt = 0; o.shift = 0; } g.foes.push(o); return o;
  }
  const gone = (g.gone = new Set(saved?.gone || []));
  function people() { f.spawns.forEach((s, i) => { if (!gone.has(i)) foe(s.kind, s.x, s.z, s.room, { elite: s.elite, yaw: s.yaw, spawn: i }); }); }
  g.chests = f.chests.map((c, i) => ({ ...c, id: 'c' + i, open: !!saved?.chests?.includes(i) }));
  people(); [H.x, H.z] = saved?.at || f.into; H.hp = saved?.hp ?? S.life; H.potions = saved?.potions ?? H.potions; H.rage = saved?.rage ?? 0;
  if (saved) { for (const k of saved.seen) seen.add(k); for (const k of saved.done) done.add(k); g.drops = saved.drops.map((d) => ({ ...d, id: g.serial++, born: -99 })); g.lordDown = !!saved.lordDown; g.taught = !!saved.taught; g.deaths = saved.deaths || 0; g.ledger = saved.ledger || g.ledger; if (saved.rift && g.rift) Object.assign(g.rift, saved.rift); R.loot.s = saved.loot ?? R.loot.s; }
  g.snapshot = () => ({ at: free(f, H.x, H.z) ? [H.x, H.z] : f.into, hp: H.hp, rage: H.rage, potions: H.potions, gone: [...gone], seen: [...seen], done: [...done], chests: g.chests.flatMap((c, i) => (c.open ? [i] : [])), drops: g.drops.map(({ id, ...d }) => d), lordDown: !!g.lordDown, taught: !!g.taught, deaths: g.deaths, ledger: g.ledger, rift: g.rift, loot: R.loot.s });

  // ---------------------------------------------------------------- purse
  const money = (k, n, why) => { hero[k] += n; const b = n > 0 ? g.ledger.in : g.ledger.out; const key = `${why}|${k}`; b[key] = (b[key] || 0) + Math.abs(n); };
  g.money = money;

  // ---------------------------------------------------------------- blows from the hero
  const alive = (o) => o.hp > 0;
  function vulnerable(o) { return o.vulnTo > g.frame || g.zones.some((z) => z.kind === 'shock' && hyp(z.x - o.x, z.z - o.z) <= z.r + o.r); }
  /** One blow of a skill on one foe. Returns what it took. */
  function wound(o, id, part, opt) {
    if (!alive(o) || o.shift > 0 || o.born > g.frame) { emit('immune', { id: o.id }); return 0; }
    const s = skills[id], lv = levelOf(hero, S, id); let sum = 0; for (const t of s.tags) sum += S.tag[t] || 0; if (o.elite || o.lord) sum += S.elite; if (o.slowTo > g.frame) sum += S.slowed;
    const weak = vulnerable(o), crit = u(R.blow) < S.crit; let v = S.weapon * multOf(id, lv) * part * (1 + sum); if (H.cry > g.frame) v *= skills['SK-05'].buff.by; if (weak) v *= S.vuln * rules.vuln; if (crit) v *= S.critBy;
    v = Math.max(1, Math.floor(v + 1e-9)); const kept = o.shieldTo > g.frame ? Math.min(o.shield, v) : 0; o.shield -= kept; const took = v - kept; o.hp -= took;
    const quake = s.tags.includes('ultimate'); emit('hit', { id: o.id, n: v, kept, crit, weak, skill: id, big: quake, x: o.x, z: o.z, from: opt.yaw ?? yawTo(H.x, H.z, o.x, o.z), echo: !!opt.echo });
    wake(o, true); const away = opt.yaw ?? yawTo(opt.x ?? H.x, opt.z ?? H.z, o.x, o.z);
    if (alive(o) && !o.lord) { const far = s.push ? s.push * (o.elite ? 0.5 : 1) : o.elite ? 0 : crit ? feel['F-HIT-02'].push : feel['F-HIT-01'].push; if (far && !opt.pull) o.push = { x: Math.sin(away) * far, z: Math.cos(away) * far, t: s.push ? 12 : 4, n: s.push ? 12 : 4 }; }
    if (alive(o) && s.slow) { const by = s.slow.by * (o.lord ? 0.5 : 1), to = g.frame + Math.round(s.slow.frames * (1 + S.control)); o.slow = o.slowTo > g.frame ? Math.max(o.slow, by) : by; o.slowTo = Math.max(o.slowTo, to); }
    if (alive(o) && s.stun) { if (o.lord) emit('immune', { id: o.id, stun: true }); else { o.stunTo = Math.max(o.stunTo, g.frame + Math.round(s.stun * (o.elite ? 0.5 : 1) * (1 + S.control))); if (o.act) { o.act = null; emit('break', { id: o.id }); } } }
    if (o.lord) lordTurns(o); else if (o.elite?.includes('EA-04') && !o.cried && o.hp <= o.max * elite.affixes['EA-04'].at && alive(o)) { o.cried = true; const c = elite.affixes['EA-04']; around(o, c.n, 2).forEach((p) => call(c.who, p, o.room)); emit('summon', { id: o.id, x: o.x, z: o.z }); }
    if (!alive(o)) die(o, id, away); return took;
  }
  function strike(shape, id, part = 1, opt = {}) {
    const list = g.foes.filter((o) => alive(o) && touches(shape, o.x, o.z, o.r)).sort((a, b) => a.id - b.id); let n = 0; for (const o of list) if (alive(o)) { wound(o, id, part, opt); n++; } return n;
  }
  function gain(n) { const was = H.rage; H.rage = Math.min(S.rageMax, H.rage + n * (1 + S.rageGen)); if (H.rage > was) emit('rage', { n: H.rage - was }); }
  function spend(n) { H.rage -= n; if (S.powers.has('PW-04')) { const p = powers['PW-04']; H.spent += n; while (H.spent >= p.per) { H.spent -= p.per; for (const k of ['SK-04', 'SK-05']) if (H.cd[k] > g.frame) H.cd[k] = Math.max(g.frame, H.cd[k] - p.less); emit('loop', {}); } } }

  // ---------------------------------------------------------------- death and what it leaves
  function die(o, skill, away) {
    o.hp = 0; g.kills++; if (o.spawn >= 0) gone.add(o.spawn); emit('die', { id: o.id, kind: o.kind, x: o.x, z: o.z, yaw: away, elite: !!o.elite, lord: o.lord, skill });
    if (S.onKill) heal(S.onKill); const base = o.lord ? boss.xp : mobs[o.kind]?.xp || 10; if (!o.called) learn(base * rules.xpA * rules.xpB ** (depth - 1) * (o.elite ? elite.xp : 1));
    if (g.rift && !g.rift.guard && !o.called) { g.rift.points = Math.min(rules.rift.full, g.rift.points + (o.elite ? rules.rift.elite : rules.rift.mob)); if (g.rift.points >= rules.rift.full) callGuard(o); }
    if (!o.called) leave(o); if (o.guard) { g.rift.done = true; g.out = [o.x, o.z]; emit('riftDone', {}); } if (o.lord && !o.guard) { g.lordDown = true; for (const q of g.foes) if (q.called && alive(q)) { q.hp = 0; emit('die', { id: q.id, kind: q.kind, x: q.x, z: q.z, yaw: q.yaw, skill: null }); } g.zones = g.zones.filter((z) => z.kind === 'shock'); emit('lordDown', {}); }
    if (o.room >= 0 && o.room < 100 && !done.has(o.room) && !g.foes.some((q) => alive(q) && q.room === o.room)) { done.add(o.room); emit('cleared', { room: o.room }); }
  }
  function leave(o) {
    const kind = o.lord ? 'boss' : o.elite ? 'elite' : 'mob'; let promise = 0, want = {};
    const lesson = !g.taught && hero.runs === 0 && depth === 1 && !g.rift && kind === 'mob'; if (hero.dry >= rules.dry && kind === 'mob') promise = 1;
    if (kind === 'elite' && !g.rift && depth % 3 === 1 && !hero.firsts['e' + hero.runs]) { promise = 3; hero.firsts = { ['e' + hero.runs]: true, lord: hero.firsts.lord }; if (hero.runs === 0) want = { slot: 'weapon', power: 'PW-05' }; }
    let list = rollRarities(R.loot, kind, 0); if (promise && !list.length) list = [0]; if (promise === 3 && Math.max(...list) < 3) list[list.indexOf(Math.min(...list))] = 3; if (lesson) { g.taught = true; list = [1]; want = { slot: 'weapon' }; }
    if (list.length) hero.dry = 0; let used = false;
    for (const q of list) { const w = !used && (lesson || (promise === 3 && q === 3)) ? want : {}; if (w !== want) drop(o, makeItem(R.loot, hero.made++, depth, q)); else { used = true; drop(o, makeItem(R.loot, hero.made++, depth + (lesson ? 1 : 0), q, want)); } }
    const own = RELICS[o.guard ? 'guard' : o.kind], odds = o.guard ? 0.25 : o.lord ? 0.25 : o.elite ? 0.12 : 0.01; if (own && depth > 3 && u(R.loot) < odds) drop(o, makeItem(R.loot, hero.made++, depth, 3, own));
    if (u(R.loot) < (kind === 'mob' ? rules.potionDrop.mob : rules.potionDrop.elite)) scatter(o, { kind: 'potion' });
    const coins = kind === 'boss' ? int(R.loot, 18, 26) : kind === 'elite' ? int(R.loot, 5, 9) : u(R.loot) < 0.3 ? int(R.loot, 1, 2) : 0; if (coins) scatter(o, { kind: 'gold', n: coins }); if (kind !== 'mob' && u(R.loot) < 0.6) scatter(o, { kind: 'low', n: int(R.loot, 1, 3) }); if (kind === 'boss' && !g.rift) scatter(o, { kind: 'ticket', n: 1 });
  }
  const scatter = (o, d) => { let x = o.x, z = o.z; for (let t = 0; t < 8; t++) { const a = u(R.loot) * 6.283, k = 0.6 + u(R.loot) * 1.1, X = o.x + Math.sin(a) * k, Z = o.z + Math.cos(a) * k; if (free(f, X, Z)) { x = X; z = Z; break; } } const e = { id: g.serial++, x, z, born: g.frame, ...d }; g.drops.push(e); emit('drop', { id: e.id, kind: e.kind, rarity: d.item?.rarity ?? -1, x, z }); return e; };
  const drop = (o, item) => scatter(o, { kind: 'item', item });
  g.dropItem = (item) => drop({ x: H.x, z: H.z }, item);
  function learn(n) { hero.xp += n; while (hero.xp >= need(hero.level)) { hero.xp -= need(hero.level); hero.level++; hero.points++; const full = S.life; S = sheet(hero); H.hp += S.life - full; emit('level', { level: hero.level, opens: Object.values(skills).filter((s) => s.unlock === hero.level).map((s) => s.id) }); } }
  function heal(n) { const was = H.hp; H.hp = Math.min(S.life, H.hp + n); if (H.hp - was >= 0.5) emit('heal', { n: H.hp - was, over: n - (H.hp - was) }); }

  // ---------------------------------------------------------------- blows on the hero
  function hurt(n, how, by, name, level = depth) {
    if (H.dead || g.phase !== 'play') return false; if (H.dodge > g.frame) { emit('dodged', { by: by?.id, name }); return false; } if (H.act?.id === LEAP && H.act.t >= skills[LEAP].wind && H.act.t < skills[LEAP].wind + skills[LEAP].air) { emit('dodged', { by: by?.id, name }); return false; }
    let v = n; if (how !== 'true') v *= 1 - guardOf(S.armor, level); if (how === 'melee') v *= S.melee; if (how === 'ranged') v *= S.ranged; v = Math.max(1, Math.floor(v + 1e-9)); H.hp -= v; H.calm = 0; g.last = { name, by: by?.name || '', n: v }; emit('hurt', { n: v, by: by?.id, name, x: by?.x, z: by?.z, left: H.hp });
    if (H.hp <= 0) { H.hp = 0; H.dead = true; H.act = H.buf = null; g.phase = 'dead'; g.deaths++; emit('dead', { name, by: by?.name || '', n: v }); } return true;
  }
  const freeze = (n) => { if (H.dead || H.thaw > g.frame || H.frozen > g.frame) return; H.frozen = g.frame + n; H.thaw = H.frozen + rules.thaw; H.act = H.buf = null; H.path = H.goal = null; emit('frozen', { n }); };
  /** Back at the way in, whole; the dead stay dead, what lies about stays, the lord starts over (M12-02, M06-01). */
  g.respawn = () => {
    if (g.phase !== 'dead') return; g.phase = 'play'; g.foes = []; g.shots = []; g.zones = []; people(); [H.x, H.z] = f.into; Object.assign(H, { hp: S.life, rage: 0, potions: rules.potions, potionAt: 0, cd: {}, act: null, buf: null, path: null, goal: null, target: null, pick: null, use: null, cry: 0, frozen: 0, thaw: 0, dodge: 0, dead: false, combat: false, calm: 0, spent: 0 });
    if (g.rift?.guard && !g.rift.done) { g.rift.guard = false; g.rift.points = rules.rift.full - rules.rift.elite; } emit('respawn', {});
  };

  // ---------------------------------------------------------------- what the hero does
  const lasts = (a) => (a.id === EV ? skills[EV].frames : a.id === WHIRL ? Infinity : a.w + (a.id === LEAP ? skills[LEAP].air : 0) + a.s.active + a.rest);
  const mayCancel = (a) => (a.id === WHIRL ? a.end == null || a.t >= a.end : a.id === EV ? false : a.t >= a.w + (a.id === LEAP ? skills[LEAP].air : 0) + a.s.active + a.cancel);
  /** Why not now? '' if it may be. */
  g.why = (id) => {
    const s = skills[id]; if (id !== EV && !hero.skills[id]) return hero.level < s.unlock ? `${s.unlock} 级才能学` : '还没学，按 K 加点'; if ((H.cd[id] || 0) > g.frame) return '还没好'; if (id === WHIRL ? H.rage < s.cost : H.rage < s.cost) return '怒气不够'; return '';
  };
  function begin(id, x, z) {
    const s = skills[id], by = 1 + S.haste, a = { id, s, t: 0, w: Math.ceil(s.wind / by), rest: Math.ceil(s.rest / by), cancel: Math.ceil(s.cancel / by), x, z, yaw: hyp(x - H.x, z - H.z) > 0.05 ? yawTo(H.x, H.z, x, z) : H.yaw, n: g.serial++ };
    if (id === EV) { H.cd[id] = g.frame + Math.ceil(s.cooldown * (1 - S.dodgeCdr)); H.dodge = g.frame + s.immune; a.w = 0; } if (id === LEAP) { const d = hyp(x - H.x, z - H.z), k = Math.min(1, s.range / (d || 1)); let X = H.x + (x - H.x) * k, Z = H.z + (z - H.z) * k; const n = Math.ceil(hyp(X - H.x, Z - H.z) / 0.25); let ok = [H.x, H.z]; for (let i = 1; i <= n; i++) { const px = H.x + ((X - H.x) * i) / n, pz = H.z + ((Z - H.z) * i) / n; if (hits(f, px, pz, 0.05)) break; if (!hits(f, px, pz, rules.heroR + 0.01)) ok = [px, pz]; } a.from = [H.x, H.z]; [a.x, a.z] = ok; }
    if (id !== 'SK-05') H.yaw = a.yaw; if (id !== 'SK-05' && id !== WHIRL) { H.path = H.goal = null; } if (id === 'SK-01') { a.step = H.step = (H.step || 0) ^ 1; } H.act = a; H.used = id; emit('act', { id, x: H.x, z: H.z, yaw: a.yaw, n: a.n, step: a.step || 0, w: a.w }); step1(a);
  }
  const cool = (id) => { const s = skills[id]; if (s.cooldown && id !== EV) H.cd[id] = g.frame + Math.ceil(s.cooldown * (1 - S.cdr)); };
  /** What an action does in its frame t. */
  function step1(a) {
    const { id, s } = a;
    if (id === EV) { const v = s.dash / s.frames; slide(f, H, Math.sin(a.yaw) * v, Math.cos(a.yaw) * v, rules.heroR); return; }
    if (id === LEAP) { if (a.t >= a.w && a.t < a.w + s.air) { const k = (a.t - a.w + 1) / s.air; H.x = a.from[0] + (a.x - a.from[0]) * k; H.z = a.from[1] + (a.z - a.from[1]) * k; }
      if (a.t === a.w + s.air) { cool(id); const n = strike({ form: 'circle', x: H.x, z: H.z, r: s.r }, id, 1, { x: H.x, z: H.z }); if (n) gain(s.gain); emit('land', { x: H.x, z: H.z, r: s.r }); if (S.powers.has('PW-03')) { const p = powers['PW-03']; g.zones.push({ kind: 'shock', x: H.x, z: H.z, r: p.r, from: g.frame, to: g.frame + p.frames }); emit('shock', { x: H.x, z: H.z, r: p.r, n: p.frames }); } } return; }
    if (id === WHIRL) {
      if (a.end != null || a.t < a.w) return; const k = a.t - a.w; if (S.powers.has('PW-02') && k > 0 && k % 60 === 0) { const p = powers['PW-02']; emit('pull', { x: H.x, z: H.z, r: p.r }); for (const o of g.foes) if (alive(o) && !o.lord && hyp(o.x - H.x, o.z - H.z) <= p.r + o.r) { const d = hyp(o.x - H.x, o.z - H.z), m = Math.min(p.pull, Math.max(0, d - o.r - rules.heroR)); if (m > 0) o.push = { x: ((H.x - o.x) / d) * m, z: ((H.z - o.z) / d) * m, t: 10, n: 10 }; } }
      if (k > 0 && k % s.tick === 0) { if (H.rage < s.cost) { a.end = a.t + a.rest; return; } spend(s.cost); emit('whirl', { x: H.x, z: H.z, n: k / s.tick }); strike({ form: 'circle', x: H.x, z: H.z, r: s.r }, id, 1, { pull: S.powers.has('PW-02') }); if (H.rage < s.cost) a.end = a.t + a.rest; } if (a.stop && a.end == null) a.end = a.t + a.rest; return;
    }
    if (a.t !== a.w) return; cool(id); if (s.cost) spend(s.cost);
    if (id === 'SK-05') { const lv = levelOf(hero, S, id); H.cry = g.frame + s.buff.frames + s.buff.up * (lv - 1); gain(s.gain); emit('cry', { n: H.cry - g.frame }); return; }
    const shape = { form: s.form, arc: s.arc, r: s.r, x: H.x, z: H.z, yaw: a.yaw }; emit('blow', { id, ...shape }); const n = strike(shape, id, 1, s.push ? { x: H.x, z: H.z } : {}); if (n && s.gain) gain(s.gain); if (!n) emit('miss', { id });
    if (id === 'SK-02' && S.powers.has('PW-01')) g.zones.push({ kind: 'echo', shape, at: g.frame + powers['PW-01'].wait, x: H.x, z: H.z, r: s.r, from: g.frame, to: g.frame + powers['PW-01'].wait + 1 });
    if (id === 'SK-01' && S.powers.has('PW-05')) { const p = powers['PW-05']; for (const k of [-1, 1]) { const y = a.yaw + k * p.turn * RAD; g.shots.push({ id: g.serial++, own: true, x: H.x, z: H.z, yaw: y, v: p.speed / 60, left: p.range, r: 0.5, hit: new Set(), part: p.part }); } emit('wave', { x: H.x, z: H.z, yaw: a.yaw }); }
  }

  // ---- commands
  /** Press a skill. It is kept a short while if the hero is not ready (M02-02), and only the last one pressed. */
  g.cast = (id, x, z) => { if (g.phase !== 'play' || H.dead) return ''; const no = g.why(id); if (no) { if (H.act?.id !== id || id !== WHIRL) emit('deny', { id, why: no }); return no; } H.buf = { id, x, z, at: g.frame }; H.pick = H.use = null; return ''; };
  g.dodge = (dx, dz) => { if (g.phase !== 'play') return; if ((H.cd[EV] || 0) > g.frame) return emit('deny', { id: EV, why: '还没好' }); const l = hyp(dx, dz); const k = l > 0.01 ? [dx / l, dz / l] : [Math.sin(H.yaw), Math.cos(H.yaw)]; H.buf = { id: EV, x: 0, z: 0, dir: k, at: g.frame }; };
  g.release = (id) => { if (H.act?.id === id && id === WHIRL && H.act.end == null) H.act.stop = true; if (H.buf?.id === id && id === WHIRL) H.buf = null; };
  g.moveTo = (x, z, soft = false) => { if (g.phase !== 'play') return; H.target = H.pick = H.use = null; H.dir = null; const p = nearest(f, x, z); if (!p) return; if (!soft && hyp(p[0] - x, p[1] - z) > 1.2) emit('far', { x: p[0], z: p[1] }); H.goal = p; H.path = null; };
  g.steer = (dx, dz) => { const l = hyp(dx, dz); if (l > 0.12) { H.dir = [dx / Math.max(1, l), dz / Math.max(1, l)]; H.goal = H.path = H.target = H.pick = H.use = null; } else H.dir = null; };
  g.stop = () => { H.goal = H.path = H.dir = null; };
  g.attack = (id) => { if (g.phase !== 'play') return; const o = g.foes.find((q) => q.id === id && alive(q)); if (o) { H.target = id; H.pick = H.use = null; H.dir = null; } };
  g.take = (id) => { if (g.phase !== 'play') return; H.pick = id; H.target = H.use = null; H.dir = null; };
  g.use = (what) => { if (g.phase !== 'play') return; H.use = what; H.target = H.pick = null; H.dir = null; };
  g.drink = () => { if (g.phase !== 'play') return false; if (H.potions < 1 || H.potionAt > g.frame) { emit('deny', { id: 'potion', why: H.potions < 1 ? '没有药水了' : '还没好' }); return false; } H.potions--; H.potionAt = g.frame + rules.potionWait; heal(S.life * rules.heal); emit('drink', { left: H.potions }); return true; };
  /** An item goes into the bag, or stays where it lies when the bag is full (M15-01). */
  function takeUp(d) {
    if (d.kind === 'item') { if (hero.bag.length >= rules.bag) { if (d.told !== g.frame) emit('full', {}); return false; } hero.bag.push(d.item); if (d.item.relic) hero.relics[d.item.power] = true; emit('take', { item: d.item, x: d.x, z: d.z }); }
    else if (d.kind === 'potion') { if (H.potions >= rules.potions) return false; H.potions++; emit('take', { kind: 'potion', x: d.x, z: d.z }); } else { money(d.kind === 'gold' ? 'gold' : d.kind === 'ticket' ? 'tickets' : d.kind, d.n, '捡到'); emit('take', { kind: d.kind, n: d.n, x: d.x, z: d.z }); }
    g.drops.splice(g.drops.indexOf(d), 1); return true;
  }

  function heroStep() {
    if (H.dead) return; const calmed = H.frozen > g.frame;
    if (H.frozen && H.frozen === g.frame) emit('thawed', {}); let a = H.act; if (a) { a.t++; if (a.t >= lasts(a) || (a.end != null && a.t >= a.end)) a = H.act = null; } if (calmed) { H.vx = H.vz = 0; return; }
    // what was pressed goes off at the first frame it may
    if (H.buf) { const b = H.buf; if (g.frame - b.at > rules.buffer) H.buf = null; else if (!a || mayCancel(a) || (a.id === WHIRL && b.id !== WHIRL)) { H.buf = null; if (b.id === EV) begin(EV, H.x + b.dir[0], H.z + b.dir[1]); else if (!g.why(b.id)) begin(b.id, b.x, b.z); a = H.act; if (a) { if (a.id === EV) H.vx = H.vz = 0; if (a.id !== 'SK-05' && a.id !== WHIRL) return; } } }
    if (a) step1(a); a = H.act; const rooted = a && !mayCancel(a) && a.id !== 'SK-05' && a.id !== WHIRL; if (rooted) { H.vx = H.vz = 0; return; }
    // where to
    let dir = H.dir, top = 1; const o = H.target != null ? g.foes.find((q) => q.id === H.target && alive(q)) : null; if (H.target != null && !o) H.target = null;
    if (o && !(a && a.id === WHIRL)) { const d = hyp(o.x - H.x, o.z - H.z); if (d <= skills['SK-01'].r + o.r - 0.35 && clear(f, H.x, H.z, o.x, o.z)) { dir = null; H.path = H.goal = null; if (!a || mayCancel(a)) { begin('SK-01', o.x, o.z); H.vx = H.vz = 0; if (!H.keep) H.target = null; return; } } else { H.goal = [o.x, o.z]; if (!H.path || g.frame % 12 === 0) H.path = null; } }
    const d = H.pick != null ? g.drops.find((q) => q.id === H.pick) : null; if (H.pick != null && !d) H.pick = null; if (d) { if (hyp(d.x - H.x, d.z - H.z) < 1) { H.goal = H.path = null; takeUp(d); H.pick = null; } else if (!H.goal) H.goal = nearest(f, d.x, d.z); }
    if (H.use) { const p = placeOf(H.use); if (!p) H.use = null; else if (hyp(p[0] - H.x, p[1] - H.z) < p[2]) { const what = H.use; H.use = null; H.goal = H.path = null; touch(what); } else if (!H.goal) H.goal = nearest(f, p[0], p[1]); }
    if (!dir && H.goal) { if (!H.path) { H.path = route(f, H.x, H.z, ...H.goal); if (!H.path) H.goal = null; } while (H.path?.length > 1 && hyp(H.path[0][0] - H.x, H.path[0][1] - H.z) < 0.12) H.path.shift(); if (H.path) { const [px, pz] = H.path[0], l = hyp(px - H.x, pz - H.z); if (l < 0.02) { H.path.shift(); if (!H.path.length) H.path = H.goal = null; } else { dir = [(px - H.x) / l, (pz - H.z) / l]; if (H.path.length === 1) top = l; } } }
    const speed = (rules.heroSpeed * (1 + S.speed) * (a?.id === WHIRL ? skills[WHIRL].moveBy : 1)) / 60;
    if (dir) {
      const up = speed / rules.accel, wx = dir[0] * speed, wz = dir[1] * speed; const sp = hyp(H.vx, H.vz), was = sp > 1e-6 ? Math.max(0, H.vx * dir[0] + H.vz * dir[1]) / 1 : 0, now = Math.min(speed * Math.min(1, hyp(...dir)), was + up), l = hyp(...dir) || 1; H.vx = (dir[0] / l) * now; H.vz = (dir[1] / l) * now; void wx; void wz; const m = Math.min(now, top), bx = H.x, bz = H.z; slide(f, H, (H.vx / (now || 1)) * m, (H.vz / (now || 1)) * m, rules.heroR); bodies(bx, bz);
      if (!a || a.id !== WHIRL) { const y = Math.atan2(dir[0], dir[1]); H.yaw += clamp(turn(H.yaw, y), -0.35, 0.35); } if (hyp(H.x - bx, H.z - bz) < speed * 0.1 && H.goal) { if (++H.still > 40) { H.goal = H.path = null; H.still = 0; } else if (H.still % 12 === 0) H.path = null; } else H.still = 0;
    } else { H.vx = H.vz = 0; if (H.act == null) bodies(H.x, H.z); }
  }
  /** The living are in the way: the hero is stopped by them, but slides round one. */
  function bodies() { for (let t = 0; t < 2; t++) for (const o of g.foes) { if (!alive(o) || o.born > g.frame) continue; const dx = H.x - o.x, dz = H.z - o.z, d = hyp(dx, dz), m = o.r + rules.heroR; if (d >= m || d < 1e-6) continue; const k = m - d; slide(f, H, (dx / d) * k, (dz / d) * k, rules.heroR); } }
  g.placeOf = (w) => placeOf(w);
  function placeOf(w) { if (w === 'out') { const p = g.rift ? g.out : f.out; return p && [p[0], p[1], 1.9]; } const c = g.chests.find((q) => q.id === w); return c && !c.open ? [c.x, c.z, 1.7] : null; }
  function touch(w) {
    if (w === 'out') { if (f.last && !g.lordDown) return emit('deny', { id: 'out', why: '领主还在' }); g.phase = 'out'; return emit('leave', {}); }
    const c = g.chests.find((q) => q.id === w); if (!c || c.open) return; c.open = true; emit('chest', { id: c.id, x: c.x, z: c.z }); const at = { x: c.x, z: c.z }, n = c.gold ? 2 : 1; for (let i = 0; i < n; i++) drop(at, makeItem(R.loot, hero.made++, depth, c.gold && i === 0 ? 2 : 1 + (u(R.loot) < 0.25))); scatter(at, { kind: 'gold', n: int(R.loot, 4, 9) + depth }); if (H.potions < rules.potions) scatter(at, { kind: 'potion' });
  }

  // ---------------------------------------------------------------- the foes
  function wake(o, loud = false) { if (o.awake) return; o.awake = true; o.wakeAt = g.frame; emit('wake', { id: o.id, x: o.x, z: o.z }); if (loud || true) for (const q of g.foes) if (!q.awake && alive(q) && q.room === o.room && !q.wakeAt) q.wakeAt = g.frame + int(R.mind, 4, rules.wake - 2); }
  const call = (kind, p, room) => { const o = foe(kind, p[0], p[1], room, { born: g.frame + 40, called: true }); o.awake = true; o.wakeAt = g.frame; o.ready = g.frame + 60; return o; };
  function around(o, n, k) { const out = []; for (let i = 0; i < n * 6 && out.length < n; i++) { const a = u(R.mind) * 6.283, d = k + u(R.mind) * 1.5, x = o.x + Math.sin(a) * d, z = o.z + Math.cos(a) * d; if (free(f, x, z, 1) && out.every((p) => hyp(p[0] - x, p[1] - z) > 0.9)) out.push([x, z]); } while (out.length < n) out.push([o.x, o.z]); return out; }
  function callGuard(o) { g.rift.guard = true; const p = nearest(f, o.x, o.z) || [H.x, H.z]; const q = foe('BO-01', p[0], p[1], -1, { guard: true, name: '守门人', hp: 0.5, born: g.frame + 90 }); q.awake = true; q.ready = g.frame + 150; for (const e of g.foes) if (alive(e) && e !== q && !e.awake) { e.hp = 0; } g.foes = g.foes.filter((e) => e.hp > 0); emit('guard', { id: q.id, x: q.x, z: q.z }); }
  function lordTurns(o) {
    if (!alive(o) || o.shift > 0) return; if (o.stage < 3 && o.hp <= o.max * boss.at[o.stage - 1] + 1e-9) { o.stage++; o.shift = boss.shift; if (o.act) o.act = null; if (o.stage === 2) { o.callAt = g.frame + boss.shift + 60; o.tombAt = g.frame + boss.shift + 180; } emit('stage', { id: o.id, stage: o.stage, x: o.x, z: o.z }); }
  }
  let field = null, fieldAt = -99;
  const strides = (o) => o.speedNow;
  /** Starts a blow: the shape is fixed there and then, and shows until it lands. */
  function draw(o, name, shape, wind, mult, more = {}) { o.act = { name, shape: { ...shape, x: o.x, z: o.z, yaw: o.yaw }, t: 0, wind, mult, ...more }; emit('draw', { id: o.id, name, wind, shot: !!more.shot }); }
  function foeStep(o) {
    if (o.born > g.frame) return; const lord = o.lord;
    if (!o.awake) { if (o.wakeAt && g.frame >= o.wakeAt) { o.awake = true; emit('wake', { id: o.id, x: o.x, z: o.z }); } else if ((g.frame + o.id) % 3 === 0 && hyp(H.x - o.x, H.z - o.z) <= rules.sight && clear(f, o.x, o.z, H.x, H.z) && !H.dead) wake(o); if (!o.awake) return; }
    if (o.push) { const p = o.push; slide(f, o, p.x / p.n, p.z / p.n, o.wide); if (--p.t <= 0) o.push = null; }
    if (o.shift > 0) { if (--o.shift === 0) lordTurns(o); return; } if (o.stunTo > g.frame) return; const fast = o.elite?.includes('EA-01') ? elite.affixes['EA-01'] : null, slow = o.slowTo > g.frame ? o.slow : 0, m = lord ? boss : mobs[o.kind], every = m.every * (fast ? fast.every : 1) * (lord && o.stage === 3 ? boss.hurry : 1);
    const dx = H.x - o.x, dz = H.z - o.z, d = hyp(dx, dz), sees = !H.dead && clear(f, o.x, o.z, H.x, H.z);
    if (o.elite?.includes('EA-02') && !H.dead && d < 16 && --o.ice <= 0) { const e = elite.affixes['EA-02']; o.ice = e.every; g.zones.push({ kind: 'ice', x: H.x, z: H.z, r: e.r, from: g.frame, at: g.frame + e.wait, to: g.frame + e.wait + 1, by: o, n: o.dmg * e.dmg }); emit('ice', { x: H.x, z: H.z, r: e.r, wait: e.wait }); }
    if (o.elite?.includes('EA-03') && --o.wall <= 0) { const e = elite.affixes['EA-03']; o.wall = e.every; o.shield = o.max * e.part; o.shieldTo = g.frame + e.frames; emit('shield', { id: o.id, n: e.frames }); }
    // a blow under way
    if (o.act) {
      const a = o.act; if (a.shot && d < m.keep.shy && a.t < a.wind) { o.act = null; o.flee = m.keep.flee; emit('break', { id: o.id }); return; } a.t++; if (a.t < a.wind) return;
      if (a.dash) { const k = a.t - a.wind; const v = boss.charge.len / 24; const bx = o.x, bz = o.z; slide(f, o, Math.sin(a.shape.yaw) * v, Math.cos(a.shape.yaw) * v, o.wide); if (k === 0) { emit('swing', { id: o.id, name: a.name }); if (touches(a.shape, H.x, H.z, rules.heroR)) hurt(o.dmg * a.mult, 'melee', o, a.name); } if (k >= 24 || hyp(o.x - bx, o.z - bz) < v * 0.3) { o.act = null; o.rest = 20; } return; }
      if (a.shot) { const s = m.shot; g.shots.push({ id: g.serial++, x: o.x, z: o.z, yaw: a.shape.yaw, v: s.speed / 60, left: s.range, r: 0.12, by: o, n: o.dmg }); emit('shoot', { id: o.id, x: o.x, z: o.z, yaw: a.shape.yaw }); }
      else { emit('swing', { id: o.id, name: a.name, shape: a.shape }); if (touches(a.shape, H.x, H.z, rules.heroR)) hurt(o.dmg * a.mult, 'melee', o, a.name); } o.act = null; o.rest = lord ? 24 : 12; return;
    }
    if (o.rest > 0) { o.rest--; return; } if (H.dead) return;
    if (lord && o.stage >= 2) {
      const n = boss.tomb.n[o.stage - 2]; if (g.frame >= o.tombAt) { o.tombAt = g.frame + boss.tomb.every; const list = [[H.x, H.z]]; for (let t = 0; t < 60 && list.length < n; t++) { const a = u(R.mind) * 6.283, k = 3 + u(R.mind) * 5.5, x = H.x + Math.sin(a) * k, z = H.z + Math.cos(a) * k; if (free(f, x, z) && list.every((p) => hyp(p[0] - x, p[1] - z) > 3.6)) list.push([x, z]); } for (const [x, z] of list) g.zones.push({ kind: 'tomb', x, z, r: boss.tomb.r, from: g.frame, at: g.frame + boss.tomb.wait, to: g.frame + boss.tomb.wait + 1, by: o, part: boss.tomb.part }); emit('tomb', { id: o.id, list }); o.rest = 30; return; }
      if (g.frame >= o.callAt) { o.callAt = g.frame + boss.summon.every; if (g.foes.filter((q) => q.called && alive(q)).length < 8) { around(o, boss.summon.n, 3).forEach((p) => call(boss.summon.id, p, o.room)); emit('summon', { id: o.id, x: o.x, z: o.z }); } o.rest = 40; return; }
    }
    o.yaw += clamp(turn(o.yaw, Math.atan2(dx, dz)), -0.18, 0.18); const ready = g.frame >= o.ready;
    if (lord) { if (ready && sees) { if (o.turn % 2 === 0 ? d <= boss.sweep.r - 1 : d > 2 && d <= boss.charge.len - 0.5) { const c = o.turn % 2 === 0 ? boss.sweep : boss.charge; o.yaw = Math.atan2(dx, dz); o.turn++; o.ready = g.frame + every; draw(o, c === boss.sweep ? '横扫' : '冲锋', c === boss.sweep ? { form: 'sector', arc: c.arc, r: c.r } : { form: 'lane', len: c.len, w: c.w }, c.wind, c.mult, { dash: c === boss.charge }); return; } if (o.turn % 2 === 1 && d <= 2 && g.frame > o.ready + 40) o.turn++; } }
    else if (m.shot) {
      if (o.flee > 0) { o.flee--; const away = [-dx / (d || 1), -dz / (d || 1)]; if (d < m.keep.far) walk(o, away, m.speed, slow, fast); return; } if (d < m.keep.shy) { o.flee = m.keep.flee; return; }
      if (ready && sees && d <= m.keep.far - 0.2) { o.yaw = Math.atan2(dx, dz); o.ready = g.frame + every; draw(o, '放箭', { form: 'lane', len: m.shot.range, w: 0.4 }, m.wind, 1, { shot: true }); return; } if (sees && d < m.keep.near) { walk(o, [-dx / d, -dz / d], m.speed * 0.6, slow, fast); return; } if (sees && d <= m.keep.far - 1) return;
    } else if (d <= (m.hit.form === 'circle' ? m.hit.r + rules.heroR - 0.1 : m.hit.r) + (o.elite ? 0.25 : 0) && sees) { if (ready) { o.yaw = Math.atan2(dx, dz); o.ready = g.frame + every; draw(o, '挥砍', { ...m.hit, r: m.hit.r + (o.elite ? 0.4 : 0) }, m.wind, 1); return; } if (d < o.r + rules.heroR + 0.25) return; }
    if (lord && d < boss.r + rules.heroR + 0.6) return; let dir; if (sees && clear(f, o.x, o.z, H.x, H.z, Math.min(o.r, 0.6))) dir = [dx / (d || 1), dz / (d || 1)]; else { if (g.frame - fieldAt > 14) { field = flow(f, H.x, H.z); fieldAt = g.frame; } dir = downhill(f, field, o.x, o.z); } walk(o, dir, m.speed, slow, fast);
  }
  function walk(o, dir, speed, slow, fast) { const v = (speed * (fast ? fast.speed : 1) * (1 - slow)) / 60; const bx = o.x, bz = o.z; slide(f, o, dir[0] * v, dir[1] * v, o.wide); o.vx = o.x - bx; o.vz = o.z - bz; o.walked = g.frame; }
  /** Nobody stands inside another (M01-03). Near ones only, by a grid. */
  function apart() {
    const list = g.foes.filter((o) => alive(o) && o.awake && o.born <= g.frame), grid = new Map(), key = (x, z) => Math.floor(x / 1.6) * 4096 + Math.floor(z / 1.6);
    const off = H.dead || H.act?.id === EV || H.act?.id === LEAP;
    for (let t = 0, any = true; t < 8 && any; t++) { any = false; if (!off) any = shoved(list); grid.clear(); for (const o of list) { const k = key(o.x, o.z); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(o); }
      for (const o of list) { const i = Math.floor(o.x / 1.6), j = Math.floor(o.z / 1.6); const wide = o.r > 0.8 ? 2 : 1; for (let a = -wide; a <= wide; a++) for (let b = -wide; b <= wide; b++) for (const q of grid.get((i + a) * 4096 + j + b) || []) { if (q === o || (q.id < o.id && wide === 1 && q.r <= 0.8)) continue; const dx = q.x - o.x, dz = q.z - o.z, d = hyp(dx, dz), m = o.r + q.r; if (d >= m - 0.004) continue; any = true; const n = d > 1e-5 ? [dx / d, dz / d] : [Math.sin(o.id), Math.cos(o.id)], k = m - d, w = o.lord ? 0 : q.lord ? 1 : 0.5; slide(f, o, -n[0] * k * w, -n[1] * k * w, o.wide); slide(f, q, n[0] * k * (1 - w), n[1] * k * (1 - w), q.wide); } } }
  }
  function shoved(list) {
    let any = false; for (const o of list) { const dx = o.x - H.x, dz = o.z - H.z, d = hyp(dx, dz), m = o.r + rules.heroR; if (d >= m - 0.004) continue; any = true; const n = d > 1e-5 ? [dx / d, dz / d] : [1, 0]; if (o.lord) slide(f, H, -n[0] * (m - d), -n[1] * (m - d), rules.heroR); else slide(f, o, n[0] * (m - d), n[1] * (m - d), o.wide); } return any;
  }

  // ---------------------------------------------------------------- a step
  g.step = () => {
    g.frame++; anew(); if (g.phase !== 'play') { told = true; return g.ev; } hero.dry++;
    heroStep();
    for (const o of g.foes) if (alive(o)) foeStep(o); if (g.phase === 'play') apart();
    for (const s of [...g.shots]) { s.x += Math.sin(s.yaw) * s.v; s.z += Math.cos(s.yaw) * s.v; s.left -= s.v; let end = s.left <= 0 || hits(f, s.x, s.z, 0.05);
      if (s.own) { if (!end) for (const o of g.foes) if (alive(o) && !s.hit.has(o.id) && hyp(o.x - s.x, o.z - s.z) <= o.r + s.r) { s.hit.add(o.id); wound(o, 'SK-01', s.part, { yaw: s.yaw }); } } else if (!end && !H.dead && hyp(H.x - s.x, H.z - s.z) <= rules.heroR + s.r) { if (hurt(s.n, 'ranged', s.by, '箭')) end = true; else if (H.dodge <= g.frame) end = true; }
      if (end) { g.shots.splice(g.shots.indexOf(s), 1); emit('shotEnd', { id: s.id, x: s.x, z: s.z, own: !!s.own }); } }
    for (const z of [...g.zones]) {
      if (z.kind === 'echo' && g.frame === z.at) { emit('blow', { id: 'SK-02', ...z.shape, echo: true }); strike(z.shape, 'SK-02', powers['PW-01'].part, { echo: true }); }
      if ((z.kind === 'ice' || z.kind === 'tomb') && g.frame === z.at) { emit('burst', { kind: z.kind, x: z.x, z: z.z, r: z.r }); if (hyp(H.x - z.x, H.z - z.z) <= z.r + rules.heroR && !(z.kind === 'tomb' && H.tombHit === g.frame)) { const ok = z.kind === 'ice' ? hurt(z.n, 'cold', z.by, '冰环') : hurt(S.life * z.part, 'true', z.by, '墓穴震荡'); if (z.kind === 'tomb') H.tombHit = g.frame; if (ok && z.kind === 'ice') freeze(elite.affixes['EA-02'].freeze); } }
      if (g.frame >= z.to) g.zones.splice(g.zones.indexOf(z), 1);
    }
    if (g.foes.some((o) => !alive(o))) g.foes = g.foes.filter(alive);
    // out of a fight, rage runs down (M04-01)
    const fighting = g.foes.some((o) => o.awake && hyp(o.x - H.x, o.z - H.z) < 26); if (fighting !== H.combat) { H.combat = fighting; H.calm = 0; emit('combat', { on: fighting }); } if (fighting) { H.calm = 0; g.clock.fight++; } else { g.clock.walk++; H.calm++; if (H.calm >= rules.calm && (H.calm - rules.calm) % rules.calmStep === 0) H.rage = Math.max(0, H.rage - rules.calmLoss); }
    // small things come along by themselves; gear only when asked for
    for (const d of [...g.drops]) if (d.kind !== 'item' && g.frame - d.born > 20 && hyp(d.x - H.x, d.z - H.z) < 1.6) takeUp(d);
    const room = roomAt(f, H.x, H.z); if (room >= 0 && !seen.has(room)) { seen.add(room); emit('room', { room }); } g.room = room;
    if (g.frame % 60 === 0) for (const k of formed(hero)) if (!hero.formed.includes(k)) { hero.formed.push(k); emit('formed', { k }); }
    told = true; return g.ev;
  };
  g.foe = foe; g.wound = wound; g.hurt = hurt; g.strike = strike; g.freeze = freeze; g.begin = begin; g.gain = gain; g.learn = learn; g.takeUp = takeUp; g.wake = wake; g.strides = strides;
  return g;
}

/** Puts a point into a skill. '' if done, else why not. */
export function train(hero, id) { const s = skills[id]; if (!s || id === EV) return '不能升'; if (hero.points < 1) return '没有技能点'; if (hero.level < s.unlock) return `${s.unlock} 级才能学`; if ((hero.skills[id] || 0) >= rules.skillCap) return '已经满级'; hero.points--; hero.skills[id] = (hero.skills[id] || 0) + 1; return ''; }
export { pick, range };
