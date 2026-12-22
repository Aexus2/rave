import { ROLE } from './motifs.js';
export const PHASE = { lobby: 'Oda', reveal: 'Kartlar dağıtıldı', night: 'Gece', dawn: 'Şafak', day: 'Gündüz', vote: 'Oylama', verdict: 'Karar', end: 'Oyun bitti' };
export const EMOTES = [['wave', 'El salla'], ['laugh', 'Gül'], ['point', 'Göster'], ['clap', 'Alkışla'], ['scared', 'Kork'], ['facepalm', 'Of çek']];
export const ABILITY = {
  vampir: 'Her gece bir kurban seç. Gündüz köylü gibi davran, yakalanma.',
  doktor: 'Her gece birini koru. Aynı kişiyi iki gece üst üste koruyamazsın.',
  kahin: 'Her gece birinin gerçek yüzünü gör: vampir mi, değil mi?',
  deli: 'Köyü kandır. Oylamada seni elerlerse tek başına kazanırsın.',
  koylu: 'Özel gücün yok, sesin var. Konuş, dinle, vampirleri oyla.',
};
export const WIN = { koy: ['Köy kazandı', 'Son vampir de gitti, köy rahat uyuyacak.'], vampir: ['Vampirler kazandı', 'Köyde onları durduracak kimse kalmadı.'], deli: ['Deli kazandı', 'Köy tuzağa düştü, tam da bunu istiyordu.'] };
export const nameOf = (s, id) => s.players.find((p) => p.id === id)?.name || 'Biri';
export const mmss = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

/** Şu an ne yapmalıyım? → { line, mode, targets, selected, head, done } */
export function guide(s) {
  const me = s.me, alive = s.players.filter((p) => p.alive), out = { line: '', mode: null, targets: null, selected: null, head: '' };
  if (s.phase === 'reveal') { out.line = 'Kartını kimseye gösterme.'; return out; }
  if (!me.alive && s.phase !== 'end' && s.phase !== 'lobby') {
    out.line = 'Hayaletsin. Yalnız ölüler seni duyar.';
    if (s.phase === 'vote') { out.mode = 'vote'; out.targets = alive.map((p) => p.id); out.head = 'Oylar'; out.readonly = true; }
    return out;
  }
  if (s.phase === 'night') {
    const t = me.acted;
    if (me.role === 'vampir') {
      out.mode = 'act'; out.head = 'Kurbanını seç'; out.selected = t;
      out.targets = alive.filter((p) => p.id !== me.id && p.role !== 'vampir').map((p) => p.id);
      const many = alive.filter((p) => p.role === 'vampir').length > 1;
      out.line = t ? `Kurban: ${nameOf(s, t)}.${many ? ' Diğer vampirleri bekle.' : ''}` : many ? 'Kurbanı fısıldaşarak seçin. Köylüler sizi duymaz.' : 'Bu gece kimin öleceğini seç.';
    } else if (me.role === 'doktor') {
      out.mode = 'act'; out.head = 'Kimi koruyacaksın?'; out.selected = t;
      out.targets = alive.filter((p) => p.id !== me.lastProtected).map((p) => p.id);
      out.line = t ? `Bu gece koruduğun: ${t === me.id ? 'kendin' : nameOf(s, t)}.` : 'Vampirden koruyacağın kişiyi seç.';
    } else if (me.role === 'kahin') {
      const known = new Set(me.seen.map((x) => x.id));
      if (t) { const r = me.seen.find((x) => x.id === t); out.line = r ? `${nameOf(s, t)} vampir${r.vampir ? '!' : ' değil.'}` : 'Görünen o ki...'; out.seer = r; } else {
        out.mode = 'act'; out.confirm = 'Yüzüne bak'; out.head = 'Kimin yüzünü göreceksin?'; out.line = 'Bir kişi seç, vampir mi öğren.';
        out.targets = alive.filter((p) => p.id !== me.id && !known.has(p.id)).map((p) => p.id);
      }
    } else out.line = 'Köy uyuyor. Sabahı bekle.';
    return out;
  }
  if (s.phase === 'day') { out.line = 'Konuşun. Vampir kim?'; out.mode = 'skip'; return out; }
  if (s.phase === 'vote') {
    out.mode = 'vote'; out.head = 'Kim gitsin?'; out.selected = s.votes[me.id] || null;
    out.targets = alive.filter((p) => p.id !== me.id).map((p) => p.id);
    out.line = !out.selected ? 'Şüphelendiğin kişiye oy ver.' : out.selected === 'skip' ? 'Boş oy verdin. Değiştirebilirsin.' : `Oy verdiğin: ${nameOf(s, out.selected)}. Değiştirebilirsin.`;
    return out;
  }
  return out;
}
export function banner(s) {
  const l = s.last;
  if (s.phase === 'dawn') return l?.victim ? { t: `${nameOf(s, l.victim)} öldü`, d: 'Vampirler bu gece onu aldı.', role: l.role, bad: true } : { t: 'Kimse ölmedi', d: 'Köy bu geceyi kayıpsız atlattı.' };
  if (s.phase === 'verdict') return l?.victim ? { t: `${nameOf(s, l.victim)} elendi`, d: 'Köy kararını verdi.', role: l.role, bad: l.role !== 'vampir' } : { t: 'Kimse elenmedi', d: 'Köy anlaşamadı. Gece yaklaşıyor.' };
  return null;
}
export const roleName = (r) => ROLE[r]?.name || '';
export function hears(s, voice) {
  if (voice.mic !== 'on') return { denied: 'İzin gerekli', missing: 'Mikrofon yok', busy: 'Mikrofon meşgul', asking: 'İzin bekleniyor' }[voice.mic] || 'Mikrofonu aç';
  if (!s.voice.speakTo.length) return s.phase === 'lobby' || s.phase === 'end' ? (voice.muted ? 'Sesin kapalı' : 'Sesin açık') : s.phase === 'reveal' || s.phase === 'night' && s.me.alive ? 'Seni duyan yok' : voice.muted ? 'Sesin kapalı' : 'Sesin açık';
  if (voice.muted) return 'Sesin kapalı';
  if (voice.ptt && !voice.held) return 'Bas konuş';
  if (!s.me.alive && s.phase !== 'end') return 'Ölüler duyuyor';
  if (s.phase === 'night') return 'Vampirler duyuyor';
  return 'Herkes duyuyor';
}
