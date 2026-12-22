// Küçük DOM yardımcıları. Metin her zaman textContent ile girer.
export function h(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  if (name === 'button') el.type = 'button';
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((x) => x != null && x !== false));
  return el;
}
export const setText = (el, t) => { t = t == null ? '' : String(t); if (el.textContent !== t) el.textContent = t; };
export const show = (el, on) => { if (el.hidden === !!on) el.hidden = !on; };
export const cls = (el, name, on) => el.classList.toggle(name, !!on);

// Anahtarlı liste: düğümler korunur, böylece canlı güncelleme dokunuşu yutmaz.
export function keyed(parent, items, key, create, update) {
  const map = parent._keys ||= new Map(), seen = new Set();
  let at = parent.firstElementChild;
  for (const it of items) {
    const k = key(it); seen.add(k);
    let el = map.get(k);
    if (!el) { el = create(it); map.set(k, el); }
    update(el, it);
    if (el === at) at = at.nextElementSibling; else parent.insertBefore(el, at);
  }
  for (const [k, el] of map) if (!seen.has(k)) { el.remove(); map.delete(k); }
}

const P = {
  mic: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7',
  micOff: 'M9 9.5V11a3 3 0 0 0 4.9 2.3M15 10.5V6a3 3 0 0 0-5.7-1.3M5.5 11a6.5 6.5 0 0 0 10.6 5M18.5 11a6.5 6.5 0 0 1-.6 2.8M12 17.5V21M8.5 21h7M4 3l16 18',
  chat: 'M4 5h16v11H11l-5 4v-4H4z',
  gear: 'M12 8.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4zM12 3v2.6M12 18.4V21M3 12h2.6M18.4 12H21M5.6 5.6l1.9 1.9M16.5 16.5l1.9 1.9M5.6 18.4l1.9-1.9M16.5 7.5l1.9-1.9',
  people: 'M9 11a3.2 3.2 0 1 0 0-6.4A3.2 3.2 0 0 0 9 11zM3 19c0-3.2 2.6-5.4 6-5.4s6 2.2 6 5.4M16 5.2a3 3 0 0 1 0 5.6M17.5 14c2.2.6 3.7 2.4 3.7 5',
  smile: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM8.8 9.6v.8M15.2 9.6v.8M8 14c1 1.6 2.4 2.4 4 2.4s3-.8 4-2.4',
  copy: 'M9 9h11v11H9zM15 9V4H4v11h5',
  share: 'M12 15V4M8 7.5L12 3.5l4 4M5 12v8h14v-8',
  close: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7',
  plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
  moon: 'M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z',
  warn: 'M12 4l9 16H3zM12 10v4.5M12 17.2v.3',
  sound: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
  soundOff: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
  send: 'M4 12L20 4l-5 16-3.5-6.5z',
  help: 'M9 9.2A3 3 0 1 1 13 12c-.7.4-1 .9-1 1.8M12 17v.3M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z',
  back: 'M14.5 5.5L8 12l6.5 6.5',
};
export function icon(name, size = 24) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size);
  s.setAttribute('aria-hidden', 'true'); s.classList.add('ico');
  const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', P[name]); s.append(p);
  s.set = (n) => { if (s._n !== n) { s._n = n; p.setAttribute('d', P[n]); } };
  s._n = name;
  return s;
}
const FACES = Object.values(import.meta.glob('./avatars/*.webp', { eager: true, query: '?url', import: 'default' }));
export const AVATARS = ['Şövalye', 'Barbar', 'Büyücü', 'Haydut', 'Kukuletalı', 'Mavi Şövalye', 'Kızıl Büyücü', 'Yeşil Haydut'];
export function face(i) {
  const img = h('img', { alt: '', draggable: false }), el = h('span.face', {}, img);
  el.set = (n) => { n = FACES[n] ? n : 0; if (el._n !== n) { el._n = n; img.src = FACES[n]; el.dataset.a = n; } };
  el.set(i); return el;
}
