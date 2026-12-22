// WebSocket bağlantısı: yeniden bağlanma, saat farkı, ping.
export const SERVER = (() => {
  const q = new URLSearchParams(location.search).get('server');
  const env = import.meta.env?.VITE_SERVER;
  let u = q || env || 'http://127.0.0.1:8787';
  if (!/^(https?|wss?):\/\//.test(u)) u = 'https://' + u;
  return u.replace(/^ws/, 'http').replace(/\/+$/, '');
})();

const FATAL = new Set(['full', 'started', 'nameBad', 'badRoom']);
const store = {
  get(k) { try { return sessionStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch { /* gizli mod */ } },
};

export async function createRoom() {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 12000);
  try {
    const r = await fetch(SERVER + '/api/room', { method: 'POST', signal: ctl.signal });
    if (!r.ok) throw new Error('http ' + r.status);
    const { room } = await r.json();
    if (!/^[A-Z]{4}$/.test(room || '')) throw new Error('bad room');
    return room;
  } finally { clearTimeout(timer); }
}

export function createNet() {
  const subs = new Map();
  const emit = (ev, data) => { for (const f of subs.get(ev) || []) f(data); };
  let ws = null, room = null, profile = null, tries = 0, timer = 0, joined = false, wanted = false;
  let pingTimer = 0, pongTimer = 0, helloTimer = 0;

  const net = {
    offset: 0,          // sunucu saati - yerel saat
    rtt: 0,
    status: 'idle',     // idle | connecting | open | retrying
    on(ev, f) { if (!subs.has(ev)) subs.set(ev, new Set()); subs.get(ev).add(f); return () => subs.get(ev).delete(f); },
    now() { return Date.now() + net.offset; },
    send(o) { if (ws?.readyState === 1) { ws.send(JSON.stringify(o)); return true; } return false; },
    join(code, p) { net.close(); room = code; profile = p; wanted = true; tries = 0; open(); },
    /** Başka sekmeye geçen koltuğu bu sekmeye geri al. */
    takeOver() { if (room && profile) net.join(room, profile); },
    setProfile(p) { profile = { ...profile, ...p }; },
    // Odadan bilerek ayrılınca jeton da silinir; yoksa sekme eski koltuğa döner.
    leave() { net.send({ t: 'leave' }); if (room) store.set('vk:tok:' + room, null); net.close(); },
    close() {
      wanted = false; joined = false; clearTimeout(timer); drop(); setStatus('idle');
    },
  };
  const setStatus = (s) => { if (net.status !== s) { net.status = s; emit('status', s); } };

  function drop() {
    clearInterval(pingTimer); clearTimeout(pongTimer); clearTimeout(helloTimer);
    const old = ws; ws = null;
    if (old) { old.onopen = old.onmessage = old.onclose = old.onerror = null; try { old.close(1000); } catch { /* kapalı */ } }
  }
  function retry() {
    drop();
    if (!wanted) return;
    setStatus('retrying');
    const wait = Math.min(8000, 400 * 2 ** tries++) * (0.7 + Math.random() * 0.6);
    clearTimeout(timer); timer = setTimeout(open, wait);
  }
  function ping() {
    if (ws?.readyState !== 1) return;
    const sent = performance.now();
    ws._pingAt = sent; ws.send('ping');
    clearTimeout(pongTimer); pongTimer = setTimeout(retry, 8000);
  }
  function open() {
    clearTimeout(timer); drop();
    if (!wanted) return;
    setStatus(tries || joined ? 'retrying' : 'connecting');
    let sock;
    try { sock = new WebSocket(SERVER.replace(/^http/, 'ws') + '/ws/' + encodeURIComponent(room)); } catch { retry(); return; }
    ws = sock;
    helloTimer = setTimeout(retry, 12000);
    sock.onopen = () => {
      const token = store.get('vk:tok:' + room) || undefined;
      net.send({ t: 'join', name: profile.name, avatar: profile.avatar, token });
      pingTimer = setInterval(ping, 20000);
    };
    sock.onmessage = (e) => {
      if (e.data === 'pong') { clearTimeout(pongTimer); net.rtt = performance.now() - (sock._pingAt || 0); return; }
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'welcome') {
        clearTimeout(helloTimer);
        store.set('vk:tok:' + room, m.token);
        const again = joined; joined = true; tries = 0;
        setStatus('open'); emit('welcome', { ...m, again });
      } else if (m.t === 'state') {
        // En küçük gecikmeli örnek en doğru olandır: fark azalırsa geç gelmiş demektir.
        const off = m.s.now - Date.now();
        net.offset = net._synced && Math.abs(off - net.offset) < 1500 ? Math.max(off, net.offset - 5) : off;
        net._synced = true;
        emit('state', m.s);
      } else if (m.t === 'error' && FATAL.has(m.code) && !(joined && net.status === 'open')) {
        store.set('vk:tok:' + room, null);
        net.close(); emit('fatal', m);
      } else if (m.t === 'kicked') {
        store.set('vk:tok:' + room, null);
        net.close(); emit('fatal', { code: 'kicked', msg: 'Oda sahibi seni odadan çıkardı.' });
      } else emit(m.t, m);
    };
    sock.onclose = (e) => {
      if (ws !== sock) return;
      // 4001: aynı oyuncu başka sekmede açıldı. Kendiliğinden bağlanırsak iki sekme birbirini atar.
      if (e.code === 4001) { net.close(); emit('replaced'); return; }
      if (e.code === 4003) { store.set('vk:tok:' + room, null); net.close(); emit('fatal', { code: 'kicked', msg: 'Oda sahibi seni odadan çıkardı.' }); return; }
      if (e.code === 4404) { store.set('vk:tok:' + room, null); net.close(); emit('fatal', { code: 'badRoom', msg: 'Bu oda artık yok.' }); return; }
      if (e.code === 4008) tries = Math.max(tries, 3); // çok hızlı mesaj: biraz bekle
      retry(); // 4000 dahil diğer kopmalarda jetonla geri dön
    };
    sock.onerror = () => { /* onclose de gelir */ };
  }
  const wake = () => {
    if (!wanted || document.visibilityState === 'hidden') return;
    if (ws?.readyState === 1 && joined) ping();
    else if (net.status === 'retrying' && ws?.readyState !== 0) { tries = 0; open(); }
  };
  addEventListener('online', wake);
  addEventListener('pageshow', wake);
  document.addEventListener('visibilitychange', wake);
  return net;
}
