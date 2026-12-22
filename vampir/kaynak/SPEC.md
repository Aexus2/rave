# VAMPİR KÖYLÜ — shared contract (all UI text Turkish)
Online 3D social-deduction browser game with voice. 4–12 players, room codes, bots can fill seats.
Art: KayKit low-poly (CC0) in /home/claude/assets-src. Mood: moonlit autumn village, campfire circle, warm fire vs cold blue night. Must feel polished on desktop AND phones (majority play on phones).
Client: Vite + three (vanilla JS ES modules), `base:'./'`, served from GitHub Pages under a sub-path. Never use absolute asset paths.
Server: Cloudflare Worker + SQLite Durable Object per room (`server/`), hibernation WebSockets, alarms for timers. Minified bundle MUST stay < 25 KB, single file, no runtime deps.

## Ownership (do not edit others' files)
- SERVER agent: server/**, test/server/**
- WORLD agent: client/src/world/**, client/public/models/**, client/world-demo.html
- UI agent: client/index.html, client/src/main.js, client/src/net.js, client/src/ui/**, client/src/voice/**, client/src/sfx/**, client/ui-demo.html
- Lead: SPEC.md, package.json, vite.config.js, wrangler.jsonc, integration. Need a dep or a contract change? Say so in your final report; do not change the contract silently.
- Do not git commit. Kill only processes you started. Ports: SERVER 8787, WORLD 5181, UI 5182.

## Rules
Roles: `vampir`, `doktor`, `kahin`, `deli`, `koylu`.
Counts by n: 4-6 → 1 vampir; 7-9 → 2; 10-12 → 3. doktor from n>=4, kahin from n>=5, deli from n>=7 (host toggle). Rest koylu.
Win: vampires all dead → `koy`. Alive vampires >= alive others → `vampir`. Deli lynched by vote → `deli` wins at once.
Phases: lobby → reveal(8s) → night(30s) → dawn(8s) → day(settings.daySec default 90; 45–240) → vote(25s) → verdict(8s) → night … → end (until host restarts → lobby).
Night: each vampire picks a victim (non-vampire); plurality, tie = random among tied; no picks = no kill. Doktor protects one (self ok, not the same person two nights in a row). Kahin learns whether a target is a vampire (result sent at once, one per night). Night ends early (min 10s elapsed) when every living role-holder (human+bot) has acted.
Day: ends early when >half of living humans send `skip`. Vote: each living player votes for a living player or `"skip"`; votes are public, live and changeable; ends 3s after everyone living voted. Unique plurality with more votes than skip is eliminated and role revealed; otherwise nobody. Night victims' roles are revealed too.
Dead players spectate; they never learn roles of the living until `end`.
Disconnected player: seat kept; reconnects with token. In a game, absent >45s → treated as idle (their action is not waited for). In lobby absent >15s → removed. If host leaves, next connected human becomes host. Empty room for 10 min → storage deleted.
Bots (host adds in lobby): plausible Turkish names; act after random delays, vote with light logic (kahin bot may accuse by chat, follow accusations), say short funny Turkish chat lines. Bots never have voice.

## Transport
`wss://HOST/ws/ROOM` ROOM = 4 letters from ABCDEFGHJKLMNPRSTUVYZ. `POST https://HOST/api/room` → `{room}` (a fresh one). `GET /api/health` → ok. CORS `*`. JSON text messages. Client sends literal `ping` every 20s, auto-response `pong`.
Validate everything on the server (types, lengths, phase, role, alive). Rate limit per socket. Name 1–16 chars trimmed, duplicate names get a suffix. Never leak hidden info.

### Client → server
- `{t:"join",name,avatar,token?}` avatar 0–7; token = secret from a previous welcome (reconnect)
- `{t:"avatar",avatar}` lobby
- `{t:"addBot"}` `{t:"kick",id}` `{t:"settings",daySec?,deli?}` `{t:"start"}` `{t:"restart"}` host only
- `{t:"act",target}` night action of own role
- `{t:"vote",target}` id | "skip"
- `{t:"skip"}` day
- `{t:"chat",text}` max 200. Routed: lobby/reveal/dawn/day/vote/verdict/end living→all; night vampires→vampires only; dead→dead only (chan "dead"), night others rejected.
- `{t:"emote",e}` e in wave|laugh|point|clap|scared|facepalm (living, not night)
- `{t:"rtc",to,data}` relayed verbatim to player `to` (data JSON ≤ 16KB)
- `{t:"mic",on}` mic status shown to all

### Server → client
- `{t:"welcome",id,token,room,iceServers}` iceServers from TURN secrets TURN_KEY_ID/TURN_KEY_TOKEN if set (Cloudflare `generate-ice-servers`, ttl 14400), fallback `[{urls:"stun:stun.cloudflare.com:3478"}]`
- `{t:"state",s}` full personalised snapshot after every change:
```
s = { room, phase, round, endsAt:epochMs|null, now:epochMs, hostId,
 settings:{daySec,deli},
 players:[{id,name,avatar,seat,bot,alive,conn,mic,role|null}],  // role only if self, revealed, a fellow vampire to a vampire, or phase end
 me:{id,role|null,alive,acted:targetId|null,lastProtected|null,seen:[{id,vampir}]},
 votes:{voterId:targetId|"skip"},           // vote & verdict only
 vampVotes:{vampId:targetId}|null,          // living vampires at night only
 skips:{count,need,mine},
 last:{kind:"night"|"vote", victim:id|null, role|null, saved:false}|null, // dawn/verdict result. never say who was saved
 voice:{speakTo:[ids]},
 winner:"koy"|"vampir"|"deli"|null, winners:[ids] }
```
- `{t:"chat",from,name,text,chan:"all"|"vampir"|"dead"|"sys"}` `{t:"emote",from,e}` `{t:"rtc",from,data}` `{t:"seer",id,vampir}` `{t:"error",code,msg}` (msg Turkish) `{t:"kicked"}`
Error codes: full, started, nameBad, notHost, badRoom, needPlayers, rate, bad.
Clock: client offset = s.now - Date.now().

### Voice permission (`voice.speakTo`) – the only rule the client obeys
lobby/end: everyone else human connected. reveal: []. dawn/day/vote/verdict: living → all humans; dead → dead. night: living vampires → living vampires; dead → dead; others [].
WebRTC full mesh, audio only. Peer connections exist to all human connected players for the whole session; permission is applied by `sender.replaceTrack(track|null)` per peer, so a villager's client never receives (nor can detect via UI) vampire audio. The lower id (string compare) is the offerer; perfect-negotiation style recovery and ICE restart.

## World module `client/src/world/index.js`
```
export async function createWorld(canvas, {quality:'low'|'high', onProgress(0..1)}) → world
world.setPlayers([{id,name,avatar,seat,bot,alive,conn}], myId)   // idempotent diff; seat count = players.length, circle re-spaces
world.setPhase(phase, {round, last, winner, winners})             // drives lighting, camera, cinematics; idempotent for same phase+round
world.setSpeaking(id, level0to1)
world.setTargets(idsOrNull, selectedId|null)   // selectable characters get highlight ring; null = no picking
world.setVotes({voterId:targetId|"skip"})      // characters turn/point at their target
world.setMyRole(role|null)
world.emote(id, name)
world.onPick = id => {}                         // tap/click on a selectable character (not after a drag)
world.project(id) → {x,y,visible}               // CSS px above head, for DOM name labels
world.resize(); world.setQuality(q); world.dispose()
world.stats() → {fps, calls, triangles}
```
Camera: player sits at own seat by the fire looking across the circle (slightly behind/above own character so self is visible), drag to look around (limited), pinch/wheel zoom. Lobby: slow orbit until joined. Dead: free high orbit view. Cinematics on night fall, dawn (coffin at victim's seat / "kimse ölmedi" sunrise), verdict, and victory.
Renders without any network; the UI agent mocks this module until it exists.
Avatars 0–7: 0 Şövalye(Knight) 1 Barbar(Barbarian) 2 Büyücü(Mage) 3 Haydut(Rogue) 4 Kukuletalı(Rogue_Hooded) 5 Mavi Şövalye, 6 Kızıl Büyücü, 7 Yeşil Haydut (recoloured variants of the same meshes).

Added: client `{t:"leave"}` — lobby: seat removed at once; in game: player becomes idle at once.
