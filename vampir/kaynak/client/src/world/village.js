import * as THREE from 'three';
import { NOISE, TAU, clamp, lerp, smooth, rng } from './common.js';

const EXT = 30; // half size of the painted ground area
export const MOON_DIR = new THREE.Vector3(-.205, .172, -1).normalize();

// Paths leave the plaza towards these points.
const PATHS = [[[0, 0], [2.2, -9], [6.4, -20.5]], [[0, 0], [-7, -5], [-15.2, -10.6]], [[-3, -7], [-8.6, -15.4]], [[0, 0], [8.5, -3], [17, -4]], [[0, 0], [3, 10], [12, 17]], [[0, 0], [-8, 5], [-15, 8]], [[4, -12], [11, -13.2]]];
const segD = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
const pathDist = (x, z) => { let d = Math.hypot(x, z) - 4.9; for (const p of PATHS) for (let i = 1; i < p.length; i++) d = Math.min(d, segD(x, z, p[i - 1], p[i]) - .95); return d; };

const n2 = (x, z) => Math.sin(x * .21 + 1.3) * Math.cos(z * .17 - .6) + .5 * Math.sin(x * .43 - z * .31);
export const heightAt = (x, z) => { const r = Math.hypot(x, z); return smooth(24, 62, r) * (5.5 + 3.2 * n2(x * .5, z * .5)) + smooth(9, 22, r) * .28 * n2(x, z); };

