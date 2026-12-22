// Soru üretici: her deneme için aynı kurallardan farklı sorular çıkarır.
// Her soru: { tur, b (zorluk), metin, sahne (HTML), secenek [HTML], dogru (sıra) }
const INK = '#17120f', MID = '#ff5a36', PAPER = '#ffffff';

function rastgele(tohum) {
  let a = tohum >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  const sec = d => d[Math.floor(r() * d.length)];
  const karistir = d => {
    d = [...d];
    for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
    return d;
  };
  return { r, int, sec, karistir };
}

/* ---------- çizim ---------- */
const DOLGU = [PAPER, MID, INK];
const svg = ic => `<svg viewBox="0 0 100 100" aria-hidden="true">${ic}</svg>`;

function sekil(ad, x, y, s, dolgu) {
  const o = `fill="${DOLGU[dolgu]}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"`;
  const p = n => n.map(([a, b]) => `${(x + a * s).toFixed(1)},${(y + b * s).toFixed(1)}`).join(' ');
  switch (ad) {
    case 'daire': return `<circle cx="${x}" cy="${y}" r="${s}" ${o}/>`;
    case 'kare': return `<rect x="${x - s * .9}" y="${y - s * .9}" width="${s * 1.8}" height="${s * 1.8}" ${o}/>`;
    case 'ucgen': return `<polygon points="${p([[0, -1], [1, .8], [-1, .8]])}" ${o}/>`;
    case 'elmas': return `<polygon points="${p([[0, -1.1], [.85, 0], [0, 1.1], [-.85, 0]])}" ${o}/>`;
    case 'arti': return `<polygon points="${p([[-.35, -1], [.35, -1], [.35, -.35], [1, -.35], [1, .35], [.35, .35], [.35, 1], [-.35, 1], [-.35, .35], [-1, .35], [-1, -.35], [-.35, -.35]])}" ${o}/>`;
  }
}
const SEKILLER = ['daire', 'kare', 'ucgen', 'elmas', 'arti'];
const YER = { 1: [[50, 50]], 2: [[28, 50], [72, 50]], 3: [[50, 27], [27, 71], [73, 71]], 4: [[28, 28], [72, 28], [28, 72], [72, 72]] };
const BOY = { 1: 30, 2: 17, 3: 17, 4: 17 };

const cizSekil = h => svg(YER[h.n || 1].map(([x, y]) => sekil(h.s, x, y, (h.n || 1) === 1 ? (h.boy || 30) : BOY[h.n], h.d)).join(''));
const cizOk = h => svg(`<g transform="rotate(${h.a * 45} 50 50)"><path d="M50 10 L76 44 H60 V88 H40 V44 H24 Z" fill="${DOLGU[h.d]}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/></g>`);
const CEVRE = [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1]];
const cizNokta = h => {
  let s = '';
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) s += `<rect x="${8 + x * 28}" y="${8 + y * 28}" width="28" height="28" fill="none" stroke="#c9beb6" stroke-width="2"/>`;
  const n = (i, d) => { const [x, y] = CEVRE[i]; return `<circle cx="${22 + x * 28}" cy="${22 + y * 28}" r="9" fill="${DOLGU[d]}" stroke="${INK}" stroke-width="3"/>`; };
  return svg(s + n(h.p, 2) + n(h.q, 1));
};
// 8 çizgi: 4 kenar + 4 yarım köşegen
const CIZGI = ['M14 14H86', 'M86 14V86', 'M86 86H14', 'M14 86V14', 'M14 14L38 38', 'M86 14L62 38', 'M86 86L62 62', 'M14 86L38 62'];
const cizCizgi = h => svg(CIZGI.map((d, i) => h.m >> i & 1 ? `<path d="${d}" stroke="${INK}" stroke-width="7" stroke-linecap="round" fill="none"/>` : '').join('') + (h.s ? sekil(h.s, 50, 50, 13, h.d) : ''));

