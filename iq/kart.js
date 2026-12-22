// Sonuç görseli (1200x630)
const INK = '#17120f', PAPER = '#ffffff', MID = '#ff5a36';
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
  c.textAlign = 'left'; c.fillStyle = PAPER; c.font = f(700, 30); c.fillText(`Timeline ile %${(iq - 60) / 4 * 5} aynı kafada`, 56, 600);
  c.textAlign = 'right'; c.fillText('Sen kaç alırsın?', 1144, 600);
}
