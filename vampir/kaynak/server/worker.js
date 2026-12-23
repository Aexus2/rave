import { DurableObject } from "cloudflare:workers";
import { createState, makeCtx, join, disconnect, handle, tick, nextAt, view, errMsg } from "./engine.js";

const ABC = "ABCDEFGHJKLMNPRSTUVYZ";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST", "Access-Control-Allow-Headers": "*" };
const STUN = [{ urls: "stun:stun.cloudflare.com:3478" }];
const SWEEP = 45e3, STALE = 100e3, MAX_SOCKETS = 40;
// [burst, refill per second]
const LIMITS = { all: [30, 8], rtc: [400, 60], chat: [5, .8], emote: [4, 1], join: [5, .5] };
const rng = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
const secret = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("");

export default {
  async fetch(req, env) {
    const { pathname: p } = new URL(req.url), up = req.headers.get("Upgrade")?.toLowerCase() === "websocket";
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (p === "/api/health") return new Response("ok", { headers: CORS });
    if (p === "/api/room" && req.method === "POST") {
      for (let i = 0; i < 10; i++) {
        const room = Array.from({ length: 4 }, () => ABC[Math.floor(rng() * ABC.length)]).join("");
        if (await env.ROOMS.getByName(room).create(room)) return Response.json({ room }, { headers: CORS });
      }
    }
    const m = p.match(/^\/ws\/([^/]+)$/);
    if (!m || !up) return new Response("not found", { status: 404, headers: CORS });
    const room = m[1].toUpperCase();
    if (room.length === 4 && [...room].every(x => ABC.includes(x))) return env.ROOMS.getByName(room).fetch(req);
    return refuse();
  },
};

