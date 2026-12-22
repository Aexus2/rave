// Pure game logic. State `s` is plain JSON. `c` is the call context:
// {now, rng, out:[{to:[ids],m,close?}], dirty:Set|"all"|null}. No I/O, no clock, no Math.random here.
import { NAMES, LINES } from "./bots.js";

const REVEAL = 8e3, NIGHT = 30e3, NIGHT_MIN = 10e3, DAWN = 8e3, VOTE = 25e3, VERDICT = 8e3;
const IDLE = 45e3, LOBBY_GONE = 15e3, HOST_GONE = 10e3, EMPTY = 600e3, BOT_DAY = 35e3;
const MSG = {
  full: "Oda dolu.", started: "Oyun başladı, bitince katılabilirsin.", nameBad: "İsim 1-16 karakter olmalı.",
  notHost: "Bunu yalnızca oda sahibi yapabilir.", badRoom: "Böyle bir oda yok.", needPlayers: "Başlamak için en az 4 oyuncu gerekli.",
  rate: "Çok hızlısın, biraz yavaşla.", bad: "Bu işlem şu anda yapılamaz.",
};
const EMOTES = ["wave", "laugh", "point", "clap", "scared", "facepalm"];
const ACTORS = ["vampir", "doktor", "kahin"];

export const errMsg = (code, msg) => ({ t: "error", code, msg: msg || MSG[code] });
export const makeCtx = (now, rng) => ({ now, rng, out: [], dirty: null });

export function createState(room, now, speed = 1) {
  s = {
    room, speed, phase: "lobby", endsAt: null, hostId: null, settings: { daySec: 90, deli: true },
    seq: 0, players: [], nightAt: 0, actAt: 0, emptyAt: now, q: [],
  };
  reset();
  return s;
}

// The room and context of the call in progress. Every exported function sets them first and nothing here is async,
// so they never outlive a call; it saves passing both through each helper (the bundle has a hard size limit).
let s, c;

