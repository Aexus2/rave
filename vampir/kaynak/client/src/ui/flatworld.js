// three.js açılamazsa (WebGL yok, dosya eksik) oyunu oynanır tutan düz sahne.
export async function createWorld(canvas) {
  const ctx = canvas.getContext('2d'); let ps = [], me = null, phase = 'lobby', targets = null, sel = null, votes = {}, lv = {}, em = {}, raf = 0, dead = false;
  const imgs = {}; import('./dom.js').then(({ face }) => { for (let i = 0; i < 8; i++) imgs[i] = face(i).firstChild; });
  const W = () => canvas.clientWidth || innerWidth, H = () => canvas.clientHeight || innerHeight;
  const pos = (id) => {
    const n = ps.length || 1, i = ps.findIndex((p) => p.id === id), m = Math.max(0, ps.findIndex((p) => p.id === me));
    const a = Math.PI / 2 + (i - m) / n * Math.PI * 2, k = 1 + Math.sin(a) * 0.22;
    return { x: W() / 2 + Math.cos(a) * Math.min(W() * 0.4, 380), y: H() * 0.44 + Math.sin(a) * H() * 0.14, k };
  };
  function draw(t) {
    if (dead) return; raf = requestAnimationFrame(draw);
    const r = Math.min(2, devicePixelRatio || 1), w = W(), hh = H();
    if (canvas.width !== Math.round(w * r)) canvas.width = w * r; if (canvas.height !== Math.round(hh * r)) canvas.height = hh * r;
    ctx.setTransform(r, 0, 0, r, 0, 0);
    const day = ['dawn', 'day', 'vote', 'verdict'].includes(phase), g = ctx.createLinearGradient(0, 0, 0, hh);
    (day ? ['#8fc3ea', '#e9d3a4', '#8a7440'] : ['#0b1736', '#1c3560', '#152444']).forEach((c, i) => g.addColorStop([0, 0.38, 1][i], c));
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, hh);
    const f = ctx.createRadialGradient(w / 2, hh * 0.44, 4, w / 2, hh * 0.44, 150 + Math.sin(t / 130) * 8);
    f.addColorStop(0, '#ffd27a'); f.addColorStop(0.15, '#ff9142aa'); f.addColorStop(1, '#ff914200'); ctx.fillStyle = f; ctx.fillRect(0, 0, w, hh);
    for (const p of [...ps].sort((a, b) => pos(a.id).y - pos(b.id).y)) {
      const q = pos(p.id), s = 27 * q.k; ctx.globalAlpha = p.alive ? 1 : 0.3;
      if (targets?.includes(p.id)) { ctx.strokeStyle = sel === p.id ? '#ff9142' : '#ffe2a8'; ctx.lineWidth = sel === p.id ? 5 : 2; ctx.beginPath(); ctx.ellipse(q.x, q.y + s, s, s * 0.35, 0, 0, 7); ctx.stroke(); }
      const im = imgs[p.avatar]; if (im?.complete && im.naturalWidth) ctx.drawImage(im, q.x - s * 1.4, q.y - s * 1.5 - (lv[p.id] || 0) * 6, s * 2.8, s * 2.8);
      if (em[p.id] > t) { ctx.fillStyle = '#ffd27a'; ctx.beginPath(); ctx.arc(q.x + s, q.y - s, 6, 0, 7); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
    ctx.lineWidth = 2; ctx.strokeStyle = '#e0405a99';
    for (const [a, b] of Object.entries(votes)) if (b !== 'skip' && ps.some((p) => p.id === b)) { const p = pos(a), q = pos(b); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.quadraticCurveTo(w / 2, hh * 0.4, q.x, q.y); ctx.stroke(); }
  }
  raf = requestAnimationFrame(draw);
  let down = null;
  const pd = (e) => { down = [e.clientX, e.clientY]; };
  const pu = (e) => { if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 8) return; const hit = (targets || []).map((id) => [id, Math.hypot(pos(id).x - e.clientX, pos(id).y - e.clientY)]).sort((a, b) => a[1] - b[1])[0]; if (hit && hit[1] < 44) world.onPick(hit[0]); };
  canvas.addEventListener('pointerdown', pd); canvas.addEventListener('pointerup', pu);
  const world = {
    flat: true, onPick() {}, setPlayers(p, id) { ps = [...p].sort((a, b) => a.seat - b.seat); me = id; }, setPhase(p) { phase = p; }, setSpeaking(id, v) { lv[id] = v; }, setTargets(t, s) { targets = t; sel = s; },
    setVotes(v) { votes = v || {}; }, setMyRole() {}, emote(id) { em[id] = performance.now() + 1500; }, project(id) { const q = pos(id); return { x: q.x, y: q.y - 38 * q.k, visible: ps.some((p) => p.id === id) }; },
    resize() {}, setQuality() {}, dispose() { dead = true; cancelAnimationFrame(raf); }, stats: () => ({ fps: 60, calls: 0, triangles: 0 }),
  };
  return world;
}