const HOUSE = 6.6;
// name, x, z, rotation, scale, options {ao: blob radius, near: casts a shadow, lamp: height of baked light}
function layout(low) {
  const R = rng(77), L = []; const put = (n, x, z, r = 0, s = 1, o = {}) => L.push({ n, x, z, r, s, ...o });
  put('church', 7.4, -26.5, -.24, 8, { ao: 6 });
  put('home_B', -10.4, -20.4, .42, HOUSE, { ao: 4.4, pool: [0, 3.4] });
  put('home_A', -17.6, -12.2, .95, HOUSE, { ao: 3.8, pool: [0, 3.4] });
  put('home_A2', 17.8, -5.6, -1.3, HOUSE, { ao: 3.8, pool: [0, 3.4] });
  put('tavern', -18, 7.5, 1.95, HOUSE, { ao: 5, pool: [0, 4] });
  put('home_B2', 12.8, 19, -2.5, HOUSE, { ao: 4.4, pool: [0, 3.4] });
  put('blacksmith', 19.5, 7, -1.9, HOUSE, { ao: 5, pool: [0, 3.8] });
  put('windmill', -28, -33, .6, 10, { ao: 6 });
  put('tower_A', 27, -36, -.5, 9, { ao: 6 });
  put('well', -7.4, 7.2, .7, 3.6, { ao: 1.7, near: 1 });
  // graveyard, right behind the circle
  const gx = 13.2, gz = -16.4;
  put('crypt', gx + 4.6, gz - 5.4, -.55, .82, { ao: 4 });
  [['grave_A', -2.6, .8, .1], ['grave_B', 0, .4, -.12], ['gravemarker_A', 2.3, .9, .2], ['grave_A_destroyed', -2.9, -2.6, .15], ['gravestone', -.4, -2.7, -.1], ['gravemarker_B', 2, -2.2, .1], ['grave_B', 4.4, -.8, -.4]].forEach(([n, x, z, r]) => put(n, gx + x, gz + z, r - .25, .85, { ao: 1.1, near: 0 }));
  put('shrine_candles', gx - 4.4, gz - 1.6, .4, .8, { ao: .9, lamp: 1.4 });
  const fence = (x0, z0, x1, z1, names, s = .75) => { const l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(l / (4 * s))), a = Math.atan2(-(z1 - z0), x1 - x0); for (let i = 0; i < n; i++) { const t = (i + .5) / n; put(names[i % names.length], lerp(x0, x1, t), lerp(z0, z1, t), a, s, { ao: .8, sx: l / n / 4 / s }); } };
  fence(gx - 5.6, gz + 3, gx - 1.2, gz + 3.1, ['fence', 'fence_broken'], .72);
  fence(gx + 1.9, gz + 3.2, gx + 7.6, gz + 2.4, ['fence'], .72);
  put('arch_gate', gx + .35, gz + 3.15, 0, .74, { ao: 1.2 });
  fence(gx - 5.7, gz - 6, gx - 5.7, gz + 2.8, ['fence_seperate'], .75);
  // wooden palisade bits and village clutter
  const wf = (x, z, r, n) => { for (let i = 0; i < n; i++) put('fence_wood', x + Math.sin(r) * i * 3.05, z + Math.cos(r) * i * 3.05, r, 2.6, { ao: .7 }); };
  wf(-12.2, -17.6, 1.35, 1); wf(-20.6, -5.8, .12, 3); wf(21.4, -1, .1, 2); wf(-3.6, 21.5, 1.5, 2);
  put('barrel', -10.9, -13.7, .3, 5.2, { ao: .7 }); put('barrel', -11.8, -14.3, 1.1, 5.2, { ao: .7 }); put('crate_A_big', -11.6, -8.1, .5, 5.4, { ao: .8 }); put('sack', -10.7, -8.4, .9, 5.5, { ao: .5 });
  put('wheelbarrow', 9.6, -9.4, 2.2, 4.4, { ao: 1.1 }); put('resource_lumber', 13.4, -7.4, .5, 3.6, { ao: 1.3 }); put('barrel', 14.6, -1.9, 0, 5.2, { ao: .7 }); put('crate_A_big', 14.2, 1.2, .2, 5.4, { ao: .8 });
  // lanterns: baked light + glow sprite
  [[3.2, -11.6, -.3], [-7.6, -9.4, .7], [9.4, -5.6, -1.1], [-9.6, 2.8, 1.9], [8.6, 7.0, 2.4]].forEach(([x, z, r]) => put('post_lantern', x, z, r + Math.PI / 2, .95, { ao: .6, near: 1, lamp: 2.35, arm: 1 }));
  put('post_skull', gx - 6.6, gz + 4.3, 1.1, .85, { ao: .6 });
  put('lantern_standing', -5.8, -14.2, .3, .9, { ao: .4, lamp: .5 }); put('lantern_standing', 15.1, -7.9, .3, .9, { ao: .4, lamp: .5 });
  // pumpkins
  [['pumpkin_orange_jackolantern', -4.55, -6.9, .5, .72], ['pumpkin_orange', -5.5, -6.5, 1, .7], ['pumpkin_yellow_jackolantern', 6.1, -6.3, -.75, .66], ['pumpkin_orange_small', 6.8, -5.6, 0, .9], ['pumpkin_orange_jackolantern', -9.9, -11.2, .8, .85], ['pumpkin_yellow', -9.1, -11.9, .3, .8], ['pumpkin_orange_jackolantern', 2.2, -17.6, .1, .8], ['pumpkin_yellow', -7.7, -1.9, 1.2, .75], ['pumpkin_orange', 7.7, 2.4, .1, .8], ['pumpkin_yellow_jackolantern', 14.2, -4, -1.2, .8], ['pumpkin_orange_jackolantern', -6.9, 4.4, 2.2, .7]].forEach(([n, x, z, r, s]) => put(n, x, z, r, s, { ao: .75 * s, near: Math.hypot(x, z) < 9, lamp: /jack/.test(n) ? .35 : 0, face: /jack/.test(n) }));
  // dead trees frame the picture
  [['tree_dead_large', -10.4, -7.6, .4, 1.5], ['tree_dead_medium', 10.6, -10.9, 2, 1.5], ['tree_dead_large', 20.4, -17, 1, 1.7], ['tree_dead_small', -4.2, -24.4, 0, 1.5], ['tree_dead_medium', -13.4, 2.2, 1, 1.5], ['tree_dead_large', 17.4, 13.2, 3, 1.4]].forEach(([n, x, z, r, s]) => put(n, x, z, r, s, { ao: .8, near: Math.hypot(x, z) < 15 }));
  // autumn trees
  const pines = ['tree_pine_orange_large', 'tree_pine_yellow_large', 'tree_pine_orange_medium', 'tree_pine_yellow_medium', 'tree_pine_yellow_small'];
  const clear = (x, z, d) => pathDist(x, z) > d && L.every(o => Math.hypot(o.x - x, o.z - z) > (o.ao || 0) + d) && !(x > 7 && x < 22 && z > -23 && z < -11);
  let k = 0, guard = 0; const want = low ? 20 : 40;
  while (k < want && guard++ < 4000) { const a = R() * TAU, r = 16 + R() * R() * 23, x = Math.cos(a) * r, z = Math.sin(a) * r; if (z > 0 && r < 19) continue; if (Math.abs(Math.atan2(x, -z) + .2) < .13 && r > 16) continue; if (!clear(x, z, 1.7)) continue; const n = pines[Math.floor(R() * pines.length)]; put(n, x, z, R() * TAU, .8 + R() * .55, { ao: 1.5, tint: .82 + R() * .3 }); k++; }
  k = 0; guard = 0; while (k < (low ? 62 : 120) && guard++ < 4000) { const a = R() * TAU, r = 32 + R() * 30, x = Math.cos(a) * r, z = Math.sin(a) * r; if (Math.abs(Math.atan2(x, -z) + .2) < .1 && r < 50) continue; if (!clear(x, z, 1.2)) continue; put('tree_single_A', x, z, R() * TAU, 5 + R() * 3.5, { pine: R() }); k++; }
  k = 0; guard = 0; while (k < 16 && guard++ < 1000) { const a = R() * TAU, r = 7 + R() * 15, x = Math.cos(a) * r, z = Math.sin(a) * r; if (!clear(x, z, .5)) continue; put(R() < .5 ? 'rock_single_C' : 'rock_single_E', x, z, R() * TAU, 1.6 + R() * 2.4, { ao: .5 }); k++; }
  // fire ring
  for (let i = 0; i < 11; i++) { const a = i / 11 * TAU + R() * .15; put('rock_single_C', Math.cos(a) * 1.02, Math.sin(a) * 1.02, R() * TAU, 1.25 + R() * .45, { near: 1 }); }
  return L;
}

