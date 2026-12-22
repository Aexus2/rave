# IQ testi

20 soruluk Türkçe IQ testi. X kullanıcı adıyla girilir, sıralama ve paylaşım görseli vardır.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Aexus2/rave/tree/main/iq)

- `index.html`: sayfa
- `sorular.js`: soru üretici, puanlama ve paylaşım görseli
- `worker.js`: sıralama sunucusu (Cloudflare Worker + D1). Puanı sunucu hesaplar.
- `s/<puan>/`: X'te görselli kart çıkaran paylaşım sayfaları

Canlı: https://aexus2.github.io/rave/iq/ (sıralama sunucusu: iq-testi.aexus.workers.dev). Başka hesaba kurmak için yukarıdaki düğme.
