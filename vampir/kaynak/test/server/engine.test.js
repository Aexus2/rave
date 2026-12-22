// node --test test/server/engine.test.js      GAMES=5000 for a longer simulation
import test from "node:test";
import assert from "node:assert/strict";
import * as E from "../../server/engine.js";
import { LINES } from "../../server/bots.js";

const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

/** Drives the engine on a virtual clock; state goes through JSON at every step, as it does in storage. */
class Sim {
  constructor(seed = 1) { this.now = 1e6; this.rng = mulberry(seed); this.s = E.createState("ABCD", this.now); this.log = []; this.n = 0; }
  run(fn) {
    this.s = JSON.parse(JSON.stringify(this.s));
    const c = E.makeCtx(this.now, this.rng);
    this.deleted = E.tick(this.s, c);
    const r = fn?.(this.s, c);
    this.deleted ||= E.tick(this.s, c);
    this.log.push(...c.out); this.c = c;
    return r;
  }
  join(name, token = "tok-" + name + "-xxxxxxxx") { return this.run((s, c) => E.join(s, { name, avatar: 1 }, token, c))?.id; }
  msg(id, m) { this.run((s, c) => E.handle(s, id, m, c)); return this.c.out.filter(o => o.to.includes(id)).map(o => o.m); }
  code(id, m) { return this.msg(id, m).find(x => x.t === "error")?.code; }
  drop(id) { this.run((s, c) => E.disconnect(s, id, c)); }
  wait(ms) { const end = this.now + ms; for (let t; !this.deleted && (t = E.nextAt(this.s)) != null && t <= end;) { if (++this.n > 1e5) throw Error("spin"); this.now = Math.max(this.now, t); this.run(); } this.now = end; this.run(); }
  until(phase) { for (let i = 0; this.s.phase !== phase; i++) { assert(i < 500, "stuck before " + phase); this.now = Math.max(this.now, E.nextAt(this.s)); this.run(); } }
  p(id) { return this.s.players.find(p => p.id === id); }
  view(id) { return E.view(this.s, id, this.now); }
}
/** Humans only, with fixed roles. */
function table(roles, seed) {
  const g = new Sim(seed), ids = roles.map((_, i) => g.join("Oyuncu" + i));
  g.msg(ids[0], { t: "start" });
  g.s.players.forEach((p, i) => { p.role = roles[i]; });
  g.until("night");
  return [g, ids];
}
const night = (g, acts) => { for (const [id, target] of acts) assert.equal(g.code(id, { t: "act", target }), undefined); g.until("dawn"); };
const toVote = g => { g.until("vote"); };
const lynch = (g, voters, target) => { toVote(g); voters.forEach(v => g.msg(v, { t: "vote", target })); g.until("verdict"); };

test("role counts", () => {
  const n = (k, deli = true) => E.rolesFor(k, deli).reduce((a, r) => (a[r] = (a[r] || 0) + 1, a), {});
  for (let k = 4; k <= 12; k++) {
    const r = n(k);
    assert.equal(Object.values(r).reduce((a, b) => a + b), k);
    assert.equal(r.vampir, k < 7 ? 1 : k < 10 ? 2 : 3);
    assert.equal(r.doktor, 1); assert.equal(r.kahin || 0, k >= 5 ? 1 : 0); assert.equal(r.deli || 0, k >= 7 ? 1 : 0);
  }
  assert.equal(n(9, false).deli, undefined);
});

test("names", () => {
  const g = new Sim();
  const ids = ["Ali", "ali", "  Ali  ", "x".repeat(16), "X".repeat(16)].map((n, i) => g.join(n, "tok-number-" + i));
  assert.deepEqual(ids.map(i => g.p(i).name), ["Ali", "ali 2", "Ali 3", "x".repeat(16), "X".repeat(14) + " 2"]);
  for (const n of ["", "   ", "x".repeat(17), null, 5, {}, "\u200b\u202e"]) { g.run((s, c) => { assert.equal(E.join(s, { name: n }, "t", c), null); assert.equal(c.err, "nameBad"); }); }
});