export function propLib(gltf) {
  const lib = {}; gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse(m => { if (!m.isMesh) return; const g = m.geometry, P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, v = new THREE.Vector3(), n = P.count; const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 4); const nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld).toArray(pos, i * 3); v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize().toArray(nor, i * 3); col[i * 4] = C.getX(i); col[i * 4 + 1] = C.getY(i); col[i * 4 + 2] = C.getZ(i); col[i * 4 + 3] = C.getW(i); }
    lib[m.name] = { pos, nor, col, idx: g.index.array }; });
  return lib;
}

// Bakes placed props into one geometry. Lantern light is baked per vertex (attribute aLamp).
export function bake(lib, items, lamps = []) {
  let nv = 0, ni = 0; for (const o of items) { nv += lib[o.n].pos.length / 3; ni += lib[o.n].idx.length; }
  const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), col = new Uint16Array(nv * 4), lam = new Uint8Array(nv * 4), idx = new Uint32Array(ni); let bv = 0, bi = 0;
  const M = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), p = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3(), s = new THREE.Vector3(), hsl = {}, c = new THREE.Color();
  for (const o of items) { const g = lib[o.n], cnt = g.pos.length / 3; e.set(o.rx || 0, o.r || 0, o.rz || 0, 'YXZ'); q.setFromEuler(e); M.compose(t.set(o.x, o.y ?? heightAt(o.x, o.z) - .03, o.z), q, s.set(o.s * (o.sx || 1), o.s, o.s)); const near = lamps.filter(l => Math.hypot(l.x - o.x, l.z - o.z) < 11 + (o.ao || 0)); const tint = o.tint || 1;
    for (let i = 0; i < cnt; i++) { p.fromArray(g.pos, i * 3).applyMatrix4(M); n.fromArray(g.nor, i * 3); n.x /= o.sx || 1; n.applyQuaternion(q).normalize(); const j = bv + i; p.toArray(pos, j * 3); nor[j * 4] = n.x * 127; nor[j * 4 + 1] = n.y * 127; nor[j * 4 + 2] = n.z * 127;
      c.setRGB(g.col[i * 4], g.col[i * 4 + 1], g.col[i * 4 + 2]); if (o.pine !== undefined) { c.getHSL(hsl); if (hsl.h > .25) c.setHSL(lerp(.45, .07, smooth(.55, 1, o.pine)), .42, hsl.l * lerp(.8, 1.35, o.pine)); }
      const ao = lerp(.62, 1, smooth(0, 1.1, p.y - (o.y ?? heightAt(o.x, o.z)))) * tint; col[j * 4] = clamp(c.r * ao) * 65535; col[j * 4 + 1] = clamp(c.g * ao) * 65535; col[j * 4 + 2] = clamp(c.b * ao) * 65535; col[j * 4 + 3] = g.col[i * 4 + 3] * 65535;
      let L = 0; for (const l of near) { const dx = l.x - p.x, dy = l.y - p.y, dz = l.z - p.z, d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2) || 1; L += l.k * (.25 + .75 * Math.max(0, (n.x * dx + n.y * dy + n.z * dz) / d)) / (1 + d2 * .42); } lam[j * 4] = clamp(L * .5) * 255; lam[j * 4 + 1] = (Math.sin(o.x * 7.1 + Math.floor(p.y / 2.2) * 3.7 + Math.floor((p.x + p.z) / 1.6) * 1.9) * .5 + .5) * 255; }
    for (let i = 0; i < g.idx.length; i++) idx[bi + i] = g.idx[i] + bv; bv += cnt; bi += g.idx.length; }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); G.setAttribute('color', new THREE.BufferAttribute(col, 4, true)); G.setAttribute('aLamp', new THREE.BufferAttribute(lam, 4, true)); G.setIndex(new THREE.BufferAttribute(idx, 1)); G.computeBoundingSphere(); return G;
}

