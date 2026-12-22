import { createNet, createRoom } from './net.js';
import { startApp } from './ui/app.js';

const q = new URLSearchParams(location.search);
// Dosya henüz yoksa import.meta.glob boş döner, derleme bozulmaz.
const real = import.meta.glob('./world/index.js');

export async function loadWorld(canvas, opts) {
  const make = real['./world/index.js'];
  if (make && q.get('world') !== 'flat') {
    try { return await (await make()).createWorld(canvas, opts); } catch (e) { console.error('[dünya] 3B sahne açılamadı', e); }
  }
  // Başarısız denemede tuval WebGL bağlamına kilitlenmiş olabilir; yenisiyle değiştir.
  let c = canvas;
  if (make && q.get('world') !== 'flat') { c = canvas.cloneNode(); canvas.replaceWith(c); }
  return (await import('./ui/flatworld.js')).createWorld(c, opts);
}
if (!window.__vkDemo) startApp({ net: createNet(), createRoom, loadWorld }).then((app) => { if (import.meta.env.DEV || q.has('debug')) window.__vk = app; });