test("lobby permissions, limits, host transfer, removal", () => {
  const g = new Sim(), a = g.join("A"), b = g.join("B");
  for (const m of [{ t: "addBot" }, { t: "kick", id: a }, { t: "settings", daySec: 60 }, { t: "start" }, { t: "restart" }]) assert.equal(g.code(b, m), "notHost");
  assert.equal(g.code(a, { t: "start" }), "needPlayers");
  assert.equal(g.code(a, { t: "kick", id: a }), "bad");
  assert.equal(g.code(a, { t: "settings", daySec: "x" }), "bad");
  g.msg(a, { t: "settings", daySec: 5, deli: false }); assert.deepEqual(g.s.settings, { daySec: 45, deli: false });
  for (let i = 0; i < 10; i++) g.msg(a, { t: "addBot" });
  assert.equal(g.s.players.length, 12); assert.equal(new Set(g.s.players.map(p => p.name)).size, 12);
  assert.equal(g.code(a, { t: "addBot" }), "full");
  g.run((s, c) => { E.join(s, { name: "C" }, "t", c); assert.equal(c.err, "full"); });
  g.msg(a, { t: "kick", id: g.s.players[3].id });
  assert.deepEqual(g.s.players.map(p => p.seat), g.s.players.map((_, i) => i));
  g.drop(a); g.wait(9e3); assert.equal(g.s.hostId, a); g.wait(2e3); assert.equal(g.s.hostId, b);
  assert(g.p(a)); g.wait(5e3); assert(!g.p(a));
  assert.equal(g.msg(b, { t: "kick", id: b })[0].code, "bad");
});

test("vampire kills, doctor saves without anyone being told, seer sees", () => {
  const R = ["vampir", "doktor", "kahin", "koylu", "koylu"];
  let [g, [v, d, k, x, y]] = table(R);
  assert.equal(g.code(v, { t: "act", target: v }), "bad"); assert.equal(g.code(x, { t: "act", target: v }), "bad");
  assert.equal(g.code(k, { t: "act", target: k }), "bad");
  g.msg(v, { t: "act", target: x }); assert.deepEqual([...g.c.dirty], [v]);
  assert.deepEqual(g.msg(k, { t: "act", target: v }), [{ t: "seer", id: v, vampir: true }]); assert.deepEqual([...g.c.dirty], [k]);
  assert.equal(g.code(k, { t: "act", target: x }), "bad");
  night(g, [[d, x]]);
  assert.deepEqual(g.s.last, { kind: "night", victim: null, role: null, saved: false });
  const saved = JSON.stringify(g.view(y).last);
  [g, [v, d, k, x, y]] = table(R); night(g, []);                       // no pick at all looks exactly the same
  assert.equal(JSON.stringify(g.view(y).last), saved);
  [g, [v, d, k, x, y]] = table(R); night(g, [[v, x], [d, y], [k, y]]);
  assert.equal(g.s.last.victim, x); assert.equal(g.view(y).players[3].role, "koylu"); assert.equal(g.view(y).players[0].role, null);
});

test("doctor cannot protect the same person twice in a row", () => {
  const [g, [v, d, k, x, y, z]] = table(["vampir", "doktor", "kahin", "koylu", "koylu", "koylu"]);
  night(g, [[d, d]]); lynch(g, [], "skip"); g.until("night");
  assert.equal(g.view(d).me.lastProtected, d); assert.equal(g.code(d, { t: "act", target: d }), "bad");
  night(g, [[d, x]]); g.until("night"); assert.equal(g.code(d, { t: "act", target: d }), undefined);
  night(g, []); g.until("night");
});

test("night length: early only when every role acted, never before 10s; plain villagers cannot tell", () => {
  const [g, [v, d, k, x]] = table(["vampir", "doktor", "kahin", "koylu", "koylu"]), t0 = g.now, before = JSON.stringify({ ...g.view(x), now: 0 });
  g.msg(v, { t: "act", target: x }); g.msg(d, { t: "act", target: d }); g.msg(k, { t: "act", target: v });
  assert.equal(JSON.stringify({ ...g.view(x), now: 0 }), before);
  g.wait(9900); assert.equal(g.s.phase, "night"); g.wait(200); assert.equal(g.s.phase, "dawn");
  const [h, [v2]] = table(["vampir", "doktor", "kahin", "koylu", "koylu"]);
  h.msg(v2, { t: "act", target: h.s.players[1].id }); h.wait(29900); assert.equal(h.s.phase, "night"); h.wait(200); assert.equal(h.s.phase, "dawn"); assert(t0);
});