/* ---------- matris soruları ---------- */
function matris(R, b, hucre, ciz, celdiriciler) {
  const h = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) h.push(hucre(r, c));
  const dogru = ciz(h[8]);
  const set = new Set();
  for (const d of R.karistir(celdiriciler(h[8], h))) { const s = ciz(d); if (s !== dogru) set.add(s); if (set.size === 5) break; }
  if (set.size < 5) throw Error('çeldirici az');
  const secenek = R.karistir([dogru, ...set]);
  return {
    tur: 'Şekiller', b, metin: 'Soru işaretinin yerine hangisi gelmeli?',
    sahne: `<div class="matris">${h.slice(0, 8).map(x => `<i>${ciz(x)}</i>`).join('')}<i class="bos">?</i></div>`,
    secenek, dogru: secenek.indexOf(dogru), gorsel: true
  };
}
const degis = (R, h, alan) => {           // verilen alanların tüm birleşimleri
  let d = [{ ...h }];
  for (const k in alan) d = d.flatMap(x => alan[k].map(v => ({ ...x, [k]: v })));
  return d;
};

function matrisler(R) {
  const uc = () => R.karistir(SEKILLER).slice(0, 3), dol = () => R.karistir([0, 1, 2]);
  const q = [];
  { const s = uc(), d = dol();
    q.push(matris(R, -1.9, (r, c) => ({ s: s[r], d: d[c] }), cizSekil, h => degis(R, h, { s, d }))); }
  { const s = uc(), d = R.sec([1, 2]), k = R.sec([0, 1]);
    q.push(matris(R, -1.3, (r, c) => ({ s: s[r], d, n: c + 1 + k }), cizSekil, h => degis(R, h, { s, n: [1, 2, 3, 4] }))); }
  { const s = uc(), d = dol(), y = R.sec([1, 2]);
    q.push(matris(R, -.6, (r, c) => ({ s: s[(r * y + c) % 3], d: d[r] }), cizSekil, h => degis(R, h, { s, d }))); }
  { const a = R.int(0, 7), sr = R.sec([1, 3]), sc = R.sec([1, 2, 3]), d = dol();
    q.push(matris(R, 0, (r, c) => ({ a: (a + r * sr + c * sc) % 8, d: d[(r + c) % 3] }), cizOk, h => [
      ...degis(R, h, { a: [1, 2, 4, 6, 7].map(k => (h.a + k) % 8) }), ...degis(R, h, { d: [0, 1, 2] })])); }
  { let f;                                  // iki nokta ters yönlerde ilerler
    do { const p = R.int(0, 7), t = R.int(0, 7), sp = R.sec([1, 2]), st = R.sec([1, 3]), rp = R.sec([1, 2, 3]), rt = R.sec([1, 2]);
      f = (r, c) => ({ p: (p + rp * r + sp * c) % 8, q: (t - rt * r - st * c + 80) % 8 });
    } while ([0, 1, 2].some(r => [0, 1, 2].some(c => f(r, c).p === f(r, c).q)));
    q.push(matris(R, .6, f, cizNokta, h => [1, 2, 7].flatMap(k => [{ p: (h.p + k) % 8, q: h.q }, { p: h.p, q: (h.q + k) % 8 }]).concat({ p: h.q, q: h.p }).filter(x => x.p !== x.q))); }
  { const s = uc(), d = dol(), n = R.karistir([1, 2, 3]);   // üç kural birden
    q.push(matris(R, 1.1, (r, c) => ({ s: s[(r + c) % 3], d: d[(r + 2 * c) % 3], n: n[c] }), cizSekil, h => [
      ...degis(R, h, { s }), ...degis(R, h, { d }), ...degis(R, h, { n })])); }
  for (const [b, orta] of [[1.6, 0], [2.2, 1]]) {           // üçüncü = ilk ikisinin farkı (XOR)
    const say = m => m.toString(2).replaceAll('0', '').length;
    let A, B, C, D, g;
    do { [A, B, C, D] = [0, 0, 0, 0].map(() => R.int(1, 255));
      g = [[A, B, A ^ B], [C, D, C ^ D], [A ^ C, B ^ D, A ^ B ^ C ^ D]];
    } while (g.flat().some(m => say(m) < 2 || say(m) > 5) || new Set(g.flat()).size < 9 || g.some(r => !(r[0] & r[1])));
    const s = uc(), d = dol();
    q.push(matris(R, b, (r, c) => orta ? { m: g[r][c], s: s[(r + c) % 3], d: d[(r + 2 * c) % 3] } : { m: g[r][c] }, cizCizgi, h => {
      const v = [g[2][0] | g[2][1], g[2][0] & g[2][1], ...R.karistir([0, 1, 2, 3, 4, 5, 6, 7]).slice(0, 4).map(i => h.m ^ 1 << i)].map(m => ({ ...h, m }));
      return orta ? [...R.karistir(v).slice(0, 3), ...degis(R, h, { s }), ...degis(R, h, { d })] : v;
    }));
  }
  return q;
}

