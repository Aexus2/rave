// Bütün sesler WebAudio ile üretilir; dosya yok.
export function createSfx(getContext) {
  let ctx = null, master, duckG, fx, amb, verb, noise, volume = 0.6, scene = null, wantScene = null, nodes = [], timers = [], ducked = false;

  function init() {
    if (ctx) return true;
    ctx = getContext(); if (!ctx) return false;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 6;
    master = gain(volume * 0.5); duckG = gain(1); fx = gain(0.8); amb = gain(0.55);
    fx.connect(duckG); amb.connect(duckG); duckG.connect(master); master.connect(comp); comp.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const d = noise.getChannelData(0); let b = 0;
    for (let i = 0; i < d.length; i++) { b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); d[i] = b * 6; }
    const ir = ctx.createBuffer(2, ctx.sampleRate * 2.4, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const x = ir.getChannelData(c); for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / x.length) ** 3.2; }
    verb = ctx.createConvolver(); verb.buffer = ir; const wet = gain(0.35); verb.connect(wet); wet.connect(fx);
    return true;
  }
  const gain = (v) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const filt = (type, f, q = 1) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
  const chain = (...n) => { n.reduce((a, b) => (a.connect(b), b)); return n[0]; };
  const env = (g, t, a, peak, hold, rel) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.setValueAtTime(peak, t + a + hold); g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + rel); };
  function osc(type, f, t, a, peak, hold, rel, { wet = 0, lp = 0, glide = null, dest = fx, vib = 0 } = {}) {
    const o = ctx.createOscillator(), g = gain(0); o.type = type; o.frequency.setValueAtTime(f, t);
    if (glide) for (const [dt, v] of glide) o.frequency.linearRampToValueAtTime(v, t + dt);
    if (vib) { const l = ctx.createOscillator(), lg = gain(vib); l.frequency.value = 5.5; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + a + hold + rel); }
    env(g, t, a, peak, hold, rel);
    if (lp) chain(o, filt('lowpass', lp), g); else o.connect(g);
    g.connect(dest); if (wet) { const w = gain(wet); g.connect(w); w.connect(verb); }
    o.start(t); o.stop(t + a + hold + rel + 0.05);
  }
  function hit(t, f, q, peak, rel, dest = fx, type = 'bandpass') {
    const s = ctx.createBufferSource(), g = gain(0); s.buffer = noise; env(g, t, 0.003, peak, 0, rel);
    chain(s, filt(type, f, q), g, dest); s.start(t, Math.random() * 2); s.stop(t + rel + 0.05);
  }
  const bell = (t, f, v = 0.12, len = 2.6) => [[1, 1], [2.0, 0.55], [2.76, 0.4], [5.4, 0.18]].forEach(([m, a]) => osc('sine', f * m, t, 0.004, v * a, 0, len / Math.sqrt(m), { wet: 0.5 }));

  const S = {
    howl(t) {
      const g = [[0.5, 520], [1.1, 590], [2.2, 560], [3.1, 300]];
      osc('sawtooth', 290, t, 0.35, 0.085, 1.8, 1.1, { lp: 900, glide: g, wet: 1, vib: 7 });
      osc('sine', 290, t, 0.35, 0.1, 1.8, 1.1, { glide: g, wet: 1, vib: 7 });
      osc('sawtooth', 240, t + 1.7, 0.4, 0.03, 1.4, 1.2, { lp: 700, glide: [[0.6, 430], [1.8, 450], [3, 250]], wet: 1, vib: 6 });
    },
    dawn(t) { // horoz, ardından çan
      for (const [at, a, b, d] of [[0, 520, 700, 0.11], [0.17, 640, 860, 0.11], [0.34, 760, 1010, 0.22], [0.62, 1020, 560, 0.62]])
        osc('sawtooth', a, t + at, 0.02, 0.05, d * 0.6, d * 0.4 + 0.05, { lp: 2300, glide: [[d, b]], wet: 0.7, vib: 14 });
      bell(t + 1.7, 392); bell(t + 2.7, 392, 0.08);
    },
    tick(t) { hit(t, 2400, 6, 0.5, 0.04); osc('square', 1050, t, 0.001, 0.03, 0, 0.05, { lp: 3000 }); },
    vote(t) { osc('triangle', 220, t, 0.002, 0.22, 0, 0.12, { glide: [[0.1, 140]] }); hit(t, 900, 2, 0.35, 0.06); },
    voteStart(t) { for (const d of [0, 0.22, 0.44]) { osc('sine', 118, t + d, 0.003, 0.4, 0, 0.22, { glide: [[0.2, 60]] }); hit(t + d, 500, 1, 0.3, 0.09); } },
    reveal(t) { [146.8, 174.6, 220, 277.2].forEach((f, i) => osc('triangle', f, t + i * 0.12, 0.02, 0.1, 0.35, 1.2, { wet: 0.8 })); },
    death(t) { osc('sine', 98, t, 0.01, 0.4, 0.1, 1.6, { glide: [[1.4, 46]], wet: 0.4 }); [110, 116.5, 164.8].forEach((f) => osc('sawtooth', f, t, 0.04, 0.05, 0.3, 1.6, { lp: 650, wet: 0.8 })); },
    safe(t) { [293.7, 370, 440].forEach((f, i) => osc('triangle', f, t + i * 0.14, 0.01, 0.12, 0.05, 1.0, { wet: 0.6 })); },
    win(t) { [[0, 293.7], [0.16, 370], [0.32, 440], [0.52, 587.3], [0.9, 554.4], [1.06, 587.3]].forEach(([d, f]) => { osc('triangle', f, t + d, 0.01, 0.17, 0.1, 0.8, { wet: 0.6 }); osc('sawtooth', f / 2, t + d, 0.02, 0.03, 0.1, 0.5, { lp: 1200 }); }); },
    lose(t) { [[0, 220], [0.35, 207.7], [0.7, 174.6], [1.1, 146.8]].forEach(([d, f]) => osc('triangle', f, t + d, 0.03, 0.15, 0.2, 1.1, { wet: 0.8 })); },
    tap(t) { hit(t, 1500, 3, 0.18, 0.03); },
    chat(t) { osc('sine', 660, t, 0.004, 0.06, 0, 0.1); osc('sine', 880, t + 0.07, 0.004, 0.05, 0, 0.12); },
    join(t) { osc('triangle', 330, t, 0.005, 0.09, 0, 0.18, { wet: 0.3 }); osc('triangle', 440, t + 0.1, 0.005, 0.09, 0, 0.25, { wet: 0.3 }); },
    card(t) { hit(t, 3200, 0.7, 0.4, 0.13, fx, 'highpass'); osc('triangle', 196, t + 0.12, 0.01, 0.12, 0.05, 0.7, { wet: 0.6 }); },
  };

  function stopScene(fade = 1.2) {
    timers.forEach(clearTimeout); timers = [];
    for (const n of nodes) { n.g.gain.setTargetAtTime(0, ctx.currentTime, fade / 3); setTimeout(() => { n.s.stop(); n.g.disconnect(); }, fade * 1500); }
    nodes = [];
  }
  function every(min, max, f) {
    const go = () => { const id = setTimeout(() => { if (ctx.state === 'running' && !document.hidden) f(ctx.currentTime + 0.02); timers.splice(timers.indexOf(id), 1); go(); }, (min + Math.random() * (max - min)) * 1000); timers.push(id); };
    go();
  }
  function bed(filterNode, level) {
    const s = ctx.createBufferSource(), g = gain(0); s.buffer = noise; s.loop = true;
    chain(s, filterNode, g, amb); g.gain.setTargetAtTime(level, ctx.currentTime, 0.8); s.start(); nodes.push({ s, g });
  }
  function applyScene() {
    if (!ctx || scene === wantScene) return;
    stopScene(); scene = wantScene;
    if (!scene) return;
    // Ateş her sahnede yanar, gündüz daha kısık.
    bed(filt('lowpass', 420, 0.5), scene === 'day' ? 0.1 : 0.2);
    every(0.06, 0.5, (t) => hit(t, 1200 + Math.random() * 3200, 2, (scene === 'day' ? 0.12 : 0.26) * Math.random(), 0.02 + Math.random() * 0.05, amb));
    if (scene === 'night') {
      every(1.1, 2.2, (t) => { const f = 4100 + Math.random() * 400; for (let i = 0; i < 4; i++) osc('sine', f, t + i * 0.055, 0.01, 0.018, 0.012, 0.02, { dest: amb }); });
      every(9, 20, (t) => { osc('sine', 370, t, 0.06, 0.07, 0.12, 0.2, { glide: [[0.3, 340]], wet: 0.8, dest: amb }); osc('sine', 350, t + 0.55, 0.08, 0.08, 0.4, 0.35, { glide: [[0.8, 315]], wet: 0.8, dest: amb }); });
    } else if (scene === 'day') {
      bed(filt('bandpass', 700, 0.4), 0.05);
      every(2.5, 7, (t) => { const f = 2300 + Math.random() * 900; for (let i = 0; i < 2 + Math.random() * 3; i++) osc('sine', f, t + i * 0.13, 0.01, 0.02, 0.02, 0.05, { glide: [[0.07, f * 1.25]], dest: amb }); });
    }
  }
  return {
    unlock() { if (init()) applyScene(); },
    play(name, delay = 0) { if (volume > 0 && ctx?.state === 'running' && S[name] && !document.hidden) S[name](ctx.currentTime + 0.02 + delay); },
    scene(name) { wantScene = name; if (ctx) applyScene(); },
    setVolume(v) { volume = v; if (ctx) master.gain.setTargetAtTime(v * 0.5, ctx.currentTime, 0.05); },
    duck(on) { if (ctx && on !== ducked) { ducked = on; duckG.gain.setTargetAtTime(on ? 0.28 : 1, ctx.currentTime, on ? 0.08 : 0.6); } },
  };
}
