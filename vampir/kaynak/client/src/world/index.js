// 3D village for "Vampir Köylü". Public API: see SPEC.md (World module).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { TAU, clamp, damp, lerp, smooth, makeUniforms, presetFor, clonePreset, mixPreset, rng } from './common.js';
import { buildVillage, propLib, bake, MOON_DIR } from './village.js';
import { makeFire, makeGlows, makeMist, makeLeaves, makeBats, Particles, makeMarks, makeArcs, makeVignette } from './fx.js';
import { loadRig, CharFactory } from './characters.js';

const MODELS = (import.meta.env?.BASE_URL ?? './') + 'models/';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const MAXP = 12;
const ease = t => t * t * (3 - 2 * t), backOut = t => { t = clamp(t) - 1; return 1 + 2.4 * t * t * t + 1.4 * t * t; };

export async function createWorld(canvas, { quality = 'high', onProgress = () => {} } = {}) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); const prog = [0, 0], tell = () => { try { onProgress(Math.min(.95, (prog[0] + prog[1]) * .45)); } catch {} };
  const load = (f, i) => loader.loadAsync(new URL(MODELS + f, document.baseURI).href, e => { prog[i] = e.total ? e.loaded / e.total : .5; tell(); }).then(g => { prog[i] = 1; tell(); return g; });
  const [chGl, prGl] = await Promise.all([load('characters.glb', 0), load('props.glb', 1)]);
  const world = new World(canvas, quality, chGl, prGl);
  await world._warm(); onProgress(1); return world;
}