// ---------- helpers ----------
const all = () => { c.dirty = "all"; };
const mark = (ids) => { if (c.dirty !== "all") { c.dirty ||= new Set(); ids.forEach(i => c.dirty.add(i)); } };
const err = (id, code, msg) => { c.out.push({ to: [id], m: errMsg(code, msg) }); };
const get = (id) => s.players.find(p => p.id === id);
const living = () => s.players.filter(p => p.alive);
const humans = () => s.players.filter(p => !p.bot && p.conn);
const inGame = () => s.phase !== "lobby" && s.phase !== "end";
const pick = (a) => a[Math.floor(c.rng() * a.length)];
const between = (a, b) => a + c.rng() * (b - a);
const isV = p => p.role === "vampir";
const botsIn = () => living().filter(p => p.bot);
const packIds = () => living().filter(isV).map(p => p.id);
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(c.rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const sys = (text) => c.out.push({ to: humans().map(p => p.id), m: { t: "chat", from: null, name: "Köy", text, chan: "sys" } });
const low = t => t.toLocaleLowerCase("tr");

export function rolesFor(n, deli) {
  const r = Array(n < 7 ? 1 : n < 10 ? 2 : 3).fill("vampir");
  r.push("doktor");
  if (n >= 5) r.push("kahin");
  if (n >= 7 && deli) r.push("deli");
  while (r.length < n) r.push("koylu");
  return r;
}

export function cleanName(v) {
  if (typeof v !== "string" || v.length > 200) return null;
  const n = v.normalize("NFC").replace(/[\p{C}\p{Zl}\p{Zp}\u115f\u3164]/gu, "").replace(/\s+/g, " ").trim();
  const l = [...n].length;
  return l >= 1 && l <= 16 ? n : null;
}

const uniqueName = name => {
  const has = n => s.players.some(p => low(p.name) === low(n));
  if (!has(name)) return name;
  for (let i = 2; ; i++) {
    const n = [...name].slice(0, 16 - ` ${i}`.length).join("").trim() + " " + i;
    if (!has(n)) return n;
  }
};

const addPlayer = (name, avatar, bot, token) => {
  const p = {
    id: "p" + ++s.seq, token, name: uniqueName(name), avatar, seat: s.players.length, bot, alive: true, conn: true,
    mic: false, micN: false, role: null, shown: false, goneAt: null, idle: false, lastP: null, seen: [],
  };
  s.players.push(p);
  return p;
};

const removePlayer = id => {
  s.players = s.players.filter(p => p.id !== id);
  s.players.forEach((p, i) => { p.seat = i; });
  s.q = s.q.filter(e => e.id !== id);
};

const fixHost = () => {
  const h = get(s.hostId);
  if (h && (h.conn || c.now < h.goneAt + HOST_GONE / s.speed)) return;
  const n = humans()[0];
  if (n) { s.hostId = n.id; all(); sys(`Yeni oda sahibi: ${n.name}`); }
};

// ---------- connection ----------
/** Returns the player, or null when an error was produced in c.err. */
export function join(state, m, token, ctx) {
  s = state; c = ctx;
  const old = typeof m.token === "string" && m.token.length > 9 && s.players.find(p => !p.bot && p.token === m.token);
  if (old) {
    if (old.conn) mark([old.id]); else { sys(`${old.name} geri döndü`); all(); }
    old.conn = true; old.goneAt = null; old.idle = false;
    s.emptyAt = null; fixHost();
    return old;
  }
  const name = cleanName(m.name);
  c.err = s.phase !== "lobby" ? "started" : s.players.length >= 12 ? "full" : !name ? "nameBad" : null;
  if (c.err) return null;
  sys(`${name} köye katıldı`);
  const p = addPlayer(name, isAvatar(m.avatar) ? m.avatar : 0, false, token);
  s.emptyAt = null; s.hostId ||= p.id; fixHost(); all();
  return p;
}
const isAvatar = a => Number.isInteger(a) && a >= 0 && a < 8;

export function disconnect(state, id, ctx) {
  s = state; c = ctx;
  const p = get(id);
  if (!p || p.bot || !p.conn) return;
  p.conn = false; p.mic = p.micN = false; p.goneAt = c.now;
  if (!humans().length) s.emptyAt = c.now;
  if (s.phase !== "lobby") sys(`${p.name} bağlantısı koptu`);
  all();
}

// ---------- messages ----------
export function handle(state, id, m, ctx) {
  s = state; c = ctx;
  const p = get(id), P = s.phase;
  if (!p) return;
  const bad = msg => err(id, "bad", msg);
  const isTarget = t => typeof t === "string" && !!get(t)?.alive;
  if (["addBot", "kick", "settings", "start", "restart"].includes(m.t)) {
    if (s.hostId !== id) return err(id, "notHost");
    if (m.t === "restart") return P === "end" ? toLobby() : bad();
    if (m.t !== "kick" ? P !== "lobby" : inGame()) return err(id, "started");
  }
  switch (m.t) {
    case "leave":
      if (P !== "lobby") { p.idle = true; return all(); }
      removePlayer(id); sys(`${p.name} ayrıldı`);
      if (s.hostId === id) s.hostId = humans()[0]?.id || null;
      if (!humans().length) s.emptyAt = c.now;
      return all();
    case "avatar":
      if (P !== "lobby" || !isAvatar(m.avatar)) return bad();
      p.avatar = m.avatar; return all();
    case "addBot": {
      if (s.players.length >= 12) return err(id, "full");
      const free = NAMES.filter(n => !s.players.some(q => q.name === n));
      const used = a => s.players.filter(q => q.avatar === a).length;
      const av = shuffle([0, 1, 2, 3, 4, 5, 6, 7]).sort((a, b) => used(a) - used(b))[0];
      const b = addPlayer(pick(free), av, true, null);
      if (c.rng() < .5) plan(b.id, "say", 900, 3000, "hello");
      return all();
    }
    case "kick": {
      const k = get(m.id);
      if (!k || k.id === id) return bad();
      removePlayer(k.id);
      if (!k.bot) { c.out.push({ to: [k.id], m: { t: "kicked" }, close: true }); sys(`${k.name} odadan çıkarıldı`); }
      return all();
    }
    case "settings": {
      const d = m.daySec, e = m.deli;
      if ((d !== undefined && !Number.isFinite(d)) || (e !== undefined && typeof e !== "boolean")) return bad();
      if (d !== undefined) s.settings.daySec = Math.min(240, Math.max(45, Math.round(d)));
      if (e !== undefined) s.settings.deli = e;
      return all();
    }
    case "start": return s.players.length < 4 ? err(id, "needPlayers") : start();
    case "act": return P === "night" && p.alive && isTarget(m.target) ? act(p, m.target) : bad();
    case "vote":
      if (P !== "vote" || !p.alive || (m.target !== "skip" && !isTarget(m.target))) return bad();
      return vote(p, m.target);
    case "skip":
      if (P !== "day" || !p.alive) return bad();
      if (!s.skips.includes(id)) { s.skips.push(id); all(); }
      return;
    case "chat": {
      if (typeof m.text !== "string" || m.text.length > 200) return bad();
      const text = m.text.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, " ").trim();
      if (!text) return bad();
      if (P === "night" && p.alive && !isV(p)) return bad("Gece konuşamazsın, herkes uyuyor.");
      const chan = say(p, text);
      if (chan === "all") hear(p, text);
      return;
    }
    case "emote":
      if (P === "night" || !p.alive || !EMOTES.includes(m.e)) return bad();
      return emote(p, m.e);
    case "rtc": {
      const q = get(m.to);
      if (!q && typeof m.to === "string") return; // left the room a moment ago
      if (!q || q.bot || q.id === id || m.data == null || JSON.stringify(m.data).length > 16384) return bad();
      if (q.conn) c.out.push({ to: [q.id], m: { t: "rtc", from: id, data: m.data } });
      return;
    }
    case "mic":
      if (typeof m.on !== "boolean") return bad();
      if (p.mic === m.on) return;
      p.mic = m.on;
      // Un-muting at night would point at the vampires, so others see it only from dawn.
      if (P !== "night") { p.micN = m.on; return all(); }
      return mark(nightPeers(p));
    default: return bad();
  }
}

