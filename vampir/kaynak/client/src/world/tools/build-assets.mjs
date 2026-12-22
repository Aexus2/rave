// Offline asset build: KayKit (CC0) packs -> two small GLBs with vertex colours (no textures).
//   node client/src/world/tools/build-assets.mjs <assets-src dir>
// characters.glb: one shared skeleton, 8 avatars (single skinned mesh each), a few shared clips
// props.glb: static props; colour alpha = 1 - glow (windows, lanterns, pumpkin faces)
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, meshopt, resample, prune, dedup } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SRC = process.argv[2] || '/home/claude/assets-src';
const OUT = fileURLToPath(new URL('../../../public/models/', import.meta.url));
await MeshoptEncoder.ready; await MeshoptSimplifier.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const HEX = SRC + '/KayKit-Medieval-Hexagon-Pack-1.0/addons/kaykit_medieval_hexagon_pack/Assets/gltf/';
const HAL = SRC + '/KayKit-Halloween-Bits-1.0/addons/kaykit_halloween_bits/Assets/gltf/';
const CHR = SRC + '/KayKit-Character-Pack-Adventures-1.0/addons/kaykit_character_pack_adventures/Characters/gltf/';

const lin = c => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
async function texOf(doc) {
  const { data, info } = await sharp(doc.getRoot().listTextures()[0].getImage()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return (u, v) => {
    const x = Math.min(info.width - 1, Math.max(0, Math.floor((u - Math.floor(u)) * info.width)));
    const y = Math.min(info.height - 1, Math.max(0, Math.floor((v - Math.floor(v)) * info.height)));
    const i = (y * info.width + x) * 3; return [data[i], data[i + 1], data[i + 2]];
  };
}
const cellOf = (u, v) => Math.floor((v - Math.floor(v)) * 4) * 8 + Math.floor((u - Math.floor(u)) * 8);

function rgb2hsl([r, g, b]) { r /= 255; g /= 255; b /= 255; const M = Math.max(r, g, b), m = Math.min(r, g, b), l = (M + m) / 2, d = M - m; if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1)); let h = M === r ? ((g - b) / d) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; return [(h * 60 + 360) % 360, s, l]; }
function hsl2rgb([h, s, l]) { const f = n => { const k = (n + h / 30) % 12; return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))); }; return [f(0), f(8), f(4)]; }
const tone = (h, s, k = 1, add = 0) => c => { const [, s0, l] = rgb2hsl(c); return hsl2rgb([h, s < 0 ? s0 : s, Math.min(0.92, l * k + add)]); };
const isGreen = h => h > 130 && h < 185, isGrey = s => s < 0.2;

// avatar -> [source, recolour(cell, rgb) , hat tilt in radians]
const AV = [
  ['Knight', null, -0.16],
  ['Barbarian', null, -0.05],
  ['Mage', null, -0.2],
  ['Rogue', (c, rgb) => { const [h, s] = rgb2hsl(rgb); return isGreen(h) && s > .3 ? tone(40, .72, 1.18, .05)(rgb) : rgb; }],
  ['Rogue_Hooded', (c, rgb) => { const [h, s] = rgb2hsl(rgb); return isGreen(h) && s > .3 ? tone(345, .5, .82, .03)(rgb) : rgb; }],
  ['Knight', (c, rgb) => { const [h, s] = rgb2hsl(rgb); if (s > .5 && (h > 330 || h < 12)) return tone(45, .85, 1.1)(rgb); return isGrey(s) && c !== 2 && c >= 3 ? tone(214, .58, .92, .02)(rgb) : rgb; }, -0.16],
  ['Mage', (c, rgb) => { const [h, s] = rgb2hsl(rgb); if (h > 225 && h < 262) return tone(2, .66, 1.12, .02)(rgb); if (h > 315 && h < 345 && s > .4) return tone(42, .8, 1.05)(rgb); return rgb; }, -0.2],
  ['Rogue', null],
];
const DROP = /Sword|Shield|Axe|Mug|Wand|Staff|book|Knife|Crossbow|Throwable/;
const KEEP = ['root', 'hips', 'spine', 'chest', 'head', ...['l', 'r'].flatMap(s => ['upperarm', 'lowerarm', 'wrist', 'hand', 'upperleg', 'lowerleg', 'foot', 'toes'].map(b => b + '.' + s))];
const CLIPS = ['Sit_Chair_Idle', 'Sit_Chair_StandUp', 'Idle', 'Cheer'];

