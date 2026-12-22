import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, l, dt) => lerp(a, b, 1 - Math.exp(-l * dt));
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const hash = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

// Uniforms shared by every custom shader.
export const makeUniforms = () => ({
  uTime: { value: 0 }, uFire: { value: 1 }, uLamp: { value: 1 },
  uRim: { value: new THREE.Color(0x8fb0ff) }, uRimK: { value: 1 },
  uLampColor: { value: new THREE.Color(1.0, 0.5, 0.16) },
  uFogTint: { value: new THREE.Color() }, uFogAmt: { value: 1 },
});

export const NOISE = /* glsl */`
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm3(vec2 p){ return vnoise(p)*.55+vnoise(p*2.1+7.3)*.3+vnoise(p*4.3+1.7)*.15; }
`;

const C = h => new THREE.Color(h);
const P = o => ({ ...o, top: C(o.top), mid: C(o.mid), hor: C(o.hor), fog: C(o.fog), hemiS: C(o.hemiS), hemiG: C(o.hemiG), dir: C(o.dir), rim: C(o.rim), cloud: C(o.cloud), glow: C(o.glow), ridge: C(o.ridge), moonC: C(o.moonC ?? 0xf6efd8), dirPos: new THREE.Vector3(...o.dirPos), glowDir: new THREE.Vector3(...o.glowDir).normalize() });

