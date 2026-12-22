import * as THREE from 'three';
import { TAU, clamp, damp, lerp, smooth, hash, rng } from './common.js';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const v1 = V(), v2 = V(), v3 = V(), v4 = V(), vE = V(), q1 = Q(), q2 = Q(), q3 = Q(), q4 = Q(), eu = new THREE.Euler(), YAX = new THREE.Vector3(0, 1, 0);
const TOP = [1.16, 1.02, 1.6, .98, 1.06, 1.16, 1.6, .98]; // head-bone to name tag, per avatar
const FANG = [0, 0, 1, 1, 1, 0, 1, 1];
export const EMOTES = { wave: 2.4, laugh: 2.4, point: 2.0, clap: 2.3, scared: 2.4, facepalm: 2.5 };

export function loadRig(gltf) {
  const mesh = []; let skel, root, bind; gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse(o => { if (o.isSkinnedMesh) { const i = +o.name.slice(2); mesh[i] = o.geometry; skel = o.skeleton; bind = o.bindMatrix; } });
  root = skel.bones.find(b => b.name === 'root'); const top = root.parent; void top;
  const clips = {}; for (const c of gltf.animations) clips[c.name] = c;
  return { mesh, skel, root, bind, clips, scale: 1 };
}

function charMaterial(U, u) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72, metalness: 0, side: THREE.DoubleSide, shadowSide: THREE.FrontSide });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, { uRim: U.uRim, uRimK: U.uRimK, ...u });
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uRim,uHiC; uniform float uRimK,uHi,uVamp;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat lum=dot(diffuseColor.rgb,vec3(.3,.5,.2)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.22,.27)*lum+diffuseColor.rgb*.30,uVamp*.7);')
      .replace('#include <emissivemap_fragment>', 'float fr=pow(1.-saturate(dot(normal,normalize(vViewPosition))),2.6); totalEmissiveRadiance += uRim*min(fr,.55)*uRimK*(.5+.5*normal.y)*.8*(1.-uVamp)*(gl_FrontFacing?1.:.0) + vec3(.9,.02,.03)*min(fr,.6)*uVamp*.7 + uHiC*(fr*1.6+.035)*uHi;'); };
  m.customProgramCacheKey = () => 'vk-char'; return m;
}
function ghostMaterial(U, op) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: true, uniforms: { uTime: U.uTime, op }, vertexShader: `#include <common>
    #include <skinning_pars_vertex>
    varying vec3 vN,vP; varying float vY; void main(){ vec3 objectNormal=normal;
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    vec3 transformed=position;
    #include <skinning_vertex>
    vec4 w=modelMatrix*vec4(transformed,1.); vY=w.y; vec4 mv=viewMatrix*w; vN=normalize(normalMatrix*objectNormal); vP=-mv.xyz; gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vN,vP; varying float vY; uniform float uTime,op; void main(){ float f=1.-abs(dot(normalize(vN),normalize(vP))); float a=(.16+.75*pow(f,1.7))*smoothstep(.55,1.5,vY)*op; if(a<.01) discard; gl_FragColor=vec4(vec3(.55,.85,1.25)*(.7+.6*f),a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }` });
}

