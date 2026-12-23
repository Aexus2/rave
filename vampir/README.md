# Vampir Köylü
Tarayıcıda oynanan, sesli, 3D ve online Vampir Köylü. Canlı: https://aexus2.github.io/rave/vampir/

- Bu klasör: yayınlanan sayfa. `kaynak/`: kaynak kod (`client` arayüz ve 3D, `server` Cloudflare Worker).
- Oyun sunucusu: vampir-koylu.aexus.workers.dev
- Derlemek için `kaynak/client/public/models` klasörüne `vampir/models` dosyalarını kopyala.
- 3D modeller: KayKit, Kay Lousberg (CC0).

- `ses-testi.html`: cihazın ses aktarma (TURN) sunucusuna ulaşıp ulaşmadığını gösterir.
- Ses aktarma günde 300 girişle sınırlı (Worker ayarı `TURN_DAILY`). Sınır dolunca doğrudan bağlantıyla devam eder.