export function staticMaterial(U) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = s => { s.uniforms.uLamp = U.uLamp; s.uniforms.uLampColor = U.uLampColor; s.uniforms.uTime = U.uTime;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aLamp; varying vec2 vLamp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLamp=aLamp.xy;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vLamp; uniform float uLamp,uTime; uniform vec3 uLampColor;')
      .replace('#include <emissivemap_fragment>', `float gl=1.-vColor.a; float fl=.86+.14*sin(uTime*(3.+vLamp.y*5.)+vLamp.y*40.);
      totalEmissiveRadiance += gl*uLamp*fl*mix(vec3(1.7,.62,.12),vec3(2.1,1.05,.30),vLamp.y) + diffuseColor.rgb*uLampColor*vLamp.x*2.*uLamp*3.4;`); };
  return m;
}

function paintGround(low, items, lamps) {
  const S = low ? 1536 : 2048, R = rng(5), c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); const k = S / (EXT * 2), X = v => (v + EXT) * k;
  g.fillStyle = '#6f7340'; g.fillRect(0, 0, S, S);
  const blob = (x, z, r, col, a) => { const G = g.createRadialGradient(X(x), X(z), 0, X(x), X(z), r * k); G.addColorStop(0, col + a + ')'); G.addColorStop(1, col + '0)'); g.fillStyle = G; g.fillRect(X(x) - r * k, X(z) - r * k, 2 * r * k, 2 * r * k); };
  for (let i = 0; i < 260; i++) blob((R() - .5) * 60, (R() - .5) * 60, 1.5 + R() * 4, ['rgba(148,124,58,', 'rgba(84,98,52,', 'rgba(158,104,50,', 'rgba(70,82,48,'][i % 4], .34);
  g.lineCap = 'round'; g.lineJoin = 'round';
  const stroke = (w, col) => { g.strokeStyle = col; g.lineWidth = w * k; for (const p of PATHS) { g.beginPath(); p.forEach((q, i) => i ? g.lineTo(X(q[0]), X(q[1])) : g.moveTo(X(q[0]), X(q[1]))); g.stroke(); } };
  g.filter = `blur(${.22 * k}px)`; stroke(2.5, 'rgba(92,74,50,.55)'); g.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * TAU, r = 5.6 + .35 * Math.sin(a * 5) + .22 * Math.sin(a * 9 + 1); g.lineTo(X(Math.cos(a) * r), X(Math.sin(a) * r)); } g.fillStyle = '#7a5f42'; g.fill(); stroke(1.75, '#836749'); g.filter = 'none';
  for (let i = 0; i < 500; i++) { const x = (R() - .5) * 40, z = (R() - .5) * 40; if (pathDist(x, z) < -.2) blob(x, z, .2 + R() * .7, R() < .5 ? 'rgba(60,44,32,' : 'rgba(170,138,98,', .22); }
  // flagstones
  const stone = (x, z, r, a) => { const n = 6 + Math.floor(R() * 2), pts = []; for (let i = 0; i < n; i++) { const t = a + i / n * TAU, q = r * (.82 + R() * .3); pts.push([X(x + Math.cos(t) * q), X(z + Math.sin(t) * q * .9)]); } const draw = (o, f) => { g.fillStyle = f; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1] + o * k) : g.moveTo(p[0], p[1] + o * k)); g.closePath(); g.fill(); }; const l = 118 + R() * 44; draw(.05, 'rgba(40,30,28,.55)'); draw(0, `rgb(${l},${l * .97},${l * .95})`); draw(-.022, `rgba(${l + 34},${l + 32},${l + 30},.45)`); draw(.014, `rgb(${l},${l * .97},${l * .95})`); };
  g.lineJoin = 'round';
  for (let ring = 0; ring < 7; ring++) { const r = 1.75 + ring * .6, n = Math.round(r * TAU / .72); for (let i = 0; i < n; i++) { if (R() < .1 + ring * .055) continue; const a = (i + (ring % 2) * .5 + R() * .25) / n * TAU; stone(Math.cos(a) * r, Math.sin(a) * r, .29 + R() * .07, a); } }
  for (const p of PATHS) for (let i = 1; i < p.length; i++) { const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); for (let t = 0; t < l; t += .62) { const x = lerp(p[i - 1][0], p[i][0], t / l), z = lerp(p[i - 1][1], p[i][1], t / l); if (Math.hypot(x, z) < 5.9 || R() < .15) continue; const nx = -(p[i][1] - p[i - 1][1]) / l, nz = (p[i][0] - p[i - 1][0]) / l; for (const o of [-.42, .3]) if (R() < .8) stone(x + nx * (o + R() * .16), z + nz * (o + R() * .16), .26 + R() * .1, R() * 6); } }
  blob(0, 0, 1.9, 'rgba(18,12,12,', .95); blob(0, 0, 1.3, 'rgba(18,12,12,', .9);
  // fallen leaves painted in
  for (let i = 0; i < 2600; i++) { const x = (R() - .5) * 50, z = (R() - .5) * 50; if (Math.hypot(x, z) < 1.6) continue; g.save(); g.translate(X(x), X(z)); g.rotate(R() * 6); g.fillStyle = ['#c4622c', '#d9912f', '#a8442a', '#c9a23c', '#8a4a2c'][i % 5]; g.globalAlpha = .75; g.beginPath(); g.ellipse(0, 0, .085 * k, .045 * k, 0, 0, TAU); g.fill(); g.restore(); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.flipY = false;
  // R = ambient occlusion, G = warm light pools
  const s = 256, d = document.createElement('canvas'); d.width = d.height = s; const h = d.getContext('2d'), kk = s / (EXT * 2), Y = v => (v + EXT) * kk; h.fillStyle = '#000'; h.fillRect(0, 0, s, s); h.globalCompositeOperation = 'lighter';
  const spot = (x, z, r, col, a) => { const G = h.createRadialGradient(Y(x), Y(z), 0, Y(x), Y(z), r * kk); G.addColorStop(0, `rgba(${col},${a})`); G.addColorStop(.45, `rgba(${col},${a * .55})`); G.addColorStop(1, `rgba(${col},0)`); h.fillStyle = G; h.fillRect(Y(x) - r * kk, Y(z) - r * kk, 2 * r * kk, 2 * r * kk); };
  for (const o of items) if (o.ao) spot(o.x, o.z, o.ao * 1.45, '255,0,0', o.ao > 3 ? 1 : .75);
  for (const l of lamps) spot(l.x, l.z, 1.5 + l.r, '0,255,0', Math.min(.9, l.k * .6));
  const aux = new THREE.CanvasTexture(d); aux.flipY = false; return { tex, aux };
}

