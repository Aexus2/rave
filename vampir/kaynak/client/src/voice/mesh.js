// Ses ağı: her insan oyuncuya bir RTCPeerConnection, yalnız ses.
// İzin kuralı tektir: s.voice.speakTo. İzinli değilsek o kişiye giden hatta
// replaceTrack(null) uygulanır; karşı taraf hiçbir ses paketi almaz.
//
// Teklifi yalnız küçük kimlikli taraf üretir, bu yüzden teklif çakışması olmaz.
// Diğer taraf yeniden kurulum gerekirse {hello} ya da {restart} gönderir.
// Her bağlantının bir sid'i vardır; karşı tarafın sid'i değişirse (sayfa
// yenilenmiş demektir) bizim bağlantımız da sıfırdan kurulur.

const BITRATE = 32000;
const CONNECT_MS = 14000;
const rid = () => Array.from(crypto.getRandomValues(new Uint32Array(2)), (n) => n.toString(36)).join('');
export const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function tuneOpus(sdp) {
  const pt = /a=rtpmap:(\d+) opus\/48000/i.exec(sdp)?.[1];
  if (!pt) return sdp;
  const want = { maxaveragebitrate: BITRATE, stereo: 0, 'sprop-stereo': 0, useinbandfec: 1, usedtx: 1 };
  const re = new RegExp(`a=fmtp:${pt} ([^\\r\\n]*)`);
  const cur = Object.fromEntries((re.exec(sdp)?.[1] || '').split(';').filter(Boolean).map((p) => p.trim().split('=')));
  const line = `a=fmtp:${pt} ` + Object.entries({ ...cur, ...want }).map(([k, v]) => `${k}=${v}`).join(';');
  return re.test(sdp) ? sdp.replace(re, line) : sdp.replace(new RegExp(`(a=rtpmap:${pt} [^\\r\\n]*)`), `$1\r\n${line}`);
}