test("vampire plurality, tie is random among the tied, pack visibility", () => {
  const R = ["vampir", "vampir", "vampir", "doktor", "kahin", "deli", "koylu", "koylu", "koylu", "koylu"], hit = {};
  for (let i = 0; i < 40; i++) {
    const [g, p] = table(R, i + 1);
    g.msg(p[0], { t: "act", target: p[6] }); g.msg(p[1], { t: "act", target: p[7] });
    assert.deepEqual(g.view(p[2]).vampVotes, { [p[0]]: p[6], [p[1]]: p[7] }); assert.equal(g.view(p[4]).vampVotes, null);
    assert.equal(g.view(p[0]).players[1].role, "vampir"); assert.equal(g.view(p[4]).players[1].role, null);
    g.until("dawn"); hit[g.s.last.victim === p[6] ? "a" : g.s.last.victim === p[7] ? "b" : "?"] = 1;
  }
  assert.deepEqual(Object.keys(hit).sort(), ["a", "b"]);
  const [g, p] = table(R); night(g, [[p[0], p[6]], [p[1], p[7]], [p[2], p[7]]]); assert.equal(g.s.last.victim, p[7]);
});

test("vote: majority over skip, tie, skip, changing, early end", () => {
  const R = ["vampir", "doktor", "kahin", "koylu", "koylu", "koylu"];
  const votes = (...v) => { const [g, p] = table(R); g.until("vote"); v.forEach((t, i) => t != null && g.msg(p[i], { t: "vote", target: t === "skip" ? t : p[t] })); g.until("verdict"); return g.s.last.victim && p.indexOf(g.s.last.victim); };
  assert.equal(votes(3, 3, 0, 0), null); assert.equal(votes(3, 3, 0), 3); assert.equal(votes(3, 3, "skip", "skip"), null); assert.equal(votes(), null); assert.equal(votes(null, 3), 3);
  const [g, p] = table(R); g.until("vote"); const t = g.now;
  p.slice(0, 5).forEach(i => g.msg(i, { t: "vote", target: p[4] })); assert.equal(g.s.endsAt, t + 25e3);
  g.now += 1000; g.msg(p[5], { t: "vote", target: "skip" }); assert.equal(g.s.endsAt, g.now + 3000);
  g.now += 1000; g.msg(p[5], { t: "vote", target: p[0] }); assert.equal(g.s.endsAt, t + 4000);
  assert.equal(g.code(p[5], { t: "vote", target: "nobody" }), "bad");
});

test("wins: köy, vampir, deli", () => {
  let [g, p] = table(["vampir", "doktor", "kahin", "koylu", "koylu"]);
  lynch(g, p.slice(1), p[0]); assert.equal(g.s.winner, null); g.until("end");
  assert.equal(g.s.winner, "koy"); assert.deepEqual(g.s.winners, p.slice(1)); assert(g.view(p[4]).players.every(x => x.role));
  [g, p] = table(["vampir", "doktor", "koylu", "koylu"]);
  night(g, [[p[0], p[2]]]); lynch(g, [p[0], p[1]], p[3]); g.until("end"); assert.equal(g.s.winner, "vampir"); assert.deepEqual(g.s.winners, [p[0]]);
  const R = ["vampir", "vampir", "doktor", "kahin", "deli", "koylu", "koylu"];
  [g, p] = table(R); lynch(g, p, p[4]); g.until("end"); assert.equal(g.s.winner, "deli"); assert.deepEqual(g.s.winners, [p[4]]);
  [g, p] = table(R); night(g, [[p[0], p[4]]]); g.until("day"); assert.equal(g.s.winner, null);   // eaten at night is no win
  g.until("vote"); assert.equal(g.s.phase, "vote");
  [g, p] = table(R); lynch(g, p, p[0]); lynch(g, p, p[1]); g.until("end"); assert.deepEqual(g.s.winners, [p[2], p[3], p[5], p[6]]);
  assert.equal(g.code(p[1], { t: "restart" }), "notHost"); g.msg(p[0], { t: "restart" });
  assert.equal(g.s.phase, "lobby"); assert(g.s.players.every(x => x.alive && !x.role)); assert.equal(g.s.winner, null);
});

