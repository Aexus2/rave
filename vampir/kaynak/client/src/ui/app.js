import './style.css';
import { h, setText, show, cls, keyed, icon, face, AVATARS } from './dom.js';
import { motif, ROLE, band } from './motifs.js';
import { PHASE, EMOTES, ABILITY, WIN, guide, banner, mmss, hears, nameOf } from './texts.js';
import { createVoice, isIOS } from '../voice/mesh.js';
import { createSfx } from '../sfx/index.js';

const LS = { get(k, d) { try { return JSON.parse(localStorage.getItem('vk:' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('vk:' + k, JSON.stringify(v)); } catch { /* */ } } };
const cleanCode = (t) => String(t || '').toUpperCase().replace(/[^ABCDEFGHJKLMNPRSTUVYZ]/g, '').slice(0, 4);
const LIVE = ['night', 'dawn', 'day', 'vote', 'verdict'];

export async function startApp({ net, createRoom, loadWorld, root = document.getElementById('app') }) {
  const cfg = { name: LS.get('name', ''), avatar: LS.get('avatar', Math.floor(Math.random() * 8)), quality: LS.get('quality', matchMedia('(pointer:coarse)').matches ? 'low' : 'high'), sfx: LS.get('sfx', 0.6), ptt: LS.get('ptt', false), mic: LS.get('mic', null) };
  const set = (k, v) => { cfg[k] = v; LS.set(k, v); };

  /* ---------- ses altyapısı ---------- */
  let ctx = null;
  const getContext = () => ctx;
  const unlock = () => {
    if (!ctx) { const C = window.AudioContext || window.webkitAudioContext; if (C) { ctx = new C({ latencyHint: 'interactive' }); ctx.onstatechange = () => paintSoon(); } }
    if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
    sfx.unlock();
  };
  const sfx = createSfx(getContext); sfx.setVolume(cfg.sfx);
  const voice = createVoice({ send: (o) => net.send(o), getContext, onChange: () => { sendMic(); paintSoon(); } });
  voice.setPushToTalk(cfg.ptt);
  for (const ev of ['pointerdown', 'pointerup', 'keydown']) addEventListener(ev, () => { if (!ctx || ctx.state !== 'running') unlock(); }, { capture: true, passive: true });

  // Gece değişen mikrofon durumunu sunucu sabaha kadar gizler.
  let micSent = null;
  function sendMic() {
    if (!s || net.status !== 'open') return;
    const on = voice.mic === 'on' && !voice.muted;
    if (on === micSent) return;
    const was = micSent; micSent = on;
    if (!net.send({ t: 'mic', on })) micSent = was;
  }

  /* ---------- durum ---------- */
  let s = null, room = null, world = null, screen = 'home', skippedRound = 0, pending = null, busy = false, chatLog = [], unread = 0, sheet = null, lastPhase = '', cardOpen = false, cardTimer = 0, cardAuto = '', panelMin = false, worldPct = 0, painted = false;
  const levels = {};
  const me = () => s?.players.find((p) => p.id === s.me.id);
  const isHost = () => s && s.hostId === s.me.id;

  /* ---------- iskelet ---------- */
  const canvas = h('canvas.scene', { 'aria-hidden': 'true' });
  const labels = h('div.labels', { 'aria-hidden': 'true' });
  const toasts = h('div.toasts', { role: 'status', 'aria-live': 'polite' });
  const btn = (c, ic, label, onclick, o = {}) => h('button.' + c, { onclick: () => { sfx.play('tap'); onclick(); }, ...o }, ic && icon(ic, 22), label && h('span', { text: label }));
  const iconBtn = (ic, label, onclick) => h('button.ibtn', { onclick, 'aria-label': label, title: label }, icon(ic));

  function toast(text, o = {}) {
    const el = h('div.toast' + (o.bad ? '.bad' : ''), {}, o.icon && icon(o.icon, 20), h('span', { text }));
    toasts.append(el); while (toasts.children.length > 3) toasts.firstChild.remove();
    setTimeout(() => el.remove(), o.ms || 3600);
  }

  /* ---------- giriş ekranı ---------- */
  const url = new URL(location.href);
  const linkCode = cleanCode(url.searchParams.get('oda') || (/^#[a-zA-Z]{4}$/.test(location.hash) ? location.hash.slice(1) : ''));
  const nameIn = h('input', { id: 'ad', type: 'text', maxLength: 16, autocomplete: 'nickname', placeholder: 'Örneğin Ayşe', enterkeyhint: 'done', value: cfg.name, oninput: () => { set('name', nameIn.value.trim()); setText(homeErr, ''); } });
  const codeIn = h('input.code', { id: 'kod', type: 'text', maxLength: 4, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, placeholder: 'ABCD', enterkeyhint: 'go', 'aria-label': 'Oda kodu', value: linkCode, oninput: () => { const v = cleanCode(codeIn.value); if (v !== codeIn.value) codeIn.value = v; setText(homeErr, ''); }, onkeydown: (e) => { if (e.key === 'Enter') doJoin(codeIn.value); } });
  const homeErr = h('p.err', { role: 'alert' });
  const picker = (get, pick) => { const el = h('div.faces', { role: 'radiogroup', 'aria-label': 'Karakter' }); AVATARS.forEach((n, i) => el.append(h('button.facebtn', { role: 'radio', 'aria-label': n, title: n, onclick: () => { pick(i); el.paint(); } }, face(i)))); el.paint = () => [...el.children].forEach((b, i) => b.setAttribute('aria-checked', String(i === get()))); el.paint(); return el; };
  const homeFaces = picker(() => cfg.avatar, (i) => { set('avatar', i); sfx.play('tap'); });
  const createB = btn('btn.big', null, 'Oda Kur', async () => {
    if (!checkName()) return; setBusy(true, 'create');
    try { await enter(await createRoom()); } catch { setText(homeErr, 'Sunucuya ulaşılamadı. İnternetini kontrol edip tekrar dene.'); setBusy(false); }
  });
  const joinB = btn('btn.ghost', null, 'Odaya Katıl', () => doJoin(codeIn.value));
  const bigJoin = btn('btn.big', null, '', () => doJoin(linkCode));
  const otherB = btn('link', null, 'Başka bir oda', () => { invite = false; paintHome(); });
  let invite = !!linkCode;
  const joinRow = h('div.joinrow', {}, codeIn, joinB);
  const loadBar = h('i'), loadEl = h('div.loading', {}, h('span', { text: 'Köy hazırlanıyor' }), h('b', {}, loadBar));
  const home = h('main.home', {},
    h('header', {}, h('h1', {}, h('span', { text: 'Vampir' }), h('span', { text: 'Köylü' })), h('p', { text: 'Köyde biri insan değil. Ateşin başında toplanın, konuşun, onu bulun.' })),
    h('form.sheetlike', { onsubmit: (e) => e.preventDefault(), novalidate: true },
      h('label', { for: 'ad', text: 'Adın' }), nameIn, homeFaces, homeErr, bigJoin, createB, joinRow, otherB, btn('link', 'help', 'Nasıl oynanır?', () => openHow())),
    loadEl);
  const checkName = () => { const n = nameIn.value.trim(); if (n) { set('name', n); return true; } setText(homeErr, 'Önce adını yaz.'); nameIn.focus(); return false; };
  function setBusy(on, which) { busy = on; [createB, joinB, bigJoin].forEach((b) => { b.disabled = on; }); setText(createB.lastChild, on && which === 'create' ? 'Kuruluyor...' : 'Oda Kur'); setText(joinB.lastChild, on && which === 'join' ? 'Bağlanıyor' : 'Odaya Katıl'); setText(bigJoin.lastChild, on ? 'Bağlanıyor...' : `${linkCode} odasına katıl`); }
  function doJoin(code) { code = cleanCode(code); if (!checkName()) return; if (code.length !== 4) { setText(homeErr, 'Oda kodu 4 harf olmalı.'); codeIn.focus(); return; } setBusy(true, 'join'); enter(code); }
  function paintHome() { show(bigJoin, invite); show(createB, !invite); show(joinRow, !invite); show(otherB, invite); }

  let joinTimer = 0;
  function enter(code) {
    unlock(); room = code; micSent = null; nameIn.blur(); codeIn.blur();
    net.join(code, { name: cfg.name, avatar: cfg.avatar });
    clearTimeout(joinTimer);
    joinTimer = setTimeout(() => { if (screen === 'home' && busy) { net.close(); setBusy(false); setText(homeErr, 'Oda yanıt vermiyor. Biraz sonra tekrar dene.'); } }, 20000);
  }
  const shareUrl = () => { const u = new URL(location.href); u.hash = ''; const keep = u.searchParams.get('server'); u.search = ''; if (keep) u.searchParams.set('server', keep); u.searchParams.set('oda', room); return u.href; };
  function goHome(msg) {
    clearTimeout(joinTimer); net.leave(); voice.reset(); s = null; room = null; screen = 'home'; lastPhase = ''; cardAuto = ''; chatLog = []; unread = 0; pending = null; skippedRound = 0;
    closeSheet(); closeCard(); sfx.scene(null); setBusy(false); invite = false; paintHome();
    const u = new URL(location.href); u.searchParams.delete('oda'); u.hash = ''; history.replaceState(null, '', u);
    setText(homeErr, msg || ''); world?.setPlayers([], null); world?.setTargets(null, null); world?.setVotes({}); world?.setMyRole(null); world?.setPhase('lobby', { round: 0 }); paint();
  }

  /* ---------- lobi ---------- */
  const codeEl = h('strong.roomcode'), copyT = 'Bağlantıyı kopyala';
  const copyB = btn('btn.ghost.sm', 'copy', copyT, async () => { let ok = false; try { await navigator.clipboard.writeText(shareUrl()); ok = true; } catch { const t = h('textarea', { value: shareUrl(), style: 'position:fixed;opacity:0' }); document.body.append(t); t.select(); try { ok = document.execCommand('copy'); } catch { /* */ } t.remove(); } setText(copyB.lastChild, ok ? 'Kopyalandı' : 'Kopyalanamadı'); setTimeout(() => setText(copyB.lastChild, copyT), 1800); });
  const invText = () => `Vampir Köylü oynuyoruz, gel! Oda kodu: ${room}`;
  const shareB = navigator.share && matchMedia('(pointer:coarse)').matches ? btn('btn.ghost.sm', 'share', 'Paylaş', () => navigator.share({ title: 'Vampir Köylü', text: invText(), url: shareUrl() }).catch(() => {})) : null;
  const waB = btn('btn.ghost.sm', 'chat', 'WhatsApp', () => window.open('https://wa.me/?text=' + encodeURIComponent(invText() + '\n' + shareUrl()), '_blank', 'noopener'));
  const plist = h('ul.plist'), pcount = h('h2');
  const addBotB = btn('btn.ghost.sm', 'plus', 'Bot ekle', () => net.send({ t: 'addBot' }));
  const dayOut = h('output');
  const step = (d) => net.send({ t: 'settings', daySec: Math.max(45, Math.min(240, s.settings.daySec + d)) });
  const dayMinus = h('button.ibtn', { 'aria-label': 'Gündüzü kısalt', onclick: () => step(-15) }, icon('minus', 18)), dayPlus = h('button.ibtn', { 'aria-label': 'Gündüzü uzat', onclick: () => step(15) }, icon('plus', 18));
  const deliSw = h('button.switch', { role: 'switch', 'aria-label': 'Deli rolü', onclick: () => net.send({ t: 'settings', deli: !s.settings.deli }) }, h('i'));
  const setRow = h('div.setrow', {}, h('div', {}, h('span', { text: 'Gündüz' }), dayMinus, dayOut, dayPlus), h('div', {}, h('span', { text: 'Deli rolü' }), deliSw));
  const startB = btn('btn.big', null, 'Oyunu Başlat', () => net.send({ t: 'start' }));
  const startNote = h('p.note');
  const lobby = h('section.lobby', {}, h('div.lobbytop', {}, h('div.codebox', {}, h('span', { text: 'Oda kodu' }), codeEl), h('div.invites', {}, copyB, shareB, waB)),
    h('div.sheetlike.lobbybox', {}, h('div.rowhead', {}, pcount, addBotB, btn('link', null, 'Karakterim', () => openFaces())), plist, setRow, startNote, startB));

  /* ---------- oyun içi üst şerit ---------- */
  const phaseEl = h('h1.phase'), clock = h('span.clock', { role: 'timer' }), lineEl = h('p.line', { 'aria-live': 'polite' });
  const netEl = h('div.netwarn', { role: 'alert' }, icon('warn', 20), h('span', { text: 'Bağlantı koptu, yeniden bağlanılıyor' }));
  const soundB = h('button.btn.soundbtn', { onclick: () => { unlock(); voice.unlock(); } }, icon('sound'), h('span', { text: 'Sesi aç' }));
  const banT = h('strong'), banD = h('span'), banM = h('div.banmotif'), ban = h('div.banner', { role: 'status' }, banM, h('div', {}, banT, banD));
  const top = h('header.top', {}, h('div.topmain', {}, h('div.titleline', {}, phaseEl, clock), lineEl), h('div.topbtns', {}, iconBtn('people', 'Oyuncular ve ses', () => toggleSheet('players')), iconBtn('gear', 'Ayarlar', () => toggleSheet('settings'))));

  /* ---------- eylem paneli ---------- */
  const pHead = h('h2'), pCount = h('span.pcount'), pMin = h('button.link.pmin', { onclick: () => { panelMin = !panelMin; paint(); } }), chips = h('div.chips'), skipVote = h('button.chip.skipchip', { onclick: () => { net.send({ t: 'vote', target: 'skip' }); sfx.play('vote'); } }, h('span.nm', { text: 'Boş oy' }), h('span.voters'), h('b')), confirmB = btn('btn', null, '', () => { if (pending) { net.send({ t: 'act', target: pending }); pending = null; paint(); } });
  const daySkip = h('button.btn', { onclick: () => { skippedRound = s.round; net.send({ t: 'skip' }); sfx.play('tap'); paint(); } }, h('span'), h('b'));
  const panel = h('section.panel', {}, h('div.rowhead', {}, pHead, pCount, pMin), chips, skipVote, confirmB, daySkip);

  function pick(id) {
    if (!s) return; const g = guide(s);
    if (!g.targets?.includes(id) || g.readonly) return;
    if (g.mode === 'vote') { net.send({ t: 'vote', target: id }); sfx.play('vote'); } else if (g.mode === 'act') { if (g.confirm) { pending = id; paint(); } else { net.send({ t: 'act', target: id }); sfx.play('vote'); } }
  }

  /* ---------- alt şerit ---------- */
  const micIc = icon('micOff', 28), micT = h('span.mict'), micRing = h('i.ring');
  const micB = h('button.mic', {}, micRing, micIc);
  const micWrap = h('div.micwrap', {}, micB, micT);
  let holdPtr = false;
  micB.addEventListener('pointerdown', (e) => { if (cfg.ptt && voice.mic === 'on') { e.preventDefault(); holdPtr = true; try { micB.setPointerCapture(e.pointerId); } catch { /* */ } voice.hold(true); } });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) micB.addEventListener(ev, () => { if (holdPtr) { voice.hold(false); setTimeout(() => { holdPtr = false; }, 0); } });
  micB.addEventListener('contextmenu', (e) => e.preventDefault());
  micB.addEventListener('click', () => { if (holdPtr) return; unlock(); if (voice.mic !== 'on') { askMic(); return; } if (cfg.ptt) return; voice.setMuted(!voice.muted); });
  const typing = (e) => /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (cardOpen) closeCard(); else if (sheet) closeSheet(); return; }
    if (typing(e) || !s) return;
    if (e.code === 'Space' && cfg.ptt && !e.repeat) { e.preventDefault(); voice.hold(true); } else if (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey && !e.repeat && !cfg.ptt && voice.mic === 'on') voice.setMuted(!voice.muted);
  });
  addEventListener('keyup', (e) => { if (e.code === 'Space' && cfg.ptt) { if (!typing(e)) e.preventDefault(); voice.hold(false); } });
  addEventListener('blur', () => voice.hold(false));
  const dockBtn = (ic, label, f) => { const n = h('b.dot'); const b = h('button.dbtn', { onclick: f }, icon(ic), h('span', { text: label }), n); b.dot = n; return b; };
  const roleB = h('button.dbtn.rolebtn', { onclick: () => (cardOpen ? closeCard() : openCard(7000)), 'aria-label': 'Rol kartına bak' }, h('span.minicard'), h('span', { text: 'Kartım' }));
  const emoteB = dockBtn('smile', 'Tepki', () => { emobar.hidden = !emobar.hidden; }), chatB = dockBtn('chat', 'Sohbet', () => toggleSheet('chat'));
  const howB = dockBtn('help', 'Kurallar', () => toggleSheet('how')), leaveB = dockBtn('back', 'Ayrıl', () => askLeave());
  const emobar = h('div.emobar', { hidden: true }, EMOTES.map(([e, t]) => h('button.chip', { text: t, onclick: () => { net.send({ t: 'emote', e }); emobar.hidden = true; } })));
  const dock = h('nav.dock', { 'aria-label': 'Oyun düğmeleri' }, roleB, leaveB, emoteB, micWrap, chatB, howB);
  const dockOrder = (lobbyNow) => { if (lobbyNow !== (howB.nextElementSibling === micWrap)) lobbyNow ? dock.insertBefore(howB, micWrap) : dock.append(howB); };

  /* ---------- rol kartı ---------- */
  const cFront = h('div.cface.cfront'), cBack = h('div.cface.cback', {}, h('span', { text: 'Vampir Köylü' })), card = h('div.card', {}, cBack, cFront);
  cBack.style.setProperty('--band', band('#d98a45', '#4cc3b5', '#14264d'));
  const cardWrap = h('div.cardwrap', { hidden: true, role: 'dialog', 'aria-label': 'Rol kartın', onclick: () => closeCard() }, card, h('p', { text: 'Gizlemek için dokun' }));
  let cardSig = '';
  function openCard(ms) {
    if (!s?.me.role) return; const r = ROLE[s.me.role], seen = s.me.seen || [], sig = s.me.role + JSON.stringify(seen);
    if (sig !== cardSig) {
      cardSig = sig; cFront.replaceChildren(motif(s.me.role, 118), h('strong', { text: r.name }), h('p', { text: ABILITY[s.me.role] }));
      if (seen.length) cFront.append(h('ul', {}, seen.map((x) => h('li' + (x.vampir ? '.v' : ''), { text: `${nameOf(s, x.id)}: ${x.vampir ? 'vampir' : 'temiz'}` }))));
      const mates = s.players.filter((p) => p.role === 'vampir' && p.id !== s.me.id && p.alive); if (s.me.role === 'vampir' && mates.length) cFront.append(h('p.mates', { text: 'Diğer vampirler: ' + mates.map((p) => p.name).join(', ') }));
      for (const [k, v] of [['--a', r.a], ['--b', r.b], ['--w', r.w], ['--bg', r.bg], ['--band', band(r.a, r.b, r.bg)]]) cFront.style.setProperty(k, v);
    }
    cardOpen = true; cardWrap.hidden = false; card.classList.remove('open'); void card.offsetWidth;
    setTimeout(() => { if (cardOpen) { card.classList.add('open'); sfx.play('card'); } }, 260);
    clearTimeout(cardTimer); cardTimer = setTimeout(closeCard, ms); paintSoon();
  }
  function closeCard() { cardOpen = false; cardWrap.hidden = true; card.classList.remove('open'); clearTimeout(cardTimer); paintSoon(); }

  /* ---------- son ekran ---------- */
  const endT = h('h1'), endD = h('p'), endList = h('ul.endlist'), againB = btn('btn.big', null, 'Tekrar Oyna', () => net.send({ t: 'restart' })), endNote = h('p.note', { text: 'Yeni oyunu oda sahibi başlatır.' });
  const end = h('section.end', {}, h('div.endtop', {}, endT, endD), h('div.sheetlike.endbox', {}, endList, againB, endNote));

  /* ---------- çekmeceler ---------- */
  const sheetT = h('h2'), sheetBody = h('div.sheetbody'), sheetEl = h('aside.sheet', { hidden: true, role: 'dialog' }, h('div.rowhead', {}, sheetT, h('button.ibtn', { 'aria-label': 'Kapat', onclick: () => closeSheet() }, icon('close'))), sheetBody);
  let backTo = null;
  function openSheet(name, title, body) { if (!sheet) backTo = document.activeElement; sheet = name; setText(sheetT, title); sheetEl.setAttribute('aria-label', title); sheetEl.dataset.name = name; sheetBody.replaceChildren(body); sheetEl.hidden = false; emobar.hidden = true; if (name === 'chat') { unread = 0; chatScroll(); } paint(); }
  function closeSheet() { if (!sheet) return; sheet = null; sheetEl.hidden = true; if (backTo?.isConnected && !typing({ target: backTo })) backTo.focus?.({ preventScroll: true }); paint(); }
  const toggleSheet = (n) => (sheet === n ? closeSheet() : { chat: () => openSheet('chat', 'Sohbet', chatBody), players: () => openSheet('players', 'Oyuncular', vlist), settings: openSettings, how: openHow }[n]());

  // sohbet
  const chatList = h('div.chatlist', { role: 'log' }), chatIn = h('input', { type: 'text', maxLength: 200, autocomplete: 'off', enterkeyhint: 'send', 'aria-label': 'Mesaj' });
  const chatForm = h('form.chatform', { onsubmit: (e) => { e.preventDefault(); const t = chatIn.value.trim(); if (t && net.send({ t: 'chat', text: t })) chatIn.value = ''; } }, chatIn, h('button.ibtn.send', { type: 'submit', 'aria-label': 'Gönder' }, icon('send')));
  const chatBody = h('div.chat', {}, chatList, chatForm);
  const chatScroll = () => requestAnimationFrame(() => { chatList.scrollTop = chatList.scrollHeight; });
  const CH = { vampir: 'yalnız vampirler', dead: 'hayaletler' };
  function addChat(m) {
    const near = chatList.scrollHeight - chatList.scrollTop - chatList.clientHeight < 80, sysm = m.chan === 'sys', mine = m.from === s?.me.id;
    chatList.append(h('p.msg.' + (m.chan || 'all'), {}, !sysm && h('b', { text: m.name + (CH[m.chan] ? ` (${CH[m.chan]})` : '') }), h('span', { text: m.text })));
    while (chatList.children.length > 150) chatList.firstChild.remove();
    if (near || mine) chatScroll();
    if (!sysm) { bubble(m.from, m.text); if (!mine && sheet !== 'chat') { unread++; sfx.play('chat'); } } paintSoon();
  }
  function chatState() {
    if (!s) return [true, '']; if (s.phase === 'end' || s.phase === 'lobby') return [true, 'Mesaj yaz'];
    if (!s.me.alive) return [true, 'Hayaletlere yaz']; if (s.phase === 'night') return s.me.role === 'vampir' ? [true, 'Vampirlere fısılda'] : [false, 'Gece yazışılmaz']; return [true, 'Herkese yaz'];
  }

  // oyuncular ve ses
  const vlist = h('ul.vlist');
  const PEER = { connecting: 'Ses bağlanıyor', failed: 'Ses bağlantısı kurulamadı', connected: 'Ses bağlı' };
  function paintPlayers() {
    keyed(vlist, s.players, (p) => p.id, (p) => {
      const f = face(p.avatar), nm = h('strong'), st = h('small'), mu = h('button.ibtn', { onclick: () => { const q = voice.getPeer(p.id); voice.setPeer(p.id, { muted: !q.muted }); } }, icon('sound')), vol = h('input', { type: 'range', min: 0, max: 100, step: 5, 'aria-label': p.name + ' ses düzeyi', oninput: () => voice.setPeer(p.id, { volume: vol.value / 100, muted: false }) }), re = h('button.link', { text: 'Tekrar dene', onclick: () => voice.retry(p.id) });
      const el = h('li', {}, f, h('div.who', {}, nm, st, isIOS ? null : vol), re, mu); Object.assign(el, { f, nm, st, mu, vol, re }); return el;
    }, (el, p) => {
      const mine = p.id === s.me.id, human = !p.bot && !mine, q = voice.getPeer(p.id), vs = human && p.conn ? voice.status(p.id) : null;
      el.f.set(p.avatar); setText(el.nm, p.name); cls(el, 'dead', !p.alive);
      const bits = []; if (mine) bits.push('sen'); if (p.id === s.hostId) bits.push('oda sahibi'); if (p.bot) bits.push('bot'); if (!p.alive) bits.push('öldü'); if (p.role && !mine) bits.push(ROLE[p.role].name); if (!p.conn && !p.bot) bits.push('bağlantısı koptu'); else if (human) { bits.push(vs === 'connected' ? (p.mic ? 'mikrofonu açık' : 'mikrofonu kapalı') : PEER[vs] || PEER.connecting); }
      setText(el.st, bits.join(', ')); cls(el.st, 'warn', vs === 'failed'); show(el.mu, human); show(el.vol, human); show(el.re, vs === 'failed');
      el.mu.firstChild.set(q.muted ? 'soundOff' : 'sound'); el.mu.setAttribute('aria-label', q.muted ? `${p.name}: sesini aç` : `${p.name}: sesini kapat`); el.mu.setAttribute('aria-pressed', q.muted); if (document.activeElement !== el.vol) el.vol.value = q.volume * 100;
    });
  }

  // ayarlar
  async function openSettings() {
    const seg = (opts, get, f) => { const el = h('div.seg', { role: 'radiogroup' }, opts.map(([v, t]) => h('button', { text: t, role: 'radio', onclick: () => { f(v); paintSeg(); } }))); const paintSeg = () => [...el.children].forEach((b, i) => b.setAttribute('aria-checked', String(opts[i][0] === get()))); paintSeg(); return el; };
    const vol = h('input', { type: 'range', min: 0, max: 100, id: 'sfxv', value: String(cfg.sfx * 100), oninput: () => { set('sfx', vol.value / 100); sfx.setVolume(cfg.sfx); }, onchange: () => sfx.play('safe') });
    const dev = h('select', { id: 'micsel', onchange: () => voice.setDevice(dev.value) }), devRow = h('div.field', { hidden: true }, h('label', { for: 'micsel', text: 'Mikrofon' }), dev);
    openSheet('settings', 'Ayarlar', h('div.fields', {},
      h('div.field', {}, h('span', { text: 'Konuşma' }), seg([[false, 'Hep açık'], [true, 'Bas konuş']], () => cfg.ptt, (v) => { set('ptt', v); voice.setPushToTalk(v); if (v) voice.setMuted(false); })), devRow,
      h('div.field', {}, h('label', { for: 'sfxv', text: 'Oyun sesleri' }), vol),
      h('div.field', {}, h('span', { text: 'Görüntü' }), seg([['low', 'Akıcı'], ['high', 'Güzel']], () => cfg.quality, (v) => { set('quality', v); world?.setQuality(v); })),
      btn('btn.danger', 'back', 'Odadan ayrıl', askLeave)));
    const ds = await voice.devices(); if (ds.length > 1 && ds[0].label) { dev.replaceChildren(...ds.map((d) => h('option', { value: d.deviceId, text: d.label, selected: d.deviceId === voice.deviceId }))); devRow.hidden = false; }
  }
  const askLeave = () => ask('Odadan ayrıl', s && LIVE.includes(s.phase) ? 'Oyun sürüyor. Ayrılırsan yerin boş kalır.' : 'Aynı kodla sonra yine katılabilirsin.', 'Ayrıl', () => goHome());
  function ask(title, text, yes, f) { openSheet('ask', title, h('div.fields', {}, h('p', { text }), h('div.two', {}, btn('btn.ghost', null, 'Vazgeç', closeSheet), btn('btn.danger', null, yes, () => { closeSheet(); f(); })))); }
  function openHow() {
    openSheet('how', 'Nasıl oynanır?', h('div.how', {},
      h('p', { text: 'Herkes gizli bir rol alır. Vampirler birbirini tanır, köylüler kimseyi tanımaz.' }),
      h('ol', {}, [['Gece', 'Vampirler fısıldaşıp bir kurban seçer. Doktor birini korur, kahin birinin yüzünü görür.'], ['Gündüz', 'Kimin öldüğü açıklanır. Herkes sesli konuşur, şüphelenir, savunur.'], ['Oylama', 'En çok oy alan elenir ve rolü açılır. Eşitlikte kimse gitmez.']].map(([a, b]) => h('li', {}, h('b', { text: a }), h('span', { text: b })))),
      h('p', { text: 'Bütün vampirler giderse köy kazanır. Vampirlerin sayısı kalanlara yetişirse vampirler kazanır.' }),
      h('ul.roles', {}, Object.keys(ROLE).map((r) => h('li', {}, motif(r, 40), h('div', {}, h('b', { text: ROLE[r].name }), h('span', { text: ABILITY[r] })))))));
  }
  async function askMic() {
    if (voice.mic === 'asking') return;
    const bad = { denied: 'Tarayıcı mikrofona izin vermiyor. Adres çubuğundaki kilit ya da ayar simgesinden mikrofona izin ver, sonra tekrar dene.', missing: 'Mikrofon bulunamadı. Kulaklığını tak ya da başka bir cihazla dene. Dinleyerek ve yazarak da oynayabilirsin.', busy: 'Mikrofonu başka bir uygulama kullanıyor. Onu kapatıp tekrar dene.' }[voice.mic];
    openSheet('mic', 'Sesli oynanır', h('div.fields', {}, h('p', { text: bad || 'Bu oyun konuşarak oynanır. Mikrofonunu açarsan gündüz herkes seni duyar, gece yalnız duyması gerekenler. Kulaklık takarsan ses yankılanmaz.' }),
      h('div.two', {}, btn('btn.ghost', null, 'Sadece dinle', () => { set('mic', false); closeSheet(); }), btn('btn', 'mic', bad ? 'Tekrar dene' : 'Mikrofonu aç', async () => { unlock(); closeSheet(); if (await voice.enableMic()) { set('mic', true); if (!cfg.ptt) voice.setMuted(false); } else askMic(); }))));
  }
  async function micOnEnter() {
    if (voice.mic === 'on') return;
    let st = ''; try { st = (await navigator.permissions.query({ name: 'microphone' })).state; } catch { /* Safari/Firefox */ }
    if (!s) return;
    if (st === 'granted' && cfg.mic !== false) { if (await voice.enableMic()) return; }
    if (cfg.mic !== false && (s.phase === 'lobby' || !s.me.role)) askMic();
  }

  /* ---------- kafa üstü etiketler ---------- */
  const tags = new Map(), bubbles = new Map();
  function bubble(id, text) { const t = tags.get(id); if (!t) return; setText(t.bub, text); t.bub.hidden = false; t._bw = t.bub.offsetWidth;
    const r = t.bub.getBoundingClientRect(); for (const [k, o] of tags) if (k !== id && !o.bub.hidden) { const q = o.bub.getBoundingClientRect(); if (q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top) o.bub.hidden = true; }
    clearTimeout(bubbles.get(id)); bubbles.set(id, setTimeout(() => { t.bub.hidden = true; }, 2600 + Math.min(4000, text.length * 55))); }
  function paintTags() {
    keyed(labels, s ? s.players : [], (p) => p.id, () => { const nm = h('span.nm'), bar = h('i.wave'), n = h('b.n'), bub = h('div.bubble', { hidden: true }), pill = h('div.pill', {}, bar, nm, n), el = h('div.tag', {}, bub, pill); Object.assign(el, { nm, bar, n, bub, pill }); return el; }, (el, p) => {
      tags.set(p.id, el); setText(el.nm, p.id === s.me.id ? 'Sen' : p.name); const v = s.phase === 'night' ? s.vampVotes : s.votes, c = v ? Object.values(v).filter((x) => x === p.id).length : 0;
      setText(el.n, c || ''); show(el.n, c > 0); cls(el, 'dead', !p.alive); cls(el, 'gone', !p.conn && !p.bot); cls(el, 'vamp', p.role === 'vampir'); cls(el, 'me', p.id === s.me.id);
    });
    for (const id of tags.keys()) if (!s?.players.some((p) => p.id === id)) tags.delete(id);
  }
  function placeTags() {
    const hh = 24, list = [];
    for (const [id, el] of tags) {
      const q = world?.project(id); if (!q?.visible) { if (!el.hidden) el.hidden = true; continue; } if (el.hidden) el.hidden = false;
      const w = el._w && el._t === el.pill.textContent ? el._w : (el._t = el.pill.textContent, el._w = el.pill.offsetWidth);
      list.push({ el, w, x: Math.max(w / 2 + 4, Math.min(innerWidth - w / 2 - 4, q.x)), y: q.y });
    }
    list.sort((a, b) => b.y - a.y); const done = [];
    for (const a of list) { for (let i = 0; i < 12; i++) { const b = done.find((d) => Math.abs(d.x - a.x) < (d.w + a.w) / 2 + 2 && Math.abs(d.y - a.y) < hh); if (!b) break; a.y = b.y - hh; } done.push(a); if (!a.el.bub.hidden) { const half = (a.el._bw || 150) / 2 + 4; a.el.bub.style.marginLeft = Math.max(half - a.x, Math.min(innerWidth - half - a.x, 0)) + 'px'; } a.el.style.transform = `translate(${a.x.toFixed(1)}px,${a.y.toFixed(1)}px) translate(-50%,-100%)`; }
  }

  /* ---------- boyama ---------- */
  function paintSoon() { if (!painted) { painted = true; queueMicrotask(() => { painted = false; paint(); }); } }
  function paintMic() {
    const on = voice.mic === 'on', open = on && !voice.muted && (!cfg.ptt || voice.held); micIc.set(on && !voice.muted ? 'mic' : 'micOff');
    cls(micB, 'on', open && voice.transmitting); cls(micB, 'idle', open && !voice.transmitting); cls(micB, 'off', on && voice.muted); cls(micB, 'none', !on);
    const t = hears(s, voice); setText(micT, t); micB.setAttribute('aria-label', !on ? 'Mikrofonu aç' : cfg.ptt ? 'Basılı tut ve konuş' : voice.muted ? 'Mikrofonu aç' : 'Mikrofonu kapat'); micB.setAttribute('aria-pressed', String(on && !voice.muted)); micB.title = t;
  }
  const voterFaces = (el, ids) => keyed(el, ids.map((k) => s.players.find((p) => p.id === k)).filter(Boolean), (p) => p.id, (p) => face(p.avatar), (f, p) => f.set(p.avatar));
  function paintPanel() {
    const g = guide(s), vote = g.mode === 'vote', votes = vote ? s.votes : s.vampVotes || {}; if (g.confirm && pending && !g.targets.includes(pending)) pending = null; if (!g.confirm) pending = null;
    const sel = pending || g.selected; show(panel, !!g.mode && !cardOpen && !(sheet && innerWidth < 760)); cls(panel, 'min', panelMin && g.mode !== 'skip'); panel.dataset.mode = g.mode || '';
    show(pHead, g.mode !== 'skip'); setText(pHead, g.head); show(pMin, g.mode !== 'skip'); setText(pMin, panelMin ? 'Aç' : 'Küçült');
    const living = s.players.filter((p) => p.alive).length; setText(pCount, vote ? `${Object.keys(s.votes).length}/${living} oy` : '');
    keyed(chips, g.targets ? s.players.filter((p) => g.targets.includes(p.id)) : [], (p) => p.id, (p) => { const f = face(p.avatar), nm = h('span.nm'), vo = h('span.voters'), n = h('b'), el = h('button.chip', { onclick: () => pick(p.id) }, f, h('span.nv', {}, nm, vo), n); Object.assign(el, { f, nm, vo, n }); return el; }, (el, p) => {
      const by = Object.keys(votes).filter((k) => votes[k] === p.id); el.f.set(p.avatar); setText(el.nm, p.id === s.me.id ? 'Kendin' : p.name); setText(el.n, by.length || ''); show(el.n, by.length > 0); voterFaces(el.vo, by); el.title = by.length ? 'Oy verenler: ' + by.map((k) => nameOf(s, k)).join(', ') : ''; el.setAttribute('aria-pressed', String(sel === p.id)); el.disabled = !!g.readonly;
    });
    show(skipVote, vote); if (vote) { const by = Object.keys(s.votes).filter((k) => s.votes[k] === 'skip'); setText(skipVote.lastChild, by.length || ''); show(skipVote.lastChild, by.length > 0); voterFaces(skipVote.children[1], by); skipVote.title = by.map((k) => nameOf(s, k)).join(', '); skipVote.setAttribute('aria-pressed', String(g.selected === 'skip')); skipVote.disabled = !!g.readonly; }
    show(confirmB, !!g.confirm && !!pending); if (pending) setText(confirmB.lastChild, `${g.confirm}: ${nameOf(s, pending)}`);
    show(daySkip, g.mode === 'skip'); if (g.mode === 'skip') { const done = s.skips.mine || skippedRound === s.round; daySkip.disabled = done; setText(daySkip.firstChild, done ? 'Diğerleri bekleniyor' : 'Oylamaya geç'); setText(daySkip.lastChild, `${s.skips?.count || 0}/${s.skips?.need || 0}`); }
    world?.setTargets(g.targets && !g.readonly ? g.targets : null, sel && sel !== 'skip' ? sel : null); setText(lineEl, g.line); cls(lineEl, 'hot', !!g.seer?.vampir);
  }
  function paintLobby() {
    const host = isHost(), n = s.players.length; setText(codeEl, s.room); setText(pcount, `${n}/12 oyuncu`);
    keyed(plist, s.players, (p) => p.id, (p) => { const f = face(p.avatar), nm = h('span.nm'), st = h('small'), mi = icon('mic', 18), k = h('button.ibtn.kick', { 'aria-label': p.name + ' odadan çıkar', onclick: () => (p.bot ? net.send({ t: 'kick', id: p.id }) : ask('Oyuncuyu çıkar', `${p.name} odadan çıkarılsın mı?`, 'Çıkar', () => net.send({ t: 'kick', id: p.id }))) }, icon('close', 18)), el = h('li', {}, h('button.pmain', { onclick: () => { if (p.id === s.me.id) openFaces(); } }, f, h('span.nv', {}, nm, st), mi), k); Object.assign(el, { f, nm, st, mi, k }); return el; }, (el, p) => {
      const mine = p.id === s.me.id; el.f.set(p.avatar); setText(el.nm, p.name); setText(el.st, [mine && 'sen', p.id === s.hostId && 'oda sahibi', p.bot && 'bot', !p.conn && !p.bot && 'bağlantı koptu'].filter(Boolean).join(', ')); el.mi.style.display = p.bot ? 'none' : ''; el.mi.set(p.mic ? 'mic' : 'micOff'); cls(el.mi, 'on', p.mic); show(el.k, host && !mine); el.firstChild.disabled = !mine; cls(el, 'gone', !p.conn && !p.bot);
    });
    show(addBotB, host && n < 12); setText(dayOut, `${s.settings.daySec} sn`); show(dayMinus, host); show(dayPlus, host); dayMinus.disabled = s.settings.daySec <= 45; dayPlus.disabled = s.settings.daySec >= 240; deliSw.setAttribute('aria-checked', String(!!s.settings.deli)); deliSw.disabled = !host;
    show(startB, host); startB.disabled = n < 4; setText(startNote, n < 4 ? `Başlamak için ${4 - n} kişi daha gerekli.${host ? ' Boş yerlere bot ekleyebilirsin.' : ''}` : host ? '' : 'Oyunu oda sahibi başlatacak.'); show(startNote, !!startNote.textContent);
  }
  const openFaces = () => openSheet('faces', 'Karakterini seç', picker(() => me()?.avatar ?? cfg.avatar, (i) => { set('avatar', i); net.setProfile?.({ avatar: i }); net.send({ t: 'avatar', avatar: i }); closeSheet(); }));
  function paintEnd() {
    const w = WIN[s.winner] || WIN.koy; setText(endT, w[0]); setText(endD, w[1]); end.dataset.w = s.winner;
    const order = [...s.players].sort((a, b) => s.winners.includes(b.id) - s.winners.includes(a.id));
    keyed(endList, order, (p) => p.id, (p) => { const f = face(p.avatar), nm = h('span.nm'), st = h('small'), m = h('span.mm'), el = h('li', {}, f, h('span.nv', {}, nm, st), m); Object.assign(el, { f, nm, st, m }); return el; }, (el, p) => { el.f.set(p.avatar); setText(el.nm, p.name); setText(el.st, (ROLE[p.role]?.name || '') + (p.id === s.me.id ? ', sen' : '') + (p.alive ? '' : ', öldü')); if (el._r !== p.role) { el._r = p.role; el.m.replaceChildren(p.role ? motif(p.role, 30) : ''); } cls(el, 'won', s.winners.includes(p.id)); cls(el, 'dead', !p.alive); });
    show(againB, isHost()); show(endNote, !isHost());
  }
  let banSig = '';
  function paint() {
    const ph = s?.phase, game = LIVE.includes(ph) || ph === 'reveal';
    root.dataset.screen = !s ? 'home' : game ? 'game' : ph; root.dataset.phase = ph || ''; root.dataset.light = ['dawn', 'day', 'vote', 'verdict'].includes(ph) ? 'day' : 'night'; cls(root, 'ghosted', !!s && game && !s.me.alive); cls(root, 'sheeted', !!sheet);
    show(home, !s); show(lobby, ph === 'lobby'); show(end, ph === 'end'); show(top, !!s); show(dock, !!s); show(lineEl, game); show(phaseEl, game); show(clock, game && !!s?.endsAt);
    show(loadEl, !world); show(netEl, !!s && net.status === 'retrying'); show(soundB, !!s && (voice.blocked || (ctx?.state !== 'running' && voice.peers.size > 0)));
    if (!s) { show(panel, false); show(ban, false); paintTags(); return; }
    setText(phaseEl, ph === 'night' || ph === 'day' ? `${s.round}. ${PHASE[ph].toLocaleLowerCase('tr')}` : PHASE[ph] || '');
    show(roleB, game && !!s.me.role); show(emoteB, ph !== 'lobby'); emoteB.disabled = !s.me.alive && ph !== 'end' || ph === 'night'; if (emoteB.disabled) emobar.hidden = true; show(leaveB, !game); show(howB, ph === 'lobby' || ph === 'end' || game); dockOrder(ph === 'lobby');
    setText(chatB.dot, unread > 9 ? '9+' : unread || ''); show(chatB.dot, unread > 0); chatB.setAttribute('aria-label', unread ? `Sohbet, ${unread} yeni mesaj` : 'Sohbet');
    const [can, ph2] = chatState(); chatIn.disabled = !can; chatIn.placeholder = ph2; chatForm.querySelector('button').disabled = !can;
    paintMic(); paintTags(); if (ph === 'lobby') paintLobby(); if (ph === 'end') paintEnd(); if (sheet === 'players') paintPlayers();
    if (game) paintPanel(); else { show(panel, false); world?.setTargets(null, null); }
    const b = banner(s); show(ban, !!b); if (b) { const sig = JSON.stringify(b) + s.round; if (sig !== banSig) { banSig = sig; setText(banT, b.t); setText(banD, b.role ? `Rolü: ${ROLE[b.role].name}. ${b.d}` : b.d); banM.replaceChildren(b.role ? motif(b.role, 54) : ''); show(banM, !!b.role); cls(ban, 'bad', !!b.bad); ban.style.setProperty('--band', b.role ? band(ROLE[b.role].a, ROLE[b.role].b, ROLE[b.role].bg) : band('#f0c766', '#4cc3b5', '#1a3060')); } }
    if (ph === 'dawn' || ph === 'verdict') { setText(phaseEl, PHASE[ph]); if (s.me.alive) setText(lineEl, ph === 'dawn' ? 'Köy uyanıyor.' : 'Oylar sayıldı.'); }
  }

  /* ---------- sahneye aktarım ---------- */
  function feedWorld(changed) {
    if (!world || !s) return; const w = world;
    w.setPlayers(s.players.map(({ id, name, avatar, seat, bot, alive, conn, role }) => ({ id, name, avatar, seat, bot, alive, conn, role })), s.me.id); w.setMyRole(s.me.role);
    w.setPhase(s.phase, { round: s.round, last: s.last, winner: s.winner, winners: s.winners }); w.setVotes(s.phase === 'vote' || s.phase === 'verdict' ? s.votes : s.phase === 'night' && s.vampVotes ? s.vampVotes : {}); void changed;
  }
  function onPhase(from) {
    const ph = s.phase; pending = null; panelMin = false;
    sfx.scene(ph === 'dawn' || ph === 'day' || ph === 'vote' || ph === 'verdict' || (ph === 'end' && s.winner !== 'vampir') ? 'day' : 'night');
    if (from) {
      if (ph === 'night') sfx.play('howl', 0.4); if (ph === 'dawn') { sfx.play('dawn'); sfx.play(s.last?.victim ? 'death' : 'safe', 3.2); } if (ph === 'vote') sfx.play('voteStart'); if (ph === 'verdict') { sfx.play('reveal'); sfx.play(s.last?.victim ? 'death' : 'safe', 0.8); }
      if (ph === 'end') sfx.play(s.winners.includes(s.me.id) ? 'win' : 'lose', 0.5); if (ph === 'end' || ph === 'lobby' || ph === 'vote') { if (sheet && sheet !== 'chat' && sheet !== 'ask' && sheet !== 'mic') closeSheet(); }
    }
    if (ph === 'lobby') { skippedRound = 0; cardAuto = ''; cardSig = ''; } if (ph !== 'reveal' && ph !== 'lobby' && cardOpen && from === 'reveal') closeCard();
    if (ph === 'reveal' && s.me.role && cardAuto !== 'done') { cardAuto = 'done'; if (sheet) closeSheet(); openCard(Math.max(2500, Math.min(7600, s.endsAt - net.now() - 300))); }
    if ((ph === 'end' || ph === 'lobby') && cardOpen) closeCard();
    if (ph === 'vote' || ph === 'day' || ph === 'night') navigator.vibrate?.(ph === 'vote' ? [60, 60, 60] : 40);
    if (LIVE.includes(ph) || ph === 'reveal') wakeLock(); 
  }
  let lock = null; async function wakeLock() { try { if (!lock || lock.released) lock = await navigator.wakeLock?.request('screen'); } catch { /* */ } }

  net.on('welcome', (m) => { voice.start(m.id, m.iceServers); micSent = null; clearTimeout(joinTimer); });
  net.on('state', (n) => {
    const first = !s, from = s?.phase; const known = s && new Set(s.players.map((p) => p.id)); s = n;
    if (first) { screen = 'room'; setBusy(false); chatList.replaceChildren(); const u = new URL(location.href); u.hash = ''; u.searchParams.set('oda', s.room); history.replaceState(null, '', u); }
    else if (s.phase === 'lobby' && s.players.some((p) => !known.has(p.id))) sfx.play('join');
    voice.sync(s.players.filter((p) => !p.bot && p.conn && p.id !== s.me.id).map((p) => p.id), s.voice?.speakTo || [], s.players.map((p) => p.id));
    if (s.phase !== lastPhase) { const f = lastPhase; lastPhase = s.phase; onPhase(first ? '' : f); }
    sendMic(); paint(); feedWorld(); if (first) micOnEnter();
  });
  net.on('rtc', (m) => voice.onSignal(m.from, m.data));
  net.on('chat', (m) => addChat(m));
  net.on('emote', (m) => { world?.emote(m.from, m.e); const t = EMOTES.find((x) => x[0] === m.e); if (t && world?.flat) bubble(m.from, t[1]); });
  net.on('seer', (m) => { sfx.play('reveal'); if (s) toast(`${nameOf(s, m.id)} vampir${m.vampir ? '!' : ' değil.'}`, { bad: m.vampir, ms: 5000 }); });
  net.on('error', (m) => toast(String(m.msg || 'Bir şey ters gitti.'), { bad: true, icon: 'warn' }));
  net.on('fatal', (m) => goHome(String(m.msg || 'Odaya girilemedi.')));
  net.on('replaced', () => {
    voice.reset(); sfx.scene(null); closeCard(); closeSheet(); show(takenEl, true); takenEl.querySelector('button').focus();
  });
  net.on('status', () => { if (net.status !== 'open') micSent = null; paintSoon(); });

  /* ---------- döngü ---------- */
  let lastTick = -1, lastLv = 0, loud = 0;
  function frame(t) {
    requestAnimationFrame(frame); if (!s) return;
    if (t - lastLv > 50) {
      lastLv = t; const lv = voice.levels(), night = s.phase === 'night', can = new Set(s.voice?.speakTo || []); let any = 0;
      for (const p of s.players) {
        let v = lv[p.id] || 0; if (p.id === s.me.id) { if (!voice.transmitting) v = 0; } else if (voice.getPeer(p.id).muted || ((night || s.phase === 'reveal') && !can.has(p.id))) v = 0; // gece kimin konuştuğu sızmasın
        if (v > 0.12) any = 1; if (Math.abs((levels[p.id] || 0) - v) > 0.01) { levels[p.id] = v; world?.setSpeaking(p.id, v); const el = tags.get(p.id); if (el) { cls(el, 'talk', v > 0.06); el.bar.style.setProperty('--v', v.toFixed(2)); } }
      }
      micRing.style.setProperty('--v', (levels[s.me.id] || 0).toFixed(2)); if (any) loud = t; sfx.duck(t - loud < 700);
      if (s.endsAt) { const left = Math.max(0, Math.ceil((s.endsAt - net.now()) / 1000)); setText(clock, mmss(left)); cls(clock, 'low', left <= 5); if (left !== lastTick) { lastTick = left; if (left > 0 && left <= 5 && ['night', 'day', 'vote'].includes(s.phase)) sfx.play('tick'); } }
    }
    placeTags();
  }

  const takenEl = h('div.taken', { hidden: true, role: 'alertdialog', 'aria-label': 'Oyun başka sekmede açıldı' }, h('div.sheetlike', {}, h('h2', { text: 'Oyun başka sekmede açıldı' }), h('p', { text: 'Aynı anda tek sekmeden oynayabilirsin.' }),
    h('div.two', {}, btn('btn.ghost', null, 'Girişe dön', () => { show(takenEl, false); goHome(); }), btn('btn', null, 'Buradan devam et', () => { show(takenEl, false); unlock(); lastPhase = s?.phase || ''; net.takeOver(); if (cfg.mic !== false) voice.enableMic(); }))));

  /* ---------- başlat ---------- */
  root.replaceChildren(canvas, labels, home, lobby, end, top, h('div.notices', {}, netEl, soundB, ban), panel, emobar, dock, sheetEl, cardWrap, toasts, takenEl);
  setBusy(false); paintHome(); paint(); requestAnimationFrame(frame);
  // Telefon klavyesi: çekmeceyi görünen alana sığdır
  const vv = window.visualViewport, fit = () => { root.style.setProperty('--kb', Math.max(0, innerHeight - (vv?.height || innerHeight) - (vv?.offsetTop || 0)) + 'px'); world?.resize(); if (sheet === 'chat') chatScroll(); };
  vv?.addEventListener('resize', fit); addEventListener('resize', fit); addEventListener('orientationchange', () => setTimeout(fit, 250));
  if (invite) { let tok = null; try { tok = sessionStorage.getItem('vk:tok:' + linkCode); } catch { /* */ } if (tok && cfg.name) { setBusy(true, 'join'); enter(linkCode); } }
  const app = { net, voice, sfx, get world() { return world; }, get s() { return s; }, openSheet: toggleSheet, openCard, paint };
  loadWorld(canvas, { quality: cfg.quality, onProgress: (p) => { worldPct = p; loadBar.style.transform = `scaleX(${worldPct})`; } }).then((w) => { world = w; w.onPick = pick; w.resize(); if (s) feedWorld(); else w.setPhase('lobby', { round: 0 }); paint(); });
  return app;
}