export function createVoice({ send, getContext, onChange = () => {} }) {
  const peers = new Map();
  const prefs = new Map();         // id → {volume, muted}
  const deadSids = new Set();
  let myId = null, iceServers = [{ urls: 'stun:stun.cloudflare.com:3478' }];
  let allowed = new Set();
  let stream = null, track = null, micState = 'off'; // off | asking | on | denied | missing | busy
  let muted = false, ptt = false, pttHeld = false, blocked = false, closed = false, wantMic = false, deviceId = '';
  let selfMeter = null, raf = 0, changeQueued = false;

  const change = () => {
    if (changeQueued) return; changeQueued = true;
    queueMicrotask(() => { changeQueued = false; onChange(); });
  };
  const live = () => !!track && track.readyState === 'live' && !muted && (!ptt || pttHeld);

  /* ---------- izin ---------- */
  function applyTo(p) {
    if (!p.tx) return;
    const want = live() && allowed.has(p.id) ? track : null;
    if (p.wanted === want) return;
    p.wanted = want;
    p.tx.sender.replaceTrack(want).catch(() => { p.wanted = undefined; });
  }
  function applyAll() {
    if (track) track.enabled = live();
    peers.forEach(applyTo);
    change();
  }

  /* ---------- bağlantı ---------- */
  function makePeer(id) {
    const p = {
      id, sid: rid(), remote: null, offerer: myId < id, pc: null, tx: null, wanted: undefined,
      early: [], out: [], outTimer: 0, watch: 0, fails: 0, state: 'connecting', el: null, meter: null, level: 0, chain: Promise.resolve(), makingOffer: false,
    };
    peers.set(id, p);
    build(p);
    return p;
  }
  function build(p) {
    const pc = p.pc = new RTCPeerConnection({ iceServers, bundlePolicy: 'max-bundle' });
    p.state = 'connecting'; p.tx = null; p.wanted = undefined; p.early = []; p.out = []; p.turn = 0; p.makingOffer = false;
    pc.onicecandidate = ({ candidate }) => {
      if (p.pc !== pc || !candidate) return;
      p.out.push(candidate.toJSON());
      if (!p.outTimer) p.outTimer = setTimeout(() => flush(p), 60);
    };
    pc.ontrack = ({ track: t, streams }) => { if (p.pc === pc) attach(p, streams[0] || new MediaStream([t]), t); };
    pc.onconnectionstatechange = () => {
      if (p.pc !== pc) return;
      const st = pc.connectionState;
      if (st === 'connected') { p.state = 'connected'; p.fails = 0; clearTimeout(p.watch); p.watch = 0; tuneSender(p); }
      else if (st === 'disconnected') { p.state = 'connecting'; arm(p, 4000); }
      else if (st === 'failed') { p.state = 'connecting'; recover(p); }
      change();
    };
    pc.oniceconnectionstatechange = () => { if (p.pc === pc && pc.iceConnectionState === 'failed') recover(p); };
    arm(p, CONNECT_MS);
    if (p.offerer) {
      p.tx = pc.addTransceiver('audio', { direction: 'sendrecv' });
      applyTo(p);
      offer(p, false);
    } else sig(p, { hello: 1 });
    change();
  }
  function arm(p, ms) { clearTimeout(p.watch); p.watch = setTimeout(() => { p.watch = 0; if (p.pc?.connectionState !== 'connected') recover(p); }, ms); }

  // Önce ICE yenile, iki kez olmazsa bağlantıyı baştan kur.
  function recover(p) {
    if (closed || peers.get(p.id) !== p) return;
    if (p.goneAt) { if (Date.now() - p.goneAt > 20000) removePeer(p); else arm(p, 5000); return; } // yokken sinyal yollama
    const t = Date.now();
    if (t - (p.lastRecover || 0) < 2500) { if (!p.watch) arm(p, 3000); return; }
    p.lastRecover = t; p.fails++;
    if (p.fails >= 2) p.state = 'failed';
    if (p.fails % 3 === 0) { rebuild(p); return; }
    arm(p, Math.min(30000, 7000 + p.fails * 2500));
    if (p.offerer) offer(p, true); else sig(p, { restart: 1 });
    change();
  }
  function teardown(p) {
    clearTimeout(p.watch); p.watch = 0; clearTimeout(p.outTimer); p.outTimer = 0;
    const pc = p.pc; p.pc = null; p.tx = null;
    if (pc) { pc.onicecandidate = pc.ontrack = pc.onconnectionstatechange = pc.oniceconnectionstatechange = null; pc.close(); }
    p.meter?.close(); p.meter = null; p.level = 0;
    if (p.el) p.el.srcObject = null;
  }
  function rebuild(p) {
    const keep = p.state;
    teardown(p);
    if (p.remote) deadSids.add(p.remote);
    p.sid = rid(); p.remote = null; p.chain = Promise.resolve();
    build(p);
    if (keep === 'failed') p.state = 'failed';
  }
  function removePeer(p) { teardown(p); if (p.remote) deadSids.add(p.remote); p.el?.remove(); peers.delete(p.id); change(); }

  /* ---------- sinyal ---------- */
  function sig(p, data) { return send({ t: 'rtc', to: p.id, data: { sid: p.sid, to: p.remote, ...data } }); }
  function flush(p) { p.outTimer = 0; if (p.out.length && p.pc) sig(p, { ice: p.out.splice(0) }); }
  function desc(p) {
    const d = p.pc.localDescription;
    p.out = []; // açıklama, toplanan adayları zaten taşır
    return { type: d.type, sdp: tuneOpus(d.sdp) };
  }
  async function offer(p, restart) {
    const pc = p.pc;
    if (!pc || p.makingOffer) return;
    p.makingOffer = true;
    try {
      // Yanıtsız teklif varsa aynısını yeniden yolla. Geri alma (rollback) m-line
      // sırasını değiştirir ve karşı tarafın yanıtını geçersiz kılar.
      if (pc.signalingState !== 'have-local-offer') {
        await pc.setLocalDescription(await pc.createOffer({ iceRestart: !!restart }));
        p.turn++;
      }
      if (p.pc === pc) sig(p, { desc: desc(p), turn: p.turn });
    } catch (e) { console.warn('[ses] teklif', e?.name); } finally { if (p.pc === pc) p.makingOffer = false; }
  }
  function onSignal(from, d) {
    if (closed || !d || typeof d !== 'object' || typeof d.sid !== 'string' || !myId || from === myId) return;
    if (deadSids.has(d.sid)) return;
    let p = peers.get(from);
    if (!p) { if (!known.has(from)) return; p = makePeer(from); }
    if (p.remote && d.sid !== p.remote) rebuild(p);          // karşı taraf yenilenmiş
    else if (d.to && d.to !== p.sid) return;                  // eski bağlantımıza yazılmış
    p.remote = d.sid;
    p.chain = p.chain.then(() => handle(p, p.pc, d)).catch((e) => console.warn('[ses] sinyal', e?.name, e?.message));
  }
  async function handle(p, pc, d) {
    if (!pc || p.pc !== pc) return;
    if (d.hello) { if (p.offerer) { if (pc.remoteDescription) await offer(p, true); else await offer(p, false); } return; }
    if (d.restart) { if (p.offerer) await offer(p, true); return; }
    if (d.desc?.type === 'offer') {
      if (p.offerer) return;
      await pc.setRemoteDescription(d.desc);
      if (p.pc !== pc) return;
      const tx = pc.getTransceivers()[0];
      tx.direction = 'sendrecv';
      p.tx = tx; applyTo(p);
      await drainEarly(p, pc);
      await pc.setLocalDescription(await pc.createAnswer());
      if (p.pc === pc) { sig(p, { desc: desc(p), turn: d.turn }); tuneSender(p); }
    } else if (d.desc?.type === 'answer') {
      if (pc.signalingState !== 'have-local-offer' || d.turn !== p.turn) return; // geç kalmış yanıt
      await pc.setRemoteDescription(d.desc);
      await drainEarly(p, pc);
    } else if (Array.isArray(d.ice)) {
      for (const c of d.ice.slice(0, 40)) {
        if (!pc.remoteDescription) p.early.push(c);
        else await pc.addIceCandidate(c).catch(() => {});
      }
    }
  }
  async function drainEarly(p, pc) { for (const c of p.early.splice(0)) await pc.addIceCandidate(c).catch(() => {}); }
  function tuneSender(p) {
    const s = p.tx?.sender; if (!s) return;
    try {
      const q = s.getParameters();
      if (!q.encodings?.length) return;
      q.encodings[0].maxBitrate = BITRATE; q.encodings[0].networkPriority = 'high'; q.encodings[0].priority = 'high';
      s.setParameters(q).catch(() => {});
    } catch { /* desteklenmiyor */ }
  }

  /* ---------- çalma ve seviye ---------- */
  function attach(p, ms, t) {
    if (!p.el) {
      p.el = document.createElement('audio');
      p.el.autoplay = true; p.el.setAttribute('playsinline', ''); p.el.dataset.peer = p.id;
      p.el.style.display = 'none'; document.body.append(p.el);
    }
    p.el.srcObject = ms;
    p.meter?.close(); p.meter = meter(ms);
    applyPrefs(p); play(p);
    t.onunmute = () => play(p);
  }
  async function play(p) {
    if (!p.el?.srcObject) return;
    try { await p.el.play(); if (blocked) { blocked = false; change(); } }
    catch (e) { if (e?.name === 'NotAllowedError' && !blocked) { blocked = true; change(); } }
  }
  function applyPrefs(p) {
    if (!p.el) return;
    const q = prefs.get(p.id) || { volume: 1, muted: false };
    p.el.volume = q.volume; p.el.muted = q.muted || q.volume === 0;
  }
  function meter(ms) {
    const ctx = getContext?.();
    if (!ctx) return null;
    try {
      const src = ctx.createMediaStreamSource(ms), an = ctx.createAnalyser();
      an.fftSize = 512; an.smoothingTimeConstant = 0.3; src.connect(an);
      const buf = new Uint8Array(an.fftSize);
      return {
        read() {
          if (ctx.state !== 'running') return -1;
          an.getByteTimeDomainData(buf);
          let s = 0; for (const v of buf) { const x = (v - 128) / 128; s += x * x; }
          return Math.sqrt(s / buf.length);
        },
        close() { try { src.disconnect(); an.disconnect(); } catch { /* */ } },
      };
    } catch { return null; }
  }
  const curve = (rms) => Math.min(1, Math.max(0, (rms - 0.012) * 7));
  function readLevel(p) {
    if (p.pc?.connectionState !== 'connected') return 0;
    if (!p.meter && getContext?.() && p.el?.srcObject) p.meter = meter(p.el.srcObject);
    let v = p.meter ? p.meter.read() : -1;
    if (v < 0) { // AudioContext uyuyorsa alıcının bildirdiği seviye
      const s = p.pc.getReceivers?.()[0]?.getSynchronizationSources?.()[0];
      v = s && performance.timeOrigin + performance.now() - s.timestamp < 400 ? (s.audioLevel || 0) * 0.7 : 0;
    }
    return curve(v);
  }

  /* ---------- mikrofon ---------- */
  async function enableMic() {
    if (micState === 'asking') return false;
    wantMic = true;
    if (!navigator.mediaDevices?.getUserMedia) { micState = 'missing'; change(); return false; }
    micState = 'asking'; change();
    try {
      if (navigator.audioSession) try { navigator.audioSession.type = 'play-and-record'; } catch { /* */ }
      const audio = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };
      if (deviceId) audio.deviceId = { ideal: deviceId };
      const ms = await navigator.mediaDevices.getUserMedia({ audio });
      if (closed || !wantMic) { ms.getTracks().forEach((t) => t.stop()); micState = 'off'; change(); return false; }
      const old = stream;
      stream = ms; track = ms.getAudioTracks()[0]; micState = 'on';
      const mine = track;
      try { track.contentHint = 'speech'; } catch { /* */ }
      track.onended = () => { if (track === mine) { micState = 'off'; change(); setTimeout(() => { if (wantMic && document.visibilityState === 'visible') enableMic(); }, 600); } };
      track.onmute = track.onunmute = change;
      selfMeter?.close(); selfMeter = meter(ms);
      applyAll();
      old?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
      peers.forEach(play);
      deviceSig().then((s) => { devSig = s; });
      return true;
    } catch (e) {
      const n = e?.name;
      micState = n === 'NotAllowedError' || n === 'SecurityError' ? 'denied' : n === 'NotReadableError' || n === 'AbortError' ? 'busy' : 'missing';
      if (track?.readyState === 'live') micState = 'on';
      change(); return false;
    }
  }
  function dropMic() { wantMic = false; stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); }); stream = track = null; selfMeter?.close(); selfMeter = null; micState = 'off'; applyAll(); }

  // Kulaklık takılıp çıkınca mikrofonu yenile. Liste değişmediyse dokunma:
  // iOS'ta mikrofon açmak da devicechange üretir ve döngüye girerdi.
  let devTimer = 0, devSig = null;
  const deviceSig = async () => (await api.devices()).map((d) => d.deviceId + d.groupId).sort().join();
  const onDevices = () => {
    clearTimeout(devTimer);
    devTimer = setTimeout(async () => {
      const s = await deviceSig(), changed = devSig !== null && s !== devSig;
      devSig = s;
      if (wantMic && micState !== 'asking' && (changed || track?.readyState !== 'live')) enableMic();
      peers.forEach(play);
    }, 500);
  };
  const onWake = () => {
    if (document.visibilityState === 'hidden') { if (pttHeld) { pttHeld = false; applyAll(); } return; }
    getContext?.()?.resume?.().catch(() => {});
    peers.forEach((p) => { play(p); if (p.pc && ['failed', 'disconnected'].includes(p.pc.connectionState)) recover(p); });
    if (wantMic && (!track || track.readyState === 'ended') && micState !== 'asking' && micState !== 'denied') enableMic();
  };
  const onGesture = () => { if (blocked) peers.forEach(play); };
  navigator.mediaDevices?.addEventListener?.('devicechange', onDevices);
  document.addEventListener('visibilitychange', onWake);
  addEventListener('pageshow', onWake); addEventListener('focus', onWake);
  addEventListener('pointerup', onGesture);

  const known = new Set();
  const api = {
    peers, // yalnız test ve tanılama için
    start(id, ice) { if (myId && myId !== id) [...peers.values()].forEach(removePeer); myId = id; if (ice?.length) iceServers = ice; },
    /** Bağlı insan oyuncular (kendim hariç) ve konuşma izni. */
    sync(ids, speakTo, present = null) {
      if (closed) return;
      allowed = new Set(speakTo);
      peers.forEach(applyTo); // önce izin: faz değişiminde gecikme olmasın
      known.clear(); ids.forEach((i) => known.add(i));
      for (const p of [...peers.values()]) if (!known.has(p.id)) {
        // Kısa kopmada ses hattı sürebilir; oyuncu 20 sn dönmezse kapat.
        p.goneAt ||= Date.now();
        if (Date.now() - p.goneAt > 20000 || (present && !present.includes(p.id))) removePeer(p); // odadan ayrılan hemen kapanır
      }
      for (const id of ids) {
        const p = peers.get(id);
        if (!p) makePeer(id);
        else if (p.goneAt) { p.goneAt = 0; if (p.pc?.connectionState !== 'connected') { p.fails = 0; p.lastRecover = 0; recover(p); } }
      }
      change();
    },
    onSignal, enableMic, dropMic,
    setMuted(v) { muted = !!v; applyAll(); },
    setPushToTalk(v) { ptt = !!v; pttHeld = false; applyAll(); },
    hold(v) { if (pttHeld !== !!v) { pttHeld = !!v; applyAll(); } },
    setDevice(id) { deviceId = id; if (micState === 'on') enableMic(); },
    async devices() { try { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId); } catch { return []; } },
    setPeer(id, q) { prefs.set(id, { volume: 1, muted: false, ...prefs.get(id), ...q }); const p = peers.get(id); if (p) applyPrefs(p); change(); },
    getPeer(id) { return prefs.get(id) || { volume: 1, muted: false }; },
    unlock() { getContext?.()?.resume?.().catch(() => {}); return Promise.all([...peers.values()].map(play)); },
    retry(id) { const p = peers.get(id); if (p) { p.fails = 0; p.state = 'connecting'; rebuild(p); } },
    /** Mikrofonum açık ve en az bir kişi beni duyuyor mu? */
    get transmitting() { return live() && allowed.size > 0; },
    get mic() { return micState; }, get muted() { return muted; }, get ptt() { return ptt; }, get held() { return pttHeld; }, get blocked() { return blocked; },
    get deviceId() { return deviceId; },
    canSpeak() { return allowed.size > 0; },
    status(id) { return peers.get(id)?.state || null; },
    levels() {
      const out = {};
      for (const p of peers.values()) out[p.id] = p.level = Math.max(readLevel(p), p.level * 0.75 < 0.03 ? 0 : p.level * 0.75);
      if (myId) { if (!selfMeter && stream && getContext?.()) selfMeter = meter(stream); out[myId] = live() && selfMeter ? curve(Math.max(0, selfMeter.read())) : 0; }
      return out;
    },
    async stats(id) {
      const p = peers.get(id); if (!p?.pc) return null;
      const o = { state: p.pc.connectionState, sid: p.sid };
      (await p.pc.getStats()).forEach((r) => {
        if (r.type === 'inbound-rtp' && r.kind === 'audio') { o.inBytes = r.bytesReceived; o.inPackets = r.packetsReceived; o.energy = r.totalAudioEnergy; o.lost = r.packetsLost; }
        if (r.type === 'outbound-rtp' && r.kind === 'audio') { o.outBytes = r.bytesSent; o.outPackets = r.packetsSent; }
      });
      return o;
    },
    /** Odadan ayrılınca: bağlantıları kapat, mikrofonu bırak. */
    reset() { [...peers.values()].forEach(removePeer); known.clear(); allowed = new Set(); myId = null; deadSids.clear(); dropMic(); },
    dispose() { api.reset(); closed = true; cancelAnimationFrame(raf); },
  };
  return api;
}
