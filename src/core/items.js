// Gear: making it, what it adds up to on the hero, and how good it is next to what is worn.
import data from './data.json' with { type: 'json' };
import { u, int, pick, shuffle, weigh } from './rng.js';
import { clamp } from './geom.js';
const { rules, slots, affixes, powers, skills, builds } = data;
export const SLOTS = Object.keys(slots), RARITY = ['普通', '魔法', '稀有', '传奇'];
const NAMES = { weapon: ['战斧', '劈骨斧', '守墓巨斧', '断头斧'], chest: ['皮甲', '链甲', '板甲', '骨甲'], head: ['皮帽', '铁盔', '角盔', '兽首盔'], hands: ['布手套', '皮手套', '铁手套', '骨爪手套'], feet: ['草鞋', '皮靴', '铁靴', '行军靴'], neck: ['骨链', '铜坠', '银坠', '狼牙坠'], ring: ['铜戒', '骨戒', '银戒', '印戒'] };
/** What only one kind of foe leaves (M09-08): the power of a build with that build's first affix, rolled high. */
export const RELICS = {
  'MO-01': { name: '步兵队长的断指', slot: 'ring', power: 'PW-01', affix: 'AF-12' }, 'MO-02': { name: '神射手的缠手', slot: 'hands', power: 'PW-05', affix: 'AF-03' },
  'MO-03': { name: '食尸者的喉骨', slot: 'neck', power: 'PW-02', affix: 'AF-08' }, 'BO-01': { name: '墓穴领主的战靴', slot: 'feet', power: 'PW-03', affix: 'AF-17' },
  guard: { name: '守门人的胸甲', slot: 'chest', power: 'PW-04', affix: 'AF-14' },
};
export const poolOf = (slot) => Object.values(affixes).filter((a) => a.slots.includes(slot)).map((a) => a.id);
export const middle = (id, level) => { const a = affixes[id]; return a.lo + ((a.hi - a.lo) * (Math.min(level, 20) - 1)) / 19; };
export function rollAffix(r, id, level, high = false) {
  if (affixes[id].stat === 'skill') return { id, v: level >= 10 ? int(r, 1, 2) : 1, skill: pick(r, ['SK-02', 'SK-03', 'SK-04', 'SK-05', 'SK-06']) };
  return { id, v: middle(id, level) * (high ? 1.02 + 0.08 * u(r) : 0.9 + 0.2 * u(r)) };
}
/** Slots are drawn evenly, then what the rarity allows, affixes without repeats, evenly (M08-03). */
export function makeItem(r, id, level, rarity, want = {}) {
  const slot = want.slot || pick(r, SLOTS), n = [0, int(r, 1, 2), int(r, 3, 4), 3][rarity]; let list = shuffle(r, poolOf(slot)); if (want.affix) list = [want.affix, ...list.filter((a) => a !== want.affix)];
  const it = { id, slot, level, rarity, name: want.name || NAMES[slot][Math.min(3, Math.floor((level - 1) / 5) + (rarity > 1 ? 1 : 0))], affixes: list.slice(0, n).map((a, i) => rollAffix(r, a, level, !!want.affix && i === 0)) };
  if (rarity === 3) { it.power = want.power || pick(r, slots[slot].powers); if (!want.name) it.name = powers[it.power].name + '·' + slots[slot].name; }
  if (want.name) it.relic = true; return it;
}
/** What a kill leaves, before anything is put on the ground: rarities, raised where the document promises one. */
export function rollRarities(r, kind, promise = 0) {
  const d = rules.drop[kind]; const list = []; if (u(r) < d.chance) for (let i = 0; i < d.n; i++) list.push(weigh(r, d.w));
  const least = Math.max(d.least || 0, promise); if (least && !list.length) list.push(0); if (least && Math.max(...list) < least) list[list.indexOf(Math.min(...list))] = least; return list;
}
export const starter = () => Object.fromEntries(SLOTS.map((s, i) => [s, { id: i + 1, slot: s, level: 1, rarity: 0, name: { weapon: '旧斧', chest: '旧皮甲', head: '旧皮帽', hands: '旧手套', feet: '旧鞋', neck: '麻绳坠', ring: '铁圈' }[s], affixes: [] }]));
export const baseOf = (it) => { const s = slots[it.slot]; return s.dmg ? s.dmg * s.by ** (it.level - 1) : s.armor ? s.armor * it.level : 0; };