function vampireKit() {
  // flared collar + short cape behind the head, black outside / crimson inside
  const N = 14, pos = [], col = [], idx = [], ring = [[-.42, .46, -.12], [-.05, .36, -.02], [.2, .46, 0], [.52, .7, -.06]]; // y, radius, z
  for (let j = 0; j < ring.length; j++) for (let i = 0; i <= N; i++) { const t = i / N, a = lerp(-.70, .70, t) * Math.PI + Math.PI, [y, r, z] = ring[j], pk = j === 3 ? .2 * Math.abs(t * 2 - 1) - .06 * Math.sin(t * Math.PI) : 0; pos.push(Math.sin(a) * r, y + pk, Math.cos(a) * r * .92 + z); col.push(1, 1, 1); }
  for (let j = 0; j < ring.length - 1; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setIndex(idx); G.computeVertexNormals();
  const M = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .55 }); M.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb=gl_FrontFacing?vec3(.42,.012,.03):vec3(.022,.014,.03);').replace('#include <emissivemap_fragment>', 'if(gl_FrontFacing) totalEmissiveRadiance+=vec3(.16,.004,.01);'); }; M.customProgramCacheKey = () => 'vk-cape';
  // eyes: glowing quads + fangs (vertex attribute k: 1 glow, 2 fang)
  const ep = [], uv = [], ei = []; const q = (x, y, z, s) => { const b = ep.length / 3; for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { ep.push(x + a * s, y + c * s, z); uv.push(a, c, 1); } ei.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  q(.205, .372, .50, .175); q(-.205, .372, .50, .175);
  const f = x => { const b = ep.length / 3; ep.push(x - .038, .165, .515, x + .038, .165, .515, x, .055, .535); uv.push(0, 0, 2, 0, 0, 2, 0, 0, 2); ei.push(b, b + 2, b + 1); };
  const plain = [ep.slice(), uv.slice(), ei.slice()]; f(.085); f(-.085);
  const mk = ([p, u, i]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('k', new THREE.Float32BufferAttribute(u, 3)); g.setIndex(i); return g; };
  const EM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uTime: { value: 0 } },
    vertexShader: 'attribute vec3 k; varying vec3 vK; void main(){ vK=k; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 vK; uniform float uTime; void main(){ if(vK.z>1.5){ gl_FragColor=vec4(.95,.93,.85,1.); } else { float d=length(vK.xy); float core=smoothstep(.42,.30,length(vK.xy*vec2(1.25,.95))); float g=pow(max(0.,1.-d),2.2)*(.75+.2*sin(uTime*3.)); vec3 c=vec3(1.1,.015,.01)*g+core*mix(vec3(1.7,.03,.02),vec3(2.6,.7,.35),smoothstep(.22,.05,length(vK.xy))); gl_FragColor=vec4(c,core); }
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    }` });
  return { cape: G, capeM: M, eyes: mk([ep, uv, ei]), eyesPlain: mk(plain), eyesM: EM };
}

export class CharFactory {
  constructor(rig, U) { this.rig = rig; this.U = U; this.kit = vampireKit(); this.kit.eyesM.uniforms.uTime = U.uTime; }
  make(p) { return new Character(this, p); }
}

class Character {
  constructor(F, p) {
    this.F = F; this.id = p.id; this.root = new THREE.Group(); this.r = rng(hash(p.id)); this.off = this.r() * 50; this.avatar = -1;
    const skel = F.rig.skel, map = new Map(), rb = F.rig.root.clone(true); const src = [], dst = []; F.rig.root.traverse(o => src.push(o)); rb.traverse(o => dst.push(o)); src.forEach((o, i) => map.set(o, dst[i]));
    const wrap = new THREE.Group(); // keeps any transform above the root bone
    let par = F.rig.root.parent; if (par) { par.updateWorldMatrix(true, false); par.matrixWorld.decompose(wrap.position, wrap.quaternion, wrap.scale); } wrap.add(rb); this.root.add(wrap);
    this.skel = new THREE.Skeleton(skel.bones.map(b => map.get(b)), skel.boneInverses); this.b = {}; for (const b of this.skel.bones) this.b[b.name.replace('.', '')] = b;
    this.fix = ['chest', 'spine', 'head', 'upperarmr', 'lowerarmr', 'upperarml', 'lowerarml'].map(k => ({ b: this.b[k], q: this.b[k].quaternion.clone() }));
    this.u = { uHi: { value: 0 }, uHiC: { value: new THREE.Color(1.3, .75, .22) }, uVamp: { value: 0 } }; this.op = { value: 0 };
    this.mat = charMaterial(F.U, this.u); this.gmat = ghostMaterial(F.U, this.op);
    this.mixer = new THREE.AnimationMixer(rb); this.act = {}; for (const k of ['Sit_Chair_Idle', 'Sit_Chair_StandUp', 'Idle', 'Cheer']) { const a = this.act[k] = this.mixer.clipAction(F.rig.clips[k]); a.enabled = true; a.setEffectiveWeight(0); a.play(); }
    this.act.Sit_Chair_StandUp.setLoop(THREE.LoopOnce); this.act.Sit_Chair_StandUp.clampWhenFinished = true;
    const s = this.act.Sit_Chair_Idle; s.time = this.r() * 3.5; s.timeScale = .8 + this.r() * .45; s.setEffectiveWeight(1); this.act.Cheer.time = this.r(); this.act.Cheer.timeScale = .9 + this.r() * .25; this.act.Idle.time = this.r();
    this.w = { Sit_Chair_Idle: 1, Sit_Chair_StandUp: 0, Idle: 0, Cheer: 0 }; this.pose = 'sit'; this.standT = 0;
    this.level = 0; this.lvl = 0; this.alive = true; this.shown = true; this.ghost = false; this.vamp = 0; this.vampOn = false; this.hi = 0; this.hiOn = 0; this.turn = 0; this.turnTo = 0;
    this.hR = { t: V().set(0, -.3, .3), w: 0, W: 0, p: V() }; this.hL = { t: V().set(0, -.3, .3), w: 0, W: 0, p: V() };
    this.gazeT = 0; this.gazeYaw = 0; this.gazePit = 0; this.gy = 0; this.gp = 0; this.emo = null; this.emoT = 0; this.point = null; this.warmT = 3 + this.r() * 14; this.warm = 0; this.lean = 0; this.scale = 0; this.lift = 0; this.sleep = 0; this.awayF = 1;
    this.setAvatar(p.avatar);
  }
  setAvatar(a) { a = clamp(Math.floor(+a || 0), 0, 7); if (a === this.avatar) return false; const had = this.avatar >= 0; this.avatar = a; if (this.mesh) this.root.remove(this.mesh);
    const m = this.mesh = new THREE.SkinnedMesh(this.F.rig.mesh[a], this.ghost ? this.gmat : this.mat); m.bind(this.skel, this.F.rig.bind); m.frustumCulled = false; m.castShadow = !this.ghost; m.receiveShadow = false; this.root.add(m); if (this.eyes) this.eyes.geometry = FANG[a] ? this.F.kit.eyes : this.F.kit.eyesPlain; return had; }
  setVampire(on) { if (on === this.vampOn) return; this.vampOn = on; if (on && !this.cape) { const k = this.F.kit; this.cape = new THREE.Mesh(k.cape, k.capeM); this.cape.position.set(0, .12, -.02); this.b.chest.add(this.cape); this.eyes = new THREE.Mesh(FANG[this.avatar] ? k.eyes : k.eyesPlain, k.eyesM); this.eyes.renderOrder = 4; this.b.head.add(this.eyes); } }
  emote(n) { if (!EMOTES[n]) return; this.emo = n; this.emoT = 0; }
  setPose(p) { if (p === this.pose) return; if (p !== 'sit' && this.pose === 'sit') { this.standT = .8; const a = this.act.Sit_Chair_StandUp; a.reset(); a.setEffectiveWeight(this.w.Sit_Chair_StandUp); a.play(); } this.pose = p; }
  setGhost(on) { if (this.ghost === on) return; this.ghost = on; this.mesh.material = on ? this.gmat : this.mat; this.mesh.castShadow = !on; this.mesh.renderOrder = on ? 4 : 0; }
  place(x, z, yaw, snap) { this.tx = x; this.tz = z; this.tyaw = yaw; if (snap || this.x === undefined) { this.x = x; this.z = z; this.yaw = yaw; } }
  headTop(out) { this.b.head.getWorldPosition(out); out.y += (TOP[this.avatar] + .1) * Math.max(.2, this.root.scale.x); return out; }

  // ctx: { gaze(char)->{yaw,pitch}|null, night }
  update(dt, t, ctx) {
    const b = this.b, T = t + this.off; this.x = damp(this.x, this.tx, 5, dt); this.z = damp(this.z, this.tz, 5, dt); let dy = (this.tyaw - this.yaw) % TAU; if (dy > Math.PI) dy -= TAU; if (dy < -Math.PI) dy += TAU; this.yaw += dy * (1 - Math.exp(-5 * dt));
    this.scale = damp(this.scale, this.shown ? 1 : 0, this.shown ? 9 : 14, dt); this.root.visible = this.scale > .02; if (!this.root.visible) return;
    this.lvl = damp(this.lvl, this.level, this.level > this.lvl ? 16 : 6, dt); const lv = this.lvl;
    // pose weights
    if (this.standT > 0) this.standT -= dt; const want = { Sit_Chair_Idle: 0, Sit_Chair_StandUp: 0, Idle: 0, Cheer: 0 };
    want[this.pose === 'sit' ? 'Sit_Chair_Idle' : this.standT > 0 ? 'Sit_Chair_StandUp' : this.pose === 'cheer' ? 'Cheer' : 'Idle'] = 1;
    let sum = 0; for (const k in want) { this.w[k] = damp(this.w[k], want[k], 12, dt); sum += this.w[k]; } for (const k in want) this.act[k].setEffectiveWeight(this.w[k] / sum);
    for (const k of this.fix) k.b.quaternion.copy(k.q); this.mixer.update(dt); for (const k of this.fix) k.q.copy(k.b.quaternion); // mixer skips unchanged tracks, so undo our edits first
    const sit = this.w.Sit_Chair_Idle / sum, cheer = this.w.Cheer / sum;
    // root
    this.turn = damp(this.turn, this.turnTo, 5, dt); let bob = lv * .035 * Math.abs(Math.sin(T * 9)), roll = 0, chestP = Math.sin(T * 1.6) * .018 + this.lean, headP = 0, headY = 0, headR = Math.sin(T * .7) * .03;
    this.warmT -= dt; if (this.warmT < 0) { this.warmTo = !this.warmTo && sit > .5 ? 1 : 0; this.warmT = this.warmTo ? 3 + this.r() * 4 : 8 + this.r() * 16; } this.warm = damp(this.warm, (this.warmTo || 0) * (lv > .08 || this.point ? 0 : 1), 3, dt);
    const R = this.hR, L = this.hL; R.W = L.W = 0; let rate = 9;
    if (this.warm > .01) { R.W = L.W = this.warm; R.t.set(-.17, -.12 + Math.sin(T * 5) * .012, .47); L.t.set(.17, -.1 + Math.cos(T * 4.6) * .012, .47); chestP += .12 * this.warm; }
    // talking: gestures scale with voice level
    if (lv > .03) { const k = smooth(.03, .35, lv), a = Math.sin(T * 5.1) * .5 + Math.sin(T * 8.3 + 1) * .5, c = Math.sin(T * 4.3 + 2) * .6 + Math.sin(T * 7.1) * .4, side = Math.sin(T * .55); R.W = Math.max(R.W, k * smooth(-.5, .2, side)); L.W = Math.max(L.W, k * smooth(-.5, .2, -side)); R.t.set(-.36 - .08 * c, -.06 + .16 * a, .36 + .06 * c); L.t.set(.36 + .08 * a, -.06 + .16 * c, .36 + .05 * a); headP += -.05 * k + Math.sin(T * 10.5) * .07 * lv; headR += Math.sin(T * 3.1) * .08 * k; chestP += .05 * k; roll += Math.sin(T * 2.7) * .025 * k; }
    // gaze
    const g = ctx.gaze(this); if (g) { this.gazeYaw = g.yaw - this.turn; this.gazePit = g.pitch; } this.gy = damp(this.gy, clamp(this.gazeYaw, -1.15, 1.15), 5, dt); this.gp = damp(this.gp, this.gazePit, 5, dt); headY += this.gy; headP += this.gp;
    this.sleep = damp(this.sleep, ctx.sleep(this) ? 1 : 0, 1.6, dt); if (this.sleep > .01) { headP += this.sleep * (.17 + .05 * Math.sin(T * 1.1)); headY *= 1 - this.sleep * .75; chestP += this.sleep * .06; headR += this.sleep * .07 * Math.sin(this.off); }
    // pointing at a vote target
    if (this.point && this.point !== 'skip') { v1.copy(this.point).sub(v2.set(this.x, 1.15, this.z)); const a = Math.atan2(v1.x, v1.z) - this.yaw - this.turn, d = Math.hypot(v1.x, v1.z), loc = v3.set(Math.sin(a), clamp((v1.y) / d, -.2, .3) + .1, Math.cos(a)).normalize(); const h = Math.sin(a) > 0 ? L : R, o = h === L ? R : L; h.W = 1; o.W = Math.min(o.W, .15); h.t.copy(loc).multiplyScalar(.62); h.t.x += h === L ? .2 : -.2; h.t.y += .02 + .02 * Math.sin(T * 6); rate = 7; }
    else if (this.point === 'skip') { headY += Math.sin(T * 4.2) * .2 * smooth(.2, 1, Math.sin(T * .8)); }
    // emotes
    if (this.emo) { this.emoT += dt; const D = EMOTES[this.emo], e = smooth(0, .22, this.emoT) * smooth(D, D - .3, this.emoT), s = this.emoT; rate = 14;
      const hands = (rx, ry, rz, lx, ly, lz, rw = e, lw = e) => { R.W = Math.max(R.W * (1 - rw), rw); L.W = Math.max(L.W * (1 - lw), lw); if (rw) R.t.set(rx, ry, rz); if (lw) L.t.set(lx, ly, lz); };
      if (this.emo === 'wave') { hands(-.56 + .13 * Math.sin(s * 13), .4, .12, 0, 0, 0, e, 0); headR += e * .12; bob += e * .05 * Math.abs(Math.sin(s * 6.5)); }
      else if (this.emo === 'laugh') { const h = Math.sin(s * 17); hands(-.13, -.3 + .03 * h, .34, .13, -.3 - .03 * h, .34); headP -= e * (.34 + .06 * h); chestP += e * (-.14 + .06 * h); bob += e * .09 * Math.abs(Math.sin(s * 8.5)); }
      else if (this.emo === 'point') { const a = this.gy * .8; hands(-.16 + Math.sin(a) * .5, .1, .3 + Math.cos(a) * .28 + .05 * Math.sin(s * 9), 0, 0, 0, e, 0); chestP += e * .1; }
      else if (this.emo === 'clap') { const c = Math.abs(Math.sin(s * 11)) * .2; hands(-.05 - c, .02, .44, .05 + c, .02, .44); bob += e * .05 * Math.abs(Math.sin(s * 5.5)); headP -= e * .06; }
      else if (this.emo === 'scared') { const j = Math.sin(s * 46) * .018; hands(-.3 + j, .17, .4, .3 + j, .17, .4); headP += e * .1; headR += e * j * 2; roll += e * j * 1.3; chestP -= e * .15; this.root.position.y -= .02; }
      else if (this.emo === 'facepalm') { hands(-.05, .24, .52, .1, -.3, .3, e, e * .5); headP += e * .36; headY = lerp(headY, Math.sin(s * 5) * .16, e); chestP += e * .12; }
      if (this.emoT >= D) this.emo = null; }
    if (cheer > .5) { R.W *= .0; L.W *= .0; }
    // apply to bones
    this.root.position.set(this.x, bob + this.lift, this.z); this.root.rotation.set(0, this.yaw + this.turn, roll); this.root.scale.setScalar(this.scale);
    b.chest.quaternion.premultiply(q1.setFromEuler(eu.set(chestP, 0, 0))); b.spine.quaternion.premultiply(q1.setFromEuler(eu.set(0, headY * .16, 0)));
    b.head.quaternion.premultiply(q1.setFromEuler(eu.set(clamp(headP, -.5, .55), headY * .84, headR, 'YXZ')));
    R.w = damp(R.w, R.W, rate, dt); L.w = damp(L.w, L.W, rate, dt); R.p.lerp(R.t, 1 - Math.exp(-22 * dt)); L.p.lerp(L.t, 1 - Math.exp(-22 * dt));
    if (R.w > .01 || L.w > .01) { this.root.updateMatrixWorld(true); q4.setFromRotationMatrix(v5m.extractRotation(this.root.matrixWorld)); if (R.w > .01) this.arm('r', R, -1); if (L.w > .01) this.arm('l', L, 1); }
    // looks
    this.hi = damp(this.hi, this.hiOn, 8, dt); this.u.uHi.value = this.hi * (.75 + .25 * Math.sin(t * 3.4)); this.vamp = damp(this.vamp, this.vampOn ? 1 : 0, 4, dt); this.u.uVamp.value = this.vamp;
    if (this.cape) { const vis = this.vamp > .03 && !this.ghost; this.cape.visible = this.eyes.visible = vis; this.cape.scale.setScalar(Math.max(.01, this.vamp)); this.eyes.scale.set(1, Math.max(.01, this.vamp), 1); this.eyes.position.z = 0; }
    this.mesh.visible = !this.ghost || this.op.value > .02;
  }
  // two-bone IK; target is relative to the point between the shoulders, in root space
  arm(s, h, sg) {
    const up = this.b['upperarm' + s], lo = this.b['lowerarm' + s], L1 = .242, L2 = .30, k = this.root.scale.x;
    up.getWorldPosition(v1); v2.set(h.p.x - sg * .212, h.p.y, h.p.z).applyQuaternion(q4); let d = v2.length(); const max = L1 + L2 - .012; if (d > max) { v2.multiplyScalar(max / d); d = max; } if (d < .1) { d = .1; } void k;
    v3.set(sg * .75, -.55, -.35).applyQuaternion(q4); const dir = v4.copy(v2).normalize(); v3.addScaledVector(dir, -v3.dot(dir)).normalize(); const ca = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1), sa = Math.sqrt(1 - ca * ca);
    vE.copy(dir).multiplyScalar(ca).addScaledVector(v3, sa); // upper arm direction
    const pw = up.parent.getWorldQuaternion(q1), uw = q2.copy(pw).multiply(up.quaternion); v3.copy(YAX).applyQuaternion(uw); q3.setFromUnitVectors(v3, vE).multiply(uw); const loOrig = lo.quaternion.clone(), upW = q3.clone(); up.quaternion.slerp(pw.invert().multiply(q3), h.w);
    const lw = q2.copy(upW).multiply(loOrig); v3.copy(YAX).applyQuaternion(lw); v2.addScaledVector(vE, -L1).normalize(); q3.setFromUnitVectors(v3, v2).multiply(lw); lo.quaternion.slerp(upW.invert().multiply(q3), h.w);
  }
  dispose() { this.mat.dispose(); this.gmat.dispose(); this.mixer.stopAllAction(); this.skel.dispose(); this.root.removeFromParent(); }
}
const v5m = new THREE.Matrix4();