const nightPeers = (p) => !p.alive ? s.players.filter(q => !q.alive).map(q => q.id) : isV(p) ? packIds() : [p.id];
const emote = (p, e) => c.out.push({ to: humans().map(q => q.id), m: { t: "emote", from: p.id, e } });

const say = (p, text) => {
  const night = s.phase === "night";
  const chan = !p.alive && s.phase !== "end" ? "dead" : night ? "vampir" : "all";
  const to = humans().filter(q => chan === "all" || (chan === "dead" ? !q.alive : q.alive && isV(q))).map(q => q.id);
  c.out.push({ to, m: { t: "chat", from: p.id, name: p.name, text, chan } });
  return chan;
};

// ---------- phases ----------
const go = (phase, ms) => {
  s.phase = phase; s.endsAt = ms == null ? null : Math.round(c.now + ms / s.speed); s.q = [];
  s.players.forEach(p => { p.micN = p.mic; });
  all();
};

const reset = () => {
  s.round = 0; s.acts = {}; s.votes = {}; s.skips = []; s.last = null; s.winner = null; s.winners = [];
  s.mem = { heat: {}, claims: [], trust: [], used: s.mem?.used || [] };
  s.players.forEach(p => { p.alive = true; p.role = null; p.shown = false; p.lastP = null; p.seen = []; });
};

const start = () => {
  reset();
  const r = shuffle(rolesFor(s.players.length, s.settings.deli));
  s.players.forEach((p, i) => { p.role = r[i]; });
  go("reveal", REVEAL);
};

const toLobby = () => {
  s.players.filter(p => !p.conn).forEach(p => removePlayer(p.id));
  reset(); go("lobby", null);
};

const toNight = () => {
  s.round++; s.acts = {}; s.votes = {}; s.skips = [];
  go("night", NIGHT);
  s.nightAt = s.actAt = c.now;
  for (const p of s.players) if (p.bot) {
    if (!p.alive) { if (c.rng() < .25) plan(p.id, "say", 2000, 9000, "dead"); }
    else if (ACTORS.includes(p.role)) plan(p.id, "act", 2500, 9000);
  }
};

