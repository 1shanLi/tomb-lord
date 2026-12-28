// Between floors: what is worn, what is spent, which way the next run goes, and keeping all of it safe.
import data from './data.json' with { type: 'json' };
import { sheet, middle, SLOTS } from './items.js';
import { newHero, createGame, need } from './game.js';
import { mix } from './rng.js';
import { ground, TILE } from './floor.js';
const { rules, affixes } = data;
export const STASH = 60;

// ---------------------------------------------------------------- the purse (M14-01): all of a price, or none of it
export const can = (h, price) => Object.entries(price).every(([k, n]) => (h[k] || 0) >= n);
export function pay(h, price, why, gets = {}) {
  if (!can(h, price)) return false; for (const [k, n] of Object.entries(price)) h[k] -= n; for (const [k, n] of Object.entries(gets)) h[k] = (h[k] || 0) + n;
  h.log.push({ why, out: price, in: gets }); if (h.log.length > 60) h.log.splice(0, h.log.length - 60); return true;
}
export const earn = (h, gets, why) => pay(h, {}, why, gets);

// ---------------------------------------------------------------- gear
/** Puts a thing from the bag on. What was worn goes where it was. '' or why not (M08-02). */
export function wear(h, id, slot = null) {
  const i = h.bag.findIndex((x) => x.id === id); if (i < 0) return '包里没有这件'; const it = h.bag[i]; if (slot && slot !== it.slot) return '戴不到这里';
  const old = h.worn[it.slot]; h.worn[it.slot] = it; if (old) h.bag[i] = old; else h.bag.splice(i, 1); return '';
}
export const worthOf = (it) => rules.price.item[it.rarity];
const kept = (h, id) => h.plans.some((p) => p && Object.values(p.worn).includes(id));
/** Sells a thing for what the document says. A thing a saved plan needs is not sold. */
export function sell(h, id) { const i = h.bag.findIndex((x) => x.id === id); if (i < 0) return '包里没有这件'; if (kept(h, id)) return '保存的方案里要用它'; const [it] = h.bag.splice(i, 1); earn(h, { gold: worthOf(it) }, '卖掉' + it.name); return ''; }
export const toStash = (h, id) => { h.stash ||= []; const i = h.bag.findIndex((x) => x.id === id); if (i < 0) return '包里没有这件'; if (h.stash.length >= STASH) return '仓库满了'; h.stash.push(...h.bag.splice(i, 1)); return ''; };
export const toBag = (h, id) => { const i = (h.stash || []).findIndex((x) => x.id === id); if (i < 0) return '仓库里没有这件'; if (h.bag.length >= rules.bag) return '背包满了'; h.bag.push(...h.stash.splice(i, 1)); return ''; };
/** Three alike make one (M13-03). Gives back { made, left }. */
export function fuse(h, n = 1) { const made = Math.min(n, Math.floor(h.low / rules.mix)); if (!made) return { made: 0, left: h.low }; pay(h, { low: made * rules.mix }, '三合一', { high: made }); return { made, left: h.low }; }
/** Tempering: an old favourite is brought up to the deepest floor its owner has seen; the affixes keep how well they rolled. */
export const temperCost = (h, it) => { const to = Math.max(1, h.best); return it.level >= to ? null : { high: 1 + it.rarity, gold: 2 * (to - it.level) }; };
export function temper(h, it) { const cost = temperCost(h, it); if (!cost) return '已经是最高的了'; if (!pay(h, cost, '淬炼' + it.name)) return '材料或金币不够'; const to = Math.max(1, h.best); for (const a of it.affixes) if (affixes[a.id].stat !== 'skill') a.v *= middle(a.id, to) / middle(a.id, it.level); it.level = to; return ''; }

// ---------------------------------------------------------------- skills and plans (M10-17)
const spent = (skills) => Object.values(skills).reduce((a, b) => a + b, 0) - 1;
export function respec(h) { if (spent(h.skills) < 1) return '没有可退的点'; if (!pay(h, { gold: rules.respec }, '洗点')) return `要 ${rules.respec} 金`; h.points += spent(h.skills); h.skills = { 'SK-01': 1 }; return ''; }
export const savePlan = (h, n) => { h.plans[n] = { skills: { ...h.skills }, worn: Object.fromEntries(SLOTS.map((s) => [s, h.worn[s]?.id ?? null])) }; };
/** Changes to a saved plan, whole or not at all. Gives back what is missing. */
export function loadPlan(h, n) {
  const p = h.plans[n]; if (!p) return ['还没有保存']; h.stash ||= []; const own = new Map([...Object.values(h.worn).filter(Boolean), ...h.bag, ...h.stash].map((i) => [i.id, i]));
  const missing = SLOTS.filter((s) => p.worn[s] != null && !own.has(p.worn[s])); if (missing.length) return missing.map((s) => data.slots[s].name);
  const total = h.points + spent(h.skills); if (spent(p.skills) > total) return ['技能点不够'];
  const before = Object.values(h.worn).filter(Boolean), next = {}; for (const s of SLOTS) next[s] = p.worn[s] != null ? own.get(p.worn[s]) : null; const on = new Set(Object.values(next).filter(Boolean).map((i) => i.id));
  h.bag = h.bag.filter((i) => !on.has(i.id)); h.stash = h.stash.filter((i) => !on.has(i.id)); for (const it of before) if (!on.has(it.id)) (h.bag.length < rules.bag ? h.bag : h.stash).push(it);
  h.worn = next; h.skills = { ...p.skills }; h.points = total - spent(p.skills); return [];
}

