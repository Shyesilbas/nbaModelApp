# Canlı Veri Akışı (Push Hub)

Bu rapor, sitedeki bütün canlı verinin (maç sayfası, fikstür listesi, Günlük Draft, İstatistik Tahmini) ve biten maçların ESPN detayının (play-by-play, şut haritası, kazanma olasılığı) tarayıcıya nasıl geldiğini anlatır: neden bu yapıya geçildi, parçalar nasıl çalışıyor, ne kadar kaynak harcıyor, bir şey bozulursa nereye bakılır. Worker'ın diğer işleri (sonuç yazma, GitHub zamanlayıcısı) ve Supabase için [cloud_services.md](cloud_services.md) geçerlidir.

Kod: [`cloudflare/live-relay/src/hub.js`](../cloudflare/live-relay/src/hub.js) (sunucu), [`frontend/src/components/live/useLive.ts`](../frontend/src/components/live/useLive.ts) (tarayıcı kancaları), [`frontend/src/api/livePush.ts`](../frontend/src/api/livePush.ts) (anahtar ve yama uygulama), [`frontend/src/lib/finishedEspn.ts`](../frontend/src/lib/finishedEspn.ts) ve [`cloudflare/live-relay/src/index.js`](../cloudflare/live-relay/src/index.js) (biten maç önbelleği).

---

## 1. Neden değişti

2026-12-10'a kadar her tarayıcı ESPN verisini Worker üzerinden kendisi soruyordu:

| Sayfa | Sorma sıklığı | Her seferinde inen |
| :--- | :--- | :--- |
| Açık maç | 5 sn, sonra 3 sn | maç özeti, 150-430 KB |
| Fikstür listesi | 5 sn | günün skor tablosu, ~160 KB |
| Maç açıkken arkadaki liste | 30 sn | skor tablosu |
| Draft, İstatistik Tahmini | 30 sn | skor tablosu + oynanan her maçın özeti (8 maçta 9 istek) |

Her istek bir Worker çalışması sayılır ve ücretsiz plan günde 100.000 verir. Yük kullanıcı sayısıyla doğrusal büyüyordu. 2.000 kişilik bir gecede yalnızca liste ~240.000, Draft ve İstatistik Tahmini ~540.000 istek ederdi; kota birkaç kat aşılır ve gecenin geri kalanında canlı skor, push ve sonuç yazma birlikte dururdu (kota 00:00 UTC'de, yani Türkiye saatiyle 03:00'te yenilenir; maçlar 03:00-09:00 arasındadır).

## 2. Genel yapı

```
ESPN ──(2-60 sn'de bir, izleyen varsa)──> LiveHub (tek Durable Object)
                                            │  WebSocket: ilk mesaj tam veri,
                                            │  sonra yalnızca değişenler
                                            ▼
                     maç sayfası · fikstür listesi · Draft · İstatistik Tahmini
                                            │
                     bağlantı yoksa ────────┘──> eski yol: Worker /espn/* polling
```

- **Tek nesne:** Tüm bağlantılar `LiveHub` adlı tek bir Durable Object'e gider (`idFromName("hub")`). ESPN'i her veri için bütün izleyiciler adına bir kez sorar ve sonucu herkese gönderir.
- **İzleyiciden bağımsız:** Sunucunun iş miktarı izleyici sayısıyla değil, izlenen veri sayısıyla belirlenir. Her kullanıcı yalnızca bağlanırken bir istek harcar.
- **İzleyen yoksa iş yok:** Hub kendiliğinden hiç uyanmaz. İlk bağlantı döngüyü başlatır, son bağlantı gidince döngü durur. Maç saatini bilen bir zamanlayıcı yoktur.
- **Yedek yol:** Bağlantı kurulamazsa ya da koparsa sayfalar eski polling'e döner ve bağlantıyı 2 saniyeden 30 saniyeye uzayan aralıklarla yeniden dener.
- **Neden tek nesne, maç başına değil:** Ücretsiz plan günde 13.000 GB-sn çalışma süresi veriyor. Tek nesne tüm geceyi karşılar; maç başına nesne kalabalık gecede alarmları ve süreyi katlar.
- **SQLite tabanlı:** Ücretsiz planda Durable Object yalnızca SQLite tabanlı olabilir (`wrangler.toml`: `new_sqlite_classes = ["LiveHub"]`).