class World {
  constructor(canvas, quality, chGl, prGl) {
    this.canvas = canvas; this.quality = quality === 'low' ? 'low' : 'high'; const low = this.quality === 'low';
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false }); r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false;
    const U = this.U = makeUniforms(), sc = this.scene = new THREE.Scene(); sc.fog = new THREE.FogExp2(0x20305c, .017); this.cam = new THREE.PerspectiveCamera(45, 1, .3, 260);
    this.lib = propLib(prGl); this.vil = buildVillage(sc, this.lib, U, low); this.rig = loadRig(chGl); this.fac = new CharFactory(this.rig, U);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1); this.sun = new THREE.DirectionalLight(0xffffff, 1); this.fireL = new THREE.PointLight(0xff8a3c, 30, 40, 1.75); this.fireL.position.set(0, 1.55, 0);
    const s = this.sun; s.castShadow = true; const c = s.shadow.camera; c.left = c.bottom = -10.5; c.right = c.top = 10.5; c.near = 2; c.far = 46; s.shadow.bias = -.0006; s.shadow.normalBias = .035; s.shadow.radius = 2.2; s.shadow.intensity = .85;
    sc.add(this.hemi, s, s.target, this.fireL);
    this.fire = makeFire(U); this.glows = makeGlows(U, this.vil.lamps); this.mist = makeMist(low, U); this.leaves = makeLeaves(low, U); this.bats = makeBats(); this.parts = new Particles(); this.marks = makeMarks(U); this.arcs = makeArcs(U); this.vig = makeVignette();
    sc.add(this.fire.group, this.glows, this.mist, this.leaves, this.bats, this.parts.mesh, this.marks.shadow, this.marks.rings, this.arcs.mesh, this.vig);
    // instanced seats, gravestones and coffins
    const mk = (items) => { const m = new THREE.InstancedMesh(bake(this.lib, items), this.vil.mat, MAXP); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; sc.add(m); return m; };
    this.logs = new THREE.InstancedMesh(logGeometry(), this.vil.mat, MAXP); this.logs.castShadow = this.logs.receiveShadow = true; this.logs.frustumCulled = false; this.logs.count = 0; sc.add(this.logs);
    this.stones = mk([{ n: 'gravestone', x: 0, y: 0, z: 0, s: 1 }, { n: 'candle_triple', x: .72, y: 0, z: .42, s: .62, r: .4 }, { n: 'pumpkin_orange_small', x: -.72, y: 0, z: .36, s: .62, r: .5 }]);
    this.coffins = mk([{ n: 'coffin', x: 0, y: 0, z: 0, s: .62 }]);
    this.chars = new Map(); this.order = []; this.graves = new Map(); this.myId = null; this.myRole = null; this.R = 3; this.targets = null; this.sel = null; this.votes = {};
    this.phase = null; this.phaseKey = ''; this.winner = null; this.pre = clonePreset(presetFor('lobby')); this.goal = presetFor('lobby'); this.preRate = 1.2; this.time = 0; this.cine = null;
    this.o = { yaw: .3, pitch: .3, zoom: 1, tyaw: .3, tpitch: 0, tzoom: 1, mode: '', auto: 0 }; this.pose = { p: V(0, 5, 14), l: V(0, 1, 0), fov: 45 }; this.cpose = { p: V(), l: V() }; this.cw = 0; this.shake = 0;
    this.fps = 60; this.dprK = 1; this.slow = 0; this.frozen = false; this.dead = false; this.lost = false; this.onPick = null; this._speaker = null; this.show = [];
    this._input(); this._vis = () => { if (document.hidden) this._stop(); else this._start(); }; document.addEventListener('visibilitychange', this._vis);
    this._lost = e => { e.preventDefault(); this.lost = true; this._stop(); }; this._rest = () => { this.lost = false; this.sun.shadow.needsUpdate = true; this._post(); this.resize(); this._start(); }; canvas.addEventListener('webglcontextlost', this._lost); canvas.addEventListener('webglcontextrestored', this._rest);
    this.ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => this.resize()) : null; this.ro?.observe(canvas);
    this.setQuality(this.quality); this._mode(true); this._apply(); this.debug = { freeze: v => { this.frozen = v; if (v) this._stop(); else this._start(); }, step: (sec, dt = 1 / 30) => { for (let t = 0; t < sec - 1e-6; t += dt) this._update(dt); }, render: () => { this._render(); return this.stats(); }, world: this };
    this._start();
  }
  async _warm() { this._update(.016); try { await this.r.compileAsync(this.scene, this.cam); } catch {} }

  // ------------------------------------------------------------ public API
  setPlayers(list, myId) {
    list = [...(list || [])].sort((a, b) => a.seat - b.seat); const first = !this.chars.size; const mineChanged = myId !== this.myId; this.myId = myId ?? null; const ids = new Set(list.map(p => p.id));
    for (const [id, c] of this.chars) if (!ids.has(id)) { this.parts.puff(c.x, .4, c.z, 16); c.dispose(); this.chars.delete(id); this.graves.delete(id); }
    const n = list.length; this.R = clamp(n * 2.12 / TAU, 3.0, 4.3); const mi = Math.max(0, list.findIndex(p => p.id === myId)); this.order = [];
    list.forEach((p, i) => { let c = this.chars.get(p.id); const isNew = !c; if (isNew) { c = this.fac.make(p); this.chars.set(p.id, c); this.scene.add(c.root); } else if (c.setAvatar(p.avatar)) this.parts.puff(c.x, .5, c.z, 14, [.7, .62, .5]);
      c.name = p.name; c.role = p.role ?? null; c.conn = p.conn !== false; c.bot = !!p.bot; const span = Math.min(TAU / n, 1.15); const a = n < 5 ? this._few(i - mi, n) : (i - mi) * TAU / n; void span; c.ang = a; c.place(Math.sin(a) * this.R, Math.cos(a) * this.R, a + Math.PI, isNew || first || mineChanged); this.order.push(c);
      const al = p.alive !== false; if (c.alive && !al) { c.alive = false; c.dying = isNew || first ? 'now' : 'wait'; } else if (!c.alive && al) { c.alive = true; c.dying = null; c.setGhost(false); c.shown = true; c.lift = 0; c.scale = 0; this.graves.delete(p.id); } });
    this._mode(); this._looks(); this._marks();
  }
  _few(d, n) { return ((d % n) + n) % n * TAU / n; }
  setPhase(phase, info = {}) {
    const key = phase + ':' + (info.round ?? 0) + ':' + (info.winner ?? ''); if (key === this.phaseKey) { this.info = info; return; } const prev = this.phase; this.phaseKey = key; this.phase = phase; this.info = info; this.winner = phase === 'end' ? info.winner ?? null : null; this.winners = new Set(phase === 'end' ? info.winners || [] : []);
    this.goal = presetFor(phase, this.winner); this.preRate = phase === 'dawn' ? .75 : 1.25; this._endCine(true); for (const c of this.chars.values()) { c.point = null; c.pointAt = null; c.turnTo = 0; c.setPose('sit'); c.tyaw = c.ang + Math.PI; }
    this.votes = {}; this.show = []; if (phase === 'lobby') { this.graves.clear(); for (const c of this.chars.values()) if (c.alive) { c.setGhost(false); c.lift = 0; c.shown = true; } }
    if (prev === null) { this.pre = clonePreset(this.goal); if (phase === 'end') this._victory(); }
    else if (phase === 'night') this._nightfall(); else if (phase === 'dawn') this._dawn(info.last?.victim ?? null); else if (phase === 'verdict') this._verdict(info.last?.victim ?? null); else if (phase === 'end') this._victory();
    this._mode(prev === null); this._looks();
  }
  setSpeaking(id, level) { const c = this.chars.get(id); if (c) c.level = clamp(+level || 0); }
  setTargets(ids, selected = null) { this.targets = ids ? new Set(ids) : null; this.sel = selected; this._marks(); if (!this.targets) this.canvas.style.cursor = ''; }
  setVotes(v) { this.votes = v || {}; for (const [id, c] of this.chars) { const t = this.votes[id]; const tc = t && t !== 'skip' ? this.chars.get(t) : null; if (tc && c.alive && tc !== c) { c.point = tc.aim ||= V(); c.pointAt = tc; } else { c.point = t === 'skip' ? 'skip' : null; c.pointAt = null; } } }
  setMyRole(role) { this.myRole = role ?? null; this._looks(); }
  emote(id, name) { const c = this.chars.get(id); if (c && c.alive) c.emote(name); }
  project(id) { const c = this.chars.get(id); if (!c) return { x: 0, y: 0, visible: false }; const v = this._pv ||= V(); if (this.graves.has(id) && !c.ghostVis) v.set(c.x * 1.1, 1.95, c.z * 1.1); else c.headTop(v); v.project(this.cam); return { x: (v.x * .5 + .5) * this.W, y: (-v.y * .5 + .5) * this.H, visible: v.z < 1 && v.z > -1 && Math.abs(v.x) < 1.08 && Math.abs(v.y) < 1.08 }; }
  stats() { return { fps: Math.round(this.fps), calls: this._calls | 0, triangles: this._tris | 0 }; }
  resize() { const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight; if (!w || !h) return; const dpr = Math.min(devicePixelRatio || 1, this.quality === 'low' ? 1.5 : 2) * this.dprK; if (this.W === w && this.H === h && this._dpr === dpr) return; this.W = w; this.H = h; this._dpr = dpr; this.r.setPixelRatio(dpr); this.r.setSize(w, h, false); this.comp?.setPixelRatio(dpr); this.comp?.setSize(w, h); this.cam.aspect = w / h; if (this.frozen) this._apply(); }
  setQuality(q) { this.quality = q === 'low' ? 'low' : 'high'; const low = this.quality === 'low', s = this.sun.shadow; s.mapSize.setScalar(low ? 1024 : 2048); s.map?.dispose(); s.map = null; this.vig.visible = !low; this._post(); this._dpr = 0; this.resize(); }
  dispose() { this._stop(); this.gone = true; document.removeEventListener('visibilitychange', this._vis); this.canvas.removeEventListener('webglcontextlost', this._lost); this.canvas.removeEventListener('webglcontextrestored', this._rest); this.ro?.disconnect(); this._off?.(); for (const c of this.chars.values()) c.dispose(); this.chars.clear(); this.scene.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); o.userData.tex?.forEach(t => t.dispose()); }); this.comp?.dispose(); this.r.dispose(); }

  // ------------------------------------------------------------ internals
  _post() { this.comp?.dispose(); this.comp = null; if (this.quality === 'low') return; const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); this.comp = new EffectComposer(this.r, rt); this.comp.addPass(new RenderPass(this.scene, this.cam)); this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .3, .5, 1.0); this.comp.addPass(this.bloom); this.comp.addPass(new OutputPass()); this._dpr = 0; }
  _me() { return this.myId != null ? this.chars.get(this.myId) : null; }
  _mode(snap) {
    const me = this._me(), o = this.o; const m = this.phase === 'end' ? 'end' : me && !me.alive && !(me.dying) ? 'dead' : me ? (this.phase === 'lobby' || !this.phase ? 'lobby' : 'seat') : 'tour'; if (m === o.mode && !snap) { if (m === 'seat' && !o.touched) o.tyaw = this._seatYaw(); return; } o.mode = m; o.auto = 0; o.touched = false; o.tzoom = 1; o.tpitch = 0; const near = (a) => { while (a - o.yaw > Math.PI) a -= TAU; while (a - o.yaw < -Math.PI) a += TAU; return a; };
    if (m === 'seat') o.tyaw = near(this._seatYaw()); else if (m === 'lobby') o.tyaw = near(Math.PI - .55); else o.tyaw = o.yaw; if (snap) { o.yaw = o.tyaw; o.pitch = 0; o.zoom = 1; this._snap = true; }
  }
  // Over-the-shoulder angle with the least occlusion: tries a few yaws and scores how well every face clears the fire and nearer heads.
  _seatYaw() {
    const n = this.order.length; if (this._syN === n) return this._sy; this._syN = n; let best = 0, bs = -1e9; const R = this.R, D = (R + 6.3) * .957, H = 1.2 + (R + 6.3) * .286;
    for (let y = 0; y <= .62; y += .02) { const cx = Math.sin(y) * D, cz = Math.cos(y) * D; let sc = 0, worst = 9; const occ = [[0, 0, 1.75, .95]]; for (const c of this.order) occ.push([Math.sin(c.ang) * R, Math.cos(c.ang) * R, 2.3, 1.15]);
      for (const c of this.order) { if (Math.abs(c.ang) < .01) continue; const dx = Math.sin(c.ang) * R - cx, dz = Math.cos(c.ang) * R - cz, db = Math.hypot(dx, dz); for (const [ox, oz, top, need] of occ) { const da = ((ox - cx) * dx + (oz - cz) * dz) / db; if (da > db - .4) continue; const h = H - (H - top) * db / da; if (h < 1.25) continue; const lat = Math.abs((ox - cx) * dz - (oz - cz) * dx) / db * db / da; const m = Math.min(1, lat / need); sc -= (1 - m) * (1 - m); worst = Math.min(worst, m); } }
      for (const c of this.order) if (Math.cos(c.ang) > .3) sc -= Math.max(0, 1 - R * Math.abs(Math.sin(y - c.ang)) / .95) * 1.6; /* keep the fire in view */ sc += Math.min(1, worst) - y * .2; if (sc > bs) { bs = sc; best = y; } } return this._sy = best; }
  _looks() { const night = this.phase === 'night', me = this._me(); this.meDead = !!me && !me.alive; for (const c of this.chars.values()) { const mine = c.id === this.myId; const isV = (c.role ?? (mine ? this.myRole : null)) === 'vampir'; c.setVampire(isV && (this.phase === 'end' || (night && c.alive && this.myRole === 'vampir'))); } }
  _marks() { for (const c of this.chars.values()) { const t = !!this.targets?.has(c.id), s = this.sel === c.id && this.targets; c.hiOn = s ? 1 : t ? .5 : 0; c.u.uHiC.value.set(s ? 0xff2a18 : 0xffb040); } }

  // ---- cinematics: each has a pose(t) and timed events; any drag or a new phase ends it
  _play(dur, pose, events = [], o = {}) { this.cine = { t: 0, dur, pose, ev: events.map(([t, f]) => ({ t, f })), in: o.in ?? .9, out: o.out ?? 1.1, holds: o.holds }; }
  _endCine(now) { const c = this.cine; if (!c) return; for (const e of c.ev) if (!e.done) { e.done = true; e.f(); } if (now) this.cine = null; else c.t = Math.max(c.t, c.dur - .5), c.out = .5; }
  _seatPos(c, r = this.R) { return V(Math.sin(c.ang) * r, 0, Math.cos(c.ang) * r); }
  _nightfall() { const b = this.bats, t0 = { p: this.pose.p.clone() }; const M = MOON_DIR; const pos = V(1.4, 4.6, 9.4); b.userData.u.ax.value.set(1, .08, .1).normalize(); b.userData.u.o.value.copy(pos).addScaledVector(M, 30).add(V(0, -1.2, 0));
    this._play(4.3, (t, P) => { void t0; const k = ease(clamp(t / 3)); P.p.set(lerp(1.6, .6, k), lerp(4.2, 5.4, k), lerp(9.6, 8.6, k)); P.l.copy(P.p).addScaledVector(M, 20); P.l.y -= lerp(3.2, .4, k); }, [[.35, () => { b.visible = true; b.userData.u.t.value = 0; b.userData.dur = 3.4; }]], { in: 1.15, out: 1.35 }); }
  _closeup(c, t, P, k = 1) { const side = c.ang > 0 && c.ang < Math.PI ? 1 : -1, a = c.ang + side * lerp(1.02, .78, ease(clamp(t / 3.6))); const wide = this.W / this.H < .8 ? 1.0 : 0; P.p.set(Math.sin(a) * this.R * .62, 2.35 + wide * .3, Math.cos(a) * this.R * .62); const s = this._seatPos(c, this.R + .1); P.l.set(s.x, 1.25 * k, s.z); P.p.addScaledVector(V().subVectors(P.p, P.l).setY(0).normalize(), .55 + wide * .5); }
  _dawn(id) { const c = id != null && this.chars.get(id);
    if (c) { this._play(4.9, (t, P) => this._closeup(c, t, P), [[1.45, () => this._bury(c, true)], [2.3, () => { this.shake = .16; }], [2.7, () => { for (const x of this.chars.values()) if (x !== c && x.alive) x.emote(x.r() < .5 ? 'scared' : 'facepalm'); }]], { in: 1.0, out: 1.1 }); }
    else this._play(4.4, (t, P) => { const k = ease(clamp(t / 4)); P.p.set(lerp(-3.2, -1.2, k), lerp(4.6, 5.0, k), lerp(9.6, 10.4, k)); P.l.set(lerp(1.5, 3.2, k), lerp(2.0, 3.0, k), -8); }, [[1.2, () => { for (const x of this.chars.values()) if (x.alive) x.emote(['clap', 'wave', 'laugh'][Math.floor(x.r() * 3)]); }]], { in: 1.1, out: 1.2 }); }
  _verdict(id) { const c = id != null && this.chars.get(id);
    if (c) { c.setPose('stand'); this._play(4.9, (t, P) => this._closeup(c, t, P, 1.08), [[.5, () => c.emote('scared')], [2.15, () => this._bury(c, false)], [2.75, () => { this.shake = .12; }]], { in: .85, out: 1.1 }); }
    else this._play(3.8, (t, P) => { const a = this.o.yaw + .5 - t * .12; P.p.set(Math.sin(a) * 8.6, 5.6, Math.cos(a) * 8.6); P.l.set(0, 1, 0); }, [[.8, () => { for (const x of this.chars.values()) if (x.alive && x.r() < .6) x.emote(x.r() < .5 ? 'facepalm' : 'point'); }]], { in: 1, out: 1 }); }
  _victory() { const w = this.winner, P = this.parts, all = [...this.chars.values()]; for (const c of all) { if (c.dying) c.dying = 'now'; } const win = c => this.winners.has(c.id) || (!this.winners.size && w === 'vampir' && c.role === 'vampir');
    const col = { koy: [[1.3, .85, .2], [1.2, .4, .12], [.95, 1, .5], [1.2, 1.05, .8]], vampir: [[.9, .03, .05], [.35, .02, .08], [.12, .04, .1]], deli: [[1.3, .2, .8], [.2, 1, 1.2], [1.3, 1.1, .1], [.4, 1.2, .3], [.7, .3, 1.4]] }[w] || [[1, 1, 1]];
    const go = () => { for (const c of all) if (win(c)) c.setPose('cheer'); else if (c.alive) c.emote('facepalm'); }; const boom = () => { const a = Math.random() * TAU, r = 5 + Math.random() * 5; P.burst(Math.sin(a) * r, 6 + Math.random() * 3, Math.cos(a) * r - 5, col[Math.floor(Math.random() * col.length)].map(x => x * 1.8), 30, 5.5); };
    const bats = () => { const b = this.bats; b.visible = true; b.userData.u.o.value.set(0, 6.5, -7); b.userData.u.ax.value.set(1, 0, .15).normalize(); b.userData.u.t.value = 0; b.userData.dur = 4.6; };
    this.show = w === 'vampir' ? [[.8, bats], [6, bats]] : [[.9, () => P.confetti(110, col)], [1.3, boom], [1.9, boom], [2.6, boom], [3.4, boom], [4.4, boom], [5.6, () => P.confetti(80, col)], [6.2, boom], [7.4, boom]]; this.showT = 0;
    // group picture: the camera swings round to the church side and the winners turn to it
    const a0 = this._endYaw = .34, near = all.find(win); this._play(4.8, (t, Q) => { const k = ease(clamp(t / 4.6)), a = a0 + lerp(-.95, 0, k), d = lerp(this.R + 3.6, this.R + 5.4, k) * (this.W / this.H < .8 ? 1.4 : 1); Q.p.set(Math.sin(a) * d, lerp(2.3, 3.9, k), Math.cos(a) * d); const s = near ? this._seatPos(near, this.R * lerp(.6, .1, k)) : V(); Q.l.set(s.x, lerp(1.5, 2, k), s.z); }, [[.5, go]], { in: .9, out: 1.2 }); this.o.tyaw = this.o.yaw = a0; }
  _bury(c, coffin) { if (this.graves.has(c.id)) return; c.dying = null; c.alive = false; c.setGhost(true); c.op.value = 1; c.soulT = 0; c.point = null; c.pointAt = null; c.level = 0; this.parts.puff(c.x, .3, c.z, 30, [.42, .42, .55]); this.graves.set(c.id, { t: 0, coffin }); this._mode(); this._looks(); }

  _input() {
    const el = this.canvas, pts = new Map(); el.style.touchAction = 'none'; let moved = 0, pinch = 0, down = 0; const o = this.o;
    const pd = e => { if (e.pointerType === 'mouse' && e.button !== 0) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { el.setPointerCapture(e.pointerId); } catch {} if (pts.size === 1) { moved = 0; down = performance.now(); } else { moved = 99; const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); } };
    const pm = e => { const p = pts.get(e.pointerId); if (!p) { if (e.pointerType === 'mouse' && this.targets) el.style.cursor = this._pick(e.clientX, e.clientY) ? 'pointer' : ''; return; } const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) o.tzoom = clamp(o.tzoom * pinch / d, .5, 1.22); pinch = d; return; }
      moved += Math.abs(dx) + Math.abs(dy); if (moved < 9) return; if (this.cine) this._endCine(false); o.touched = true; const k = 2.6 / Math.max(420, Math.min(this.W, 900)); o.tyaw -= dx * k; o.tpitch += dy * k * .7; o.auto = -6; if (o.mode === 'seat') { const b = this._seatYaw(); o.tyaw = clamp(o.tyaw, b - 1.35, b + 1.35); } };
    const pu = e => { if (!pts.delete(e.pointerId)) return; if (e.type === 'pointerup' && moved < 9 && performance.now() - down < 700 && this.targets) { const id = this._pick(e.clientX, e.clientY); if (id) this.onPick?.(id); } if (pts.size < 2) pinch = 0; };
    const wh = e => { e.preventDefault(); o.tzoom = clamp(o.tzoom * Math.exp(e.deltaY * .0011), .5, 1.22); }; const on = [['pointerdown', pd], ['pointermove', pm], ['pointerup', pu], ['pointercancel', pu], ['wheel', wh]]; for (const [n, f] of on) el.addEventListener(n, f, { passive: false }); this._off = () => { for (const [n, f] of on) el.removeEventListener(n, f); };
  }
  _pick(cx, cy) { const b = this.canvas.getBoundingClientRect(), x = cx - b.left, y = cy - b.top, a = V(), h = V(); let best = null, bs = 1; for (const c of this.chars.values()) { if (!this.targets?.has(c.id)) continue; a.set(c.x * 1.05, .35, c.z * 1.05); const w = a.distanceTo(this.cam.position); a.project(this.cam); c.b.head.getWorldPosition(h); h.y += .55; h.project(this.cam); if (a.z > 1 || h.z > 1) continue; const ax = (a.x * .5 + .5) * this.W, ay = (-a.y * .5 + .5) * this.H, hx = (h.x * .5 + .5) * this.W, hy = (-h.y * .5 + .5) * this.H; const L2 = (hx - ax) ** 2 + (hy - ay) ** 2 || 1, t = clamp(((x - ax) * (hx - ax) + (y - ay) * (hy - ay)) / L2), d = Math.hypot(x - ax - t * (hx - ax), y - ay - t * (hy - ay)), rad = Math.max(24, Math.sqrt(L2) * .36); const s = d / rad + w * .004; if (s < bs) { bs = s; best = c.id; } } return best; }

  _start() { if (this.raf || this.gone || this.lost || this.frozen || document.hidden) return; this.last = performance.now(); const f = now => { this.raf = requestAnimationFrame(f); const ms = now - this.last; if (ms < 11) return; this.last = now; this.fps = lerp(this.fps, 1000 / ms, .06); this._adapt(ms); this._update(Math.min(ms / 1000, .1)); this._render(); }; this.raf = requestAnimationFrame(f); }
  _stop() { cancelAnimationFrame(this.raf); this.raf = 0; }
  _adapt(ms) { if (ms > 250) return; this.slow = clamp(this.slow + (ms > 36 ? 1 : -1), 0, 200); if (this.slow > 90) { this.slow = 0; if (this.dprK > .62) { this.dprK *= .84; this._dpr = 0; this.resize(); } else if (this.comp) { this.comp.dispose(); this.comp = null; this.vig.visible = false; } } }
  _render() { const i = this.r.info; i.reset(); if (this.comp) this.comp.render(); else this.r.render(this.scene, this.cam); this._calls = i.render.calls; this._tris = i.render.triangles; }

  _update(dt) {
    this.time += dt; const t = this.time, U = this.U; U.uTime.value = t; mixPreset(this.pre, this.goal, 1 - Math.exp(-this.preRate * dt)); this._apply();
    // cinematic events first so deaths line up with the camera
    const C = this.cine; if (C) { C.t += dt; for (const e of C.ev) if (!e.done && C.t >= e.t) { e.done = true; e.f(); } if (C.t >= C.dur) this.cine = null; }
    if (this.show.length) { this.showT += dt; while (this.show.length && this.showT >= this.show[0][0]) this.show.shift()[1](); }
    for (const c of this.chars.values()) { if (c.dying === 'wait' && !(this.cine && this.info?.last?.victim === c.id)) { c.dyT = (c.dyT || 0) + dt; if (c.dyT > .25) { c.dyT = 0; this._bury(c, false); } } else if (c.dying === 'now') { c.dying = null; c.setGhost(true); c.soulT = 99; this.graves.set(c.id, { t: 9, coffin: false }); this._mode(); } }
    this._chars(dt, t); this._seats(dt); this.parts.update(dt);
    const B = this.bats; if (B.visible) { B.userData.u.uTime.value = t; B.userData.u.t.value += dt / (B.userData.dur || 3.4); if (B.userData.u.t.value > 1.05) B.visible = false; }
    this._camera(dt);
  }
  _chars(dt, t) {
    let sp = null, sl = .12; for (const c of this.chars.values()) if (c.level > sl && c.alive) { sl = c.level; sp = c; } this._speaker = sp; const night = this.phase === 'night';
    const ctx = { sleep: c => night && !c.vampOn && c.alive && !this.cine,
      gaze: c => { const tgt = c.pointAt || (sp && sp !== c ? sp : null); if (tgt) return look(c, tgt.x, 1.55, tgt.z); c.gazeT -= dt; if (c.gazeT > 0) return null; c.gazeT = 1.8 + c.r() * 4.5; const q = c.r(); if (q < .3 || this.order.length < 2) return { yaw: (c.r() - .5) * .5, pitch: .1 }; const o = this.order[Math.floor(c.r() * this.order.length)]; return o === c || !o.alive ? { yaw: (c.r() - .5) * .9, pitch: -.05 } : look(c, o.x, 1.55, o.z); } };
    const look = (c, x, y, z) => { let a = Math.atan2(x - c.x, z - c.z) - c.yaw; while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return { yaw: a, pitch: clamp((1.6 - y) * .2, -.2, .2) - .02 }; };
    const ghosts = this.meDead || this.phase === 'end';
    for (const c of this.chars.values()) { (c.aim ||= V()).set(c.x, 1.35, c.z); if (c.pointAt) { let a = Math.atan2(c.pointAt.x - c.x, c.pointAt.z - c.z) - c.yaw; while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; c.turnTo = clamp(a * .45, -.6, .6); } else c.turnTo = 0;
      if (c.pose === 'cheer') c.tyaw = Math.atan2(this.cam.position.x - c.x, this.cam.position.z - c.z);
      if (c.ghost) { c.soulT += dt; const s = c.soulT, rise = smooth(0, 2.6, s); if (s < 2.6) { c.lift = rise * 2.6; c.op.value = 1 - smooth(1.2, 2.6, s); } else { const g = ghosts ? .85 : 0; c.lift = .38 + Math.sin(t * 1.3 + c.off) * .1; c.op.value = damp(c.op.value, g, 2.5, dt); } c.ghostVis = c.op.value > .2; }
      c.update(dt, t, ctx); }
  }
  _seats(dt) {
    const m = this._m ||= new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = V(), s = V(); let nl = 0, ng = 0, nc = 0, ns = 0, nr = 0; const K = this.marks;
    for (const c of this.order) { const a = Math.atan2(c.x, c.z), g = this.graves.get(c.id), dx = Math.sin(a), dz = Math.cos(a), r = Math.hypot(c.x, c.z), k = clamp(c.scale || 1); let logS = k;
      if (g) { g.t += dt; const rise = backOut(g.t / .9), off = g.coffin ? 1.45 : .42; logS = 1 - smooth(0, .3, g.t); e.set(0, a + Math.PI + Math.sin(c.off) * .12, Math.sin(c.off * 3) * .05); q.setFromEuler(e); m.compose(p.set(dx * (r + off), lerp(-1.7, 0, rise), dz * (r + off)), q, s.setScalar(.92)); this.stones.setMatrixAt(ng++, m); if (g.coffin) { const f = clamp(g.t / .55), y = 3.2 * (1 - f * f) + (f >= 1 ? Math.abs(Math.sin((g.t - .55) * 13)) * .22 * Math.exp(-(g.t - .55) * 7) : 0); q.setFromEuler(e.set(0, a + .05, 0)); m.compose(p.set(dx * (r + .1), y, dz * (r + .1)), q, s.setScalar(smooth(0, .2, g.t) || .001)); this.coffins.setMatrixAt(nc++, m); } }
      if (logS > .02) { q.setFromEuler(e.set(0, a + Math.sin(c.off) * .07, 0)); m.compose(p.set(dx * (r + .42), 0, dz * (r + .42)), q, s.set(.94 + .06 * Math.sin(c.off * 5), logS, logS)); this.logs.setMatrixAt(nl++, m); }
      K.sA.setXYZW(ns++, dx * (r + .3), dz * (r + .3), 0, g ? .5 : k); const tg = this.targets?.has(c.id), sel = tg && this.sel === c.id; c.ringA = damp(c.ringA || 0, tg ? 1 : 0, 8, dt); c.ringS = damp(c.ringS || 0, sel ? 1 : 0, 10, dt); if (c.ringA > .02 || c.lvl > .05) { K.rA.setXYZW(nr, dx * (r + .12), dz * (r + .12), c.ringA, c.ringS); K.rB.setX(nr++, clamp(c.lvl * 1.6)); } }
    const A = this.arcs; let na = 0; for (const c of this.order) { const T = c.pointAt; if (T) { if (c.arcT !== T.id) { c.arcT = T.id; c.arcK = 0; } c.arcTo = T; } else c.arcT = null; c.arcK = damp(c.arcK || 0, T ? 1 : 0, T ? 6 : 14, dt); const o = c.arcTo; if (!o || c.arcK < .02 || c.ghost || this.cine || this.phase === 'verdict') continue; const l = Math.hypot(o.x - c.x, o.z - c.z) || 1, ux = (o.x - c.x) / l, uz = (o.z - c.z) / l; A.a.setXYZW(na, c.x + ux * .5, 1.5, c.z + uz * .5, Math.min(1, c.arcK * 1.03)); A.b.setXYZW(na++, o.x - ux * .15, 2.55, o.z - uz * .15, T ? 1 : c.arcK); } A.g.instanceCount = na; A.mesh.visible = na > 0; A.a.needsUpdate = A.b.needsUpdate = na > 0;
    const up = (o, n) => { o.count = n; o.visible = n > 0; o.instanceMatrix.needsUpdate = true; }; up(this.logs, nl); up(this.stones, ng); up(this.coffins, nc); K.gs.instanceCount = ns; K.gr.instanceCount = nr; K.shadow.visible = ns > 0; K.rings.visible = nr > 0; K.sA.needsUpdate = K.rA.needsUpdate = K.rB.needsUpdate = true;
  }
  _camera(dt) {
    const o = this.o, P = this.pose, asp = this.cam.aspect || 1, R = this.R, port = clamp((1.15 - asp) / .65); // 0 landscape .. 1 phone portrait
    const free = o.mode === 'dead' || o.mode === 'end' || o.mode === 'tour'; if (free) { o.auto += dt; if (o.auto > 0) { if (o.mode === 'end') o.tyaw = lerp(o.tyaw, (this._endYaw || 0) + Math.sin(o.auto * .16) * .32, 1 - Math.exp(-.8 * dt)); else o.tyaw += dt * (o.mode === 'tour' ? .07 : .05) * smooth(0, 2, o.auto); } }
    o.tpitch = clamp(o.tpitch, -.17, free ? .55 : .42); const l = 1 - Math.exp(-(o.touched ? 9 : 2.4) * dt); o.yaw = lerp(o.yaw, o.tyaw, this._snap ? 1 : l); o.pitch = lerp(o.pitch, o.tpitch, this._snap ? 1 : l); o.zoom = lerp(o.zoom, o.tzoom, this._snap ? 1 : l);
    // [pitch, pitch portrait, distance, distance portrait, orbit height, look height, look height portrait]
    const base = { seat: [.29, .35, R + 6.3, R * 1.8 + 7.2, 1.2, 2.25, 1.55], lobby: [.25, .32, R + 6, R * 1.8 + 7.2, 1.2, 2.0, 1.7], dead: [.5, .54, R + 8, R + 9.8, 1, 1.4, 1.2], end: [.27, .34, R + 6.6, R * 1.8 + 7.2, 1.2, 2.5, 1.9], tour: [.27, .34, R + 8, R + 9.4, 1.6, 2.6, 2.2] }[o.mode];
    const k = this._snap ? 1 : 1 - Math.exp(-2.4 * dt); const B = this._b ||= base.slice(); for (let i = 0; i < 7; i++) B[i] = lerp(B[i], base[i], k); this._snap = false;
    const pitch = clamp(lerp(B[0], B[1], port) + o.pitch, .1, 1.25), dist = lerp(B[2], B[3], port) * o.zoom, fov = lerp(48, 67, port), ch = Math.cos(pitch) * dist; P.l.set(0, B[4] + port * .15, 0); P.l.z = o.mode === 'seat' ? -.5 * Math.cos(o.yaw) : 0; P.l.x = o.mode === 'seat' ? -.5 * Math.sin(o.yaw) : 0; P.p.set(Math.sin(o.yaw) * ch, P.l.y + Math.sin(pitch) * dist, Math.cos(o.yaw) * ch); P.l.y = lerp(B[5], B[6], port) - Math.max(0, o.pitch) * 1.6; P.p.x += Math.sin(this.time * .31) * .06; P.p.y += Math.sin(this.time * .43) * .04;
    const c = this.cine; let w = 0; if (c) { w = Math.min(ease(clamp(c.t / c.in)), ease(clamp((c.dur - c.t) / c.out))); c.pose(c.t, this.cpose); } const pos = this.cam.position, lk = this._l ||= V(); pos.copy(P.p); lk.copy(P.l); if (w > 0) { pos.lerp(this.cpose.p, w); lk.lerp(this.cpose.l, w); }
    this.shake = Math.max(0, this.shake - dt * .35); if (this.shake > 0) { pos.x += Math.sin(this.time * 61) * this.shake * .3; pos.y += Math.sin(this.time * 77) * this.shake * .3; } pos.y = Math.max(pos.y, .8); this.cam.fov = fov; this.cam.updateProjectionMatrix(); this.cam.lookAt(lk); this.cam.updateMatrixWorld();
  }
  _apply() {
    const p = this.pre, U = this.U, t = this.time; this.r.toneMappingExposure = p.exp; const fl = 1 + .10 * Math.sin(t * 11.3) * Math.sin(t * 7.1) + .07 * Math.sin(t * 23.7) + .05 * Math.sin(t * 3.1); U.uFire.value = p.fire; U.uLamp.value = p.lamp; U.uRim.value.copy(p.rim); U.uRimK.value = p.rimK; U.uFogAmt.value = p.mist; U.uFogTint.value.copy(p.fog).lerp(p.hor, .35);
    this.scene.fog.color.copy(p.fog); this.scene.fog.density = p.fogD; this.hemi.color.copy(p.hemiS); this.hemi.groundColor.copy(p.hemiG); this.hemi.intensity = p.hemiI; this.sun.color.copy(p.dir); this.sun.intensity = p.dirI; this.sun.position.copy(p.dirPos).multiplyScalar(1.15); this.fireL.intensity = 43 * p.fire * fl; this.fireL.position.set(Math.sin(t * 9) * .06, 1.5 + Math.sin(t * 13) * .05, Math.cos(t * 7) * .06);
    this.fire.smokeC.value.copy(p.hor).multiplyScalar(.35).addScalar(.03); this.leaves.material.uniforms.tint.value.copy(p.hemiS).multiplyScalar(.5 * p.hemiI).addScalar(.25);
    const s = this.vil.sky, g = this.vil.ridge; for (const k of ['top', 'mid', 'hor', 'cloud', 'glow', 'moonC']) s[k].value.copy(p[k]); s.glowDir.value.copy(p.glowDir).normalize(); s.k.value.set(p.stars, p.moon, p.sun, p.glowK); g.ridge.value.copy(p.ridge); g.hor.value.copy(p.hor); g.fogc.value.copy(p.fog);
  }
}