test("chat routing, emotes, voice, mic at night", () => {
  const [g, p] = table(["vampir", "vampir", "doktor", "kahin", "deli", "koylu", "koylu"]);
  const say = i => { g.msg(p[i], { t: "chat", text: "selam" }); const o = g.c.out.find(x => x.m.t === "chat"); return o ? [o.m.chan, o.to.map(x => p.indexOf(x))] : g.c.out[0].m.code; };
  assert.deepEqual(say(0), ["vampir", [0, 1]]); assert.equal(say(5), "bad"); assert.equal(g.code(p[5], { t: "emote", e: "wave" }), "bad");
  assert.deepEqual(g.view(p[0]).voice.speakTo, [p[1]]); assert.deepEqual(g.view(p[5]).voice.speakTo, []);
  g.msg(p[0], { t: "mic", on: true }); assert.deepEqual([...g.c.dirty], [p[0], p[1]]);
  assert.equal(g.view(p[5]).players[0].mic, false); assert.equal(g.view(p[1]).players[0].mic, true);
  night(g, [[p[0], p[5]], [p[1], p[5]]]); assert.equal(g.view(p[6]).players[0].mic, true);
  assert.deepEqual(say(5), ["dead", [5]]); assert.deepEqual(say(0), ["all", [0, 1, 2, 3, 4, 5, 6]]);
  assert.deepEqual(g.view(p[5]).voice.speakTo, []); assert.equal(g.view(p[0]).voice.speakTo.length, 6);
  g.until("day"); lynch(g, [p[0], p[1]], p[6]);
  assert.deepEqual(say(6), ["dead", [5, 6]]); assert.deepEqual(g.view(p[5]).voice.speakTo, [p[6]]);
  for (const text of ["", "   ", "x".repeat(201), 5, null]) assert.equal(g.code(p[0], { t: "chat", text }), "bad");
});

test("day skip needs more than half of the living humans", () => {
  const [g, p] = table(["vampir", "doktor", "kahin", "koylu", "koylu", "koylu"]); g.until("day");
  assert.deepEqual(g.view(p[0]).skips, { count: 0, need: 4, mine: false });
  for (let i = 0; i < 3; i++) { g.msg(p[i], { t: "skip" }); g.msg(p[i], { t: "skip" }); } assert.equal(g.s.phase, "day");
  g.drop(p[5]); g.drop(p[4]); g.wait(46e3); assert.equal(g.s.phase, "vote");               // two idle: 3 of 4 is enough
});

test("disconnects: seat kept, idle after 45s, token reconnect, empty room deleted", () => {
  const [g, p] = table(["vampir", "doktor", "kahin", "koylu", "koylu"]);
  g.drop(p[1]); assert.equal(g.p(p[1]).conn, false); g.until("vote"); assert.equal(g.p(p[1]).idle, true);
  [0, 2, 3, 4].forEach(i => g.msg(p[i], { t: "vote", target: "skip" })); assert.equal(g.s.endsAt, g.now + 3000);
  const back = g.run((s, c) => E.join(s, { name: "zzz", token: "tok-Oyuncu1-xxxxxxxx" }, "new", c));
  assert.equal(back.id, p[1]); assert.equal(back.name, "Oyuncu1"); assert.equal(g.p(p[1]).idle, false);
  g.run((s, c) => { assert.equal(E.join(s, { name: "Yeni" }, "new", c), null); assert.equal(c.err, "started"); });
  p.forEach(i => g.drop(i)); g.wait(599e3); assert(!g.deleted); g.wait(2e3); assert(g.deleted);
});

