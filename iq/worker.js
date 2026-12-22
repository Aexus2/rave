// IQ testi sıralama API'si. Puanı tarayıcı değil burası hesaplar.
import "./sorular.js";
const { sorulariUret, iqHesapla } = globalThis.IQ;

const SURE = 20 * 60, PAY = 60; // sn; PAY ağ gecikmesi için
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

let hazir;   // tablolar ilk istekte bir kez kurulur
const kur = (db) => (hazir ??= db.batch([
  "CREATE TABLE IF NOT EXISTS deneme (id TEXT PRIMARY KEY, ad TEXT NOT NULL, tohum INTEGER NOT NULL, basla INTEGER NOT NULL, bitis INTEGER, ip TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS deneme_ip ON deneme (ip, basla)",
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
      const n = await db.prepare("SELECT COUNT(*) n FROM deneme WHERE ip = ? AND basla > ?").bind(ip, simdi - 3600e3).first();
      if (n.n >= 200) return hata("Çok fazla deneme, biraz sonra tekrar dene", 429);
      const id = crypto.randomUUID(), tohum = crypto.getRandomValues(new Uint32Array(1))[0];
      await db.prepare("INSERT INTO deneme (id, ad, tohum, basla, ip) VALUES (?, ?, ?, ?, ?)").bind(id, g.ad, tohum, simdi, ip).run();
      return yanit({ id, tohum });
    }
    if (typeof g.id !== "string") return hata("Eksik bilgi");

    if (yol === "POST /api/bitir") {
      const d = await db.prepare("SELECT * FROM deneme WHERE id = ?").bind(g.id).first();
      if (!d) return hata("Deneme bulunamadı", 404);
      const c = g.cevap;
      if (!Array.isArray(c) || c.length !== 20 || c.some((x) => x !== null && !Number.isInteger(x))) return hata("Geçersiz cevap");
      const gecen = Math.round((simdi - d.basla) / 1000);
      if (gecen > SURE + PAY) return hata("Süre dolmuş", 410);
      // Aynı deneme yalnızca bir kez puanlanır
      const k = await db.prepare("UPDATE deneme SET bitis = ? WHERE id = ? AND bitis IS NULL").bind(simdi, g.id).run();
      if (!k.meta.changes) return hata("Bu deneme zaten puanlandı", 409);
      const s = { iq: iqHesapla(sorulariUret(d.tohum), c), sn: Math.min(gecen, SURE), tarih: simdi };
      await db.prepare(`INSERT INTO skor (anahtar, ad, iq, sn, tarih, deneme) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(anahtar) DO UPDATE SET ad = excluded.ad, iq = excluded.iq, sn = excluded.sn, tarih = excluded.tarih, deneme = excluded.deneme
        WHERE excluded.iq > skor.iq OR (excluded.iq = skor.iq AND excluded.sn < skor.sn)`)
        .bind(d.ad.toLowerCase(), d.ad, s.iq, s.sn, s.tarih, g.id).run();
      const b = await db.prepare("SELECT * FROM skor WHERE anahtar = ?").bind(d.ad.toLowerCase()).first();
      return yanit({ iq: s.iq, sira: await siraBul(db, b), toplam: await toplam(db), enIyi: b.iq, benim: b.deneme === g.id });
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