function groundMesh(low, U, items, lamps) {
  const rs = [0, 1.5, 3, 4.5, 6, 8, 10, 12, 14, 16, 18, 20, 22, 25, 28, 31, 35, 40, 46, 53, 62, 75, 92], N = 56, pos = [], idx = [], nor = [], v = new THREE.Vector3();
  for (const r of rs) for (let i = 0; i <= N; i++) { const a = i / N * TAU, x = Math.cos(a) * r, z = Math.sin(a) * r; pos.push(x, heightAt(x, z), z); v.set(heightAt(x - .5, z) - heightAt(x + .5, z), 1, heightAt(x, z - .5) - heightAt(x, z + .5)).normalize(); nor.push(v.x, v.y, v.z); }
  for (let j = 0; j < rs.length - 1; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; if (j) idx.push(a, a + 1, b); idx.push(a + 1, b + 1, b); }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); G.setIndex(idx);
  const { tex, aux } = paintGround(low, items, lamps); const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, { tG: { value: tex }, tA: { value: aux }, uLamp: U.uLamp, uLampColor: U.uLampColor, uFire: U.uFire, uTime: U.uTime });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform sampler2D tG,tA; uniform float uLamp,uFire,uTime; uniform vec3 uLampColor;' + NOISE)
      .replace('#include <color_fragment>', `vec2 gu=(vW.xz+${EXT}.)/${EXT * 2}.; float gr=length(vW.xz); vec3 far=vec3(.155,.145,.055)*(.7+.6*vnoise(vW.xz*.35)); vec3 gc=mix(texture2D(tG,gu).rgb,far,smoothstep(23.,29.,gr)); vec2 gx=texture2D(tA,gu).rg*step(gr,29.5);
      gc*=.84+.32*vnoise(vW.xz*3.1); gc*=1.-.62*min(1.,gx.r); diffuseColor.rgb=gc;`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gc*uLampColor*gx.g*uLamp*4.6;'); };
  const mesh = new THREE.Mesh(G, m); mesh.receiveShadow = true; mesh.userData.tex = [tex, aux]; return mesh;
}

