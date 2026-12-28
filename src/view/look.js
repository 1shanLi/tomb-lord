// One light for everything: the floor, the walls, the figures and what lies about are all lit by this same piece of shader, off
// the same light map, so that nothing looks pasted in. Torches are baked per floor; the hero carries a lamp; blows flash.
import * as THREE from 'three';
export const PALETTE = { cold: 0x4c6190, warm: 0xffa24d, lamp: 0xffd9a0, void: 0x07080d, gold: 0xf2c14e, blood: 0xd8433a, ice: 0x6fd6ff, tomb: 0xb06bff, ember: 0xff7a33, bone: 0xe9dfc8 };
export const lin = (hex) => new THREE.Color(hex);
export const FLASHES = 4;
export const uniforms = {
  uTime: { value: 0 }, uMap: { value: null }, uSeen: { value: null }, uSize: { value: 120 }, uHero: { value: new THREE.Vector3() }, uCam: { value: new THREE.Vector3() }, uGlow: { value: 1 }, uLow: { value: 0 },
  uFlash: { value: Array.from({ length: FLASHES }, () => new THREE.Vector4(0, 0, 0, 0)) }, uFlashC: { value: Array.from({ length: FLASHES }, () => new THREE.Vector3()) }, uDim: { value: 0 },
};
export const LIGHT = /* glsl */ `
uniform sampler2D uMap; uniform sampler2D uSeen; uniform float uSize, uTime, uGlow, uDim; uniform vec3 uHero; uniform vec4 uFlash[${FLASHES}]; uniform vec3 uFlashC[${FLASHES}];
const vec3 COLD = vec3(.072, .105, .205), WARM = vec3(1.0, .47, .15), LAMP = vec3(1.0, .76, .48), EMBER = vec3(.25, .85, .62);
const vec3 KEY = vec3(-.42, .80, .43);
vec3 lit(vec3 p, vec3 n, float up) {
  vec4 m = texture2D(uMap, p.xz / uSize); float seen = texture2D(uSeen, p.xz / uSize).r;
  float key = smoothstep(-.25, .75, dot(n, KEY)); float flick = .93 + .07 * sin(uTime * 9. + p.x * .7) * sin(uTime * 6.3 + p.z * .9);
  float rise = 1. - .1 * clamp(p.y, 0., 4.);
  vec3 c = COLD * (.55 + 1.15 * key) * (.35 + .65 * m.g); c += WARM * m.r * m.r * 2.3 * flick * (.55 + .6 * key) * uGlow; c += EMBER * m.b * .9;
  vec2 d = p.xz - uHero.xz; float l = length(d); float lamp = 1. / (1. + .055 * l * l) * smoothstep(17., 5., l); float face = .62 + .38 * dot(n, normalize(vec3(-d.x, 2.6, -d.y)));
  c += LAMP * lamp * .62 * face * (.45 + .55 * m.g) * rise;
  for (int i = 0; i < ${FLASHES}; i++) { vec3 q = uFlash[i].xyz - p; float r = length(q); c += uFlashC[i] * smoothstep(uFlash[i].w, 0., r) * (.6 + .4 * dot(n, q / max(r, .01))); }
  return c * seen * (1. - uDim);
}
vec3 grade(vec3 c) { c *= 1.18; c = c * (1. + c * .16) / (1. + c * .62); float g = dot(c, vec3(.3, .55, .15)); c = mix(vec3(g), c, 1.12); c = max(c, 0.); return pow(c, vec3(1. / 2.2)); }
`;
export function picture(url, repeat = false) {
  const t = new THREE.Texture(); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return new Promise((done, no) => { const i = new Image(); i.onload = () => { t.image = i; t.needsUpdate = true; done(t); }; i.onerror = () => no(new Error('图没打开')); i.src = url; });
}