## 3. Yayınlar

Tarayıcı `wss://nba-live.shyesilbas.workers.dev/live/ws?...` adresine bağlanır. Worker `Upgrade: websocket` başlığı yoksa 426 döner, varsa isteği hub'a iletir. Hub her bağlantıyı neyi izlediğini söyleyen bir etiketle kabul eder.

| Yayın | Adres | Etiket | İçerik | Kullanan |
| :--- | :--- | :--- | :--- | :--- |
| Maç | `?event=<ESPN id>&v=2` | `<id>` | Özetin dört alanı: header, boxscore, plays, winprobability | Maç sayfası |
| Skor tablosu | `?board=YYYYMMDD&v=2` | `sb:YYYYMMDD` | Her maçın durumu, takımları, skoru, çeyrek skorları, sezon kaydı | Fikstür listesi |
| Günün kutu skorları | `?box=YYYYMMDD&v=2` | `bx:YYYYMMDD` | O gün başlamış her maçın başlığı ve oyuncu istatistik satırları | Draft, İstatistik Tahmini |

- `YYYYMMDD`, ESPN'in ve programın kullandığı ABD (New York) günüdür.
- Hub her veriyi sitenin okuduğu alanlara indirger. Ölçülen boyutlar: 8 maçlık skor tablosu ESPN'de 160 KB, yayında 7 KB; bir maçın kutu skoru tam özette 433 KB, yayında 6 KB.
- `v=2`, sayfanın yama mesajlarını anladığını söyler. Skor tablosu ve kutu skoru yayınları yalnızca `v=2` ile açılır.
- **Eski sayfalar:** `v=2` göndermeyen maç bağlantıları (yama öncesi koddan kalan açık sekmeler) eski `delta` mesajını alır (`legacyMessage`). Bu yol birkaç gün sonra silinebilir.

## 4. Mesajlar

| Tür | Ne zaman | İçerik |
| :--- | :--- | :--- |
| `full` | Bağlanınca; hub hafızasını ve deposunu kaybetmişse | Bütün veri ve sıra numarası (`seq`) |
| `patch` | Veri her değiştiğinde | `from` (önceki sıra), `seq` (yeni sıra), `patch` (yalnızca değişen alanlar) |
| `beat` | 30 saniyede bir | Boş; aradaki proxy'lerin sessiz bağlantıyı kapatmaması için |
| `error` | Bağlanınca ESPN cevap vermezse | Hata metni; sayfa polling'e geçer |
| `delta` | Yalnızca eski sayfalara | Yeni oyunlar, güncel başlık ve kutu skoru |

**Yama biçimi** (`hub.js` `diff`, `livePush.ts` `applyPatch`):
- `{"=": değer}` alanı tamamen değiştirir.
- `{"o": {anahtar: yama}, "x": [silinen anahtarlar]}` bir nesnenin yalnızca değişen anahtarlarını taşır.
- `{"a": {sıra: yama}, "l": uzunluk}` bir dizinin değişen elemanlarını ve yeni uzunluğunu taşır; sona eklenenler değiştirme olarak gelir.
- Bir dizinin yaması dizinin kendisinden büyükse dizi bütün olarak gönderilir.

**Kayma olmaz:** Sayfa her yamada `from` değerinin elindeki sıra numarasıyla aynı olduğunu kontrol eder. Bir mesaj kaçmışsa bağlantıyı kapatır, yeniden bağlanır ve `full` ile baştan başlar. Tekrar oynatıcıda ve canlıda yeniden kurulan veri, ESPN'den doğrudan çekilenle karşılaştırıldı: birebir aynı.

**Ölçülen güncelleme boyutları:** maç yayınında gerçek hızda ~0,9 KB (canlı maçta ortalama 1,3 KB, en büyüğü 2,3 KB; eski `delta` 34-47 KB); kutu skoru yayınında ~0,8 KB.

## 5. Zamanlama

