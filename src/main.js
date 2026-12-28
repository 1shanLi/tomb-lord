// Puts the rules, the picture, the windows and the hands together.
import { openPack } from './view/pack.js';
import { createStage } from './view/stage.js';
import { createHud } from './ui/hud.js';
import { createPanels } from './ui/panels.js';
import { createInput } from './ui/input.js';
import { createSound } from './ui/sound.js';
import { icon } from './ui/icons.js';
import { createGame, train } from './core/game.js';
import { compare, RARITY } from './core/items.js';
import * as camp from './core/camp.js';
import data from './core/data.json' with { type: 'json' };
const { skills, builds, rules } = data, $ = (s) => document.querySelector(s), esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const store = (() => { try { localStorage.setItem('tomb.t', '1'); localStorage.removeItem('tomb.t'); return localStorage; } catch { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; } })();

async function main() {
  const phone = matchMedia('(pointer: coarse)').matches && Math.min(innerWidth, innerHeight) < 820, boot = $('#boot');
  const res = await fetch('./tomb.json'); if (!res.ok) throw new Error('素材没有读到'); const pack = openPack(await res.json());
  const canvas = $('#view'), stage = await createStage(canvas, pack, { phone }), sound = createSound(), keeper = camp.createKeeper(store);
  let kept = keeper.load(), world = kept?.world || camp.newWorld((Math.random() * 2 ** 31) | 0), savedAt = kept?.at || 0, g = null, paused = false, busy = false, offer = null; const tidy = () => { world.set = { vol: 0.7, tags: 0, step: 0, ...world.set }; }; tidy();
  const h = () => world.hero, inRun = () => !!world.run;

  // ---- keeping
  function save() { if (inRun() && g && !g.floor.camp) { const s = g.snapshot(); world.floor = g.phase === 'dead' ? { ...s, at: null, hp: null, rage: 0, potions: null } : s; } const t = keeper.save(world, Date.now()); if (t) savedAt = t.at; }

  // ---- parts
  const act = { paused(v) { paused = v; if (v) input.drop(); }, refresh, say: (t) => hud.deny(t), savedAt: () => (savedAt ? new Date(savedAt).toLocaleTimeString() : '还没有'), begin: () => shift(() => enter(camp.open(world))), home: () => shift(() => { camp.giveUp(world, g); atCamp(); }), wipe() { keeper.clear(); world = camp.newWorld((Math.random() * 2 ** 31) | 0); tidy(); shift(() => begin()); } };
  const hud = createHud({ hud: $('#hud'), tags: $('#tags'), stage, press });
  const input = createInput({ canvas, touchRoot: $('#touch'), stage, live: () => (inRun() && g && !paused && !busy && g.phase === 'play' ? g : null), ui: { say: (t) => hud.deny(t), key, woke: () => sound.start() } });
  const panels = createPanels({ root: $('#pane'), world: () => world, game: () => g, sound, act, touch: input.touch, changed: () => { g?.refresh(); refresh(); if (!inRun()) drawCamp(); save(); } });
  for (const n of ['pointerdown', 'keydown']) addEventListener(n, () => sound.start(), true); sound.set(world.set.vol);
  hud.side.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { sound.play('tap'); panels.toggle(b.dataset.pane); } });

  function press(id, on) { const G = inRun() && !paused && !busy && g?.phase === 'play' ? g : null; if (id === 'tag') { if (!G) return; if (on === 'out' || on[0] === 'c') G.use(on); else G.take(+on.slice(1)); return; } input.skill(id, on, false); }
  function key(c) {
    if (c === 'Escape') { if (panels.open()) panels.close(); else if (g?.phase !== 'dead') panels.show('menu'); return true; }
    if (c === 'KeyB' || c === 'KeyI') { if (g?.phase !== 'dead') panels.toggle('bag'); return true; } if (c === 'KeyK') { if (g?.phase !== 'dead') panels.toggle('skill'); return true; } if (panels.open()) return false; if (c === 'KeyF' && offer) { wearOffer(); return true; } if (g?.phase === 'dead' && (c === 'Enter' || c === 'Space') && g.frame - deadAt > 40) { again(); return true; } return false;
  }

  // ---- better gear
  function refresh() { const ups = h().bag.filter((it) => compare(h(), it).score > 0.004); hud.badge('bag', ups.length); hud.badge('skill', h().points); if (offer && !ups.includes(offer)) offer = null; if (!offer && ups.length) offer = ups.sort((a, b) => compare(h(), b).score - compare(h(), a).score)[0]; drawOffer(); }
  function drawOffer() { const e = hud.better, show = offer && inRun() && !paused; e.classList.toggle('off', !show); if (!show) return; const c = compare(h(), offer); e.innerHTML = `<span><b class="q${offer.rarity}">${esc(offer.name)}</b><br><small style="color:#7dff9a">${[['输出', c.dps], ['耐打', c.ehp]].filter((q) => Math.abs(q[1]) >= 0.005).map(([t, v]) => `${t} ${v > 0 ? '+' : ''}${(v * 100).toFixed(0)}%`).join('　')}</small></span><button>换上${input.touch() ? '' : ' F'}</button>`; }
  hud.better.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (e.target.closest('button')) { e.preventDefault(); wearOffer(); } });
  function wearOffer() { const it = offer; offer = null; const no = camp.wear(h(), it.id); if (no) hud.deny(no); else { sound.play('wear'); hud.note(`换上 <b class="q${it.rarity}">${esc(it.name)}</b>`); g.refresh(); if (world.set.step < 4) world.set.step = 4; } refresh(); save(); }

  // ---- the first minute, one line at a time (M19-01)
  const T = () => input.touch(), STEPS = [() => (T() ? '拖动<b>左边摇杆</b>走动' : '点<b>地面</b>走过去，也可以用 <b>WASD</b>'), () => (T() ? '按住右下<b>大按钮</b>劈，会自己找近的敌人' : '点<b>敌人</b>劈它，按住就一直劈'), () => (T() ? '点地上的<b>名牌</b>，或按拾取钮捡起来' : '点地上的<b>名牌</b>捡起来，或按 <b>E</b>'), () => (T() ? '更好的装备会弹出来，点<b>换上</b>' : '更好的装备会弹出来，按 <b>F</b> 换上'), () => (T() ? '敌人出手前地上会<b>亮红</b>，按闪避躲开' : '敌人出手前地上会<b>亮红</b>，按<b>空格</b>闪开')];
  let walked = 0, dodges = 0, tipAt = 0;
  function teach() {
    const s = world.set; if (!inRun() || g.phase !== 'play') return hud.tip(''); if (s.step === 0 && walked > 90) s.step = 1; if (s.step === 2 && h().bag.length) s.step = 3; if (s.step === 3 && !offer && !g.drops.length) s.step = 4; if (s.step === 4 && dodges > 0) s.step = 5;
    let t = s.step < STEPS.length ? STEPS[s.step]() : ''; if (s.step >= 2 && h().points > 0 && !s.trained) t = T() ? '有技能点，点右上<b>星形</b>加点' : '有技能点，按 <b>K</b> 加点'; if (g.body.hp < g.sheet().life * 0.3 && g.body.potions > 0) t = T() ? '血少了，点<b>药水</b>' : '血少了，按 <b>Q</b> 喝药'; if (!t && g.rift?.done) t = '走进绿光回据点'; else if (!t && g.floor.last && g.lordDown) t = '领主倒下了，走进绿光回据点'; else if (!t && !g.floor.last && !g.rift && g.seen.has(g.floor.end) && !g.foes.some((o) => o.awake)) t = '绿光是去下一层的路'; hud.tip(t);
  }

  // ---- what happened, told in words
  let deadAt = 0, mustSave = false;
  function told(e) {
    if (e.type === 'whirl' || e.type === 'hit') return; const s = world.set;
    if (e.type === 'die') { if (s.step === 1) s.step = 2; if (e.elite || e.lord) mustSave = true; } else if (e.type === 'act') { if (e.id === 'EV-01') dodges++; } else if (e.type === 'deny') { hud.deny(e.id === 'potion' || !skills[e.id] ? e.why : `${skills[e.id].name}：${e.why}`); }
    else if (e.type === 'take') { if (e.item) { hud.note(`<b class="q${e.item.rarity}">${esc(e.item.name)}</b>`); if (e.item.rarity === 3) hud.shout(esc(e.item.name), data.powers[e.item.power] ? panelsText(e.item.power) : '传奇'); if (s.step === 2) s.step = 3; if (compare(h(), e.item).score > 0.004) { offer = !offer || compare(h(), e.item).score > compare(h(), offer).score ? e.item : offer; } refresh(); mustSave = true; } else hud.note({ gold: `${e.n} 金`, low: `${e.n} 低级材料`, high: `${e.n} 高级材料`, ticket: '秘境门票', potion: '药水' }[e.kind] || ''); }
    else if (e.type === 'full') hud.deny('背包满了，按 B 丢几件'); else if (e.type === 'drop' && e.rarity === 3) hud.shout('传奇掉落', '去看那根橙色的光柱');
    else if (e.type === 'level') { const got = e.opens.filter((id) => skills[id] && id !== 'EV-01' && !h().skills[id] && !train(h(), id)); g.refresh(); hud.shout(`升到 ${e.level} 级`, got.length ? got.map((id) => `学会 <b>${skills[id].name}</b>（${T() ? '看右下按钮' : { 'SK-02': '右键', 'SK-03': '按住 1', 'SK-04': '2', 'SK-05': '3', 'SK-06': '4' }[id]}）`).join('　') : h().points ? '得到一个技能点' : ''); refresh(); mustSave = true; }
    else if (e.type === 'formed') hud.shout('打法成型', `${skills[builds[e.k].skills[0]].name}流`); else if (e.type === 'guard') hud.shout('守门人来了', '打倒它就通关'); else if (e.type === 'stage') hud.shout(e.stage === 2 ? '领主唤起墓穴' : '领主暴怒', e.stage === 2 ? '紫圈亮满之前走出来' : '出手更快，紫圈更多'); else if (e.type === 'lordDown') { hud.shout('墓穴领主倒下', '捡完东西，走进绿光'); mustSave = true; } else if (e.type === 'riftDone') { hud.shout('秘境通关', '走进绿光领奖励'); mustSave = true; }
    else if (e.type === 'dead') { deadAt = g.frame; save(); setTimeout(() => { if (g?.phase === 'dead') death(e); }, 900); } else if (e.type === 'leave') { const next = camp.onward(world, g); save(); shift(() => (next ? enter(next) : atCamp())); } else if (e.type === 'room') mustSave = true;
  }
  const panelsText = (k) => data.powers[k].text.replace(/SK-(\d+)/g, (m) => skills[m]?.name || m).replace(/[[\]]/g, '');
  function death(e) { input.drop(); const d = $('#dead'); d.className = 'dead'; d.innerHTML = `<div><h1>倒下了</h1><p>${e.by ? `${esc(e.by)}的` : ''}${esc(e.name || '')}打了 ${Math.round(e.n)} 点。东西都还在，倒下的敌人不会回来。</p><div class="row" style="justify-content:center"><button class="btn go">在入口站起来${T() ? '' : '（回车）'}</button><button class="btn" data-home>回据点</button></div></div>`; }
  $('#dead').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if ('home' in b.dataset) { $('#dead').className = 'off'; act.home(); } else again(); });
  function again() { $('#dead').className = 'off'; g.respawn(); stage.enter(g); refresh(); save(); }

  // ---- going from place to place
  function shift(fn) { if (busy) return; busy = true; input.drop(); $('#fade').className = 'fade on'; setTimeout(() => { try { fn(); } finally { setTimeout(() => { $('#fade').className = 'fade'; busy = false; }, 90); } }, 290); }
  function enter(n) { g = n; g.refresh(); $('#camp').className = 'off'; $('#hud').className = ''; $('#tags').className = ''; if (T()) $('#touch').className = ''; $('#dead').className = 'off'; stage.eye.shift = 0; stage.enter(g); hud.place(g.rift ? camp.TIERS[g.rift.tier].name : `墓穴第 ${g.depth} 层`, g.rift ? `${g.depth} 层的怪 · 打满进度引出守门人` : g.floor.last ? '领主在最深处' : `离领主还有 ${3 - (g.depth % 3)} 层`); refresh(); save(); if (g.floor.last) hud.shout(`第 ${g.depth} 层`, '墓穴领主在这一层'); else hud.shout(g.rift ? camp.TIERS[g.rift.tier].name : `第 ${g.depth} 层`); }
  let from = null;
  function atCamp() { input.drop(); world.floor = null; g = createGame({ hero: h(), seed: 1, depth: 1, floor: camp.campFloor() }); g.body.yaw = 1.15; stage.enter(g); stage.eye.shift = innerWidth > 760 ? -4.6 : 0; $('#hud').className = 'off'; $('#tags').className = 'off'; $('#touch').className = 'off'; $('#dead').className = 'off'; from = null; drawCamp(); refresh(); save(); }
  function drawCamp() {
    const list = camp.starts(h()); from = list.includes(from) ? from : list.at(-1); const l = world.last, c = $('#camp'); c.className = 'camp'; const ups = h().bag.filter((it) => compare(h(), it).score > 0.004).length;
    c.innerHTML = `<h1>墓穴领主</h1><div class="sub">${h().level} 级 · 最深打到第 ${h().best} 层</div>${panels.purse()}${l ? `<div class="result"><b>${l.kind === 'rift' ? camp.TIERS[l.tier].name : `第 ${l.depth} 层`}${l.won ? '，打赢了' : '，半路回来'}</b><br>打倒 ${l.kills} 个，倒下 ${l.deaths} 次${Object.keys(l.gives || {}).length ? `<br>奖励：${Object.entries(l.gives).map(([k, n]) => `${n} ${{ gold: '金', high: '高材', tickets: '门票', low: '低材' }[k]}`).join('，')}` : ''}</div>` : ''}
      ${list.length > 1 ? `<div style="color:var(--dim);font-size:13px">从第几层下去</div><div class="depth">${list.map((n) => `<button data-from="${n}" class="${n === from ? 'on' : ''}">${n}</button>`).join('')}</div>` : ''}
      <div class="list"><button class="btn go" data-go="run">${icon('gate')}<span>下墓<small>第 ${from} 到 ${from + 2} 层，最后是领主</small></span></button><button class="btn" data-go="rift" ${camp.riftOpen(h()) ? '' : 'disabled'}>${icon('skull')}<span>秘境<small>${camp.riftOpen(h()) ? `一整层怪，指定想要的专属装备 · 门票 ${h().tickets}` : '打倒一次领主后开放'}</small></span></button><button class="btn" data-go="bag">${icon('bag')}<span>装备和仓库<small>${ups ? `包里有 ${ups} 件更好的` : `背包 ${h().bag.length}/${rules.bag}`}</small></span></button><button class="btn" data-go="skill">${icon('skill')}<span>技能和打法<small>${h().points ? `有 ${h().points} 个技能点没用` : '洗点、存两套方案'}</small></span></button><button class="btn" data-go="forge">${icon('forge')}<span>工坊<small>合成材料、淬炼装备、买门票</small></span></button><button class="btn" data-go="menu">${icon('menu')}<span>菜单和操作</span></button></div>`;
  }
  $('#camp').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.from) { from = +b.dataset.from; sound.play('tap'); return drawCamp(); } const k = b.dataset.go; sound.play(k === 'run' ? 'leave' : 'tap'); if (k === 'run') { camp.startRun(world, from); act.begin(); } else panels.show(k); });
  function begin() { if (inRun()) enter(camp.open(world)); else if (!h().runs && !h().best) { camp.startRun(world, 1); enter(camp.open(world)); } else atCamp(); }

  // ---- sharpness: as many dots as the machine can keep at speed, never fewer than one to one
  const top = Math.min(devicePixelRatio || 1, 2), low = Math.min(top, phone ? 1.2 : 1); let ratio = top, slow = 0, quick = 0, tries = 0, sumT = 0, nT = 0;
  function pace(ms) { sumT += ms; if (++nT < 45) return; const m = sumT / nT; sumT = nT = 0; hud.fps(`${Math.round(1000 / m)} 帧`); if (document.hidden) return; if (m > 20) { quick = 0; if (++slow >= 2 && ratio > low) { ratio = Math.max(low, ratio - 0.25); slow = 0; stage.setRatio(ratio); } } else { slow = 0; if (m < 17.5 && ++quick > 30 && ratio < top && tries < 2) { tries++; quick = 0; ratio = Math.min(top, ratio + 0.25); stage.setRatio(ratio); } } }

  // ---- the clock
  let last = performance.now(), left = 0, beatT = 0, saveT = 0; const hurtEl = $('#hurt'); let hurtK = 0, broke = 0;
  function frame(now) {
    requestAnimationFrame(frame); const ms = now - last; last = now; if (ms > 400) { left = 0; return; } const dt = Math.min(0.1, ms / 1000);
    try {
      const run = inRun() && !paused && !busy && g && !g.floor.camp; if (run) { left = Math.min(left + dt * 60, 5); if (left > 0.92 && left < 1.08) left = 1; while (left >= 1) { left -= 1; input.tick(); const bx = g.body.x, bz = g.body.z, list = g.step(); if (g.body.x !== bx || g.body.z !== bz) walked++; for (const e of list) { stage.on(e); sound.on(e); told(e); if (e.type === 'hurt') hurtK = 1; } if (busy) break; } }
      if (g) { if (!g.floor.camp) { input.look(run ? g : null); hud.frame(g, dt, world.set, T()); if (now > tipAt) { tipAt = now + 250; teach(); } const L = g.sheet().life, weak = g.phase === 'play' && g.body.hp < L * 0.3; hurtK = Math.max(0, hurtK - dt * 6); hurtEl.style.opacity = Math.max(hurtK * 0.75, weak ? 0.32 + 0.14 * Math.sin(now / 130) : 0).toFixed(2); if (weak && run && (beatT -= dt) <= 0) { beatT = 0.8; sound.play('beat'); } sound.mood(run && g.body.combat ? (g.foes.some((o) => o.lord && o.awake) ? 1 : 0.6) : 0, dt); } else { hurtEl.style.opacity = 0; sound.mood(0, dt); stage.hover(null); } stage.draw(dt, 1, paused && inRun()); }
      saveT += dt; if (mustSave && saveT > 1.5 || saveT > 12) { mustSave = false; saveT = 0; if (inRun() && g?.phase === 'play' && !busy) save(); } pace(ms); broke = 0;
    } catch (err) { console.error(err); if (++broke > 30) { stop(err); } }
  }
  let dead = false; function stop(err) { if (dead) return; dead = true; boot.className = 'boot'; boot.innerHTML = `<div>出错停住了，进度已存好<br><small style="font-size:13px;letter-spacing:0">${esc(err?.message || err)}</small><br><button class="btn go" onclick="location.reload()">重新打开</button></div>`; }
  addEventListener('resize', () => { stage.resize(); if (!inRun()) stage.eye.shift = innerWidth > 760 ? -4.6 : 0; }); addEventListener('visibilitychange', () => { if (document.hidden) { input.drop(); if (inRun() && g && !busy) { save(); if (!panels.open() && g.phase === 'play') panels.show('menu'); } } }); addEventListener('pagehide', () => { if (inRun() && g && !busy) save(); });
  if (phone && innerWidth > innerHeight) stage.eye.zoom = 0.85;
  stage.setRatio(ratio); begin(); stage.draw(0.016); boot.className = 'off'; requestAnimationFrame((t) => { last = t; frame(t); });
  if (new URLSearchParams(location.search).get('bench') === '1') window.__bench = { world: () => world, game: () => g, stage, save, enter, atCamp, panels, set(w) { world = w; tidy(); }, camp, createGame, ratio: () => ratio, input };
}
main().catch((err) => { console.error(err); const b = $('#boot'); b.className = 'boot'; b.innerHTML = `<div>没能打开<br><small style="font-size:13px;letter-spacing:0">${esc(err?.message || err)}</small></div>`; });
