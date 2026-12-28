// Hands: mouse, keys and touch become commands of the game. Nothing here decides a rule.
import data from '../core/data.json' with { type: 'json' };
import { icon } from './icons.js';
import { hyp } from '../core/geom.js';
const { skills } = data;
const KEYS = { Digit1: 'SK-03', Digit2: 'SK-04', Digit3: 'SK-05', Digit4: 'SK-06' }, MOVE = { KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

export function createInput({ canvas, touchRoot, stage, live, ui }) {
  // live(): the running game, or null while a window is open
  const mouse = { x: innerWidth / 2, y: innerHeight / 2, left: false, right: false, mode: '', moved: 0 }, down = new Set(), held = new Set(); let walkT = -999, frame = 0, isTouch = false, hover = null, stick = null, own = [0, 0], swipe = false;
  const G = () => live(), aim = () => stage.ground(mouse.x, mouse.y) || [G().body.x, G().body.z + 1];
  const keysOn = () => frame - walkT < 240;
  const near = (g, r, z = 0) => { let best = null, m = r; for (const o of g.foes) { if (o.hp <= 0 || o.born > g.frame) continue; const d = hyp(o.x - g.body.x, o.z - g.body.z) - o.r + (o.awake ? 0 : z); if (d < m && stage.seenAt(o.x, o.z) > 0.5) { m = d; best = o; } } return best; };
  /** Which foe the pointer is on: its whole height counts, not only its feet. */
  function under(g) { let best = null, m = 1; for (const o of g.foes) { if (o.hp <= 0 || o.born > g.frame || Math.abs(o.x - g.body.x) > 22 || Math.abs(o.z - g.body.z) > 20 || stage.seenAt(o.x, o.z) < 0.5) continue; const [ax, ay] = stage.screen(o.x, 0.1, o.z), [bx, by] = stage.screen(o.x, 1.7 * (o.r / 0.45), o.z), [cx] = stage.screen(o.x + o.r + 0.25, 0.1, o.z); const w = Math.max(16, cx - ax), t = Math.max(0, Math.min(1, ((mouse.x - ax) * (bx - ax) + (mouse.y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1))), d = hyp(mouse.x - ax - t * (bx - ax), mouse.y - ay - t * (by - ay)) / w; if (d < m) { m = d; best = o; } } return best; }
  /** Where a skill goes when there is no pointer: at the nearest foe, else straight on. */
  function auto(g, id) { const o = near(g, id === 'SK-04' ? skills[id].range : 6, 1); if (o) return [o.x, o.z]; const k = id === 'SK-04' ? 6 : 2, d = own[0] || own[1] ? own : [Math.sin(g.body.yaw), Math.cos(g.body.yaw)], l = hyp(...d) || 1; return [g.body.x + (d[0] / l) * k, g.body.z + (d[1] / l) * k]; }
  function skill(id, on, byPointer) {
    const g = G(); if (!on) { held.delete(id); if (id === 'SK-03') g?.release(id); return; } if (!g) return;
    if (id === 'potion') return void g.drink(); if (id === 'EV-01') { let d = own; if (!d[0] && !d[1]) d = byPointer ? ((p) => [p[0] - g.body.x, p[1] - g.body.z])(aim()) : [0, 0]; return g.dodge(...d); }
    held.add(id); g.cast(id, ...(byPointer ? aim() : auto(g, id)));
  }
  /** The nearest thing a hand can be laid on: gear, a chest, the way out. */
  function grab() { const g = G(); if (!g) return; const B = g.body, list = []; for (const d of g.drops) if (d.kind === 'item') list.push([hyp(d.x - B.x, d.z - B.z) - d.item.rarity * 0.4, () => g.take(d.id)]); for (const c of g.chests) if (!c.open) list.push([hyp(c.x - B.x, c.z - B.z), () => g.use(c.id)]); const p = g.placeOf('out'); if (p) list.push([hyp(p[0] - B.x, p[1] - B.z) + 0.5, () => g.use('out')]); const o = list.filter((l) => l[0] < 8).sort((a, b) => a[0] - b[0])[0]; if (o) o[1](); else ui.say('附近没有可捡的'); }

  // ---- mouse
  const place = (e) => { mouse.x = e.clientX; mouse.y = e.clientY; };
  canvas.addEventListener('contextmenu', (e) => e.preventDefault()); addEventListener('contextmenu', (e) => { if (!e.target.closest?.('.box')) e.preventDefault(); });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') return stickDown(e); e.preventDefault(); if (isTouch) setTouch(false); place(e); const g = G(); if (!g) return;
    if (e.button === 0) { mouse.left = true; mouse.t = frame; const o = under(g); if (e.shiftKey || keysOn()) { mouse.mode = 'swing'; g.cast('SK-01', ...aim()); } else if (o) { mouse.mode = 'foe'; g.attack(o.id); } else { mouse.mode = 'walk'; g.moveTo(...aim()); const p = aim(); stage.fx.ping?.(p[0], p[1]); } } else if (e.button === 2) { mouse.right = true; skill('SK-02', true, true); }
  });
  addEventListener('pointermove', (e) => { if (e.pointerType === 'touch') return stickMove(e); place(e); });
  addEventListener('pointerup', (e) => { if (e.pointerType === 'touch') return stickUp(e); if (e.button === 0) { mouse.left = false; mouse.mode = ''; } else if (e.button === 2) { mouse.right = false; held.delete('SK-02'); } });
  addEventListener('pointercancel', (e) => stickUp(e));
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); stage.eye.zoom = Math.max(0.6, Math.min(1.25, stage.eye.zoom * Math.exp(e.deltaY * 0.0008))); }, { passive: false });
  // ---- keys
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; const c = e.code; if (ui.key(c, e)) { e.preventDefault(); return; } const g = G(); if (!g) return; if (MOVE[c]) { down.add(c); walkT = frame; e.preventDefault(); return; } if (e.repeat) { if (KEYS[c] || c === 'Space') e.preventDefault(); return; }
    if (KEYS[c]) skill(KEYS[c], true, true); else if (c === 'Space') { e.preventDefault(); skill('EV-01', true, true); } else if (c === 'KeyQ') g.drink(); else if (c === 'KeyE') grab();
  });
  addEventListener('keyup', (e) => { down.delete(e.code); if (KEYS[e.code]) skill(KEYS[e.code], false); });
  function drop() { down.clear(); for (const id of [...held]) skill(id, false); held.clear(); mouse.left = mouse.right = false; mouse.mode = ''; hitting = false; own = [0, 0]; } addEventListener('blur', drop);

  // ---- touch
  let hitting = false; const B = {}; touchRoot.innerHTML = `<div class="stick"><i></i></div>${[['SK-01', 'main', 18, 20], ['SK-02', '', 116, 18], ['SK-03', '', 112, 86], ['SK-04', '', 62, 126], ['SK-05', '', -2 + 8, 176], ['SK-06', '', 72, 194], ['EV-01', '', 180, 18], ['potion', '', 176, 86], ['take', '', 138, 154]].map(([id, k, r, b]) => `<button class="tb ${k}" data-t="${id}" style="right:${r}px;bottom:${b}px" aria-label="${id === 'potion' ? '药水' : id === 'take' ? '拾取' : skills[id].name}">${icon(id)}<u style="transform:scaleY(0)"></u><em></em>${id === 'potion' ? '<span class="n"></span>' : ''}</button>`).join('')}`;
  const base = touchRoot.querySelector('.stick'), knob = base.querySelector('i'); for (const b of touchRoot.querySelectorAll('.tb')) { const id = b.dataset.t; B[id] = { b, u: b.querySelector('u'), e: b.querySelector('em'), n: b.querySelector('.n') }; b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); ui.woke(); if (e.pointerType === 'touch') setTouch(true); try { b.setPointerCapture(e.pointerId); } catch { /* a made-up pointer */ } if (id === 'take') grab(); else if (id === 'SK-01') { hitting = true; hit(); } else skill(id, true, false); }); for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, () => { if (id === 'SK-01') hitting = false; else if (id !== 'take') skill(id, false); }); }
  function setTouch(on) { isTouch = on; document.body.classList.toggle('touch', on); touchRoot.classList.toggle('off', !on); hover = null; }
  function stickDown(e) { e.preventDefault(); setTouch(true); const g = G(); if (!g) return; if (e.clientX > innerWidth * 0.55) { place(e); const o = under(g); if (o) g.attack(o.id); return; } if (stick) return; stick = { id: e.pointerId, x: e.clientX, y: e.clientY }; base.style.left = `${e.clientX - 64}px`; base.style.bottom = `${innerHeight - e.clientY - 64}px`; }
  function stickMove(e) { if (!stick || e.pointerId !== stick.id) return; let dx = e.clientX - stick.x, dy = e.clientY - stick.y; const l = hyp(dx, dy), k = l > 46 ? 46 / l : 1; dx *= k; dy *= k; knob.style.transform = `translate(${dx}px,${dy}px)`; own = l < 7 ? [0, 0] : [dx / 46, dy / 46]; swipe = true; }
  function stickUp(e) { if (!stick || e.pointerId !== stick.id) return; stick = null; own = [0, 0]; knob.style.transform = ''; base.style.left = ''; base.style.bottom = ''; }
  function hit() { const g = G(); if (!g) return; const walking = own[0] || own[1], o = near(g, walking ? 3 : 9, 2); if (o && !walking) { if (g.body.target !== o.id && !(g.body.target != null && g.foes.some((q) => q.id === g.body.target && hyp(q.x - g.body.x, q.z - g.body.z) < 3.2))) g.attack(o.id); } else if (!g.body.buf) g.cast('SK-01', ...auto(g, 'SK-01')); }

  let was = false;
  /** Once before each step of the game: what is held goes on. */
  function tick() {
    frame++; const g = G(); if (!g) return; const H = g.body; let dx = 0, dz = 0; for (const c of down) { dx += MOVE[c][0]; dz += MOVE[c][1]; } if (dx || dz) { const l = hyp(dx, dz); own = [dx / l, dz / l]; walkT = frame; } else if (!stick) own = [0, 0]; const go = own[0] || own[1]; if (go) g.steer(...own); else if (was) g.steer(0, 0); was = !!go; H.keep = (mouse.left && mouse.mode === 'foe') || hitting;
    if (hitting && !go) { if (frame % 6 === 0) hit(); } else if (hitting && !H.buf && (!H.act || H.act.id === 'SK-01')) hit();
    const p = !isTouch && (mouse.left || held.size) ? aim() : null;
    if (mouse.left && p) { if (mouse.mode === 'swing') { if (!H.buf) g.cast('SK-01', ...p); } else if (H.act?.id === 'SK-03') { if (!go && frame % 6 === 0) g.moveTo(...p, true); } else if (mouse.mode === 'foe') { if (H.target == null && !go) { const o = under(g) || near(g, 2.6); if (o) g.attack(o.id); else if (!H.act) mouse.mode = 'walk'; } } else if (mouse.mode === 'walk' && !go && frame - mouse.t > 12 && frame % 8 === 0) { const o = under(g); if (o && o.awake) { mouse.mode = 'foe'; g.attack(o.id); } else if (hyp(p[0] - H.x, p[1] - H.z) > 0.7) g.moveTo(...p, true); } }
    // a whirl goes where the pointer is, unless keys say otherwise
    if (H.act?.id === 'SK-03' && !isTouch && !go && !mouse.left && !keysOn() && frame % 6 === 0) { const q = aim(); if (hyp(q[0] - H.x, q[1] - H.z) > 0.7) g.moveTo(...q, true); else g.stop(); }
    if (held.has('SK-02') && H.act?.id !== 'SK-02' && !H.buf && !g.why('SK-02')) g.cast('SK-02', ...(isTouch ? auto(g, 'SK-02') : p));
  }
  /** Once a picture. */
  function look(g) { if (!isTouch && g && frame % 2 === 0) hover = under(g)?.id ?? null; stage.hover(g && !isTouch ? hover : null); canvas.style.cursor = hover != null ? 'pointer' : 'crosshair'; if (!isTouch || !g) return; const H = g.body; for (const [id, s] of Object.entries(B)) { if (id === 'take') continue; if (id === 'potion') { s.n.textContent = H.potions; s.u.style.transform = `scaleY(${Math.max(0, Math.min(1, (H.potionAt - g.frame) / data.rules.potionWait)).toFixed(2)})`; continue; } const k = skills[id], left = Math.max(0, (H.cd[id] || 0) - g.frame); s.b.classList.toggle('no', id !== 'EV-01' && !g.hero.skills[id]); s.b.classList.toggle('poor', k.cost > H.rage); s.u.style.transform = `scaleY(${Math.min(1, left / Math.max(1, k.cooldown)).toFixed(2)})`; const t = left > 0 && k.cooldown > 90 ? String(Math.ceil(left / 60)) : ''; if (s.e.textContent !== t) s.e.textContent = t; } }
  setTouch(matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches);
  return { tick, look, drop, skill, grab, touch: () => isTouch, moved: () => swipe };
}