/** Everything the hero is, from level and gear. */
export function sheet(hero) {
  const s = { life: rules.life + rules.lifeUp * (hero.level - 1), armor: 0, weapon: 1, crit: rules.crit, critBy: rules.critBy, haste: 0, tag: {}, elite: 0, slowed: 0, vuln: 1, cdr: 0, rageMax: rules.rageMax, rageGen: 0, onKill: 0, speed: 0, dodgeCdr: 0, control: 0, melee: 1, ranged: 1, plus: {}, powers: new Set() };
  for (const it of Object.values(hero.worn)) {
    if (!it) continue; const b = baseOf(it); if (it.slot === 'weapon') s.weapon = b; else s.armor += b; if (it.power) s.powers.add(it.power);
    for (const a of it.affixes) { const k = affixes[a.id].stat;
      if (k.startsWith('tag:')) s.tag[k.slice(4)] = (s.tag[k.slice(4)] || 0) + a.v; else if (k === 'skill') s.plus[a.skill] = (s.plus[a.skill] || 0) + a.v; else if (k === 'critDmg') s.critBy += a.v; else if (k === 'vuln') s.vuln *= 1 + a.v; else if (k === 'melee' || k === 'ranged') s[k] *= 1 - a.v; else s[k] += a.v; }
  }
  s.cdr = Math.min(0.75, s.cdr); return s;
}
export const guardOf = (armor, level) => Math.min(rules.drCap, armor / (armor + rules.drPer * level) || 0);
export const levelOf = (hero, s, id) => (hero.skills[id] ? hero.skills[id] + (s.plus[id] || 0) : 0);
export const multOf = (id, level) => skills[id].mult + skills[id].up * (level - 1);
/** Damage a second and how much it takes to bring the hero down, for the measure of M09-04. The rotation: the best core skill the hero knows, fed by the basic one. */
export function worth(hero, s = sheet(hero)) {
  const crit = 1 + s.crit * (s.critBy - 1), sum = (id) => skills[id].tags.reduce((a, t) => a + (s.tag[t] || 0), 0), by = 1 + s.haste, b = skills['SK-01'], hit = (id) => s.weapon * multOf(id, levelOf(hero, s, id)) * (1 + sum(id) + s.elite * 0.15 + s.slowed * 0.3) * crit * (1 + (s.vuln - 1) * 0.3);
  const basic = 60 / (Math.ceil(b.wind / by) + b.active + Math.ceil(b.cancel / by)); let best = basic * hit('SK-01') * (s.powers.has('PW-05') ? 1.3 : 1); const gain = b.gain * (1 + s.rageGen);
  if (hero.skills['SK-02']) { const k = skills['SK-02'], swings = k.cost / gain, t = swings / basic + (Math.ceil(k.wind / by) + 2 + Math.ceil(k.cancel / by)) / 60; best = Math.max(best, (swings * hit('SK-01') + hit('SK-02') * (s.powers.has('PW-01') ? 1.5 : 1)) / t); }
  if (hero.skills['SK-03']) { const secs = s.rageMax / 20, t = secs + s.rageMax / gain / basic; best = Math.max(best, ((s.rageMax / gain) * hit('SK-01') + secs * 4 * hit('SK-03')) / t); }
  return { dps: best, ehp: s.life / (1 - guardOf(s.armor, Math.max(1, hero.level))) / (0.5 * s.melee + 0.5 * s.ranged) };
}
/** Better than what is worn there? > 0 yes. */
export function compare(hero, it) {
  const a = worth(hero), b = worth({ ...hero, worn: { ...hero.worn, [it.slot]: it } }); return { dps: b.dps / a.dps - 1, ehp: b.ehp / a.ehp - 1, score: rules.score[0] * (b.dps / a.dps - 1) + rules.score[1] * (b.ehp / a.ehp - 1) };
}
export function affixText(a) {
  const d = affixes[a.id], n = d.pct ? `${(a.v * 100).toFixed(1)}%` : `${Math.round(a.v * 10) / 10}`; if (d.stat === 'skill') return `${skills[a.skill].name}等级 +${a.v}`;
  return d.text.replace(/\[|\]/g, '').replace(/([+−])(N|%)$/, `$1${n}`).replace(/冷却缩减 %/, `冷却缩减 ${n}`);
}
/** Which of the three builds of the document this hero has together (M10-03): the skill, the power worn, two of its affixes. */
export function formed(hero) {
  return Object.entries(builds).filter(([, b]) => { const own = Object.values(hero.worn).filter(Boolean); return hero.skills[b.skills[0]] && own.some((i) => i.power === b.power) && b.affixes.filter((a) => own.some((i) => i.affixes.some((x) => x.id === a.id))).length >= 2; }).map(([k]) => k);
}
export const clampPart = (v) => clamp(v, 0, 1);