Hub, her veriyi ne sıklıkla değişebiliyorsa o sıklıkla sorar (`delayFor`):

| Veri | Durum | Sıklık |
| :--- | :--- | :--- |
| Maç | Oyun sürüyor | 2 sn |
| Maç | Çeyrek arası (`STATUS_END_PERIOD`) | 10 sn |
| Maç | Devre arasının ilk 13 dakikası (`STATUS_HALFTIME`) | hiç |
| Maç | Devre arasının son 2 dakikası | 10 sn |
| Maç | Maç öncesi ve sonrası | 30 sn |
| Skor tablosu | Bir maç sürüyor | 5 sn |
| Skor tablosu | Bir maçın başlama saati geçti, ESPN'de henüz başlamadı | 30 sn |
| Skor tablosu | Diğer | 60 sn |
| Kutu skorları | Bir maç sürüyor | 15 sn (biten maç bir daha çekilmez) |
| Kutu skorları | Diğer | 60 sn |

- **Alarm:** Durable Object'in kendine kurduğu çalar saattir. Hub her turun sonunda alarmı, sırası gelen ilk verinin ya da 30 saniyelik `beat` sinyalinin zamanına kurar. Uyanınca sırası gelenleri sorar, değişenleri gönderir ve bir sonraki alarmı kurar. Her uyanma bir istek sayılır.
- **Tek döngü:** Bütün veriler aynı alarmı paylaşır. Bir maç oynanırken alarm 2 saniyede bir çalar; o sırada liste ve kutu skoru da kendi sıraları geldiğinde aynı uyanmada sorulur. Bu yüzden devre arası seyrekleştirmesi alarm tasarrufunu yalnızca o an tek izlenen maç oysa sağlar. Kalabalık gecelerde kazanılan şey ESPN'e giden istek sayısıdır, kota değil.
- **Başlama anı:** NBA maçları programdan genelde 5-15 dakika geç başlar. Liste yayına ancak bir maçın programlanan saati geçince bağlandığı için daha erken bir kural gerekmez. Saat geçip maç başlamadıkça skor tablosu 30 saniyede bir sorulur; bu, `beat` sinyaliyle aynı aralık olduğu için fazladan alarm üretmez ve listedeki "Canlı" geçişi en fazla 30 saniye gecikir. Maç sayfası bundan etkilenmez, kendi yayınını izler. (2026-12-13'e kadar başlamaya 15 dakika kala 10 saniyede bir soruluyordu; liste o saatte bağlı olmadığı için o pencere neredeyse hiç işe yaramıyor, saat geçtikten sonra da ESPN'e gereğinden üç kat fazla istek gidiyordu.)
- **Mola ve challenge:** Bunlar için ayrı bir kural yok. ESPN durumu bunlarda "oyun sürüyor" gösterir; seyrek sormak moladan sonraki ilk sayıyı 20-30 saniye geç gösterirdi.
- **Yeni bağlantı beklemez:** Biri izlenmeyen bir veriye bağlanırsa hub onu hemen çeker ve alarmı en fazla 2 saniye sonraya çeker.

## 6. Hafıza ve depolama

- **Cloudflare boşta kalan nesneyi hafızadan atar:** Birkaç saniye iş yapmayan nesne hafızadan çıkarılır; WebSocket bağlantıları açık kalır (hibernation). Bu, faturalanan sürenin düşük kalmasını sağlar ama nesnenin değişkenleri kaybolur.
- **Anlık görüntü:** 8 saniye ya da daha uzun bir beklemeden önce (çeyrek arası, devre arası, kutu skoru, sakin liste) son veri ve sıra numarası nesnenin deposuna yazılır (`snap:<etiket>`). Hafıza kaybolmuşsa sonraki kontrol oradan devam eder ve yine küçük bir yama gönderir. Bu olmadan, her uzun beklemeden sonra bütün izleyicilere tam veri gidiyordu (test sırasında bulundu ve düzeltildi).
- **Devre arası başlangıcı:** Devre arasının ilk görüldüğü an `half:<id>` anahtarıyla depoya yazılır. Hafıza kaybolsa da 13 dakikalık sessizlik baştan sayılmaz; aksi halde ikinci yarının ilk dakikaları kaçabilirdi.
- **Temizlik:** Son bağlantı gidince bütün anlık görüntüler silinir. Devre arası kaydı devre arası bitince silinir.
- **Yazma sayısı:** Anlık görüntü yalnızca veri değiştiyse ve uzun bekleme öncesinde yazılır; dolu bir gecede birkaç bin satır eder. Ücretsiz sınır günde 100.000 satır yazmadır.