/* ---------- döndürme ---------- */
const norm = h => { const x0 = Math.min(...h.map(p => p[0])), y0 = Math.min(...h.map(p => p[1])); return h.map(([x, y]) => [x - x0, y - y0]).sort((a, b) => a[0] - b[0] || a[1] - b[1]); };
const dondur = (h, n) => { for (; n--;) h = h.map(([x, y]) => [-y, x]); return norm(h); };
const ayna = h => norm(h.map(([x, y]) => [-x, y]));
const anah = h => norm(h).join(';');
const donusler = h => [0, 1, 2, 3].map(n => dondur(h, n));
const cizParca = h => {
  h = norm(h); const w = Math.max(...h.map(p => p[0])) + 1, v = Math.max(...h.map(p => p[1])) + 1, u = 19;
  const ox = 50 - w * u / 2, oy = 50 - v * u / 2;
  return svg(h.map(([x, y]) => `<rect x="${ox + x * u}" y="${oy + y * u}" width="${u}" height="${u}" fill="${MID}" stroke="${INK}" stroke-width="3"/>`).join(''));
};
function parca(R, n) {
  for (;;) {
    const h = [[0, 0]];
    while (h.length < n) { const [x, y] = R.sec(h), [a, b] = R.sec([[1, 0], [-1, 0], [0, 1], [0, -1]]); if (!h.some(p => p[0] === x + a && p[1] === y + b)) h.push([x + a, y + b]); }
    const k = norm(h), w = Math.max(...k.map(p => p[0])), v = Math.max(...k.map(p => p[1]));
    if (w > 3 || v > 3 || w < 1 || v < 1) continue;
    if (new Set([...donusler(k), ...donusler(ayna(k))].map(anah)).size === 8) return k;   // ne simetrik ne aynası kendisi
  }
}
function dondurmeler(R) {
  return [[5, -.4], [6, .7], [8, 1.5]].map(([n, b]) => {
    const h = parca(R, n), dogru = dondur(h, R.int(1, 3));
    const yasak = new Set(donusler(h).map(anah));
    let baska; do baska = parca(R, n); while (yasak.has(anah(baska)) || donusler(ayna(h)).some(x => anah(x) === anah(baska)));
    const liste = R.karistir([dogru, ...donusler(ayna(h)), baska]);
    return {
      tur: 'Şekiller', b, metin: 'Hangisi bu parçanın döndürülmüş hâli? Ayna görüntüsü sayılmaz.',
      sahne: `<div class="parca">${cizParca(h)}</div>`, secenek: liste.map(cizParca), dogru: liste.indexOf(dogru), gorsel: true
    };
  });
}

/* ---------- gündem soruları ----------
   2026 Türkiye timeline'ından konular. Cevap için olayı bilmek gerekmez, akıl yürütmek yeter. */
const KISI = [['Ali', "Ali'den"], ['Ece', "Ece'den"], ['Can', "Can'dan"], ['Umut', "Umut'tan"], ['Derya', "Derya'dan"], ['Selin', "Selin'den"], ['Kerem', "Kerem'den"], ['Burak', "Burak'tan"]];
const metinSoru = (tur, b, satir, metin, secenek, dogru) => ({ tur, b, metin, sahne: `<div class="onerme">${satir.map(s => `<p>${s}</p>`).join('')}</div>`, secenek, dogru: secenek.indexOf(dogru) });

function sayiSoru(R, b, satir, metin, dogru, celdir) {
  const set = new Set();
  for (const x of [...celdir, ...R.karistir([1, -1, 2, -2, 3, -3, 4, 5, 6]).map(k => dogru + k)]) { if (x !== dogru && x > 0 && Number.isInteger(x)) set.add(x); if (set.size === 5) break; }
  return metinSoru('Hesap', b, satir, metin, [dogru, ...set].sort((x, y) => x - y).map(String), String(dogru));
}