function logGeometry() {
  // short log with lighter cut ends; same attributes as the baked props
  const g = new THREE.CylinderGeometry(.27, .29, 1.5, 10, 1).toNonIndexed(); g.rotateZ(Math.PI / 2); g.translate(0, .24, 0); const n = g.attributes.position.count, c = new Uint16Array(n * 4), l = new Uint8Array(n * 4), idx = [], R = rng(9), N = g.attributes.normal, P = g.attributes.position;
  for (let i = 0; i < n; i += 3) { const end = Math.abs(N.getX(i)) > .8, f = .85 + R() * .3; for (let k = 0; k < 3; k++) { const j = i + k, rad = Math.hypot(P.getY(j) - .24, P.getZ(j)); const a = end ? (rad < .05 ? [.52, .33, .17] : [.36, .21, .1]) : [.155 * f, .085 * f, .045 * f]; const ao = .55 + .45 * smooth(0, .3, P.getY(j)); c.set([a[0] * ao * 65535, a[1] * ao * 65535, a[2] * ao * 65535, 65535], j * 4); idx.push(j); } }
  g.setAttribute('color', new THREE.BufferAttribute(c, 4, true)); g.setAttribute('aLamp', new THREE.BufferAttribute(l, 4, true)); g.deleteAttribute('uv'); g.setIndex(idx); return g;
}
