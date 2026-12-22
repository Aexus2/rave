// IQ testi sıralama API'si. Puanı tarayıcı değil burası hesaplar.
// Tweetler beğeni sayısına göre çoktan aza sıralıdır. Videolu, GIF'li tweet yoktur.
const HAVUZ = `2099459391099478248 2129613622477205899 2122682867377389891 2119519477402620122 2114402157633974372
2124457260013265006 2124931298095427867 2121898448077074902 2122086957253812370 2126676690898141260
2124602430809940043 2123379258177565050 2124914545982398745 2121979598955294944 2125749118324580820
2109924297880076746 2134297702276211193 2122318492774912266 2104992371846885593 2123753912000020538
2112242014452584611 2125624369195987454 2113601074447728894 2124046309350908197 2122770940098658703
2124724767118815657 2131106830793183723 2134371580289438148 2129590181514641741 2124924002552430999
2134402153431052654 2131810447938769091 2124787843889320012 2134361859025457619 2114667927219900887
2131783561145618493 2123339651922727368 2131714217166160168 2123185192428851218 2123693199780634771
2122235335388082607 2134367737656885344 2110061420310065438 2113360041910894847 2114640850349416511
2134155466989334611 2114114131015917982 2131740061796606017 2134008747068403741 2113176107188990198
2131834799413182533 2131743985139921012 2131755786439475252 2101391128272527788 2104598871137796339
2113215772575100997 2104602149120319897`.split(/\s+/);
const SORU = 20, YEDEK = 4, ON = 10;   // ON: beğeni sırasının kaç oya denk sayıldığı

const SURE = 10 * 60, PAY = 60; // sn; PAY ağ gecikmesi için
const AD = /^[A-Za-z0-9_]{1,15}$/;
const H = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type",
  "cache-control": "no-store",
};
const yanit = (o, status = 200) => Response.json(o, { status, headers: H });
const hata = (m, s = 400) => yanit({ hata: m }, s);
const ONDE = "(iq > ?1 OR (iq = ?1 AND (sn < ?2 OR (sn = ?2 AND tarih < ?3))))";

async function siraBul(db, s) {
  const r = await db.prepare(`SELECT COUNT(*) n FROM skor WHERE ${ONDE}`).bind(s.iq, s.sn, s.tarih).first();
  return r.n + 1;
}
const toplam = async (db) => (await db.prepare("SELECT COUNT(*) n FROM skor").first()).n;