function hesaplar(R) {
  const q = [];
  { const a = R.int(3, 9), d = R.sec([3, 4, 6, 7]);
    q.push(sayiSoru(R, -2, ['Salonda taklacı güvercin uçuran adam işi büyütüyor.', `Güvercin ilk gün ${a}, ikinci gün ${a + d}, üçüncü gün ${a + 2 * d} takla atıyor. Artış hep aynı.`], 'Altıncı gün kaç takla atar?', a + 5 * d, [a + 4 * d, a + 6 * d, 6 * a])); }
  { const y = R.int(13, 19);
    q.push(sayiSoru(R, -.8, ['Yılbaşında herkes “2026, yeni 2016” diye eski fotoğraflarını paylaştı.', `Aynı hesapla 2016 da başka bir yılın yenisi. Selin 2016’da ${y} yaşındaydı.`], 'Selin o yıl kaç yaşındaydı?', y - 10, [y, y + 10, y - 9, y - 8])); }
  { const a = R.sec([3, 5, 6]), n = R.sec([5, 6]);
    q.push(sayiSoru(R, -.4, ['Hamamböceği “duktur yok mu duktur” diye bağırıyor.', `Videoyu ilk saatte ${a} kişi paylaşıyor. Sonraki her saat, bir önceki saatin iki katı kişi paylaşıyor.`], `${n}. saatte kaç kişi paylaşır?`, a * 2 ** (n - 1), [a * 2 ** n, a * 2 * n, a * 2 ** (n - 2), a * (2 ** n - 1), a * n])); }
  { const kal = R.sec([4, 5, 6]), kac = R.sec([2, 3]), k = R.sec([20, 30, 40]), top = kal * (kal + kac) * k;
    q.push(sayiSoru(R, .1, [`${kal + kac} arkadaş kebapçıda ${top.toLocaleString('tr-TR')} lira hesap ödeyecek, herkese eşit düşüyor.`, `Tam o sırada ${kac} kişi “cüzdanı evde unutmuşum” diyor. Hesabı kalanlar bölüşüyor.`], 'Kalan herkes kaç lira fazladan öder?', kac * k, [top / kal, top / (kal + kac), kal * k, k, (kac + 1) * k])); }
  { const n = 20, u = R.int(9, 15), p = 3 * u - 2 * (n - u);
    q.push(sayiSoru(R, .7, ['Bir çift “ok mu nok mu” oynuyor. 20 soru var.', `Cevapları tutarsa 3 puan alıyor, tutmazsa 2 puan kaybedip kavga ediyorlar. Oyun ${p} puanla bitiyor.`], 'Kaç kez kavga ettiler?', n - u, [u, n - u + 1, n - u - 1, n - u + 2, Math.abs(10 - u) + 1])); }
  { const n = R.sec([4, 5, 6, 7]), m = R.sec([60, 80, 100]);
    q.push(sayiSoru(R, 1, ['Sarıyer’de aslan ihbarı var. Aslan yok ama arama sürüyor.', `${n} ekip, ${n} ağacın arkasına ${n} dakikada bakıyor. Bütün ekipler aynı hızda.`], `${m} ekip, ${m} ağacın arkasına kaç dakikada bakar?`, n, [m, 1, m / n, m * n, n * 2])); }
  { let b, son; do { b = R.sec([12, 14, 16, 18, 20, 22, 24, 28]); son = b; for (let i = 0; i < 3; i++) son = son % 2 ? NaN : son / 2 + 4; } while (!Number.isInteger(son) || son === b || b % 2);
    q.push(sayiSoru(R, 1.4, ['Dolmuşta para arkadan öne uzuyor, kimse kaç kişi olduğunu bilmiyor.', `Her durakta yolcuların yarısı iniyor, sonra 4 kişi biniyor. Üç durak sonra dolmuşta ${son} yolcu var.`], 'Başta kaç yolcu vardı?', b, [son * 8, son * 2, b - 4, b + 4, son * 8 - 12])); }
  return q;
}

const KIYAS = [
  [['Hamamböceğinin bağırdığı bütün videolar yapay zekâ işi.', 'Dayının aile grubuna attığı bazı videolarda hamamböceği bağırıyor.'], 'Dayının attığı bazı videolar yapay zekâ işi.', ['Dayının attığı bütün videolar yapay zekâ işi.', 'Yapay zekâ videolarının hepsini dayın atıyor.', 'Dayın hiç gerçek video atmıyor.']],
  [['Hiçbir aslan mama için miyavlamaz.', 'Sarıyer’de görülen hayvan mama için miyavladı.'], 'Görülen hayvan aslan değil.', ['Görülen hayvan aslan ama aç.', 'Mama için miyavlayan her hayvan kedidir.', 'Sarıyer’e hiç aslan gelmemiştir.']]
];