const act = (p, target) => {
  const t = get(target), r = p.role, deny = m => err(p.id, "bad", m);
  if (!ACTORS.includes(r)) return deny("Bu gece yapacak bir işin yok, uyu.");
  if (r === "vampir" && isV(t)) return deny("Kendi türünden birini seçemezsin.");
  if (r === "doktor" && p.lastP === target) return deny("Aynı kişiyi üst üste iki gece koruyamazsın.");
  if (r === "kahin" && (s.acts[p.id] || t === p)) return deny();
  if (s.acts[p.id] === target) return;
  s.acts[p.id] = target; s.actAt = c.now;
  if (r === "kahin") {
    p.seen = p.seen.filter(x => x.id !== target).concat({ id: target, vampir: isV(t) });
    c.out.push({ to: [p.id], m: { t: "seer", id: target, vampir: isV(t) } });
  }
  mark(r === "vampir" ? packIds() : [p.id]);
};

const tally = (votes) => { const n = {}; for (const v of Object.values(votes)) n[v] = (n[v] || 0) + 1; return n; };
const waited = (p) => p.alive && (p.bot || !p.idle);

// When the current phase really ends. Nights may end early, and only the server knows.
const phaseDue = () => {
  if (s.phase !== "night") return s.endsAt;
  const ready = s.players.every(p => !waited(p) || !ACTORS.includes(p.role) || s.acts[p.id]);
  // Leave the last actor (often the seer) a moment to read the result.
  return ready ? Math.min(s.endsAt, Math.max(s.nightAt + NIGHT_MIN / s.speed, s.actAt + 2500 / s.speed)) : s.endsAt;
};

const toDawn = () => {
  const picks = {}; let saved = null;
  for (const p of s.players) if (p.alive) {
    const a = s.acts[p.id];
    if (isV(p) && a) picks[p.id] = a;
    if (p.role === "doktor") saved = p.lastP = a || null;
  }
  const n = tally(picks), max = Math.max(0, ...Object.values(n));
  const v = max ? pick(Object.keys(n).filter(k => n[k] === max)) : null;
  finish("night", v && v !== saved ? get(v) : null);
  s.acts = {};
  go("dawn", DAWN);
  react(s.last.victim ? "death" : "nodeath");
};

const finish = (kind, p) => {
  if (p) { p.alive = false; p.shown = true; }
  s.last = { kind, victim: p ? p.id : null, role: p ? p.role : null, saved: false };
};

export function winnerOf(state) {
  s = state;
  const a = living(), v = a.filter(isV).length;
  if (s.last?.kind === "vote" && s.last.role === "deli") return "deli";
  return !v ? "koy" : v >= a.length - v ? "vampir" : null;
}

const next = () => {
  const P = s.phase;
  if (P === "reveal") return toNight();
  if (P === "night") return toDawn();
  if (P === "day") {
    s.votes = {}; go("vote", VOTE);
    for (const p of living()) if (p.bot) plan(p.id, "vote", 2500, 13000);
    return;
  }
  if (P === "vote") {
    const n = tally(s.votes), skip = n.skip || 0; delete n.skip;
    const max = Math.max(0, ...Object.values(n)), top = Object.keys(n).filter(k => n[k] === max);
    const v = max > skip && top.length === 1 ? get(top[0]) : null;
    finish("vote", v); learn(v);
    go("verdict", VERDICT);
    return react(!v ? "hangno" : isV(v) ? "hang1" : "hang0");
  }
  const w = winnerOf(s);                                   // after dawn or verdict
  if (w) {
    s.winner = w;
    s.winners = (w === "deli" ? [get(s.last.victim)]
      : s.players.filter(p => w === "vampir" ? isV(p) : !isV(p) && p.role !== "deli")).map(p => p.id);
    s.votes = {}; go("end", null);
    shuffle(s.players.filter(p => p.bot)).slice(0, 3).forEach((p, i) =>
      plan(p.id, "say", 1000 + i * 2200, 2800 + i * 2200, s.winners.includes(p.id) ? "win" : "lose"));
    return;
  }
  if (P === "verdict") return toNight();
  s.skips = [];
  const alone = !living().some(p => !p.bot && !p.idle), ms = Math.min(s.settings.daySec * 1e3, alone ? BOT_DAY : 1e9);
  go("day", ms);
  const bots = shuffle(botsIn()), lines = Math.min(bots.length * 2 + 1, 12);
  for (let i = 0, t = 1200; bots.length && i < lines && t < ms - 4000; i++, t += between(2600, 7000))
    plan(bots[i % bots.length].id, c.rng() < .1 ? "emote" : "say", t, t + 1200);
};