// ---------------------------------------------------------------- runs
export const newWorld = (seed = 1) => ({ v: 1, seed, hero: { ...newHero(), stash: [] }, run: null, floor: null });
export const seedOf = (w) => mix(w.seed, w.hero.runs, 9);
/** The first floors a run may start from: every third, up to one past the deepest lord beaten. */
export const starts = (h) => Array.from({ length: Math.floor(h.best / 3) + 1 }, (_, i) => i * 3 + 1);
export function startRun(w, from = starts(w.hero).at(-1)) { w.run = { kind: 'run', seed: seedOf(w), depth: from, from }; w.floor = null; return open(w); }

/** What a challenge costs and gives (M16-12): the ticket is worth 10, one's own depth gives 15 back, two floors past it more. */
export const TIERS = { free: { name: '拾荒窟', over: -2, tickets: 0, gives: { tickets: 1 }, text: '不要门票，打完给一张' }, even: { name: '同级秘境', over: 0, tickets: 1, gives: { gold: 15, high: 1 }, text: '和你打到的深度一样' }, over: { name: '越级秘境', over: 2, tickets: 1, gives: { gold: 30, high: 3, tickets: 1 }, text: '深两层，奖励翻倍还退票' } };
export const riftOpen = (h) => h.best >= 3;
export function startRift(w, tier, hunt = null) {
  const h = w.hero, t = TIERS[tier]; if (!riftOpen(h)) return '先打倒一次墓穴领主'; if (t.tickets && !pay(h, { tickets: t.tickets }, t.name + '门票')) return '没有门票，先去拾荒窟'; h.hunted = hunt;
  w.run = { kind: 'rift', tier, hunt, seed: seedOf(w), depth: Math.max(1, h.best + t.over), from: h.best }; w.floor = null; return '';
}
/** The floor the world stands on, as a running game. */
export const open = (w) => createGame({ hero: w.hero, seed: w.run.seed, depth: w.run.depth, rift: w.run.kind === 'rift' ? { tier: w.run.tier, hunt: w.run.hunt } : null, saved: w.floor });
/** The way out was taken. Next floor: a new game. End of the run: null, and what it gave is in w.last. */
export function onward(w, g) {
  const h = w.hero, r = w.run; if (r.kind === 'run') h.best = Math.max(h.best, r.depth);
  if (r.kind === 'run' && r.depth % 3) { r.depth++; w.floor = null; return open(w); } const gives = r.kind === 'rift' ? TIERS[r.tier].gives : {}; if (r.kind === 'rift') earn(h, gives, TIERS[r.tier].name + '通关'); finish(w, g, true, gives); return null;
}
/** Goes home before the end: what was found stays, a ticket spent is gone (M16-15). */
export const giveUp = (w, g) => finish(w, g, false, {});
function finish(w, g, won, gives) { w.last = { kind: w.run.kind, tier: w.run.tier, depth: w.run.depth, won, gives, kills: g?.kills || 0, deaths: g?.deaths || 0, ledger: g?.ledger || null }; w.hero.runs++; w.run = null; w.floor = null; }

// ---------------------------------------------------------------- keeping it (M18-01)
const sum = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
/** Two slots, written in turn. A write cut short spoils only its own slot, and the other still stands. */
export function createKeeper(store, key = 'tomb') {
  const read = (i) => { try { const t = store.getItem(`${key}.${i}`); if (!t) return null; const at = t.indexOf('|'), body = t.slice(at + 1); if (t.slice(0, at) !== sum(body)) return null; const s = JSON.parse(body); return s.world?.v === 1 ? s : null; } catch { return null; } };
  const both = () => [read(0), read(1)]; const latest = () => { const [a, b] = both(); return !a ? b : !b ? a : a.n > b.n ? a : b; };
  return {
    load: () => latest(), save(world, now = 0) { const l = latest(), n = (l?.n || 0) + 1; const body = JSON.stringify({ n, at: now, world }); try { store.setItem(`${key}.${n % 2}`, `${sum(body)}|${body}`); return { n, at: now }; } catch { return null; } },
    clear() { try { store.removeItem(`${key}.0`); store.removeItem(`${key}.1`); } catch { /* nothing kept */ } },
  };
}
export const toNext = (h) => ({ xp: h.xp, need: need(h.level) });
export { sheet };

/** The place between runs: one warm room, nobody in it. Only looked at. */
export function campFloor() {
  const W = 9, tile = new Int16Array(W * W).fill(-1); for (let z = 2; z < 6; z++) for (let x = 1; x < 8; x++) tile[x + z * W] = 0; const mid = [18, 16];
  const f = { seed: 77, depth: 1, W, tile, size: W * TILE, camp: true, rooms: [{ id: 0, x: 1, z: 2, w: 7, h: 4, mid, doors: [] }], halls: [], links: [[]], start: 0, end: 0, side: [], spawns: [], chests: [{ x: 23.4, z: 11.2, gold: true, room: 0 }], into: [17.2, 15.2], out: [-50, -50], fires: [[18.6, 16.2]],
    props: [{ kind: 'pillar', x: 8, z: 12, w: 1.5, d: 1.5 }, { kind: 'pillar', x: 28, z: 12, w: 1.5, d: 1.5 }, { kind: 'barrels', x: 11.6, z: 10.4, w: 1.7, d: 1.7, v: 1 }, { kind: 'crates', x: 13.8, z: 10.2, w: 1.7, d: 1.7, v: 2 }, { kind: 'table', x: 25.6, z: 17.4, w: 2, d: 3.6, v: 0 }, { kind: 'barrels', x: 27.4, z: 20.6, w: 1.7, d: 1.7, v: 2 }] }; ground(f); return f;
}