function mantiklar(R) {
  const q = [], M = (...x) => q.push(metinSoru('Mantık', ...x));
  { const k = R.sec(KISI)[0];
    M(-1.3, ['“Beş dakikaya oradayım” yazan herkes hâlâ evdedir.', `${k} gruba “beş dakikaya oradayım” yazdı.`], 'Buna göre hangisi kesin?', R.karistir([`${k} hâlâ evde.`, `${k} yolda ama trafik var.`, `${k} beş dakikaya gelir.`, 'Evde olan herkes bu mesajı yazar.']), `${k} hâlâ evde.`); }
  for (const [n, b] of [[4, -1], [5, .3]]) {        // k[0] ilk sırada
    const k = R.karistir(KISI).slice(0, n), fiil = n === 4 ? 'kolonya aldı' : 'gruba yazdı';
    const satir = R.karistir(k.slice(1).map((_, i) => R.r() < .5 ? `${k[i][0]}, ${k[i + 1][1]} önce ${fiil}.` : `${k[i + 1][0]}, ${k[i][1]} sonra ${fiil}.`));
    const [soru, y] = n === 4 ? R.sec([['Kolonyayı en son kim aldı?', 3], ['Kolonyayı ilk kim aldı?', 0]]) : R.sec([['Tam ortada yazan kim?', 2], ['İkinci yazan kim?', 1], ['Sondan ikinci yazan kim?', 3]]);
    M(b, [n === 4 ? 'Bayram ziyaretinde kolonya dolaşıyor.' : 'Aile grubunda “hayırlı cumalar” yarışı var.', ...satir], soru, R.karistir(k.map(x => x[0])), k[y][0]);
  }
  { const e = R.karistir(['Muz', 'Limon', 'Kivi']), p = R.karistir(['Çilek', 'Kiraz', 'Elma']);   // e[i] ile p[i] sevgili
    M(-.3, ['Yapay zekâ meyve dizisinde üç çift var: Muz, Limon ve Kivi; Çilek, Kiraz ve Elma ile sevgili.', `${e[0]}, ne ${p[1]} ne de ${p[2]} ile konuşuyor.`, `${e[1]} ile ${p[2]} geçen bölüm ayrıldı.`], `${e[2]} kiminle sevgili?`, R.karistir(p), p[2]); }
  { const [s, d, y] = R.sec(KIYAS); M(-.1, s, 'Buna göre hangisi kesin?', R.karistir([d, ...y]), d); }
  M(.5, ['Evde terliksiz gezersen annen kesin kızar.', 'Annen bugün hiç kızmadı.'], 'Buna göre hangisi kesin?', R.karistir(['Bugün evde terliksiz gezmedin.', 'Annen bugün evde değildi.', 'Terlik giyersen annen hiç kızmaz.', 'Annen kızdıysa sebebi terliktir.']), 'Bugün evde terliksiz gezmedin.');
  { const [ic, ye, ic2, ye2] = R.sec([['Ayran', 'Lahmacun', 'Kola', 'Pizza'], ['Şalgam', 'Adana', 'Gazoz', 'Tost'], ['Çay', 'Simit', 'Kahve', 'Poğaça']]);
    const d = `${ic} ve ${ye2}`;
    M(1.7, ['Dört fişin bir yüzünde müşterinin içtiği, öbür yüzünde yediği yazıyor.', `Görünen yüzler: <b>${ic}</b>, <b>${ic2}</b>, <b>${ye}</b>, <b>${ye2}</b>.`, `Usta iddia ediyor: “${ic} içen herkes ${ye.toLocaleLowerCase('tr-TR').replace('adana', 'Adana')} yer.”`], 'İddiayı sınamak için hangi iki fişi çevirmek şart?', R.karistir([d, `${ic} ve ${ye}`, `${ic2} ve ${ye}`, `${ye} ve ${ye2}`, `${ic} ve ${ic2}`]), d); }
  { const k = R.karistir(KISI).slice(0, 4).map(x => x[0]); let s, c;
    do { s = k.map((_, i) => ({ kim: R.int(0, 3), evet: R.r() < .5, i }));
      c = [0, 1, 2, 3].filter(x => s.filter(y => (y.kim === x) === y.evet).length === 1);
    } while (c.length !== 1 || s.some(y => y.kim === y.i && y.evet) || new Set(s.map(y => y.kim + '' + y.evet)).size < 4);
    M(1.9, ['Buzdolabındaki son baklava yok. Dört şüpheliden yalnızca biri doğru söylüyor.', ...s.map(y => `<b>${k[y.i]}:</b> ${y.kim === y.i ? 'Ben yemedim.' : `${k[y.kim]} ${y.evet ? 'yedi' : 'yemedi'}.`}`)],
      'Baklavayı kim yedi?', [...k], k[c[0]]); }
  return q;
}

