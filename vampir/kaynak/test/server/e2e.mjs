// node test/server/e2e.mjs — starts its own `wrangler dev` (local mode) on 8787 and stops it at the end.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join as pjoin } from "node:path";
import assert from "node:assert/strict";
import WebSocket from "ws";

const PORT = 8787, HTTP = `http://127.0.0.1:${PORT}`, dir = mkdtempSync(pjoin(tmpdir(), "vampir-e2e-"));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, what, ms = 60e3) => { const t = Date.now(); for (;;) { const v = await f(); if (v) return v; if (Date.now() - t > ms) throw Error("timeout: " + what); await sleep(20); } };
let srv, log = "";
async function serve(speed) {
  log = "";
  srv = spawn("npx", ["wrangler", "dev", "--port", PORT, "--ip", "127.0.0.1", "--persist-to", dir, "--show-interactive-dev-session=false", ...(speed ? ["--var", `TEST_SPEED:${speed}`] : [])], { detached: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" } });
  srv.stdout.on("data", d => { log += d; }); srv.stderr.on("data", d => { log += d; });
  await until(() => fetch(HTTP + "/api/health").then(async r => r.ok && await r.text() === "ok", () => false), "server start\n" + log);
}
async function stop() { if (!srv) return; const p = srv; srv = null; const done = new Promise(r => p.once("exit", r)); try { process.kill(-p.pid, "SIGTERM"); } catch { /* gone */ } await Promise.race([done, sleep(5000)]); try { process.kill(-p.pid, "SIGKILL"); } catch { /* gone */ } await sleep(500); }

const tokens = new Map();                                    // player id -> token, per room
class Client {
  constructor(room, name) { this.room = room; this.name = name; this.msgs = []; }
  async open() {
    this.ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws/${this.room}`); this.closed = null;
    this.ws.on("message", d => { const raw = String(d); if (raw === "pong") { this.pong = true; return; } const m = JSON.parse(raw); this.msgs.push({ m, raw, at: Date.now(), phase: this.s?.phase }); if (m.t === "state") this.s = m.s; });
    this.ws.on("close", c => { this.closed = c; });
    await new Promise((r, j) => { this.ws.on("open", r); this.ws.on("error", j); });
    return this;
  }
  send(m) { this.ws.send(typeof m === "string" || Buffer.isBuffer(m) ? m : JSON.stringify(m)); }
  async join(token) {
    const n = this.msgs.length; this.send({ t: "join", name: this.name, avatar: 2, token });
    const w = await until(() => this.msgs.slice(n).find(x => ["welcome", "error"].includes(x.m.t)), "welcome", 8000);
    if (w.m.t === "error") return w.m.code;
    this.id = w.m.id; this.token = w.m.token; this.welcome = w.m; tokens.set(this.room + this.id, w.m.token);
    await until(() => this.s, "first state"); return "ok";
  }
  async ask(m, f, ms = 3000) { const n = this.msgs.length; this.send(m); return until(() => this.msgs.slice(n).map(x => x.m).find(f), "answer to " + JSON.stringify(m).slice(0, 80), ms).catch(e => { console.log(this.msgs.slice(n).map(x => x.raw.slice(0, 200))); throw e; }); }
  async err(m) { return (await this.ask(m, x => x.t === "error")).code; }
  got(f, from = 0) { return this.msgs.slice(from).filter(x => f(x.m)); }
}
const newRoom = async () => (await (await fetch(HTTP + "/api/room", { method: "POST" })).json()).room;
const ok = m => console.log("ok   " + m);

/** Plays one human seat: acts, votes and skips from what its own state shows. */
function autoplay(c, opt = {}) {
  const done = {};
  return setInterval(() => {
    const s = c.s; if (!s || c.closed !== null || !s.me.alive) return;
    const key = s.phase + s.round; if (done[key]) return;
    const others = s.players.filter(p => p.alive && p.id !== c.id && !(s.me.role === "vampir" && p.role === "vampir")), t = others[Math.floor(Math.random() * others.length)]?.id;
    if (s.phase === "night" && ["vampir", "doktor", "kahin"].includes(s.me.role)) c.send({ t: "act", target: t });
    else if (s.phase === "vote") c.send({ t: "vote", target: Math.random() < .2 ? "skip" : t });
    else if (s.phase === "day" && opt.talk) c.send({ t: "chat", text: `bence ${s.players.find(p => p.id === t).name} vampir` });
    else if (s.phase !== "night") return;
    done[key] = 1;
  }, 60);
}

function leakCheck(clients) {
  const truth = Object.fromEntries(clients[0].s.players.map(p => [p.id, p.role])); let states = 0, nights = 0;
  assert(Object.values(truth).every(Boolean));
  for (const c of clients) {
    let prev = null, fresh = false;
    for (const { m, raw } of c.msgs) {
      for (const [k, t] of tokens) if (k !== c.room + c.id) assert(!raw.includes(t), "token leak");
      if (m.t === "welcome") { assert.equal(m.id, c.id); fresh = true; }
      if (m.t === "seer") assert.equal(truth[c.id], "kahin");
      if (m.t === "chat" && m.chan === "vampir") assert.equal(truth[c.id], "vampir");
      if (m.t === "chat" && m.chan === "dead") assert(!prev.me.alive, "dead chat to the living");
      if (m.t !== "state") continue;
      const s = m.s, me = s.me; states++;
      assert.deepEqual(Object.keys(s).sort(), ["room", "phase", "round", "endsAt", "now", "hostId", "settings", "players", "me", "votes", "vampVotes", "skips", "last", "voice", "winner", "winners"].sort());
      if (s.phase !== "end") {
        assert.equal(s.winner, null); assert.equal(s.winners.length, 0);
        for (const p of s.players) if (p.role) { assert.equal(p.role, truth[p.id]); assert(p.id === c.id || !p.alive || (truth[c.id] === "vampir" && p.role === "vampir"), "role leak"); }
        if (me.role && me.role !== "vampir") assert.equal(s.vampVotes, null);
        if (me.role && me.role !== "kahin") assert.equal(me.seen.length, 0);
        if (s.phase === "night" && me.alive && me.role !== "vampir") assert.deepEqual(s.voice.speakTo, []);
        if (s.last) assert.equal(s.last.saved, false);
        // A state that repeats itself at night would be a tell that somebody acted.
        if (s.phase === "night" && prev?.phase === "night" && !fresh) { nights++; assert.notEqual(JSON.stringify({ ...s, now: 0 }), JSON.stringify({ ...prev, now: 0 }), "empty night update"); if (["koylu", "deli"].includes(me.role)) assert.equal(s.endsAt, prev.endsAt); }
      }
      prev = s; fresh = false;
    }
  }
  return { states, nights };
}

async function main() {
  await serve(10);
  // --- HTTP
  let r = await fetch(HTTP + "/api/room", { method: "OPTIONS" }); assert.equal(r.status, 204); assert.equal(r.headers.get("access-control-allow-origin"), "*");
  assert.equal((await fetch(HTTP + "/nope")).status, 404);
  const room = await newRoom(); assert.match(room, /^[ABCDEFGHJKLMNPRSTUVYZ]{4}$/);
  for (const bad of ["ZZZZ", "AB", "QQQQ", "ABCDE"]) { const c = await new Client(bad, "x").open(); await until(() => c.closed !== null, "close"); assert.equal(c.msgs[0].m.code, "badRoom"); assert.equal(c.closed, 4404); }
  ok("http, cors, unknown rooms -> badRoom");

  // --- lobby
  const [a, b, d, e] = await Promise.all(["Ahmet", "Ayşe", "ahmet", "Can"].map(n => new Client(room.toLowerCase(), n).open()));
  for (const c of [a, b, d, e]) { c.room = room; assert.equal(await c.join(), "ok"); }
  assert.equal(d.s.players[2].name, "ahmet 2"); assert.deepEqual(a.welcome.iceServers, [{ urls: "stun:stun.cloudflare.com:3478" }]); assert.equal(a.s.hostId, a.id);
  a.send("ping"); await until(() => a.pong, "pong");
  assert.equal(await b.err({ t: "start" }), "notHost");
  const x = await new Client(room, "x".repeat(17)).open(); assert.equal(await x.join(), "nameBad"); assert.equal(await x.err({ t: "chat", text: "a" }), "bad");
  x.name = "Kov"; assert.equal(await x.join(), "ok"); a.send({ t: "kick", id: x.id }); await until(() => x.closed !== null, "kick"); assert(x.got(m => m.t === "kicked").length); assert.equal(x.closed, 4003);
  for (let i = 0; i < 4; i++) a.send({ t: "addBot" });
  a.send({ t: "settings", daySec: 45 }); await until(() => b.s.players.length === 8 && b.s.settings.daySec === 45, "bots");
  ok("lobby: join, duplicate names, kick, bots, settings");

  // --- rtc relay
  const got = await (async () => { a.send({ t: "rtc", to: b.id, data: { sdp: "v=0", n: [1, null] } }); return until(() => b.got(m => m.t === "rtc")[0]?.m, "rtc"); })();
  assert.deepEqual(got, { t: "rtc", from: a.id, data: { sdp: "v=0", n: [1, null] } }); assert.equal(d.got(m => m.t === "rtc").length, 0);
  assert.equal(await a.err({ t: "rtc", to: "p999", data: {} }), "bad"); assert.equal(await a.err({ t: "rtc", to: b.id, data: "x".repeat(16400) }), "bad");
  a.send({ t: "rtc", to: b.id, data: "y".repeat(16000) }); await until(() => b.got(m => m.t === "rtc").length === 2, "big rtc");
  for (let i = 0; i < 150; i++) a.send({ t: "rtc", to: d.id, data: { i } });
  await until(() => d.got(m => m.t === "rtc").length === 150, "ICE burst"); assert.deepEqual(d.got(m => m.t === "rtc").map(q => q.m.data.i), [...Array(150).keys()]);
  ok("rtc relay: target only, verbatim, ordered, size limit");

  // --- whole game: 4 humans + 4 bots
  const cl = [a, b, d, e], timers = cl.map((c, i) => autoplay(c, { talk: i === 1 }));
  a.send({ t: "start" }); await until(() => e.s.phase === "reveal", "reveal"); assert(cl.every(c => c.s.me.role));
  const late = await new Client(room, "Geç").open(); assert.equal(await late.join(), "started"); late.ws.close();
  await until(() => e.s.phase === "night", "night");
  const quiet = cl.find(c => c.s.me.role !== "vampir"); assert.equal(await quiet.err({ t: "chat", text: "gece" }), "bad"); assert.equal(await quiet.err({ t: "emote", e: "wave" }), "bad");
  // reconnect mid-game: dropped socket, then token on a new one; a second tab replaces the first
  const role = b.s.me.role; b.ws.terminate(); await until(() => a.s.players.find(p => p.id === b.id).conn === false, "conn false");
  const old = b.id; await b.open(); assert.equal(await b.join(b.token), "ok"); assert.equal(b.id, old); assert.equal(b.s.me.role, role);
  await until(() => a.s.players.find(p => p.id === b.id).conn, "conn true");
  const first = b.ws; let code = null; first.on("close", q => { code = q; }); await b.open(); assert.equal(await b.join(b.token), "ok"); await until(() => code, "replaced"); assert.equal(code, 4001); b.closed = null;
  await sleep(100); assert(a.s.players.find(p => p.id === b.id).conn, "old socket's close must not disconnect the new one");
  await until(() => a.s.phase === "end", "game end", 180e3); await until(() => cl.every(c => c.s.phase === "end"), "all end"); timers.forEach(clearInterval);
  console.log("    winner", a.s.winner, "rounds", a.s.round, "phases", [...new Set(a.msgs.filter(q => q.m.t === "state").map(q => q.m.s.phase + q.m.s.round))].join(" "));
  const botLines = a.got(m => m.t === "chat" && a.s.players.find(p => p.id === m.from)?.bot).length; assert(botLines > 3);
  ok(`full game, reconnect, takeover; leak check over ${JSON.stringify(leakCheck(cl))}, ${botLines} bot lines`);
  b.send({ t: "chat", text: "gg" }); await until(() => e.got(m => m.text === "gg" && m.chan === "all").length, "end chat");
  a.send({ t: "restart" }); await until(() => b.s.phase === "lobby", "restart"); assert(b.s.players.every(p => p.role === null && p.alive));

  // --- repeated 1 human + 5 bots games
  const wins = {}; await Promise.all(Array.from({ length: 6 }, async () => {
    const c = await new Client(await newRoom(), "Yalnız").open(); await c.join(); for (let i = 0; i < 5; i++) c.send({ t: "addBot" });
    await until(() => c.s.players.length === 6, "5 bots"); c.send({ t: "settings", daySec: 45 }); c.send({ t: "start" });
    const t = autoplay(c, { talk: true }); await until(() => c.s.phase === "end", "solo end", 200e3); clearInterval(t); leakCheck([c]); wins[c.s.winner] = (wins[c.s.winner] || 0) + 1; c.ws.close();
  }));
  ok("6 solo games with 5 bots reach the end " + JSON.stringify(wins));

  // --- rate limit and fuzz
  const f = await new Client(room, "Fuzz").open(); await f.join(); let n = b.msgs.length;
  for (let i = 0; i < 40; i++) f.send({ t: "chat", text: "spam" + i }); await until(() => f.got(m => m.code === "rate").length, "rate"); await sleep(300);
  const through = b.got(m => m.t === "chat" && m.text.startsWith("spam"), n).length; assert(through >= 4 && through <= 7, "spam " + through);
  const junk = ["", "{", "null", "[]", "5", '"x"', "{}", '{"t":5}', '{"t":"__proto__"}', '{"t":"constructor"}', "[".repeat(15000), "x".repeat(60000), Buffer.from([1, 2, 255]), '{"t":"act","target":"__proto__"}', '{"t":"vote","target":{"a":1}}', '{"t":"kick","id":"__proto__"}', '{"t":"settings","daySec":1e999}', '{"t":"settings","deli":"x"}', '{"t":"avatar","avatar":1.5}', '{"t":"avatar","avatar":"3"}', '{"t":"mic","on":1}', '{"t":"emote","e":"toString"}', '{"t":"rtc","to":"' + b.id + '"}', '{"t":"join","name":"again"}', '{"t":"chat","text":{"toString":1}}', '{"t":"rtc","to":null,"data":' + "[".repeat(8000) + "]".repeat(8000) + "}"];
  const before = JSON.stringify({ ...b.s, now: 0 });
  for (const j of junk) { f.send(j); await sleep(130); }
  for (let i = 0; i < 300; i++) { const v = () => [null, true, -1, 1e9, "p1", "skip", "", [], {}, "x".repeat(300)][Math.floor(Math.random() * 10)]; f.send({ t: ["act", "vote", "skip", "kick", "rtc", "restart", "start", "settings", "emote", "avatar?"][i % 10], target: v(), id: v(), to: v(), data: v(), daySec: v(), e: v() }); if (i % 8 === 0) await sleep(40); }
  await sleep(300); assert.equal(f.closed, null); assert.equal(JSON.stringify({ ...b.s, now: 0 }), before); f.send({ t: "chat", text: "sağlam" }); await until(() => b.got(m => m.text === "sağlam").length, "alive after fuzz");
  assert(f.got(m => m.t === "error").every(q => ["bad", "rate", "notHost"].includes(q.m.code) && q.m.msg));
  for (let i = 0; i < 1100; i++) f.send("x"); await until(() => f.closed, "flooder closed"); assert.equal(f.closed, 4008); assert.equal((log.match(/Uncaught|TypeError|RangeError/g) || []).length, 0, log);
  ok("rate limit (" + through + "/40 chats passed), fuzz changed nothing, flooder closed");

  // --- host leaves, lobby removal, room deletion (times divided by 10)
  a.ws.terminate(); await until(() => b.s.hostId === b.id, "new host", 5000); await until(() => !b.s.players.some(p => p.id === a.id), "removed", 5000);
  for (const c of [b, d, e]) c.ws.close(); await sleep(62e3); const g = await new Client(room, "x").open(); await until(() => g.closed, "deleted"); assert.equal(g.msgs[0].m.code, "badRoom");
  ok("host transfer, lobby removal, empty room deleted");
  await stop();

  // --- real speed: hibernation and a server restart
  await serve(0.5);                                           // anything <= 1 means normal speed, but logs object loads
  const room2 = await newRoom(), h = []; for (const q of ["Bir", "İki", "Üç", "Dört"]) { const c = await new Client(room2, q).open(); await c.join(); h.push(c); }
  h[0].send({ t: "start" }); await until(() => h[3].s.phase === "night", "night", 12e3);
  const t0 = Date.now(), loads = () => (log.match(new RegExp("load.*" + room2, "g")) || []).length, l0 = loads();
  h.find(c => c.s.me.role === "vampir").send({ t: "act", target: h.find(c => c.s.me.role === "koylu").id });
  await until(() => h[0].s.phase === "dawn", "dawn from the alarm", 35e3); const took = Date.now() - t0;
  assert(took > 28e3 && took < 33e3, "night took " + took); assert(h[0].s.last.victim, "night action survived"); assert(loads() > l0, "object was evicted and reloaded");
  ok(`idle night: object evicted and rebuilt (${loads() - l0} reload), alarm on time (${(took / 1000).toFixed(1)}s), sockets and picks kept`);
  await stop(); await serve(0.5);
  for (const c of h.slice(0, 2)) { c.s = null; await c.open(); assert.equal(await c.join(c.token), "ok"); assert(c.s.me.role); assert.notEqual(c.s.phase, "lobby"); }
  await until(() => h[0].s.players.filter(p => p.conn).length === 2, "lost sockets noticed", 60e3);
  ok("server restart: game continues, lost players marked offline"); await stop();
}
main().then(() => console.log("E2E PASSED"), e => { console.error("E2E FAILED", e, "\n--- server log\n" + log.slice(-3000)); process.exitCode = 1; })
  .finally(async () => { await stop(); rmSync(dir, { recursive: true, force: true }); process.exit(); });