// Light presets. Colours lerp in linear space, everything else numerically.
export const PRESETS = {
  night: P({ top: 0x0a1233, mid: 0x1a2c63, hor: 0x40599a, fog: 0x263c74, fogD: .017, hemiS: 0x6d8be0, hemiG: 0x2a2747, hemiI: 1.15, dir: 0xa9c1ff, dirI: 1.7, dirPos: [-9, 15, -13], fire: 1, lamp: 1, stars: 1, moon: 1, sun: 0, cloud: 0x6f86c4, glow: 0x6f8fe0, glowDir: [-.2, .2, -1], glowK: .55, rim: 0x9dbbff, rimK: .85, mist: .85, ridge: 0x16244f, exp: 1.12 }),
  lobby: P({ top: 0x101840, mid: 0x2b3a78, hor: 0x6a6aa8, fog: 0x3b4680, fogD: .014, hemiS: 0x8a9be8, hemiG: 0x3a2f4c, hemiI: 1.4, dir: 0xb5c6ff, dirI: 1.9, dirPos: [-9, 15, -13], fire: 1, lamp: 1, stars: .9, moon: 1, sun: 0, cloud: 0x8c93cf, glow: 0x7f97e8, glowDir: [-.2, .2, -1], glowK: .5, rim: 0xa9c2ff, rimK: .8, mist: .6, ridge: 0x232f63, exp: 1.18 }),
  dawn: P({ top: 0x3a5a9c, mid: 0xe09aa0, hor: 0xffc070, fog: 0xe8a988, fogD: .014, hemiS: 0xc9c2ec, hemiG: 0x6b4f4c, hemiI: 1.55, dir: 0xffb679, dirI: 2.6, dirPos: [5, 9, -14], fire: .5, lamp: .45, stars: .12, moon: .15, sun: 1, cloud: 0xffc3a8, glow: 0xffa45c, glowDir: [.0, .21, -1], glowK: 1.15, rim: 0xffc79a, rimK: .7, mist: .7, ridge: 0x7d6a92, exp: 1.02 }),
  day: P({ top: 0x3f8fd8, mid: 0x8cc6ef, hor: 0xf3e3c2, fog: 0xc7d6dd, fogD: .009, hemiS: 0xd4e6ff, hemiG: 0x8a7350, hemiI: 1.75, dir: 0xffe3b0, dirI: 3.0, dirPos: [9, 17, 7], fire: .22, lamp: .08, stars: 0, moon: 0, sun: .5, cloud: 0xffffff, glow: 0xfff0cc, glowDir: [.5, .5, -1], glowK: .35, rim: 0xfff2d0, rimK: .3, mist: .2, ridge: 0x7f9fae, exp: .95 }),
  vote: P({ top: 0x2a2a66, mid: 0x9a4a78, hor: 0xff9150, fog: 0x8f5570, fogD: .015, hemiS: 0xb494dc, hemiG: 0x5a3440, hemiI: 1.45, dir: 0xff9a5c, dirI: 2.3, dirPos: [-13, 8, -10], fire: .9, lamp: .95, stars: .3, moon: 0, sun: 1, cloud: 0xff9f86, glow: 0xff6d3a, glowDir: [-.2, .19, -1], glowK: 1.15, rim: 0xffab84, rimK: .8, mist: .5, ridge: 0x54335f, exp: 1.05 }),
  verdict: P({ top: 0x1b1a4c, mid: 0x61336e, hor: 0xd9604a, fog: 0x5d3a62, fogD: .016, hemiS: 0x957fd0, hemiG: 0x44293c, hemiI: 1.35, dir: 0xff8a66, dirI: 1.9, dirPos: [-13, 8, -10], fire: 1, lamp: 1, stars: .6, moon: 0, sun: .7, cloud: 0xc9637c, glow: 0xf04c34, glowDir: [-.2, .13, -1], glowK: .95, rim: 0xff9f94, rimK: .85, mist: .6, ridge: 0x3a2550, exp: 1.08 }),
  endKoy: P({ top: 0x3f86d4, mid: 0x9fc8e6, hor: 0xffdc98, fog: 0xe6cfae, fogD: .009, hemiS: 0xd6e2fb, hemiG: 0x856448, hemiI: 1.7, dir: 0xffcf8a, dirI: 3.1, dirPos: [10, 10, -10], fire: .4, lamp: .3, stars: 0, moon: 0, sun: 1, cloud: 0xffe0bd, glow: 0xffc268, glowDir: [.0, .24, -1], glowK: 1.1, rim: 0xffe0aa, rimK: .8, mist: .4, ridge: 0x9b8191, exp: 1.0 }),
  endVampir: P({ top: 0x14061c, mid: 0x4a0f2a, hor: 0xa52a30, fog: 0x4a1a30, fogD: .017, hemiS: 0xb0688e, hemiG: 0x3a1a2a, hemiI: 1.3, dir: 0xff7d74, dirI: 2.0, dirPos: [-9, 15, -13], fire: 1, lamp: .8, stars: .7, moon: 1, sun: 0, cloud: 0xa03a48, glow: 0xff3a30, glowDir: [-.2, .2, -1], glowK: .8, rim: 0xff6a62, rimK: 1.1, mist: .9, ridge: 0x2c0f28, moonC: 0xff6a4a, exp: 1.12 }),
  endDeli: P({ top: 0x18205c, mid: 0x7a3aa0, hor: 0xff8fc0, fog: 0x74509a, fogD: .013, hemiS: 0xc8a4f4, hemiG: 0x3c4a5c, hemiI: 1.6, dir: 0x9fe8ff, dirI: 2.0, dirPos: [-9, 15, -13], fire: 1, lamp: 1, stars: 1, moon: 1, sun: 0, cloud: 0xe59ae8, glow: 0xc880ff, glowDir: [-.2, .2, -1], glowK: .7, rim: 0x9ff0ff, rimK: 1, mist: .5, ridge: 0x3d2a6a, moonC: 0xd8ffcf, exp: 1.12 }),
};
export const presetFor = (phase, winner) => phase === 'end' ? PRESETS[winner === 'vampir' ? 'endVampir' : winner === 'deli' ? 'endDeli' : 'endKoy'] : PRESETS[{ lobby: 'lobby', reveal: 'night', night: 'night', dawn: 'dawn', day: 'day', vote: 'vote', verdict: 'verdict' }[phase] || 'lobby'];
export function clonePreset(p) { const o = {}; for (const k in p) o[k] = p[k]?.clone ? p[k].clone() : p[k]; return o; }
export function mixPreset(cur, to, t) { for (const k in to) { const v = to[k]; if (v?.isColor || v?.isVector3) cur[k].lerp(v, t); else cur[k] = lerp(cur[k], v, t); } }