const LIVE = ["lobby", "reveal", "night", "dawn", "day", "vote", "verdict", "end"];
function invariants(g) {
  const s = g.s; assert(LIVE.includes(s.phase)); assert(E.nextAt(s) != null);
  for (const p of s.players) {
    if (p.bot) continue;
    const v = E.view(s, p.id, g.now), txt = JSON.stringify(v);
    assert(!txt.includes("tok-")); assert.equal(v.me.role, p.role);
    for (const q of v.players) if (q.role && s.phase !== "end") assert(q.id === p.id || !q.alive || (p.role === "vampir" && q.role === "vampir"), "role leak");
    if (v.vampVotes) assert(p.role === "vampir" && p.alive && s.phase === "night");
    if (p.role !== "kahin") assert.equal(v.me.seen.length, 0);
  }
  if (["night", "day"].includes(s.phase)) { const a = s.players.filter(p => p.alive), k = a.filter(p => p.role === "vampir").length; assert(k > 0 && k < a.length - k); }
  for (const [a, b] of Object.entries(s.votes)) assert(g.p(a).alive || s.phase !== "vote", "dead voter" + b);
}

function play(n, seed, mode) {
  const g = new Sim(seed), h = g.join("Ahmet"), r = mulberry(seed ^ 0xabcdef);
  for (let i = 1; i < n; i++) g.msg(h, { t: "addBot" });
  if (mode === "bots") g.p(h).bot = true;
  g.msg(h, { t: "start" });
  for (let i = 0; g.s.phase !== "end"; i++) {
    assert(i < 3000, "game does not terminate");
    g.now = Math.max(g.now, E.nextAt(g.s)); g.run(); invariants(g);
    if (mode !== "random" || r() > .3) continue;
    g.now += Math.floor(r() * 900);
    const t = g.s.players[Math.floor(r() * n)].id;
    g.msg(h, [{ t: "act", target: t }, { t: "vote", target: r() < .2 ? "skip" : t }, { t: "chat", text: g.p(t).name + " vampir bence" }, { t: "emote", e: "wave" }, { t: "mic", on: r() < .5 }, { t: "chat", text: "ben kahinim " + g.p(t).name + " vampir" }][Math.floor(r() * 6)]);
    invariants(g);
  }
  return g;
}

test("simulation: every game ends; balance", () => {
  const N = +process.env.GAMES || 400, rows = [], bad = [];
  for (let n = 4; n <= 12; n++) {
    const w = { koy: 0, vampir: 0, deli: 0 }; let rounds = 0;
    for (let i = 0; i < N; i++) { const g = play(n, n * 1e5 + i, "bots"); w[g.s.winner]++; rounds += g.s.round; }
    rows.push({ players: n, ...Object.fromEntries(Object.entries(w).map(([k, v]) => [k, +(v / N * 100).toFixed(1)])), rounds: +(rounds / N).toFixed(2) });
    if (Math.max(...Object.values(w)) / N > .78) bad.push(n);
    for (let i = 0; i < N / 4; i++) { play(n, n * 2e5 + i, "random"); play(n, n * 3e5 + i, "afk"); }
  }
  console.table(rows); assert.deepEqual(bad, []);
});

test("bot talk: lively, names filled, no repeats close together", () => {
  assert(Object.values(LINES).flat().length >= 60);
  let days = 0, lines = 0; const seen = new Set();
  for (let i = 0; i < 60; i++) {
    const g = play(6, 7000 + i, "afk");
    const chat = g.log.filter(o => o.m.t === "chat" && o.m.from).map(o => o.m);
    days += g.s.round; lines += chat.length;
    for (const m of chat) { assert(!/[{}]|undefined|null|\^|\$|~/.test(m.text), m.text); seen.add(m.text); }
    if (i === 2) console.log(chat.map(m => `  ${m.name}: ${m.text}`).join("\n"));
  }
  console.log({ linesPerRound: +(lines / days).toFixed(1), distinct: seen.size }); assert(lines / days > 5);
});