function sky(U) {
  const u = { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, cloud: { value: new THREE.Color() }, glow: { value: new THREE.Color() }, moonC: { value: new THREE.Color() }, glowDir: { value: new THREE.Vector3() }, moonDir: { value: MOON_DIR.clone() }, k: { value: new THREE.Vector4() }, uTime: U.uTime };
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false, uniforms: u,
    vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.); gl_Position=p.xyww; }',
    fragmentShader: `varying vec3 vD; uniform vec3 top,mid,hor,cloud,glow,moonC,glowDir,moonDir; uniform vec4 k; uniform float uTime;${NOISE}
    void main(){ vec3 d=normalize(vD); float y=d.y;
      vec3 c=mix(hor,mid,smoothstep(-.02,.22,y)); c=mix(c,top,smoothstep(.16,.75,y));
      float gd=max(0.,dot(d,glowDir)); c+=glow*k.w*(pow(gd,6.)*.35+pow(gd,40.)*.45);
      // sun disc
      c+=glow*k.z*smoothstep(.9972,.9985,gd)*2.2;
      // moon
      float md=dot(d,moonDir); float mr=.082; float ang=acos(clamp(md,-1.,1.)); float disc=smoothstep(mr,mr-.003,ang);
      vec3 rt=normalize(cross(moonDir,vec3(0,1,0))), upv=cross(rt,moonDir); vec2 mp=vec2(dot(d,rt),dot(d,upv))/mr;
      float cr=vnoise(mp*2.2+3.)*.6+vnoise(mp*5.+9.)*.4; vec3 mc=moonC*(.80+.32*smoothstep(.3,.62,cr))*(1.08-.24*dot(mp,mp));
      float halo=exp(-max(0.,ang-mr)*9.)*.42+exp(-max(0.,ang-mr)*34.)*.38; c+=moonC*glow*halo*k.y*1.2;
      // stars
      vec2 sp=vec2(atan(d.x,d.z)*38.,y*46.); vec2 si=floor(sp); float sh=h21(si); vec2 so=fract(sp)-.5-(vec2(h21(si+3.1),h21(si+7.7))-.5)*.6;
      float st=step(.80,sh)*smoothstep(.13*fract(sh*37.)+.05,0.,length(so))*(.55+.45*sin(uTime*(1.+3.*fract(sh*91.))+sh*50.));
      c+=vec3(.9,.95,1.1)*st*k.x*smoothstep(.02,.25,y)*(1.-disc*k.y)*1.3;
      c=mix(c,mc*1.12,disc*k.y);
      // drifting clouds
      if(y>.005){ vec2 cp=d.xz/(y+.16); float t=uTime*.012; float n=fbm3(cp*1.05+vec2(t,t*.3)); n+=.25*vnoise(cp*5.2-t)-.12; float a=smoothstep(.50,.80,n)*smoothstep(.01,.12,y)*.78;
        float lit=exp(-ang*4.)*k.y+pow(gd,8.)*k.w; vec3 cc=cloud*(.42+.5*smoothstep(.85,.5,n))+cloud*lit*.75; c=mix(c,cc,a*mix(1.,.72,disc*k.y)); }
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), m); mesh.frustumCulled = false; mesh.renderOrder = -10; mesh.userData.u = u; return mesh;
}

// Two layers of distant ridges with pine silhouettes; bottom fades into the fog.
function ridges() {
  const pos = [], fade = [], idx = [], R = rng(12); const strip = (r, base, amp, N, f, tr) => { const b0 = pos.length / 3; const hs = i => { const a = (i % N) / N * TAU; return base + amp * (.5 + .5 * Math.sin(a * 3 + r) * Math.cos(a * 5 - r) + .35 * Math.sin(a * 9 + r * 2)); };
    for (let i = 0; i <= N; i++) { const a = i / N * TAU, c = Math.cos(a) * r, s = Math.sin(a) * r; pos.push(c, -4, s, c, hs(i), s); fade.push(1, f, f, f); if (i < N) { const q = b0 + i * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); } } fade.length = 0;
    for (let i = 0; i < tr; i++) { const t = R() * N, a = t / N * TAU, h = lerp(hs(Math.floor(t)), hs(Math.floor(t) + 1), t % 1), w = 1.2 + R() * 1.4, H = 3.4 + R() * 4, x = Math.cos(a) * (r - .3), z = Math.sin(a) * (r - .3), tx = -Math.sin(a) * w, tz = Math.cos(a) * w, q = pos.length / 3; pos.push(x - tx, h - 1, z - tz, x + tx, h - 1, z + tz, x, h + H, z); idx.push(q, q + 1, q + 2); } return pos.length / 3; };
  const n1 = strip(74, 9, 7, 64, .35, 170), n2_ = strip(110, 18, 16, 48, .7, 60); const lay = new Float32Array(n2_); for (let i = n1; i < n2_; i++) lay[i] = 1;
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('aLay', new THREE.BufferAttribute(lay, 1)); G.setIndex(idx);
  const u = { ridge: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, fogc: { value: new THREE.Color() } };
  const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: u, vertexShader: 'attribute float aLay; varying float vL,vY; void main(){ vL=aLay; vY=position.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying float vL,vY; uniform vec3 ridge,hor,fogc; void main(){ vec3 c=mix(ridge,mix(ridge,hor,.32),vL); c=mix(fogc,c,smoothstep(-2.,mix(13.,26.,vL),vY)*.85+.1); gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }` });
  const mesh = new THREE.Mesh(G, m); mesh.frustumCulled = false; mesh.userData.u = u; return mesh;
}