function sorulariUret(tohum) {
  const R = rastgele(tohum), m = matrisler(R);
  return [m[0], m[3], m[5], m[7], dondurmeler(R)[1], ...hesaplar(R), ...mantiklar(R)].sort((x, y) => x.b - y.b);
}

/* ---------- puan ----------
   Madde tepki kuramı (3PL) + nüfus ortalaması 100, standart sapma 15.
   Zor soru daha çok, tahminle tutabilecek cevap daha az değer taşır. */
function iqHesapla(sorular, cevaplar) {
  let pay = 0, payda = 0;
  for (let t = -4; t <= 4.001; t += .05) {
    let w = Math.exp(-t * t / 2);
    sorular.forEach((s, i) => { const c = 1 / s.secenek.length, p = c + (1 - c) / (1 + Math.exp(-1.7 * (t - s.b))); w *= cevaplar[i] === s.dogru ? p : 1 - p; });
    pay += t * w; payda += w;
  }
  return Math.round(100 + 15 * pay / payda);
}
function yuzdelik(iq) {                       // normal dağılımda altında kalanların yüzdesi
  const z = (iq - 100) / 15; let s = 0;
  for (let x = -6; x < z; x += .001) s += Math.exp(-x * x / 2) * .001;
  return Math.min(99, Math.max(1, Math.round(s / Math.sqrt(2 * Math.PI) * 100)));
}

/* ---------- paylaşım görseli (1200x630) ---------- */
function kartCiz(cv, iq, ad) {
  cv.width = 1200; cv.height = 630;
  const c = cv.getContext('2d'), f = (w, s) => `${w} expanded ${s}px Archivo, sans-serif`;
  c.fillStyle = MID; c.fillRect(0, 0, 1200, 630);
  const X = v => 600 + (v - 100) / 50 * 600, Y = v => 548 - 262 * Math.exp(-(((v - 100) / 15) ** 2) / 2);
  const alan = (a, b) => { c.beginPath(); c.moveTo(X(a), 548); for (let v = a; v <= b; v += .25) c.lineTo(X(v), Y(v)); c.lineTo(X(b), 548); c.fill(); };
  c.fillStyle = '#ff8366'; alan(50, 150);
  c.fillStyle = INK; alan(50, iq); c.fillRect(0, 548, 1200, 82);
  c.strokeStyle = PAPER; c.lineWidth = 5; c.beginPath(); c.moveTo(X(iq), 548); c.lineTo(X(iq), Y(iq) - 26); c.stroke();
  c.fillStyle = PAPER; c.beginPath(); c.arc(X(iq), Y(iq) - 26, 13, 0, 7); c.fill();
  // Puan, eğrinin boş tarafına yazılır
  const sol = iq >= 100, x = sol ? 56 : 1144;
  c.textAlign = sol ? 'left' : 'right';
  c.fillStyle = INK; c.font = f(700, 38); c.fillText(ad ? '@' + ad : 'IQ testi sonucum', x, 86);
  c.font = f(900, 210); c.fillText(iq, x + (sol ? -10 : 10), 262);
  c.textAlign = 'left'; c.fillStyle = PAPER; c.font = f(700, 30); c.fillText(`Nüfusun tahminen %${yuzdelik(iq)} kadarından yüksek`, 56, 600);
  c.textAlign = 'right'; c.fillText('Sen kaç alırsın?', 1144, 600);
}

globalThis.IQ = { sorulariUret, iqHesapla };   // worker.js buradan alır