const karistir = (a) => {
  for (let i = a.length - 1; i > 0; i--) { const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
// Her tweetin "komik" oranı: başlangıçta beğeni sırası, oy geldikçe oyların kendisi.
// Üst grup "komik", alt grup "komik değil" sayılır; ortadaki kararsızlar sorulmaz.
async function tweetSec(db) {
  const { results } = await db.prepare("SELECT tweet, komik, toplam FROM oy").all();
  const oy = new Map(results.map((o) => [o.tweet, o])), n = HAVUZ.length;
  const s = HAVUZ.map((t, i) => { const o = oy.get(t) || { komik: 0, toplam: 0 }; return [t, (o.komik + ON * (.75 - .5 * i / (n - 1))) / (o.toplam + ON)]; }).sort((a, b) => b[1] - a[1]);
  const y = Math.floor(n * .45), ust = karistir(s.slice(0, y).map((x) => [x[0], 1])), alt = karistir(s.slice(-y).map((x) => [x[0], 0]));
  const p = SORU / 2, q = YEDEK / 2;
  return [...karistir([...ust.slice(0, p), ...alt.slice(0, p)]), ...karistir([...ust.slice(p, p + q), ...alt.slice(p, p + q)])];
}

let hazir;   // tablolar ilk istekte bir kez kurulur
const kur = (db) => (hazir ??= db.batch([
  "CREATE TABLE IF NOT EXISTS test (id TEXT PRIMARY KEY, ad TEXT NOT NULL, tweetler TEXT NOT NULL, basla INTEGER NOT NULL, bitis INTEGER, ip TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS test_ip ON test (ip, basla)",
  "CREATE TABLE IF NOT EXISTS oy (tweet TEXT PRIMARY KEY, komik INTEGER NOT NULL, toplam INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS skor (anahtar TEXT PRIMARY KEY, ad TEXT NOT NULL, iq INTEGER NOT NULL, sn INTEGER NOT NULL, tarih INTEGER NOT NULL, deneme TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS skor_sira ON skor (iq DESC, sn, tarih)",
  "CREATE INDEX IF NOT EXISTS skor_deneme ON skor (deneme)",
].map((q) => db.prepare(q))).catch((e) => { hazir = null; throw e; }));

async function iqApi(request, url, db) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: H });
  const yol = request.method + " " + url.pathname, simdi = Date.now();
  if (!db) return hata("Veritabanı yok", 503);
  try {
    await kur(db);
    if (yol === "GET /api/siralama") {
      const ad = url.searchParams.get("ad") || "";
      const { results } = await db.prepare("SELECT ad, iq, sn FROM skor ORDER BY iq DESC, sn ASC, tarih ASC LIMIT 100").all();
      const b = AD.test(ad) ? await db.prepare("SELECT * FROM skor WHERE anahtar = ?").bind(ad.toLowerCase()).first() : null;
      return yanit({ liste: results, toplam: await toplam(db), ben: b && { ad: b.ad, iq: b.iq, sn: b.sn, sira: await siraBul(db, b) } });
    }
    if (request.method !== "POST") return hata("Bulunamadı", 404);
    const ham = await request.text();
    if (ham.length > 2000) return hata("İstek çok büyük", 413);
    const g = JSON.parse(ham);

    if (yol === "POST /api/basla") {
      if (typeof g.ad !== "string" || !AD.test(g.ad)) return hata("Geçersiz kullanıcı adı");
      const ozet = await crypto.subtle.digest("SHA-256", new TextEncoder().encode((request.headers.get("cf-connecting-ip") || "") + new Date().toISOString().slice(0, 10)));
      const ip = [...new Uint8Array(ozet)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
      const n = await db.prepare("SELECT COUNT(*) n FROM test WHERE ip = ? AND basla > ?").bind(ip, simdi - 3600e3).first();
      if (n.n >= 200) return hata("Çok fazla deneme, biraz sonra tekrar dene", 429);
      const id = crypto.randomUUID(), t = await tweetSec(db);
      await db.prepare("INSERT INTO test (id, ad, tweetler, basla, ip) VALUES (?, ?, ?, ?, ?)").bind(id, g.ad, JSON.stringify(t), simdi, ip).run();
      return yanit({ id, tweet: t.map((x) => x[0]) });
    }
    if (typeof g.id !== "string") return hata("Eksik bilgi");

    if (yol === "POST /api/bitir") {
      const d = await db.prepare("SELECT * FROM test WHERE id = ?").bind(g.id).first();
      if (!d) return hata("Deneme bulunamadı", 404);
      const c = g.cevap, t = JSON.parse(d.tweetler);   // t: [tweet, 1 komik | 0 değil]
      if (!Array.isArray(c) || c.length !== t.length || c.some((x) => x !== null && x !== 0 && x !== 1) || c.filter((x) => x !== null).length > SORU) return hata("Geçersiz cevap");
      const gecen = Math.round((simdi - d.basla) / 1000);
      if (gecen > SURE + PAY) return hata("Süre dolmuş", 410);
      // Aynı deneme yalnızca bir kez puanlanır
      const k = await db.prepare("UPDATE test SET bitis = ? WHERE id = ? AND bitis IS NULL").bind(simdi, g.id).run();
      if (!k.meta.changes) return hata("Bu deneme zaten puanlandı", 409);
      const tut = (e) => t.filter((x, i) => x[1] === e && c[i] === e).length, top = (e) => t.filter((x, i) => x[1] === e && c[i] !== null).length;
      const komik = [tut(1), top(1)], degil = [tut(0), top(0)], dogru = komik[0] + degil[0];
      // Kişinin yalnızca ilk testi oylara eklenir, aynı kişi oranı tek başına değiştiremesin
      const once = await db.prepare("SELECT 1 FROM skor WHERE anahtar = ?").bind(d.ad.toLowerCase()).first();
      const oylar = once ? [] : t.flatMap((x, i) => c[i] === null ? [] : [db.prepare("INSERT INTO oy (tweet, komik, toplam) VALUES (?1, ?2, 1) ON CONFLICT(tweet) DO UPDATE SET komik = komik + ?2, toplam = toplam + 1").bind(x[0], c[i])]);
      if (oylar.length) await db.batch(oylar);
      const s = { iq: 60 + 4 * dogru, sn: Math.min(gecen, SURE), tarih: simdi };
      await db.prepare(`INSERT INTO skor (anahtar, ad, iq, sn, tarih, deneme) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(anahtar) DO UPDATE SET ad = excluded.ad, iq = excluded.iq, sn = excluded.sn, tarih = excluded.tarih, deneme = excluded.deneme
        WHERE excluded.iq > skor.iq OR (excluded.iq = skor.iq AND excluded.sn < skor.sn)`)
        .bind(d.ad.toLowerCase(), d.ad, s.iq, s.sn, s.tarih, g.id).run();
      const b = await db.prepare("SELECT * FROM skor WHERE anahtar = ?").bind(d.ad.toLowerCase()).first();
      return yanit({ iq: s.iq, dogru, komik, degil, sira: await siraBul(db, b), toplam: await toplam(db), enIyi: b.iq, benim: b.deneme === g.id });
    }
    if (yol === "POST /api/sil") { // deneme numarasını yalnızca o tarayıcı bilir
      const r = await db.prepare("DELETE FROM skor WHERE deneme = ?").bind(g.id).run();
      return yanit({ silindi: r.meta.changes > 0 });
    }
    return hata("Bulunamadı", 404);
  } catch (e) {
    if (e instanceof SyntaxError) return hata("Geçersiz istek");
    console.error(e);
    return hata("Sunucu hatası", 500);
  }
}

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    return url.pathname.startsWith("/api/") ? iqApi(request, url, env.DB) : new Response("Sayfa bulunamadı", { status: 404 });
  },
};