const mulPoint = (m, p) => [0, 1, 2].map(i => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i]);
const mulDir = (m, p) => { const r = [0, 1, 2].map(i => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2]); const l = Math.hypot(...r) || 1; return r.map(x => x / l); };

function prim(doc, buf, g, skinned) {
  const acc = (t, a) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf);
  const n = g.pos.length / 3;
  const p = doc.createPrimitive().setIndices(acc('SCALAR', n < 65536 ? new Uint16Array(g.idx) : new Uint32Array(g.idx)))
    .setAttribute('POSITION', acc('VEC3', new Float32Array(g.pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(g.nor)));
  if (skinned) p.setAttribute('JOINTS_0', acc('VEC4', new Uint8Array(g.jnt))).setAttribute('WEIGHTS_0', acc('VEC4', new Float32Array(g.wgt)));
  return p;
}
const col = (doc, buf, a) => doc.createAccessor().setType('VEC4').setArray(new Uint16Array(a)).setNormalized(true).setBuffer(buf);

// ---------------------------------------------------------------- characters
{
  const out = new Document(); const buf = out.createBuffer(); const scene = out.createScene('chars');
  out.createExtension; const cache = {}; let bones, skin; const mat = out.createMaterial('char').setRoughnessFactor(.85).setMetallicFactor(0);
  for (let a = 0; a < AV.length; a++) {
    const [name, recol, tilt = 0] = AV[a];
    if (!cache[name]) {
      const d = await io.read(CHR + name + '.glb');
      d.getRoot().listAnimations().forEach(x => { if (!CLIPS.includes(x.getName())) x.dispose(); });
      d.getRoot().listNodes().filter(n => n.getMesh() && DROP.test(n.getName())).forEach(n => n.dispose());
      await d.transform(prune(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio: .5, error: .006 }));
      const tex = await texOf(d); const nodes = d.getRoot().listNodes(); const by = Object.fromEntries(nodes.map(n => [n.getName(), n]));
      if (!bones) { // shared skeleton + clips from the first character
        bones = {}; const ibm = [];
        const inv = m => { // rigid inverse
          const r = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0]; const t = [m[12], m[13], m[14]];
          return [...r, -(r[0] * t[0] + r[4] * t[1] + r[8] * t[2]), -(r[1] * t[0] + r[5] * t[1] + r[9] * t[2]), -(r[2] * t[0] + r[6] * t[1] + r[10] * t[2]), 1]; };
        skin = out.createSkin('rig');
        for (const b of KEEP) { const s = by[b]; bones[b] = out.createNode(b).setTranslation(s.getTranslation()).setRotation(s.getRotation()); skin.addJoint(bones[b]); ibm.push(...inv(s.getWorldMatrix())); }
        for (const b of KEEP) { const p = by[b].getParentNode()?.getName(); if (bones[p]) bones[p].addChild(bones[b]); else scene.addChild(bones[b]); }
        skin.setInverseBindMatrices(out.createAccessor().setType('MAT4').setArray(new Float32Array(ibm)).setBuffer(buf));
        for (const an of d.getRoot().listAnimations()) { const A = out.createAnimation(an.getName());
          for (const c of an.listChannels()) { const t = c.getTargetNode()?.getName(); if (!bones[t] || c.getTargetPath() === 'scale') continue; if (c.getTargetPath() === 'translation' && t !== 'hips' && t !== 'root') continue;
            const s = c.getSampler(); const S = out.createAnimationSampler().setInterpolation(s.getInterpolation())
              .setInput(out.createAccessor().setType('SCALAR').setArray(new Float32Array(s.getInput().getArray())).setBuffer(buf))
              .setOutput(out.createAccessor().setType(s.getOutput().getType()).setArray(new Float32Array(s.getOutput().getArray())).setBuffer(buf));
            A.addSampler(S).addChannel(out.createAnimationChannel().setTargetNode(bones[t]).setTargetPath(c.getTargetPath()).setSampler(S)); } }
      }
      const g = { pos: [], nor: [], jnt: [], wgt: [], idx: [], rgb: [], cell: [] };
      for (const n of nodes) { const m = n.getMesh(); if (!m) continue; const sk = n.getSkin();
        const jn = sk && sk.listJoints().map(j => KEEP.indexOf(j.getName()));
        for (const p of m.listPrimitives()) {
          const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), U = p.getAttribute('TEXCOORD_0'), J = p.getAttribute('JOINTS_0'), W = p.getAttribute('WEIGHTS_0'); const base = g.pos.length / 3;
          let par = n.getParentNode()?.getName(); while (!sk && KEEP.indexOf(par) < 0) par = by[par].getParentNode().getName();
          const M = sk ? null : n.getWorldMatrix(); const hat = !sk && /Hat|Helmet/.test(n.getName()) ? tilt : 0; const pv = hat && [by.head.getWorldMatrix()[13] + .3, -.1];
          const rot = q => { const c = Math.cos(hat), s = Math.sin(hat); return [q[0], q[1] * c - q[2] * s, q[1] * s + q[2] * c]; };
          for (let i = 0; i < P.getCount(); i++) {
            let q = P.getElement(i, []), nn = N.getElement(i, []);
            if (M) { q = mulPoint(M, q); nn = mulDir(M, nn); if (hat) { const r = rot([q[0], q[1] - pv[0], q[2] - pv[1]]); q = [r[0], r[1] + pv[0], r[2] + pv[1]]; nn = rot(nn); } }
            g.pos.push(...q); g.nor.push(...nn);
            if (sk) { const j = J.getElement(i, []), w = W.getElement(i, []); let js = j.map((x, k) => w[k] > 0 ? jn[x] : 0); if (js.some(x => x < 0)) throw new Error('unmapped joint ' + sk.listJoints()[j[js.indexOf(-1)]].getName()); g.jnt.push(...js); g.wgt.push(...w); }
            else { g.jnt.push(KEEP.indexOf(par), 0, 0, 0); g.wgt.push(1, 0, 0, 0); }
          }
          const I = p.getIndices().getArray();
          // sample inside each triangle so cell borders never bleed; vertices are split per colour cell already
          for (let i = 0; i < P.getCount(); i++) { const uv = U.getElement(i, []); g.rgb[base + i] = tex(uv[0], uv[1]); g.cell[base + i] = cellOf(uv[0], uv[1]); }
          for (const i of I) g.idx.push(base + i);
        } }
      cache[name] = { g, base: prim(out, buf, g, true) };
      console.log(name, 'tris', g.idx.length / 3, 'verts', g.pos.length / 3);
    }
    const { g, base } = cache[name]; const c = [];
    g.rgb.forEach((rgb, i) => { const q = recol ? recol(g.cell[i], rgb) : rgb; c.push(...q.map(x => Math.round(lin(Math.max(0, Math.min(255, x))) * 65535)), 65535); });
    const p = out.createPrimitive().setIndices(base.getIndices()).setMaterial(mat).setAttribute('COLOR_0', col(out, buf, c));
    for (const s of base.listSemantics()) p.setAttribute(s, base.getAttribute(s));
    scene.addChild(out.createNode('av' + a).setMesh(out.createMesh('av' + a).addPrimitive(p)).setSkin(skin));
  }
  for (const k in cache) cache[k].base.dispose();
  await out.transform(resample({ tolerance: 2e-3 }), prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizationVolume: 'scene', quantizeColor: 12 }));
  await io.write(OUT + 'characters.glb', out);
}
// ---------------------------------------------------------------- props
{
  const out = new Document(); const buf = out.createBuffer(); const scene = out.createScene('props'); const mat = out.createMaterial('prop').setRoughnessFactor(.9).setMetallicFactor(0);
  const b = (n, c) => [HEX + `buildings/${c}/building_${n}_${c}.gltf`, n];
  const L = [b('home_A', 'red'), b('home_B', 'red'), b('church', 'blue'), b('tavern', 'red'), b('tower_A', 'blue'), b('well', 'red'), b('windmill', 'yellow'), b('blacksmith', 'red'),
    [HEX + 'buildings/yellow/building_home_A_yellow.gltf', 'home_A2'], [HEX + 'buildings/blue/building_home_B_blue.gltf', 'home_B2'],
    ...['nature/rock_single_C', 'nature/rock_single_E', 'nature/tree_single_A', 'props/barrel', 'props/wheelbarrow', 'props/crate_A_big', 'props/sack', 'props/resource_lumber'].map(x => [HEX + 'decoration/' + x + '.gltf', x.split('/')[1]]),
    [HEX + 'buildings/neutral/fence_wood_straight.gltf', 'fence_wood'],
    ...['bench', 'coffin', 'crypt', 'fence', 'fence_broken', 'grave_A', 'grave_A_destroyed', 'grave_B', 'gravemarker_A', 'gravemarker_B', 'gravestone', 'lantern_standing', 'post_lantern', 'post_skull', 'pumpkin_orange_jackolantern', 'pumpkin_yellow', 'pumpkin_orange', 'pumpkin_orange_small', 'pumpkin_yellow_jackolantern', 'shrine_candles', 'plaque_candles', 'candle_triple', 'tree_dead_large', 'tree_dead_medium', 'tree_dead_small', 'tree_pine_orange_large', 'tree_pine_orange_medium', 'tree_pine_yellow_large', 'tree_pine_yellow_medium', 'tree_pine_yellow_small', 'arch_gate', 'fence_seperate', 'skull'].map(x => [HAL + x + '.gltf', x])];
  let total = 0;
  for (const [f, name] of L) {
    const d = await io.read(f); const hex = f.startsWith(HEX); await d.transform(weld()); if (/home|church|tavern|tower|windmill|blacksmith|well/.test(name)) await d.transform(simplify({ simplifier: MeshoptSimplifier, ratio: .8, error: .001 }));
    const tex = await texOf(d); const g = { pos: [], nor: [], idx: [], c: [] };
    for (const n of d.getRoot().listNodes()) { const m = n.getMesh(); if (!m) continue; const M = n.getWorldMatrix();
      for (const p of m.listPrimitives()) { const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), U = p.getAttribute('TEXCOORD_0'), base = g.pos.length / 3;
        for (let i = 0; i < P.getCount(); i++) { g.pos.push(...mulPoint(M, P.getElement(i, []))); g.nor.push(...mulDir(M, N.getElement(i, [])));
          const uv = U.getElement(i, []), cell = cellOf(uv[0], uv[1]); const rgb = tex(uv[0], uv[1]);
          let glow = 0; if (hex && cell === 14 && /home|church|tavern|tower|windmill|blacksmith/.test(name)) glow = 1; if (hex && name === 'blacksmith' && (cell === 28 || cell === 26)) glow = 1;
          if (!hex && cell === 26 && /lantern/.test(name)) glow = 1; if (!hex && cell <= 2 && /jackolantern/.test(name)) glow = .9;
          g.c.push(...rgb.map(x => Math.round(lin(x) * 65535)), Math.round((1 - glow) * 65535)); }
        for (const i of p.getIndices().getArray()) g.idx.push(base + i); } }
    total += g.idx.length / 3; const p = prim(out, buf, g).setAttribute('COLOR_0', col(out, buf, g.c)).setMaterial(mat);
    scene.addChild(out.createNode(name).setMesh(out.createMesh(name).addPrimitive(p)));
  }
  console.log('props tris', total);
  await out.transform(dedup(), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeColor: 12 }));
  await io.write(OUT + 'props.glb', out);
}
for (const f of ['characters.glb', 'props.glb']) console.log(f, (statSync(OUT + f).size / 1024).toFixed(0) + ' KB');