const vote = (p, target) => {
  if (s.votes[p.id] === target) return;
  s.votes[p.id] = target; all(); checkVotes();
};
const checkVotes = () => {
  const e = Math.round(c.now + 3000 / s.speed);
  if (!s.voteDone && s.players.every(p => !waited(p) || s.votes[p.id])) { s.voteDone = true; if (e < s.endsAt) { s.endsAt = e; all(); } }
};

const skips = () => {
  const h = living().filter(p => !p.bot && !p.idle);
  return { count: h.filter(p => s.skips.includes(p.id)).length, need: Math.floor(h.length / 2) + 1 };
};

// ---------- clock ----------
const missing = () => s.players.filter(p => !p.bot && !p.conn && !p.idle && s.phase !== "end");
const goneLimit = () => (s.phase === "lobby" ? LOBBY_GONE : IDLE) / s.speed;

/** Epoch ms of the earliest scheduled event, or null. */
export function nextAt(state) {
  s = state;
  const t = s.q.map(e => e.at);
  if (s.endsAt) t.push(phaseDue());
  for (const p of missing()) t.push(p.goneAt + goneLimit());
  const h = get(s.hostId);
  if (h && !h.conn && humans().length) t.push(h.goneAt + HOST_GONE / s.speed);
  if (s.emptyAt != null) t.push(s.emptyAt + EMPTY / s.speed);
  return t.length ? Math.ceil(Math.min(...t)) : null;
}

/** Runs everything that is due. Returns true when the room must be deleted. */
export function tick(state, ctx) {
  s = state; c = ctx;
  for (let i = 0; i < 200; i++) {
    if (s.emptyAt != null && c.now >= s.emptyAt + EMPTY / s.speed) return true;
    for (const p of missing()) if (c.now >= p.goneAt + goneLimit()) {
      if (s.phase === "lobby") { removePlayer(p.id); sys(`${p.name} ayrıldı`); } else p.idle = true;
      all();
    }
    if (humans().length) fixHost();
    if (s.phase !== "vote") s.voteDone = false; else checkVotes();
    const sk = skips();
    if (s.phase === "day" && sk.count >= sk.need) { next(); continue; }
    const end = phaseDue() || Infinity;
    const e = s.q.reduce((a, b) => (!a || b.at < a.at ? b : a), null);
    if (e && e.at <= c.now && e.at <= end) { s.q.splice(s.q.indexOf(e), 1); runBot(e); }
    else if (end <= c.now) next();
    else return false;
  }
  return false;
}

// ---------- view ----------
export function view(state, id, now) {
  s = state;
  const me = get(id), P = s.phase, end = P === "end", night = P === "night", vamp = isV(me);
  const hum = humans().filter(p => p.id !== id);
  const to = P === "lobby" || end ? hum : P === "reveal" ? []
    : !me.alive ? hum.filter(p => !p.alive) : !night ? hum : vamp ? hum.filter(p => p.alive && isV(p)) : [];
  const peers = night ? nightPeers(me) : [];
  const packVotes = night && vamp && me.alive ? Object.fromEntries(packIds().filter(i => s.acts[i]).map(i => [i, s.acts[i]])) : null;
  return {
    room: s.room, phase: P, round: s.round, endsAt: s.endsAt, now, hostId: s.hostId, settings: s.settings,
    players: s.players.map(p => ({
      id: p.id, name: p.name, avatar: p.avatar, seat: p.seat, bot: p.bot, alive: p.alive, conn: p.conn,
      mic: night && p !== me && !peers.includes(p.id) ? p.micN : p.mic,
      role: p === me || p.shown || end || (vamp && isV(p)) ? p.role : null,
    })),
    me: { id, role: me.role, alive: me.alive, acted: s.acts[id] || null, lastProtected: me.lastP, seen: me.seen },
    votes: P === "vote" || P === "verdict" ? s.votes : {}, vampVotes: packVotes,
    skips: P === "day" ? { ...skips(), mine: s.skips.includes(id) } : { count: 0, need: 0 }, last: s.last,
    voice: { speakTo: to.map(p => p.id) }, winner: s.winner, winners: s.winners,
  };
}