function grass(low, U) {
  const n = low ? 700 : 1900, R = rng(31); const pos = [], ht = []; for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + .4, x = Math.cos(a), z = Math.sin(a); pos.push(x * .03 - z * .045, 0, z * .03 + x * .045, x * .03 + z * .045, 0, z * .03 - x * .045, x * .15, .3 + (i % 2) * .13, z * .15); ht.push(0, 0, 1); }
  const G = new THREE.InstancedBufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('aH', new THREE.Float32BufferAttribute(ht, 1)); G.setAttribute('normal', new THREE.Float32BufferAttribute(ht.flatMap(() => [0, 1, 0]), 3)); const o = new Float32Array(n * 4), c = new Float32Array(n * 3), cc = new THREE.Color(); let k = 0; while (k < n) { const a = R() * TAU, r = 5.4 + Math.pow(R(), .8) * 19, x = Math.cos(a) * r, z = Math.sin(a) * r; if (pathDist(x, z) < .25) continue; o.set([x, heightAt(x, z) - .02, z, .75 + R() * .9], k * 4); cc.setHSL(.09 + R() * .1, .42, .2 + R() * .14); c.set([cc.r, cc.g, cc.b], k * 3); k++; }
  G.setAttribute('aO', new THREE.InstancedBufferAttribute(o, 4)); G.setAttribute('aC', new THREE.InstancedBufferAttribute(c, 3)); G.instanceCount = n;
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }); m.onBeforeCompile = s => { s.uniforms.uTime = U.uTime; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aO; attribute vec3 aC; attribute float aH; uniform float uTime; varying vec3 vG;').replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);').replace('#include <begin_vertex>', 'vec3 transformed=position*aO.w; transformed.xz+=aH*.07*sin(uTime*1.7+aO.xz*.8); transformed+=aO.xyz; vG=aC*(.45+.75*aH);'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <color_fragment>', 'diffuseColor.rgb=vG;').replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;'); };
  const mesh = new THREE.Mesh(G, m); mesh.frustumCulled = false; mesh.receiveShadow = false; return mesh;
}

