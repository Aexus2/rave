// Kilim motifleri. Her rolün deseni ilmek ilmek (kare kare) çizilir.
// Satırlar sol yarıdır, son sütun ortadır ve sağa aynalanır.
// # ana renk, o vurgu, w açık renk
const G = {
  // kurt ağzı: yarasa kanadı ve dişler
  vampir: ['..#....#', '.##...##', '.##...##', '###..###', '###.####', '#####oo#', '#####oo#', '########', '########', '##.#####', '#..#w#w#', '....w#w#', '....w.w.', '........'],
  // muska: koruyucu üçgen içinde şifa
  doktor: ['.......o', '......o#', '.....o##', '....o###', '...o###w', '..o####w', '.o###www', 'o####www', '.o###www', '..o####w', '...o###w', '....o###', '.....o##', '......o#', '.......o'],
  // göz
  kahin: ['...o...o', '....o..o', '........', '.....###', '...##www', '..#wwwoo', '.#wwwooo', '#wwwoo##', '.#wwwooo', '..#wwwoo', '...##www', '.....###', '........', '....o..o', '...o...o'],
  // soytarı külahı
  deli: ['o.......', '##.....o', '###...##', '.###..##', '.####.##', '..######', '..######', '..######', '..wwwwww', '..owowow', '..wwwwww', '....####', '....#w##', '....####', '.....###'],
  // başak
  koylu: ['.......#', '......##', '...#..o#', '..##.#o#', '..#o##o#', '...#o###', '..#.###w', '.##.#.#w', '.#o##o#w', '..#o###w', '...###.w', '.......w', '.....w.w', '......ww', '.......w'],
};
export const ROLE = {
  vampir: { name: 'Vampir', a: '#e0405a', b: '#ffcf6b', w: '#fff1e0', bg: '#3a0f24', side: 'Vampirler' },
  doktor: { name: 'Doktor', a: '#3fb8a8', b: '#f0c766', w: '#f4fff8', bg: '#0d3a42', side: 'Köy' },
  kahin: { name: 'Kahin', a: '#7f8cff', b: '#ffb85c', w: '#f1f3ff', bg: '#23235e', side: 'Köy' },
  deli: { name: 'Deli', a: '#f08a3c', b: '#58c8bb', w: '#fff3d6', bg: '#4a2413', side: 'Kendisi' },
  koylu: { name: 'Köylü', a: '#e7bd56', b: '#d9603a', w: '#fff0c9', bg: '#3b3214', side: 'Köy' },
};
const NS = 'http://www.w3.org/2000/svg';
export function motif(role, size = 24) {
  const g = G[role] || G.koylu, c = ROLE[role] || ROLE.koylu, s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', `0 0 15 ${g.length}`); s.setAttribute('height', size); s.setAttribute('width', size * 15 / g.length);
  s.setAttribute('shape-rendering', 'crispEdges'); s.setAttribute('aria-hidden', 'true'); s.classList.add('motif');
  const d = { '#': '', o: '', w: '' };
  g.forEach((row, y) => [...row].forEach((ch, x) => { if (d[ch] != null) { d[ch] += `M${x} ${y}h1v1h-1z`; if (x < 7) d[ch] += `M${14 - x} ${y}h1v1h-1z`; } }));
  for (const [ch, col] of [['#', c.a], ['o', c.b], ['w', c.w]]) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d[ch]); p.setAttribute('fill', col); s.append(p); }
  return s;
}
// Basamaklı bordür şeridi (data URI)
export function band(a, b, bg) {
  const rows = ['#......o......', '##....ooo....#', '###..oo.oo..##', '##....ooo....#', '#......o......'];
  let r = ''; rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') r += `<rect x='${x}' y='${y}' width='1' height='1' fill='${ch === '#' ? a : b}'/>`; }));
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 14 5' width='56' height='20' shape-rendering='crispEdges'><rect width='14' height='5' fill='${bg}'/>${r}</svg>`)}")`;
}