// ---------- bots ----------
// Bots only use what a player in their seat would know: own role, own results, the pack, and public talk/votes (s.mem).
const plan = (id, k, a, b, cat, by) => {
  if (s.q.length < 40) s.q.push({ at: Math.round(c.now + between(a, b) / s.speed), k, id, cat, by });
};

const react = cat => {
  shuffle(botsIn()).slice(0, c.rng() < .3 ? 1 : 2)
    .forEach((p, i) => plan(p.id, "say", 1300 + i * 2300, 2800 + i * 2300, cat));
};

const line = (cat, v = {}) => {
  // Least recently used line first; shuffling breaks ties among the unused ones.
  const ok = i => !/\{a\}/.test(LINES[cat][i]) || v.a, used = k => s.mem.used.lastIndexOf(k);
  const k = shuffle(LINES[cat].map((_, i) => i).filter(ok)).map(i => cat + i).sort((a, b) => used(a) - used(b))[0];
  s.mem.used = s.mem.used.concat(k).slice(-60);
  return LINES[cat][+k.slice(cat.length)].replace(/\{(\w)\}/g, (_, x) => v[x]?.name ?? "");
};

const heatUp = (id, n) => { s.mem.heat[id] = Math.max(-2, Math.min(5, (s.mem.heat[id] || 0) + n)); };

// Public accusation: raises suspicion, and an accused bot answers back.
const accuse = (by, t, n) => {
  heatUp(t.id, n);
  if (t.bot && t.alive && s.phase === "day" && !s.q.some(e => e.id === t.id && e.cat) && c.rng() < .65) plan(t.id, "say", 1800, 4500, "def", by.id);
};

const claim = (by, t) => {
  s.mem.claims.push({ by: by.id, id: t.id });
  accuse(by, t, 1);
  const o = living().filter(p => p.bot && p !== by && p !== t);
  if (o.length) plan(pick(o).id, "say", 2500, 5500, "trust", by.id);
};

// What a human says in the open: names, accusations, claims.
const hear = (p, text) => {
  if (s.phase === "end" || s.phase === "lobby") return;
  const words = low(text).split(/[^\p{L}\p{N}]+/u), others = living().filter(q => q !== p);
  const hit = others.filter(q => low(q.name).split(" ").some(w => w.length > 2
    && others.filter(o => low(o.name).split(" ").includes(w)).length === 1 && words.some(x => x.startsWith(w))));
  const l = words.join(" "), t = hit[0];
  if (t && s.phase !== "reveal") {
    if (/değil|masum|temiz|güven|kefil/.test(l)) heatUp(t.id, -1);
    else if (/kahinim|kahin benim|ben kahin/.test(l) && /vampir/.test(l)) return claim(p, t);
    else if (/vampir|şüphe|yalan|katil|suçlu|oy|asalım|atalım|garip|sessiz|neden|niye|neredey/.test(l)) return accuse(p, t, 1.5);
  }
  const b = hit.find(q => q.bot) || (c.rng() < .3 && pick(others.filter(q => q.bot)));
  if (b && s.phase === "day" && s.q.length < 20) plan(b.id, "say", 1500, 4000, "reply");
};

// After a lynching everybody re-evaluates who pushed for it.
const learn = v => {
  s.mem.heat = Object.fromEntries(Object.entries(s.mem.heat).map(([k, x]) => [k, x * .5]));
  if (!v) return;
  const good = isV(v);
  for (const [k, t] of Object.entries(s.votes)) if (t === v.id) heatUp(k, good ? -.7 : .4); else if (good) heatUp(k, .8);
  for (const x of s.mem.claims) if (x.id === v.id) { if (good) s.mem.trust.push(x.by); else heatUp(x.by, 5); }
  s.mem.claims = s.mem.claims.filter(x => x.id !== v.id && (good || get(x.by)?.alive));
};

