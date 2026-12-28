// Everybody on the screen: each kind of body is one draw however many there are. The joints of all of them are worked out here,
// once a frame, and laid in one picture that the shader reads. Three draws a kind: the shadow, the dark edge, the body.
import * as THREE from 'three';
import { LIGHT, uniforms } from './look.js';
export const MAX = 260;

export function createFolk(scene, pack, pics, { edge = true } = {}) {
  const J = pack.J, data = new Float32Array(J * 3 * 4 * MAX), tex = new THREE.DataTexture(data, J * 3, MAX, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
  const SKIN = /* glsl */ `uniform sampler2D uBones; attribute vec4 position4; attribute vec4 joints; attribute vec4 weights; attribute vec4 smoothN; attribute float aRow; attribute vec4 aTint; attribute vec4 aMark; uniform float uScale;
  vec4 r0, r1, r2; // the three rows of this vertex's own place, mixed from its joints
  void add(float j, float w) { if (w <= 0.) return; int x = int(j + .5) * 3, y = int(aRow + .5); r0 += texelFetch(uBones, ivec2(x, y), 0) * w; r1 += texelFetch(uBones, ivec2(x + 1, y), 0) * w; r2 += texelFetch(uBones, ivec2(x + 2, y), 0) * w; }
  void skin() { r0 = r1 = r2 = vec4(0.); add(joints.x, weights.x); add(joints.y, weights.y); add(joints.z, weights.z); add(joints.w, weights.w); float t = weights.x + weights.y + weights.z + weights.w; r0 /= t; r1 /= t; r2 /= t; }
  vec3 place(vec4 p) { return vec3(dot(r0, p), dot(r1, p), dot(r2, p)); } vec3 way(vec3 n) { return vec3(dot(r0.xyz, n), dot(r1.xyz, n), dot(r2.xyz, n)); }`;
  const own = { uBones: { value: tex }, uBody: { value: 0 } }, kinds = {};
  const make = (m, pic) => {
    const base = (index) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.P, 4)); g.setAttribute('norm', new THREE.BufferAttribute(m.N, 4, true)); g.setAttribute('smoothN', new THREE.BufferAttribute(m.O, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(m.U, 2, true)); g.setAttribute('joints', new THREE.BufferAttribute(m.J, 4)); g.setAttribute('weights', new THREE.BufferAttribute(m.W, 4, true)); g.setIndex(new THREE.BufferAttribute(index, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); return g; };
    const row = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1), tint = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4), mark = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); for (const a of [row, tint, mark]) a.setUsage(THREE.DynamicDrawUsage); const geos = [base(m.I), base(m.L || m.I)]; for (const g of geos) { g.setAttribute('aRow', row); g.setAttribute('aTint', tint); g.setAttribute('aMark', mark); g.instanceCount = 0; }
    const u = { ...uniforms, ...own, uPic: { value: pic }, uScale: { value: m.scale } }; const skin = SKIN.replace('attribute vec4 position4;', '');
    const body = new THREE.ShaderMaterial({ uniforms: u, glslVersion: null, vertexShader: `${skin} attribute vec4 norm; varying vec2 vUv; varying vec3 vN, vP; varying vec4 vTint, vMark; varying float vH;
      void main() { skin(); vec4 p = vec4(position * uScale, 1.); vP = place(p); vN = normalize(way(norm.xyz)); vUv = uv; vTint = aTint; vMark = aMark; vH = p.y; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`,
      fragmentShader: `${LIGHT} uniform sampler2D uPic; uniform vec3 uCam; varying vec2 vUv; varying vec3 vN, vP; varying vec4 vTint, vMark; varying float vH;
      float hash(vec2 p) { return fract(sin(dot(floor(p), vec2(41.3, 289.1))) * 43758.5); }
      void main() { if (vMark.w > 0. && hash(vP.xz * 22. + vP.y * 31.) < vMark.w) discard; vec3 n = normalize(vN), a = texture2D(uPic, vUv).rgb; a = mix(a, a * vTint.rgb * 1.6, .55); vec3 v = normalize(uCam - vP);
        float t = dot(n, KEY), step2 = smoothstep(-.12, .12, t) * .45 + smoothstep(.42, .62, t) * .25; vec3 l = lit(vec3(vP.x, 0., vP.z), vec3(0., 1., 0.), 1.); vec3 c = a * (l * (.55 + step2) + vec3(.045, .05, .07) * (1. + step2));
        float rim = pow(1. - max(dot(n, v), 0.), 3.) * smoothstep(-.3, .6, n.y + .35); c += rim * (l * .55 + vec3(.05, .08, .13)); c += vMark.rgb * (.25 + rim * 2.2) ; c = mix(c, vec3(1.35, 1.25, 1.1), vTint.a); gl_FragColor = vec4(grade(c), 1.); }` });
    const rim = new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, vertexShader: `${skin} varying vec4 vMark; varying vec3 vP; void main() { skin(); vec3 p = place(vec4(position * uScale, 1.)), n = way(smoothN.xyz); vP = p; vMark = aMark; vec4 c = projectionMatrix * viewMatrix * vec4(p, 1.); vec2 d = (projectionMatrix * viewMatrix * vec4(n, 0.)).xy; float w = length(vMark.rgb) > .01 ? .0046 : .0027; c.xy += (dot(n, n) > .1 ? normalize(d + 1e-5) : vec2(0.)) * vec2(projectionMatrix[0][0] / projectionMatrix[1][1], 1.) * w * c.w; c.z += .0004 * c.w; gl_Position = c; }`,
      fragmentShader: `${LIGHT} varying vec4 vMark; varying vec3 vP; float hash(vec2 p) { return fract(sin(dot(floor(p), vec2(41.3, 289.1))) * 43758.5); } void main() { if (vMark.w > 0. && hash(vP.xz * 22. + vP.y * 31.) < vMark.w) discard; vec3 c = vec3(.018, .014, .026) + vMark.rgb * 1.5; gl_FragColor = vec4(grade(c), 1.); }` });
    const shade = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, stencilWrite: true, stencilFunc: THREE.EqualStencilFunc, stencilRef: 0, stencilZPass: THREE.IncrementStencilOp, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, vertexShader: `${skin} varying float vA; void main() { skin(); vec3 p = place(vec4(position * uScale, 1.)); float h = max(p.y, 0.); vA = (1. - aMark.w) * (1. - smoothstep(1.2, 4., h)); p.xz += vec2(.34, -.30) * h; p.y = .075; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`, fragmentShader: 'varying float vA; void main() { gl_FragColor = vec4(.0, .0, .015, .5 * vA); }' });
    const parts = [new THREE.Mesh(geos[1], shade), edge ? new THREE.Mesh(geos[0], rim) : null, new THREE.Mesh(geos[0], body)]; parts.forEach((p, i) => { if (!p) return; p.frustumCulled = false; p.renderOrder = [1, 4, 3][i]; scene.add(p); });
    return { m, geos, row, tint, mark, n: 0, parts };
  };
  for (const name of ['hero', 'warrior', 'archer', 'ghoul', 'lord', 'keeper']) kinds[name] = make(pack.meshes[name], pics[pack.meshes[name].pic]);
  let rows = 0; const cut = new Float32Array(J * 12), other = new Float32Array(J * 12);
  const sample = (clip, t, to) => { const c = pack.clips[clip], x = Math.min(c.frames - 1.001, Math.max(0, t * 30)), f = Math.floor(x), k = x - f, A = c.M, a = f * J * 12, b = a + J * 12; if (c.frames < 2) { to.set(A.subarray(0, J * 12)); return; } for (let i = 0; i < J * 12; i++) to[i] = A[a + i] + (A[b + i] - A[a + i]) * k; };
  return {
    kinds, begin() { rows = 0; for (const k in kinds) kinds[k].n = 0; },
    /** o: { kind, x, y, z, yaw, size, clip, t, from, ft, mix, over: { clip, t, k }, lean, squash, tint, flash, mark, fade } */
    draw(o) {
      if (rows >= MAX) return; const K = kinds[o.kind], r = rows++, i = K.n++; sample(o.clip, o.t, cut); if (o.mix < 1 && o.from) { sample(o.from, o.ft, other); const k = o.mix * o.mix * (3 - 2 * o.mix); for (let q = 0; q < cut.length; q++) cut[q] = other[q] + (cut[q] - other[q]) * k; }
      if (o.over && o.over.k > 0) { sample(o.over.clip, o.over.t, other); for (let j = 2; j <= 14; j++) for (let q = j * 12; q < j * 12 + 12; q++) cut[q] += (other[q] - cut[q]) * o.over.k; }
      const s = o.size || 1, sy = s * (o.squash || 1), sx = s / Math.sqrt(o.squash || 1), c = Math.cos(o.yaw), n = Math.sin(o.yaw), le = o.lean || 0, cl = Math.cos(le), sl = Math.sin(le);
      // the body's own place: turned by yaw, leaning forward about its feet
      const A = [c * sx, n * sl * sy, n * cl * sx, 0, cl * sy, -sl * sx, -n * sx, c * sl * sy, c * cl * sx], P = [o.x, o.y || 0, o.z], at = r * J * 12;
      for (let j = 0; j < J; j++) { const b = j * 12; for (let a = 0; a < 3; a++) for (let q = 0; q < 4; q++) data[at + b + a * 4 + q] = A[a * 3] * cut[b + q] + A[a * 3 + 1] * cut[b + 4 + q] + A[a * 3 + 2] * cut[b + 8 + q] + (q === 3 ? P[a] : 0); }
      K.row.array[i] = r; const T = o.tint || [0.62, 0.62, 0.62]; K.tint.array.set([T[0], T[1], T[2], o.flash || 0], i * 4); const m = o.mark || [0, 0, 0]; K.mark.array.set([m[0], m[1], m[2], o.fade || 0], i * 4);
    },
    end() { tex.needsUpdate = true; for (const k in kinds) { const K = kinds[k]; for (const g of K.geos) g.instanceCount = K.n; for (const p of K.parts) if (p) p.visible = K.n > 0 && p.userData.off !== true; K.row.needsUpdate = K.tint.needsUpdate = K.mark.needsUpdate = true; } },
    edges(on) { for (const k in kinds) if (kinds[k].parts[1]) kinds[k].parts[1].userData.off = !on; }, count: () => rows,
  };
}

/** Keeps what one body is doing and slides from one motion to the next. */
export class Actor {
  constructor(clip) { this.clip = clip; this.t = 0; this.from = null; this.ft = 0; this.mix = 1; this.pace = 1; this.span = 0.12; this.loop = true; this.stop = Infinity; }
  /** Starts a motion unless it is already on. `hold` keeps to a time set from outside. */
  go(clip, { fade = 0.12, loop = true, at = 0, pace = 1, end = Infinity, again = false } = {}) { this.pace = pace; if (this.clip === clip && !again) return; this.from = this.clip; this.ft = this.t; this.fp = this.loop ? this.pace : 0; this.clip = clip; this.t = at; this.mix = fade > 0 ? 0 : 1; this.span = fade; this.loop = loop; this.stop = end; }
  tick(dt, clips) { const c = clips[this.clip]; this.t += dt * this.pace; if (this.loop) { if (this.t > c.time) this.t %= c.time; } else this.t = Math.min(this.t, Math.min(c.time, this.stop)); if (this.mix < 1) { this.mix = Math.min(1, this.mix + dt / this.span); } }
}