// Browsers cannot read a failed upgrade's status, so accept, say why, close.
function refuse() {
  const [a, b] = Object.values(new WebSocketPair());
  b.accept(); b.send(JSON.stringify(errMsg("badRoom"))); b.close(4404, "badRoom");
  return new Response(null, { status: 101, webSocket: a });
}

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.buckets = new WeakMap();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    this.saved = ctx.storage.kv.get("s") ?? null;           // synchronous; no write for unknown rooms
    this.s = this.saved && JSON.parse(this.saved);
    ctx.blockConcurrencyWhile(async () => { this.alarmAt = await ctx.storage.getAlarm(); });
    if (env.TEST_SPEED) console.log("load", this.s?.room);
  }

  // Daily counter, used only on the "_turn" instance (not a valid room code).
  take(max) {
    const kv = this.ctx.storage.kv, d = Math.floor(Date.now() / 864e5), c = kv.get("turn"), n = c?.d === d ? c.n : 0;
    if (n >= max) return false;
    kv.put("turn", { d, n: n + 1 });
    return true;
  }
  create(room) {
    if (this.s) return false;
    this.s = createState(room, Date.now(), Math.max(1, +this.env.TEST_SPEED || 1));
    this.commit(null);
    return true;
  }

  fetch() {
    if (!this.s) return refuse();
    const open = this.ctx.getWebSockets();
    if (open.length >= MAX_SOCKETS) {
      const old = open.filter(w => !this.att(w).id).sort((a, b) => this.att(a).at - this.att(b).at)[0];
      if (old) this.shut(old, 4008, "timeout"); else return new Response("full", { status: 503 });
    }
    const [a, b] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(b);
    b.serializeAttachment({ at: Date.now() });
    return new Response(null, { status: 101, webSocket: a });
  }

  att(ws) { return ws.deserializeAttachment() || {}; }
  send(ws, m) { try { ws.send(JSON.stringify(m)); } catch { /* close event follows */ } }
  shut(ws, code, why) { ws.serializeAttachment({ at: 0 }); try { ws.close(code, why); } catch { /* already closed */ } }

  allow(ws, kind) {
    let b = this.buckets.get(ws);
    if (!b) this.buckets.set(ws, b = { drops: 0 });
    const [max, rate] = LIMITS[kind], now = Date.now(), k = b[kind] ||= { n: max, t: now };
    k.n = Math.min(max, k.n + (now - k.t) / 1e3 * rate); k.t = now;
    if (k.n >= 1) { k.n--; return true; }
    if (++b.drops > 1000) this.shut(ws, 4008, "rate");
    else if (now - (b.told || 0) > 1000) { b.told = now; this.send(ws, errMsg("rate")); }
    return false;
  }

  async webSocketMessage(ws, raw) {
    if (!this.s) return this.shut(ws, 4404, "badRoom");
    let m = null;
    try { if (typeof raw === "string" && raw.length <= 20000) m = JSON.parse(raw); } catch { /* handled below */ }
    const ok = m && typeof m === "object" && typeof m.t === "string";
    if (!this.allow(ws, ok && m.t === "rtc" ? "rtc" : "all")) return;
    if (!ok) return this.send(ws, errMsg("bad"));
    if (m.t === "join") return this.onJoin(ws, m);
    const { id } = this.att(ws);
    if (!id) return this.send(ws, errMsg("bad", "Önce odaya katılmalısın."));
    if ((m.t === "chat" || m.t === "emote") && !this.allow(ws, m.t)) return;
    this.run(c => {
      try { handle(this.s, id, m, c); } catch (e) { console.error("handle", e?.message); this.send(ws, errMsg("bad")); }
    });
  }

  async onJoin(ws, m) {
    if (!this.allow(ws, "join")) return;
    const bad = () => this.send(ws, errMsg("bad"));
    if (this.att(ws).id) return bad();
    const iceServers = await this.ice();
    if (this.att(ws).id) return bad();
    if (!this.s || ws.readyState !== 1) return;            // room deleted or socket gone meanwhile
    this.run(c => {
      const p = join(this.s, m, secret(), c);
      if (!p) return this.send(ws, errMsg(c.err));
      for (const o of this.ctx.getWebSockets()) if (o !== ws && this.att(o).id === p.id) this.shut(o, 4001, "replaced");
      ws.serializeAttachment({ id: p.id, at: Date.now() });
      this.send(ws, { t: "welcome", id: p.id, token: p.token, room: this.s.room, iceServers });
    });
  }

  async ice() {
    const { TURN_KEY_ID: k, TURN_KEY_TOKEN: t } = this.env;
    if (!k || !t) return STUN;
    // Paid-tier guard: after TURN_DAILY joins in a UTC day, players get STUN only.
    try { if (!(await this.env.ROOMS.getByName("_turn").take(+this.env.TURN_DAILY || 300))) return STUN; } catch { return STUN; }
    if (this.turn && Date.now() - this.turn.at < 18e5) return this.turn.v;
    try {
      const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${k}/credentials/generate-ice-servers`, {
        method: "POST", headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
        body: '{"ttl":14400}', signal: AbortSignal.timeout(3000),
      });
      if (!r.ok) return STUN;
      const v = [].concat((await r.json()).iceServers)
        .map(x => ({ ...x, urls: [].concat(x.urls).filter(u => !/:53(\?|$)/.test(u)) })); // browsers block port 53
      this.turn = { at: Date.now(), v };
      return v;
    } catch { return STUN; }
  }

  gone(ws) {
    const { id } = this.att(ws);
    ws.serializeAttachment({ at: 0 });
    if (id && this.s) this.run(c => disconnect(this.s, id, c));
  }
  webSocketClose(ws, code) { this.gone(ws); try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* closed */ } }
  webSocketError(ws) { this.gone(ws); }

  alarm() {
    this.alarmAt = null;
    if (!this.s) return;
    this.run(c => {
      // Phones vanish without a close frame: drop sockets whose pings stopped, and players whose socket is lost.
      const ids = new Set();
      for (const ws of this.ctx.getWebSockets()) {
        const a = this.att(ws), seen = Math.max(+this.ctx.getWebSocketAutoResponseTimestamp(ws) || 0, a.at);
        if (!a.id) continue;
        if (c.now - seen > STALE) this.shut(ws, 4000, "stale"); else ids.add(a.id);
      }
      for (const p of this.s.players) if (!p.bot && p.conn && !ids.has(p.id)) disconnect(this.s, p.id, c);
    });
  }

  /** Overdue events, then fn, then whatever it made due; persist; send. */
  run(fn) {
    const c = makeCtx(Date.now(), rng);
    if (tick(this.s, c)) return this.destroy();
    fn(c);
    if (tick(this.s, c)) return this.destroy();
    this.commit(c);
  }

  commit(c) {
    const { storage } = this.ctx, json = JSON.stringify(this.s), now = Date.now();
    if (json !== this.saved) storage.kv.put("s", this.saved = json);
    let at = nextAt(this.s) ?? Infinity;
    if (this.s.players.some(p => !p.bot && p.conn)) at = Math.min(at, this.alarmAt > now ? Math.max(this.alarmAt, now + 1) : Infinity, now + SWEEP);
    if (at !== this.alarmAt) storage.setAlarm(this.alarmAt = at);
    if (!c) return;
    const by = new Map();
    for (const ws of this.ctx.getWebSockets()) { const { id } = this.att(ws); if (id) by.set(id, ws); }
    if (c.dirty) for (const [id, ws] of by)
      if ((c.dirty === "all" || c.dirty.has(id)) && this.s.players.some(p => p.id === id)) this.send(ws, { t: "state", s: view(this.s, id, c.now) });
    for (const o of c.out) {
      const txt = JSON.stringify(o.m);
      for (const id of o.to) {
        const ws = by.get(id);
        if (!ws) continue;
        try { ws.send(txt); } catch { /* close event follows */ }
        if (o.close) this.shut(ws, 4003, "kicked");
      }
    }
  }

  async destroy() {
    this.s = this.saved = this.alarmAt = null;
    for (const ws of this.ctx.getWebSockets()) this.shut(ws, 4404, "closed");
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
}