const score = (b, t) => {
  const k = b.seen.find(x => x.id === t.id);
  if (k) return k.vampir ? 50 : -50;
  if (isV(b) && isV(t)) return -20;
  const n = Object.values(s.votes).filter(v => v === t.id).length, m = s.mem;
  let r = (m.heat[t.id] || 0) * .8 + n * .6 + c.rng() * 3;
  if (m.trust.includes(t.id)) r -= 8;
  for (const x of m.claims) {
    const dead = !get(x.by)?.alive;                     // a seer killed at night was probably telling the truth
    if (x.id === t.id && x.by !== b.id) r += m.trust.includes(x.by) || dead ? 12 : 5;
    if (x.by === t.id) r += x.id === b.id ? 6 : -1;
  }
  return r;
};

const suspect = b => {
  let best = null, top = -10;
  for (const t of living()) if (t !== b) { const x = score(b, t); if (x > top) { top = x; best = t; } }
  return best && { t: best, x: top };
};

const botAct = b => {
  const others = living().filter(p => p !== b), m = s.mem;
  const weigh = (a, f) => { const w = a.map(f); let x = c.rng() * w.reduce((p, q) => p + q, 0); return a.find((_, i) => (x -= w[i]) < 0) || a[0]; };
  const known = t => m.trust.includes(t.id) || m.claims.some(x => x.by === t.id);
  if (isV(b)) {
    const pre = packIds().map(i => s.acts[i]).filter(Boolean);
    const follow = pre.length && c.rng() < .8;
    const t = follow ? get(pick(pre)) : weigh(others.filter(p => !isV(p)), p => known(p) ? 4 : (m.heat[p.id] || 0) > 1.5 ? .5 : 1);
    act(b, t.id);
    if (packIds().length > 1 && c.rng() < .7) say(b, line(follow ? "nightok" : "night", { t }));
  } else if (b.role === "doktor") act(b, weigh(living().filter(p => p.id !== b.lastP), p => known(p) ? 7 : p === b ? 1.5 : 1).id);
  else {
    const fresh = others.filter(p => !b.seen.some(x => x.id === p.id));
    act(b, weigh(fresh.length ? fresh : others, p => 1 + Math.max(0, m.heat[p.id] || 0)).id);
  }
};

const runBot = e => {
  const b = get(e.id), P = s.phase;
  if (!b) return;
  if (e.k === "act") { if (b.alive && !s.acts[b.id]) botAct(b); return; }
  if (e.k === "emote") return emote(b, pick(EMOTES));
  if (e.k === "vote") {
    const x = suspect(b), skip = !x || x.x < (s.round === 1 ? 2 : 1.2);
    vote(b, skip ? "skip" : x.t.id);
    if (c.rng() < .25) say(b, line(skip ? "voteskip" : "vote", { t: x?.t }));
    return;
  }
  const d = s.last?.victim && get(s.last.victim), a = e.by && get(e.by), mem = s.mem;
  let cat = e.cat, t = null;
  if (cat === "dead" ? b.alive : inGame() && !b.alive) return;
  if (cat === "trust") { t = get(mem.claims.find(x => x.by === e.by)?.id); if (!t || t === b) return; }
  if (cat === "def" && mem.claims.some(x => x.by === e.by && x.id === b.id)) cat = "counter";
  if (!cat) {                                              // free talk during the day
    const hit = b.seen.find(x => x.vampir && get(x.id)?.alive), ok = b.seen.find(x => !x.vampir && (mem.heat[x.id] || 0) > 1 && get(x.id)?.alive);
    const mine = mem.claims.some(x => x.by === b.id), r = c.rng();
    if (hit && !mine) { t = get(hit.id); cat = "claim"; }
    else if (ok && r < .6) { t = get(ok.id); cat = "clear"; heatUp(t.id, -1.5); }
    else if (isV(b) && !mine && s.round > 1 && r < .05) { t = pick(living().filter(p => !isV(p))); cat = "claim"; }
    else if (b.role === "deli" && r < .2) { cat = "deli"; heatUp(b.id, .7); }
    else if (r < .65) {
      t = suspect(b)?.t;
      cat = t && (mem.heat[t.id] || 0) >= 1 && c.rng() < .7 ? "agree" : "acc";
    } else cat = "chat";
  }
  const text = line(cat, { t, d, a });
  if (!text) return;
  say(b, text);
  if (P !== "day") return;
  if (cat === "claim") claim(b, t);
  else if (cat === "acc" || cat === "agree") accuse(b, t, 1);
  else if (cat === "counter") accuse(b, a, 1);
};
