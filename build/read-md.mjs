// The game's numbers come out of the document: this reads the tables and the sentences of its appendix B and writes
// src/core/data.json. A number it cannot find stops it, so the game never runs on a figure somebody made up.
import fs from 'node:fs';
const here = new URL('..', import.meta.url).pathname;
const md = fs.readFileSync(process.argv[2] || here + 'spec/arpg-bench.md', 'utf8');
const B = md.slice(md.indexOf('## 附录 B'), md.indexOf('## 附录 C'));
const must = (v, what) => { if (v == null || Number.isNaN(v)) throw new Error('md 里没找到：' + what); return v; };
const clean = (s) => s.replace(/\\([[\]])/g, '$1').replace(/\*\*/g, '').trim();

/** Every table of appendix B under the heading `title`, as rows of { column: text }. */
function table(title, nth = 0) {
  const at = B.indexOf('#### ' + title); must(at < 0 ? null : at, title);
  const end = B.indexOf('\n#### ', at + 5); const part = B.slice(at, end < 0 ? undefined : end);
  const blocks = part.split(/\n\s*\n/).filter((b) => /^\s*\|/.test(b));
  const rows = must(blocks[nth], title + ' 的表').trim().split('\n').map((l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(clean));
  return rows.slice(2).map((r) => Object.fromEntries(rows[0].map((h, i) => [h, r[i] ?? ''])));
}
/** The numbers a sentence of the document holds. */
const say = (re, what) => { const m = md.match(re); must(m && 1, what || String(re)); return m.slice(1).map((v) => (v == null ? v : +v.replace(/,/g, ''))); };
const num = (s, what) => must(parseFloat(String(s).replace(/,/g, '')), what || s);
const find = (s, re, what) => num(must(s.match(re), what || `${re} 在「${s}」`)[1]);
const pct = (s, re) => find(s, re) / 100;
const F = 60;

// ---------------------------------------------------------------- skills, with their frames
const TAG = { 基础: 'basic', 核心: 'core', 引导: 'channel', 位移: 'move', 增益: 'buff', 终极: 'ultimate', 物理: 'physical', 范围: 'area', 控制: 'control' };
const frames = Object.fromEntries(table('动作帧与反馈').map((r) => [r['技能'].split(' ')[0], r]));
const skills = {};
for (const r of table('技能')) {
  const id = r.ID, f = must(frames[id], id + ' 的动作帧');
  const s = { id, name: r['名称'], tags: r['标签'] === '无' ? [] : r['标签'].split('、').map((t) => must(TAG[t], '标签 ' + t)), unlock: num(r['解锁']), text: r['效果（1 级）'], grow: r['每级成长'], shape: r['形状'] };
  s.gain = /生成/.test(r['资源']) ? find(r['资源'], /生成 (\d+)/) : 0;
  s.cost = /^消耗/.test(r['资源']) ? find(r['资源'], /消耗 (\d+)/) : /扣 (\d+)/.test(r['资源']) ? find(r['资源'], /扣 (\d+)/) : 0;
  s.cooldown = /秒/.test(r['冷却']) ? num(r['冷却']) * F : 0;
  if (/扇形/.test(r['形状'])) Object.assign(s, { form: 'sector', arc: find(r['形状'], /扇形 (\d+)°/), r: find(r['形状'], /半径 ([\d.]+)/) });
  else if (/半径/.test(r['形状'])) Object.assign(s, { form: 'circle', r: find(r['形状'], /半径 ([\d.]+)/) });
  if (/最远/.test(r['形状'])) s.range = find(r['形状'], /最远 (\d+)/);
  const m = r['效果（1 级）'].match(/(\d+)%/); if (m && id !== 'SK-05') s.mult = +m[1] / 100;
  s.up = /\+(\d+)%/.test(r['每级成长']) ? pct(r['每级成长'], /\+(\d+)%/) : 0;
  s.wind = parseInt(f['前摇'].match(/\d+/)[0]); s.active = parseInt(f['判定'].match(/\d+/)?.[0] || 0); s.rest = parseInt(f['后摇'].match(/\d+/)[0]);
  s.cancel = parseInt(f['取消窗口'].match(/第 (\d+) 帧/)?.[1] ?? 0);
  skills[id] = s;
}
{
  const [slam, whirl, leap, cry, quake, dodge] = ['SK-02', 'SK-03', 'SK-04', 'SK-05', 'SK-06', 'EV-01'].map((k) => skills[k]);
  slam.slow = { by: pct(slam.text, /减速 (\d+)%/), frames: find(slam.text, /持续 (\d+) 秒/) * F };
  whirl.tick = find(frames['SK-03']['判定'], /每 (\d+) 帧/); whirl.mult = pct(whirl.text, /一段 (\d+)%/); whirl.moveBy = 1 - pct(whirl.text, /移速 −(\d+)%/); whirl.active = 0;
  leap.air = find(frames['SK-04']['前摇'], /空中 (\d+)/); leap.stun = find(leap.text, /眩晕 ([\d.]+)/) * F;
  cry.buff = { by: find(cry.text, /伤害 ×([\d.]+)/), frames: find(cry.text, /持续 (\d+) 秒/) * F, up: find(cry.grow, /持续 \+(\d+) 秒/) * F }; cry.up = 0;
  quake.push = find(quake.text, /击退 (\d+) m/);
  Object.assign(dodge, { dash: find(dodge.shape, /冲刺 (\d+) m/), wind: 0, active: 0, rest: 0, frames: find(frames['EV-01']['后摇'], /(\d+) 帧/), immune: find(dodge.text, /前 (\d+) 帧/) });
}

// ---------------------------------------------------------------- monsters, elites, the lord
const mobs = {};
for (const r of table('怪物')) {
  const a = r['攻击'];
  const m = { id: r.ID, name: r['名称'], r: num(r['半径']), hp: num(r['生命']), dmg: num(r['伤害']), speed: num(r['移速']), threat: num(r['威胁值']), xp: num(r['经验']),
    wind: Math.round(find(a, /前摇 ([\d.]+)/) * F), every: Math.round(find(a, /间隔 ([\d.]+)/) * F) };
  if (/扇形/.test(a)) m.hit = { form: 'sector', arc: find(a, /扇形 (\d+)°/), r: find(a, /半径 ([\d.]+)/) };
  else if (/投射物/.test(a)) { m.shot = { speed: find(a, /投射物 ([\d.]+)/), range: find(a, /射程 (\d+)/) }; const k = r['行为'].match(/保持 (\d+)–(\d+) m.*到 (\d+) m 内时撤退 (\d+) 秒/); m.keep = { near: +must(k, '弓手的距离')[1], far: +k[2], shy: +k[3], flee: +k[4] * F }; }
  else m.hit = { form: 'circle', r: find(a, /半径 ([\d.]+)/) };
  const g = r['行为'].match(/每群 (\d+)–(\d+)/); if (g) m.pack = [+g[1], +g[2]];
  mobs[m.id] = m;
}
const E = say(/精英由任一普通怪升级而来　生命 ×(\d+)，伤害 ×([\d.]+)，半径 ×([\d.]+)，经验 ×(\d+)，威胁值 (\d+)/, '精英倍率');
const elite = { hp: E[0], dmg: E[1], r: E[2], xp: E[3], threat: E[4], affixes: {} };
for (const r of table('精英')) elite.affixes[r.ID] = { id: r.ID, name: r['名称'], text: r['效果'] };
{
  const a = elite.affixes, t = (k) => a[k].text;
  Object.assign(a['EA-01'], { speed: 1 + pct(t('EA-01'), /移速 \+(\d+)%/), every: 1 - pct(t('EA-01'), /间隔 −(\d+)%/) });
  Object.assign(a['EA-02'], { every: find(t('EA-02'), /每 (\d+) 秒/) * F, r: find(t('EA-02'), /半径 ([\d.]+)/), wait: find(t('EA-02'), /，([\d.]+) 秒后爆炸/) * F, dmg: find(t('EA-02'), /该精英 (\d+) 倍/), freeze: find(t('EA-02'), /冻结 (\d+) 秒/) * F });
  Object.assign(a['EA-03'], { every: find(t('EA-03'), /每 (\d+) 秒/) * F, part: pct(t('EA-03'), /相当于 (\d+)%/), frames: find(t('EA-03'), /持续 (\d+) 秒/) * F });
  Object.assign(a['EA-04'], { at: pct(t('EA-04'), /降到 (\d+)%/), n: find(t('EA-04'), /召唤 (\d+) 只/), who: t('EA-04').match(/MO-\d+/)[0] });
}
const b = say(/半径 ([\d.]+) m，第 3 层生命 (\d+)，伤害 (\d+)，移速 ([\d.]+) m\/s，免疫眩晕和击退，经验 (\d+)。转阶段时无敌 ([\d.]+) 秒/, '首领');
const P = Object.fromEntries(table('Boss　墓穴领主 (BO-01)').map((r) => [r['阶段'], r]));
const p1 = P.P1['技能'], p2 = P.P2['技能'], p3 = P.P3['技能'];
const boss = { id: 'BO-01', name: '墓穴领主', r: b[0], hp: b[1], dmg: b[2], speed: b[3], xp: b[4], shift: b[5] * F,
  at: [pct(P.P1['生命区间'], /高于 (\d+)%/), pct(P.P2['生命区间'], /高于 (\d+)%/)],
  sweep: { form: 'sector', arc: find(p1, /扇形 (\d+)°/), r: find(p1, /半径 (\d+) m/), wind: find(p1, /前摇 ([\d.]+) 秒，1 倍/) * F, mult: 1 },
  every: find(p1, /间隔 ([\d.]+) 秒/) * F,
  charge: { form: 'lane', len: find(p1, /直线 (\d+) m/), w: find(p1, /宽 (\d+) m/), wind: find(p1, /宽 2 m，前摇 ([\d.]+) 秒/) * F, mult: find(p1, /，([\d.]+) 倍伤害$/) },
  summon: { every: find(p2, /每 (\d+) 秒召唤/) * F, n: find(p2, /召唤 (\d+) 只/), id: p2.match(/MO-\d+/)[0] },
  tomb: { every: find(p2, /每 (\d+) 秒释放/) * F, n: [find(p2, /标记 (\d+) 个/), find(p3, /改为 (\d+) 个/)], r: find(p2, /半径 (\d+) m 的圆/), wait: find(p2, /，([\d.]+) 秒后爆炸/) * F, part: pct(p2, /造成 (\d+)% 玩家/) },
  hurry: 1 - pct(p3, /攻击间隔 −(\d+)%/) };

// ---------------------------------------------------------------- gear
const SLOT = { 武器: 'weapon', 胸甲: 'chest', 头盔: 'head', 手套: 'hands', 鞋: 'feet', 项链: 'neck', 戒指: 'ring' };
const slots = {}, powers = {}, affixes = {};
for (const r of table('装备底材')) {
  const id = must(SLOT[r['部位']], r['部位']), v = r['数值（物品等级 i）'];
  slots[id] = { id, name: r['部位'], powers: r['可出现的威能'].split('、') };
  if (/\^/.test(v)) Object.assign(slots[id], { dmg: find(v, /^([\d.]+) ×/), by: find(v, /× ([\d.]+)\^/) }); else if (/×/.test(v)) slots[id].armor = find(v, /^(\d+) × i/);
}
const EFFECT = { 'AF-01': 'life', 'AF-02': 'armor', 'AF-03': 'crit', 'AF-04': 'critDmg', 'AF-05': 'haste', 'AF-06': 'tag:core', 'AF-07': 'tag:channel', 'AF-08': 'tag:area', 'AF-09': 'tag:ultimate', 'AF-10': 'elite', 'AF-11': 'vuln', 'AF-12': 'slowed',
  'AF-13': 'cdr', 'AF-14': 'rageMax', 'AF-15': 'rageGen', 'AF-16': 'onKill', 'AF-17': 'speed', 'AF-18': 'dodgeCdr', 'AF-19': 'control', 'AF-20': 'melee', 'AF-21': 'ranged', 'AF-22': 'skill' };
for (const r of table('词缀')) {
  const v = r['数值'].match(/^([\d.]+)(%?)–([\d.]+)(%?)/); const k = v && v[4] ? 100 : 1;
  affixes[r.ID] = { id: r.ID, text: r['效果'].replace(/（SK.*$/, ''), stat: must(EFFECT[r.ID], r.ID), kind: r['类型'][0], slots: r['可出现部位'].split('、').map((s) => must(SLOT[s], s)), pct: k === 100, lo: v ? +v[1] / k : 1, hi: v ? +v[3] / k : 2 };
}
for (const r of table('威能')) powers[r.ID] = { id: r.ID, name: r['名称'], on: r['作用对象'], text: r['效果'], skill: r['作用对象'].match(/SK-\d+/)?.[0] || null };
const pt = (k) => powers[k].text;
Object.assign(powers['PW-01'], { wait: find(pt('PW-01'), /判定 ([\d.]+) 秒后/) * F, part: pct(pt('PW-01'), /原倍率的 (\d+)%/) });
Object.assign(powers['PW-02'], { r: find(pt('PW-02'), /把 (\d+) m/), pull: find(pt('PW-02'), /拉近 (\d+) m/) });
Object.assign(powers['PW-03'], { r: find(pt('PW-03'), /半径 (\d+) m/), frames: find(pt('PW-03'), /持续 (\d+) 秒/) * F });
Object.assign(powers['PW-04'], { per: find(pt('PW-04'), /消耗 (\d+) 怒气/), less: find(pt('PW-04'), /−(\d+) 秒/) * F });
Object.assign(powers['PW-05'], { turn: find(pt('PW-05'), /±(\d+)°/), range: find(pt('PW-05'), /射程 (\d+)/), speed: find(pt('PW-05'), /速度 (\d+)/), part: pct(pt('PW-05'), /倍率 (\d+)%/) });

// ---------------------------------------------------------------- the rules told in sentences
const [life, lifeUp] = say(/基础生命 (\d+)，每级增加 (\d+)/); const [xp0, xpBy] = say(/升级经验为 (\d+) 乘以 ([\d.]+) 的/);
const [rageMax, potions, heal, potionWait] = say(/起始怒气 0，上限 (\d+)，药水 (\d+) 瓶，单次回最大生命 (\d+)%，冷却 (\d+) 帧/);
const [heroR, heroSpeed, accel] = say(/角色碰撞半径 ([\d.]+) 米，最高移速 (\d+) 米每秒，前 ([\d.]+) 秒匀加速/);
const [buffer] = say(/输入缓存从下一个可合法衔接帧倒推 (\d+) 帧/);
const [crit, critBy, vuln, drCap, drPer] = say(/基础暴击率 (\d+)%，暴击倍率 ([\d.]+)，易伤倍率 ([\d.]+)，护甲减伤为 `min\(([\d.]+), 护甲 ÷ \(护甲 \+ (\d+) × 攻击者等级\)\)`/);
const [thaw] = say(/玩家解冻后 (\d+) 帧内免疫再次冻结/); const [upHp, upDmg] = say(/普通怪生命、伤害各按每层 ([\d.]+)、([\d.]+) 倍递增/);
const [xpA, xpB] = say(/普通怪经验按表值乘以 `([\d.]+) × ([\d.]+)\^/); const [calm, calmStep, calmLoss] = say(/脱战后从 T\+(\d+) 起每 (\d+) 帧扣 (\d+) 怒/);
const drop = say(/普通怪 (\d+)% 掉一件，权重 (\d+)\/(\d+)\/(\d+)\/(\d+)。精英两件，权重 (\d+)\/(\d+)\/(\d+)\/(\d+)。首领四件，权重 (\d+)\/(\d+)\/(\d+)\/(\d+)/);
const [dry] = say(/连续 ([\d,]+) 帧没有掉落后下一次击杀必掉/); const [wd, we] = say(/换装评分为 `([\d.]+) × \(新DPS\/旧DPS − 1\) \+ ([\d.]+) ×/);
const [bag] = say(/首件入第 (\d+) 格/); const [potN, potE] = say(/药掉率分别符合 (\d+)%、(\d+)%/);
const gold = say(/普通、魔法、稀有、传奇各折 (\d+)、(\d+)、(\d+)、(\d+) 金，低材 (\d+)、高材 (\d+)、券 (\d+)、药 (\d+)/); const [budget, per, cap] = say(/普通房威胁预算为 (\d+) 加深度除以 (\d+) 的整数部分，最高 (\d+)/);
const [mix] = say(/分别投入 2、(\d+)、4 份原料执行三合一/); const [respec] = [say(/洗点前只有 (\d+) 金/)[0] + 1];
const [riftMob, riftElite, riftFull] = say(/普通怪 (\d+) 点、精英 (\d+) 点，截到 (\d+)/); const [sight] = say(/从 10\.1 m 靠近到 (\d+) m/); const [wake] = say(/同房敌人 (\d+) 帧内响应/);
const rules = { fps: F, life, lifeUp, xp0, xpBy, rageMax, potions, heal: heal / 100, potionWait, heroR, heroSpeed, accel: accel * F, buffer, crit: crit / 100, critBy, vuln, drCap, drPer, thaw, upHp, upDmg, xpA, xpB, calm, calmStep, calmLoss,
  skillCap: say(/技能基础等级上限 (\d+)/)[0], drop: { mob: { chance: drop[0] / 100, n: 1, w: drop.slice(1, 5) }, elite: { chance: 1, n: 2, w: drop.slice(5, 9), least: 2 }, boss: { chance: 1, n: 4, w: drop.slice(9, 13), least: 3 } }, dry,
  score: [wd, we], bag, potionDrop: { mob: potN / 100, elite: potE / 100 }, price: { item: gold.slice(0, 4), low: gold[4], high: gold[5], ticket: gold[6], potion: gold[7] }, budget, per, cap, mix, respec, rift: { mob: riftMob, elite: riftElite, full: riftFull }, sight, wake };

// ---------------------------------------------------------------- what a hit feels like
const feel = Object.fromEntries(table('动作帧与反馈', 1).map((r) => [r.ID, { name: r['事件'], stop: parseInt(r['顿帧']) || 0, flash: parseInt(r['闪白'].match(/\d+/)?.[0] || 0), shake: r['震屏'].match(/幅度 ([\d.]+)，(\d+) 帧/)?.slice(1).map(Number) || null,
  push: /m/.test(r['击退']) && !/–/.test(r['击退']) ? parseFloat(r['击退']) : 0, size: +(r['伤害数字'].match(/([\d.]+) 倍/)?.[1] || 1) }]));

// ---------------------------------------------------------------- the presets, and which items of the document this game takes
const builds = {};
for (const m of B.matchAll(/^\| (A|B|C) \| (SK[^|]+)\| (PW-\d+) (\S+) \| (AF[^|]+)\| ([^|]+)\|/gm)) builds[m[1]] = { skills: m[2].trim().split('、').map((s) => 'SK-' + s.replace('SK-', '')), power: m[3], slot: SLOT[m[4]], affixes: m[5].trim().split('、').map((s) => { const [, n, p] = s.match(/(\d+) (\S+)/); return { id: 'AF-' + n, slot: must(SLOT[p], p) }; }), how: m[6].trim() };
must(builds.C && 1, '三套构筑');
const items = [...md.matchAll(/^### (M\d\d-\d\d)　(.+?) · (核心|扩展|变体|联网)/gm)].map((m) => ({ id: m[1], name: m[2], kind: m[3] }));
const line = md.match(/\*\*精简长线清单\*\*　(.+)/)[1]; const long = [...new Set([...line.matchAll(/\(#(m\d\d-\d\d)\)/g)].map((m) => m[1].toUpperCase()))];
const takes = items.filter((i) => i.kind === '核心' || long.includes(i.id));
const data = { rules, skills, mobs, elite, boss, slots, affixes, powers, feel, builds, takes };
fs.writeFileSync(here + 'src/core/data.json', JSON.stringify(data, null, 1) + '\n');
console.log(`从 md 读出：技能 ${Object.keys(skills).length}、怪物 ${Object.keys(mobs).length}、精英词缀 ${Object.keys(elite.affixes).length}、部位 ${Object.keys(slots).length}、词缀 ${Object.keys(affixes).length}、威能 ${Object.keys(powers).length}、玩法 ${takes.length} 项（核心 ${takes.filter((t) => t.kind === '核心').length} + 长线 ${takes.filter((t) => t.kind !== '核心').length}）`);