export function buildVillage(scene, lib, U, low) {
  const items = layout(low), lamps = [];
  const glowAt = o => { const g = lib[o.n]; let x = 0, y = 0, z = 0, n = 0; for (let i = 0; i < g.pos.length / 3; i++) if (g.col[i * 4 + 3] < .5) { x += g.pos[i * 3]; y += g.pos[i * 3 + 1]; z += g.pos[i * 3 + 2]; n++; } if (!n) return [0, o.lamp, 0]; const c = Math.cos(o.r), s = Math.sin(o.r); x *= o.s / n; y *= o.s / n; z *= o.s / n; return [x * c + z * s, y, z * c - x * s]; };
  for (const o of items) { if (o.lamp) { const [ax, ay, az] = glowAt(o), f = o.face ? 1.5 : 1; lamps.push({ x: o.x + ax * f, y: heightAt(o.x, o.z) + ay, z: o.z + az * f, k: o.arm ? 1.3 : .55, r: o.arm ? 3.2 : 1.1, spr: o.arm ? 1 : .5 }); }
    if (o.pool) { const c = Math.cos(o.r), s = Math.sin(o.r); lamps.push({ x: o.x + o.pool[1] * s * 1.25, y: 2.2, z: o.z + o.pool[1] * c * 1.25, k: .8, r: 3.4, spr: 0 }); } }
  const mat = staticMaterial(U); const near = new THREE.Mesh(bake(lib, items.filter(o => o.near), lamps), mat), far = new THREE.Mesh(bake(lib, items.filter(o => !o.near), lamps), mat);
  near.castShadow = near.receiveShadow = true; far.receiveShadow = false; const ground = groundMesh(low, U, items, lamps), sk = sky(U), rd = ridges(), gr = grass(low, U);
  scene.add(ground, near, far, sk, rd, gr);
  return { mat, lamps, sky: sk.userData.u, ridge: rd.userData.u, meshes: [ground, near, far, sk, rd, gr], chimneys: items.filter(o => /^home/.test(o.n) && o.z < 0).map(o => o) };
}