## 7. Tarayıcı tarafı

- **Tek kanca:** `useHubFeed` bütün yayınları yönetir. Bağlanır, `full` ve `patch` mesajlarını uygular, sıra boşluğunda yeniden bağlanır. Sekme arka plana geçince bağlantıyı kapatır, öne gelince yeniden açar; böylece arka planda açık duran sekmeler hub'ı çalıştırmaz.
- **Maç sayfası** (`useLiveGame`): Push açıkken polling yapılmaz. Bağlantı koparsa 3 saniyelik polling devralır. Sayfada hangisinin çalıştığını gösteren bir yazı yoktur (2026-12-13'te kaldırıldı); bakmak için Sorun giderme tablosuna bakın. Geçişte boş sayfa ya da geri giden skor görünmemesi için iki kopyadan oyun sayısı fazla olan gösterilir.
- **Fikstür listesi** (`useLiveScoreboardState`): Gösterilen gün bugün ya da dünse ve o günün programlanan başlama saati geçmiş, bitmemiş bir maçı varsa skor tablosu yayınına bağlanır; ilk maçın saatinden önce hiç bağlanmaz. Bağlantı yoksa 5 saniyede bir, maç açıkken 30 saniyede bir sorar. Bağlantı yeniden kurulurken son kopyası ekranda kalır.
- **Draft, İstatistik Tahmini ve profildeki gün pencereleri** (`useDayBoxes`; profilde `useLiveDay` aynı kancayı kullanır): Kutu skoru yayınına yalnızca seçilmiş oyuncusu olan bir maç başlamış ve sonuçlanmamışken bağlanır. Puanı aynı kural ve aynı isim eşleştirmesiyle hesaplar ([`liveLines.ts`](../frontend/src/components/live/liveLines.ts): `liveScoresFrom`, `liveStatLinesFrom`). Bağlantı yoksa eski 30 saniyelik sorgu çalışır. Maç sürerken canlı puanın tek kaynağı budur: sonuçlandırma işi puanı yalnızca maç bitince, final kutu skorundan bir kez yazar (2026-12-13'ten beri); tarayıcı veritabanına yazmaz.
- **Aralıklar:** Tarayıcıdaki bütün yenileme süreleri (3 sn maç, 5/30 sn fikstür, 30 sn gün kutu skorları, 30 sn'ye uzayan yeniden bağlanma) tek dosyadadır: [`lib/refresh.ts`](../frontend/src/lib/refresh.ts).
- **Anahtar** (`livePush.ts`):
  - `PUSH_DEFAULT = true`: push herkese açık.
  - Adrese `?push=0` eklemek o sekmede kapatır, `?push=1` açar.
  - `?push=ws://127.0.0.1:8787` yerel `wrangler dev` hub'ına bağlar.
  - Seçim sekmenin `sessionStorage`'ında (`nba-live-push`) tutulur ve uygulama başlamadan okunur, çünkü yönlendirici bilmediği parametreleri adresten siler.

## 8. Biten maçlar: 7 günlük önbellek

Push hub yalnızca süren maçlar içindir. Maçlar sayfasında biten bir maçın detayı açılınca sayfa ESPN'in tam maç verisini hub'dan değil, relay Worker'ın normal `/espn/*` yolundan bir kez ister. Bu veriyle biten maçta da canlı maçtaki parçalar gösterilir: kazanma olasılığı grafiği, şut haritası, "Maç Akışı" sekmesindeki tam play-by-play ve oyuncu fotoğrafları için ESPN oyuncu numarası eşleştirmesi (`matchEspnAthleteId`). ESPN'de bulunmayan eski maçlarda bu parçalar gizlenir; Maç Akışı sekmesi "Tam maç akışı bulunamadı" der.

**Akış** (`loadFinishedEspnGame`):
1. Sayfanın veri deposunda maç bitmiş görünüyorsa ve canlı değilse yükleme başlar. Depo maçları sabah senkronundan sonra, yani o gecenin son maçı bittikten sonra bitmiş sayar.
2. `/espn/scoreboard?dates=YYYYMMDD&final=1` ile o günün listesi alınır ve ESPN maç numarası takım kısaltmalarıyla bulunur.
3. `/espn/summary?event=<id>&final=1` ile tam özet (150-430 KB) alınır ve canlı maçla aynı ayrıştırıcıdan geçer (`parseLiveGame`).

**Üç katmanlı önbellek:**

| Katman | Süre | Ne sağlar |
| :--- | :--- | :--- |
| Cloudflare kenar önbelleği | 7 gün (`FINAL_CACHE_SECONDS = 604800`) | ESPN'e her veri merkezi için haftada en fazla bir istek gider |
| Tarayıcı HTTP önbelleği | 7 gün (`Cache-Control: public, max-age=604800`) | Aynı kullanıcı sayfayı yenilese de Worker'a yeniden istek gitmez |
| Sayfa hafızası | Sekme açık kaldıkça | Aynı maç tekrar açılınca ya da detay ile Maç Akışı sekmesi aynı anda isteyince tek istek yapılır. Bölüm hızlı değiştirilince ortak istek iptal edilmez, yalnızca ayrılan bölüm beklemeyi bırakır (2026-12-13'e kadar iptal ediliyordu ve Maç Akışı "signal is aborted" hatası gösteriyordu) |

- **Relay'deki değişiklik:** `final=1` önbellek süresini 3 saniyeden 7 güne çıkarır ve ayrı bir önbellek kaydı açar. Hata cevapları (400-599) hiç önbelleğe alınmaz.
- **Neden güvenli:** Biten maçın verisi değişmez; 7 gün boyunca aynı cevabı vermek doğru sonucu verir.
- **Maliyet:** Detayı ilk kez açan her tarayıcı 2 Worker isteği harcar (liste ve özet), sonra 7 gün boyunca hiç harcamaz. Hub'ın alarm ve süre kotasına dokunmaz. Kenar önbelleği çalıştığı için ESPN'e giden istek izleyici sayısıyla artmaz.
- **Doğrulandı (2026-12-12):** Aynı `final=1` isteği ikinci kez gönderildiğinde Cloudflare `cf-cache-status: HIT` döndü.

**Canlı yoldan ayrı önbellek.** Cloudflare kenar önbelleği kaydı ESPN adresine göre tutar. `final=1` parametresi bu yüzden ESPN adresinde bırakılır (ESPN onu yok sayar; cevaplar birebir aynı olduğu denendi). Böylece biten maç kaydı canlı yolun (relay'in 3 saniyelik yolu, hub, sonuç yazma) kaydından ayrıdır: gün sürerken yapılan bir `final=1` istek bile o günün canlı skorunu, push yayınını ya da sonuç yazmayı 7 gün eski veriyle dolduramaz. 5b97d06'da parametre siliniyordu ve iki yol aynı kaydı paylaşıyordu (bir `final=1` kaydının parametresiz isteğe `age: 10` ile döndüğü görüldü); bu, sonraki commit'te düzeltildi.

## 9. Maliyet

**Ücretsiz plan sınırları** ([Durable Objects fiyatlandırması](https://developers.cloudflare.com/durable-objects/platform/pricing/), [limitler](https://developers.cloudflare.com/durable-objects/platform/limits/)):

| Kalem | Ne sayılır | Günlük sınır |
| :--- | :--- | :--- |
| Worker isteği | Her `/espn/*` sorgusu, her `/live/ws` bağlantısı, iki cron tetikleyicisi (günde 576) | 100.000 |
| Durable Object isteği | Her alarm, her bağlantı; tarayıcıdan gelen WebSocket mesajları (sitemiz göndermez) | 100.000 |
| Durable Object süresi | Nesnenin iş yaptığı süre | 13.000 GB-sn |
| Giden veri | Cloudflare ücret almıyor | sınır yok |

**Ölçülenler** (Cloudflare paneli, nba-live_LiveHub):
- 2026-12-11 sabahı (hub'ın ilk saati, çoğu test): 346 istek (320 alarm, 13 bağlantı), 1,48 GB-sn, istek başına ortanca 32 ms, en çok 13,9 MB bellek.
- 2026-12-11/12 gecesi, kimse maç sayfası açmadan: 0 istek, 0 süre. Worker'da 296 çalışma (~288 cron, kalanı liste ve durum kontrolleri).
- 2026-12-12 maç gecesinin tamamı (son 24 saat, ölçüm 2026-12-13 11:25 UTC): ~2k istek (~1,8k alarm, 210 bağlantı), 11,51 GB-sn, ~1k giden WebSocket mesajı, 38 satır yazma ve 66 okuma, CPU P50 1,7 ms ve P99 6,5 ms, bellek P99 10 MB, "Exceeded CPU limits" 0. Gelen 209 "hibernatable" WebSocket mesajı bağlantı sayısıyla aynıdır; sitemiz mesaj göndermediği için bunlar kapanış çerçeveleridir.
- Tahminle karşılaştırma: tahmin, maçların 6 saat boyunca kesintisiz izlendiğini varsayar (~10.800 alarm, ~45 GB-sn). Gerçekte hub yalnızca biri izlerken çalışır; bu gece tahminin ~%17'si kadar alarm ve ~%26'sı kadar süre harcadı. Günlük kotanın istekte %2'si, sürede %0,1'i.
- Faturalanan süre yalnızca alarmların ve bağlantıların iş süresi; iki alarm arasındaki bekleme faturalanmıyor.

**Bir gece için tahmin** (6 saat maç, 8 maç):

| Aynı gece | Alarm | Bağlantı | Süre | Kota kullanımı |
| :--- | :--- | :--- | :--- | :--- |
| 10 kişi | ~10.800 | ~50-100 | ~45 GB-sn | ~%11 |
| 2.000 kişi | ~10.800 | ~10.000-20.000 | ~45 GB-sn | ~%25-30 |
| 20.000 kişi | ~10.800 | ~100.000-200.000 | ~45 GB-sn | aşılır (bağlantılardan) |

- Alarm ve süre izleyici sayısından bağımsızdır; artan tek kalem bağlantılardır (kişi başı ~5-10: sayfa değiştirme, sekmeye dönme).
- Karşılaştırma: aynı 2.000 kişi eski yapıda yalnızca liste ve Draft için 700.000'in üzerinde istek ederdi.

## 10. Sınırlar ve büyüme adımları

- **Tek nesnenin kapasitesi:** Durable Object tek iş parçacığında çalışır. Her güncellemeyi bütün bağlantılara tek tek yazar. Güncellemeler ~1 KB olduğu için birkaç bin eşzamanlı bağlantı rahattır. Cloudflare kesin bir bağlantı sayısı vermiyor; on binlerde ölçmek gerekir.
- **Bağlanınca inen tam veri:** Maç yayınında 150-195 KB, kutu skorunda maç başına ~6 KB, listede ~7 KB. Kullanıcı sekmeye her dönüşünde bir kez iner. Asıl veri yükü artık budur.
- **ESPN'in kendi gecikmesi:** Skor cevabı ESPN'de 7 saniye önbellekte; play-by-play skoru 10-20 saniye geriden izler. Bu kısım bizim elimizde değil.
- **Büyürse, sırasıyla:**
  1. 5 dolarlık Workers planı: ayda 10 milyon istek; bağlantı kotası sorunu biter.
  2. Hub'ı bölmek: ESPN'i tek nesne çeker, bağlantılar 10-20 dağıtıcı nesneye yayılır. Alarm sayısı dağıtıcı sayısıyla artar, izleyiciyle değil.
  3. Bağlanınca inen tam maç verisini küçültmek (ör. yalnızca son oyunlar, gerisi istenince).

## 11. İşletim

**Kurulum:** Worker GitHub'a bağlıdır (Workers Builds); main'e gelen ve `cloudflare/live-relay/` altında bir dosyayı değiştiren push'ta Cloudflare kendisi kurar (Build watch paths, 2026-12-13'ten beri). Site, veri ya da doküman push'ları Worker'ı yeniden kurmaz, böylece canlı bağlantılar düşmez. Önceden her push kuruluyordu: 2026-12-12/13'te 24 saatte 52 sürüm. Sunucu kurulumu genelde siteden (Pages) önce biter. Yeni bir mesaj biçimi eklerken eski hub'ın onu reddetmesi sayfayı polling'e düşürmelidir, dondurmamalıdır: yeni parametreler bu yüzden eski hub'da 400 alır ve sayfa polling'e geçer.

**Panelde bakılacak yer:** Cloudflare → Workers & Pages → Durable Objects → nba-live_LiveHub → Metrics. "Requests by type" (Alarm, HTTP), "WebSocket messages", "Billable duration", "Storage operations". "Errors" sayısı bağlantı (HTTP) sayısına eşittir: Cloudflare kapanan her WebSocket bağlantısını hata sayar (bir kısmı "Client disconnected" diye ayrılır). Gerçek hata "Worker threw exception", "Internal", CPU ya da bellek aşımı satırlarındadır; 2026-12-13'te hepsi 0'dı.

**Yerelde denemek** (`.claude/launch.json` yapılandırmaları):
1. `live-mock`: ESPN'i taklit eden tekrar oynatıcı (`scripts/ops/mock_live_espn.py`, port 8010). `/mock/speed?x=20`, `/mock/pause`, `/mock/resume`, `/mock/restart`.
2. `live-hub`: `npx wrangler@4 dev --config cloudflare/live-relay/wrangler.toml --port 8787 --ip 127.0.0.1 --var ESPN_BASE:http://127.0.0.1:8010/espn`.
3. `api` ve `frontend`, sonra `http://localhost:5173/?tab=mock-live&push=ws://127.0.0.1:8787`. "Fikstürde gör" listeyi de tekrar oynatıcıya bağlar.
4. Tekrar oynatıcının `dates` parametresi yalnızca maçın ABD gününe cevap verir; kutu skoru ve liste yayınlarını o günle açın.

**Sorun giderme:**

| Belirti | Bakılacak yer |
| :--- | :--- |
| Canlı maç push yerine polling ile geliyor | Tarayıcı geliştirici araçları, Ağ sekmesi: açık bir `/live/ws` WebSocket bağlantısı olmalı. Onun yerine 3 saniyede bir `/espn/summary` isteği görünüyorsa push kapalı ya da bağlantı kurulamadı. `sessionStorage` içindeki `nba-live-push` değerine ve konsoldaki WebSocket hatasına bakın; `/live/ws` Upgrade olmadan 426 dönmeli. |
| Skor donuyor, polling de yok | Sayfa açık bir bağlantıda mesaj alamıyor. Sekmeyi yenilemek yeni bir `full` getirir. Panelde Alarm sayısının arttığını kontrol edin. |
| Her güncellemede büyük mesaj | Hub hafızayı kaybediyor ve anlık görüntüyü okuyamıyor; panelde "Storage operations" sıfırsa yazma hatası vardır (Worker loglarında `hub: snapshot`). |
| Devre arasından sonra ikinci yarı geç geliyor | `half:<id>` kaydı; 13 dakikalık sessizlik ilk görülen andan sayılır. |
| Kotaya yaklaşılıyor | Panelde HTTP (bağlantı) sayısına bakın; alarm sayısı izleyiciyle artmaz. |
| Biten maçta grafik, şut haritası ya da Maç Akışı yok | Maç ESPN'de bulunamadı (eski arşiv maçı ya da takım kısaltması eşleşmedi). Tarayıcıda `/espn/scoreboard?dates=...&final=1` cevabına bakın. |
| Push'u herkes için kapatmak | `livePush.ts` içinde `PUSH_DEFAULT = false` yapıp main'e gönderin; sayfalar polling'e döner. |

## 12. Açık işler

- Eski `delta` yolunu (`legacyMessage`, `FULL_EVERY`) yama öncesi sekmeler kapandıktan sonra silmek.

## 13. Değişiklik geçmişi

| Commit | Tarih | Değişiklik |
| :--- | :--- | :--- |
| `3a6d60c` | 2026-12-11 | Açık maç 5 yerine 3 saniyede bir sorulur |
| `e7aa042` | 2026-12-11 | Hub ve maç yayını, anahtarın arkasında |
| `c7742e8` | 2026-12-11 | Atanı belli olmayan şutta sayfanın çökmesi düzeltildi; `?push` anahtarı yönlendiriciden önce okunur |
| `42d9500` | 2026-12-11 | Push herkese açık (canlı maçta doğrulandıktan sonra) |
| `a7a3e02` | 2026-12-11 | Aralarda seyrek sorma, devre arası sessizliği; maç açıkken liste sorgusu durur |
| `311423e` | 2026-12-11 | Yalnızca değişen alanları taşıyan yamalar, sıra numarası |
| `f732fc2` | 2026-12-11 | Aynı anda bağlanan ikinci sayfanın ilk mesajı alamaması düzeltildi |
| `74241a3` | 2026-12-12 | Fikstür listesi skor tablosu yayınına geçti |
| `63b8c32` | 2026-12-12 | Draft ve İstatistik Tahmini kutu skoru yayınına geçti; uzun beklemeler öncesi anlık görüntü |
| `5b97d06` | 2026-12-12 | Biten maçlar ESPN detayını relay'den `final=1` ile alır; 7 günlük kenar ve tarayıcı önbelleği; biten maçta Maç Akışı sekmesi |
| 5b97d06 sonrası | 2026-12-12 | `final=1` ESPN adresinde kalır; biten maç önbelleği canlı yoldan ayrıldı |
| `c2e7aac` | 2026-12-13 | Hub değişmedi; Worker'ın cron'u ikiye bölündü (sonuç işi ve zamanlayıcı ayrı çalışır), Bölüm 9'daki istek satırı buna göre |
| `6259730` ve sonrası | 2026-12-13 | Hub değişmedi; draft ve stat pick puanları veritabanına maç sırasında değil, maç bitince bir kez yazılır, canlı puan yalnızca bu yayından gelir. Profildeki gün pencereleri de kutu skoru yayınına bağlanır (yeni tüketici, mesaj biçimi aynı). Ölçülen etki: sonuç işinin maç sırasındaki CPU'su 10-15 ms'den 6 ms'ye indi |
| devre arası 13 dk | 2026-12-13 | Devre arası sessizliği 10 dakikadan 13 dakikaya çıktı (`HALFTIME_QUIET_MS`); son 2 dakika 10 saniyede bir sorgulanır |
| skor tablosu başlama kuralı | 2026-12-13 | Skor tablosundaki "15 dakika içinde başlayacak maç: 10 sn" kuralı kalktı; başlama saati geçmiş ama başlamamış maç varken 30 sn (`BOARD_DUE_MS`) |
| `42ad1e3`, `515de40` | 2026-12-13 | Hub değişmedi; tarayıcı tarafı tek yerde toplandı (`useDayBoxes`, `liveLines.ts`, `lib/refresh.ts`), biten maç isteği hızlı bölüm değişiminde iptal edilmez |
| Workers Builds izleme yolu | 2026-12-13 | Panelde Build watch paths "Include paths" `*` yerine `cloudflare/live-relay/*`. Her kurulum Durable Object'i yeniden başlatıp açık WebSocket'leri kapattığı için, Worker'a dokunmayan push'lar (frontend, snapshot ve morning sync bot commit'leri) artık canlı izleyenlerin bağlantısını düşürmez. |
| canlı belgeler | 2026-12-13 | Hub değişmedi; Worker'a `/docs` yolları ve üçüncü Durable Object (`DocStore`) eklendi: sitenin kurulumlar arasında değişen dosyaları (defter, sakatlık raporu, tahminler). Ayrıntı ve maliyet: [cloud_services.md](cloud_services.md) "Canlı belgeler" |
