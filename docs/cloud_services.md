# Bulut Servisleri: Cloudflare Worker ve Supabase

Bu rapor, sunucusuz (GitHub Pages) siteye eklenen iki ücretsiz bulut servisini anlatır: canlı skor ve play-by-play, oyun sonuçlarının işlenmesi ve GitHub iş akışlarının zamanlaması için **Cloudflare Worker**, giriş ve coin'li tahmin oyunu ("Modeli Yen") için **Supabase**. Her bölüm üç soruyu cevaplar: panelde ne kuruldu, kod onu nasıl kullanıyor, bir şey bozulursa nereye bakılır.

> [!NOTE]
> Genel veri akışı [`pipeline_overview.md`](pipeline_overview.md) (madde 5 ve 6), frontend kuralları [`frontend/src/api/README.md`](../frontend/src/api/README.md) ve [`frontend/src/components/README.md`](../frontend/src/components/README.md), veritabanı şeması [`supabase/README.md`](../supabase/README.md) içindedir.

## Genel Resim

```text
                 tarayıcı (nbamodel.app veya localhost)
                 |                 |                    |
   statik JSON   |      canlı skor |         giriş, oran, tahmin, bakiye
   (site/api)    |                 v                    v
                 |   Cloudflare Worker "nba-live"   Supabase (Postgres + Auth)
                 |        |        |                    ^            ^
                 |        |        v                    |            |
                 |        |  ESPN JSON API      pages.yml senkronu   Worker cron settle işi
                 |        |                     (maçlar, oranlar)    (sonuçlar, 5 dk)
                 |        v
                 |   GitHub Actions: snapshot.yml, morning-sync.yml (Worker cron başlatır)
                 |        |
                 +--------+-- pages.yml (statik siteyi kurar)
```

- Site hâlâ sunucusuz: maç, oyuncu ve tahmin verisi statik JSON dosyalarından gelir.
- Canlı skor ve play-by-play maç sırasında Worker üzerinden okunur. Repoya commit yapılmaz, site yeniden kurulmaz.
- Worker'ın 5 dakikalık cron'u iki iş yapar: oyun sonuçlarını Supabase'e yazar (coin ödemesi) ve GitHub iş akışlarını maç saatlerine göre başlatır. Dışarıda başka bir cron servisi kullanılmaz.
- Kullanıcıya ait her şey Supabase'de durur: hesap, görünen isim, tahminler, bakiye. Tarayıcı Supabase'e doğrudan bağlanır.
- İkisi de ücretsiz katmanda kalır. Ücretli tek seçenek (Supabase özel alan adı) kullanılmadı.

## Cloudflare Worker (canlı skor, sonuçlar, zamanlayıcı)

### Neden var

ESPN'in herkese açık JSON API'si (`site.api.espn.com`) tarayıcıdan gelen istekleri Akamai üzerinden "Access Denied" ile reddeder, sunuculardan gelenleri ise cevaplar. Worker, Cloudflare'in sunucusunda çalışan küçük bir aracıdır: isteği ESPN'e kendisi atar, cevaba CORS başlığı ekler ve tarayıcıya geri verir.

### Panelde yapılanlar

- Cloudflare hesabında `nba-live` adlı bir Worker var, adresi `https://nba-live.shyesilbas.workers.dev`.
- Worker GitHub reposuna bağlı (Workers Builds). Kök klasörü `cloudflare/live-relay`. Main'e her push'ta Cloudflare Worker'ı kendisi yeniden kurar. Elle `wrangler deploy` gerekmez.
- Ayar dosyası [`cloudflare/live-relay/wrangler.toml`](../cloudflare/live-relay/wrangler.toml): ad, giriş dosyası, `workers_dev = true`.
- Ücretsiz katman günde 100.000 istek verir.
- **Secret'lar:** `SUPABASE_SECRET_KEY` ve `GITHUB_DISPATCH_TOKEN`. İkisi de Worker > Settings > **Variables and secrets** bölümüne türü **Secret** seçilerek eklenir. Settings > **Build** altındaki aynı adlı bölüm yalnızca derleme sırasında kullanılır; oraya eklenen değeri çalışan Worker görmez (`/settle/status` bu durumda `missing` der).
- **Zamanlanmış iş (cron):** `wrangler.toml` içindeki `[triggers]` Worker'ı 5 dakikada bir çalıştırır ve Supabase sonuçlandırma işini yapar ([`settle.js`](../cloudflare/live-relay/src/settle.js)). Bunun için Worker'da `SUPABASE_SECRET_KEY` gerekir; Cloudflare panelinde Worker > Settings > Variables and Secrets bölümünde türü **Secret** seçilerek eklenir. Düz "Text" değişken olarak eklenirse de çalışır (`keep_vars = true` deploy'da silinmesini önler), ama değer panelde açık görünür. Secret yoksa her çalışma bunu loglayıp durur. Worker adresinde `/settle/status` anahtarı göstermeden durumunu söyler: `ok`, `missing` ya da `rejected <kod>`. Loglar `[observability]` ile Cloudflare panelindeki Logs sekmesinde görünür.
- **GitHub zamanlayıcısı:** Aynı cron, GitHub iş akışlarını maç saatlerine göre başlatır ([`dispatch.js`](../cloudflare/live-relay/src/dispatch.js)). Maç saatlerini Supabase'deki `games.start_utc`'den okur. `snapshot.yml` bir maçın başlamasına 25–30 dakika kala (maçı dondurur), 10–15 dakika kala (ikinci şans) ve maç günlerinde 15:00 UTC'den son maça kadar saatte bir (Pages sakatlık güncellemesi) başlatılır; `morning-sync.yml` gecenin son maçı final olduktan 30–35 dakika sonra başlatılır (son 16 saatte başlamış her maçın kazananı yazılmış ve önümüzdeki 8 saatte maç yok); böylece sonuçlar ve Paper Trading notları sabahı beklemez. 07:45 UTC'deki çalışma yedektir (ertelenen maç, kaçan çalışma, maçsız gün). 13 maçlı bir gün yaklaşık 23 snapshot çalışması demektir (eskiden dış cron ile günde 143). Worker'da `GITHUB_DISPATCH_TOKEN` secret'ı gerekir: yalnızca bu repo için, "Actions: Read and write" izinli fine-grained token. Durumu `/dispatch/status` adresi söyler (`ok`, `missing`, `rejected <kod>`).
- **İşlemci sınırı:** Ücretsiz planda bir çalışma yaklaşık 10 ms işlemci süresi kullanabilir. Bir maçın ESPN özeti yaklaşık 460 KB olduğu için sadece baştaki kutu skoru parçası (yaklaşık 26 KB, 0,4 ms) ayrıştırılır ve bir çalışmada en fazla 6 maç okunur; daha çok maç varsa ardışık çalışmalar sırayla alır.

### Kod: [`cloudflare/live-relay/src/index.js`](../cloudflare/live-relay/src/index.js)

- Tarayıcıya iki yol cevaplanır: `/espn/scoreboard` (bir günün maçları, `?dates=YYYYMMDD`) ve `/espn/summary` (tek maçın play-by-play, kutu skoru ve kazanma olasılığı, `?event=`). Ayrıca iki durum yolu vardır: `/settle/status` ve `/dispatch/status` (secret'ları göstermeden `ok`, `missing` ya da `rejected <kod>`). Cevapları 5 dakika önbellekte tutulur: her kontrol secret'la bir Supabase ya da GitHub isteği harcar ve yoğun istek GitHub token'ının saatlik limitini bitirip zamanlayıcıyı durdurmamalıdır. Secret değiştirildikten sonra yeni durum en geç 5 dakikada görünür. Başka her yol 404 döner, yani Worker genel amaçlı bir proxy olarak kullanılamaz.
- `scheduled` işleyicisi cron'da [`settle.js`](../cloudflare/live-relay/src/settle.js) ve [`dispatch.js`](../cloudflare/live-relay/src/dispatch.js) çalıştırır. GitHub API 5xx dönerse başlatma 3 saniye sonra bir kez daha denenir.
- **Önbellek:** Her cevap Cloudflare'in kenar sunucusunda 3 saniye tutulur (`CACHE_SECONDS`). Maçı kaç kişi izlerse izlesin, ESPN her adres için 3 saniyede en fazla bir istek görür.
- **Kim kullanabilir:** Sadece `https://nbamodel.app`, `https://www.nbamodel.app`, `https://shyesilbas.github.io` ve localhost/127.0.0.1 kaynaklı tarayıcılar cevap alır. Başka bir siteden gelen istek, ESPN'e gidilmeden 403 alır; böylece başkası günlük kotayı harcayamaz. Origin başlığı olmayan istekler (curl, adresi doğrudan açmak) test için cevaplanır.
- Cevaplara `X-Upstream-Status` başlığı eklenir; ESPN'in verdiği durum kodunu gösterir.
- **Canlı push (`/live/ws`, [`hub.js`](../cloudflare/live-relay/src/hub.js)):** Açık bir canlı maç sayfası, polling yerine tek bir WebSocket ile bağlanabilir. Bağlantılar tek bir Durable Object'e (`LiveHub`, SQLite tabanlı, ücretsiz planın şartı) gider. Nesne yalnızca izleyicisi olan maçların özetini ESPN'den çeker; sıklık maçın durumuna bağlıdır: oyun sürerken 2 saniyede bir, çeyrek aralarında 10 saniyede bir, devre arasının ilk 10 dakikasında hiç (devre arası 15 dakika sürer; başlangıcı depoda tutulur, nesne uyusa da sayım baştan başlamaz), son 5 dakikasında 10 saniyede bir, maç öncesi ve sonrası 30 saniyede bir. Fikstür listesi de aynı nesneye bağlanır (`?board=YYYYMMDD&v=2`): günün skor tablosu bütün izleyiciler için tek sefer çekilir, listenin okuduğu alanlara indirgenir ve bir maç sürerken 5 saniyede bir, başlamak üzere olan bir maç varken 10 saniyede bir, başka zaman 60 saniyede bir sorulur. Alarm bir sonraki maçın ya da 30 saniyelik bağlantı sinyalinin zamanına kurulur. Nesne veriyi sitenin okuduğu dört alana (header, boxscore, plays, winprobability) indirger ve değiştiyse gönderir: bağlanınca tüm maç (`full`, sıra numarasıyla), sonra yalnızca değişen alanlar (`patch`: yeni oyunlar, değişen kutu skoru hücreleri). Gerçek hızda bir güncelleme ~1 KB'tır (eski tam kutu skorlu `delta` ~35 KB idi). Sıra numarasında boşluk gören sayfa yeniden bağlanır ve tüm maçı yeniden alır. `v=2` olmadan bağlanan eski sayfalar bir süre daha eski `delta` mesajını alır. Kimse bağlı değilse alarm kurulmaz ve nesne uyur. Neden tek nesne: ücretsiz plan günde 13.000 GB-sn çalışma süresi veriyor; maç başına ayrı nesne kalabalık bir gecede bunu aşar, tek nesne bütün geceyi karşılar. Cloudflare boşta kalan nesneyi birkaç saniyede hafızadan atar (bağlantılar açık kalır); bu yüzden 8 saniyeden uzun bir beklemeden önce son kopya ve sıra numarası depoya yazılır ve sonraki kontrol yine küçük bir yama gönderir. Kimse kalmayınca bu kopyalar silinir. Böylece Worker isteği izleyici sayısıyla büyümez: her izleyici yalnızca bağlanırken bir istek harcar.

### Frontend bağlantısı

- [`frontend/src/api/liveGame.ts`](../frontend/src/api/liveGame.ts):
  - `RELAY_BASE` Worker adresidir; derleme sırasında `VITE_LIVE_BASE_URL` ile değiştirilebilir.
  - `fetchLiveScoreboard` ve `fetchLiveGame` ESPN cevabını uygulamanın tiplerine çevirir.
  - `liveOverlay`, canlı skorun kayıtlı skorun yerine ne zaman geçeceğine karar verir.
- [`frontend/src/components/live/`](../frontend/src/components/live/):
  - Fikstür, bugünün ve dünün bitmemiş maçlarını 5 saniyede bir sorar. Açık maç detayı 3 saniyede bir sorulur (ESPN cevabını zaten 7 saniye önbellekte tutar); o sırada liste 30 saniyede bir sorulur. Push açıksa ikisi de sorulmaz: liste ve maç detayı kendi WebSocket'ini kullanır ve bu aralıklar yalnızca bağlantı koptuğunda geçerlidir. Sekme gizliyse sorgu durur.
  - Canlı maç detayı (`LiveGameCardDetail`), bitmiş maçla aynı sayfayı kullanır. Sekmeler: Akış, Maç, iki takım.
  - Push açıksa (`frontend/src/api/livePush.ts`) maç detayı WebSocket'i kullanır ve "Canlı, anlık güncellenir" yazar. Bağlantı koparsa 3 saniyelik polling devralır ve bağlantı 2 saniyeden 30 saniyeye uzayan aralıklarla yeniden denenir. Anahtar: `?push=1` bu sekmede açar, `?push=0` kapatır, `?push=ws://127.0.0.1:8787` yerel `wrangler dev` hub'ına bağlar; seçim yoksa `PUSH_DEFAULT` geçerlidir (2026-12-11'de canlı maçta doğrulandıktan sonra açık).
- **Push'u yerelde denemek:** Tekrar oynatıcı açıkken `npx wrangler@4 dev --config cloudflare/live-relay/wrangler.toml --port 8787 --var ESPN_BASE:http://127.0.0.1:8010/espn` hub'ı tekrar oynatıcıya bağlar; Mock Live sayfasını `?push=ws://127.0.0.1:8787` ile açın.
- **Yerel test:** `scripts/start_all.sh`, ESPN'i taklit eden tekrar oynatıcıyı (`scripts/ops/mock_live_espn.py`, port 8010) da başlatır. Sadece localhost'ta görünen "Mock Live" sayfası (`MockLiveTab`) bunu kullanır; Pages sitesinde bu sayfa yoktur.

### Sorun giderme

| Belirti | Bakılacak yer |
| :--- | :--- |
| Canlı skor gelmiyor | Tarayıcıda Worker adresini `/espn/scoreboard` ile aç; 200 ve JSON dönmeli. `X-Upstream-Status` 403 ise ESPN Cloudflare'i de reddediyordur. |
| Konsolda CORS hatası | Siteyi açan adres `ALLOWED_ORIGINS` listesinde mi? Yeni bir alan adı eklenirse oraya yazılıp push'lanmalı. |
| Değişiklik yayına çıkmadı | Cloudflare panelinde Workers Builds geçmişi ve commit'in "Workers Builds: nba-live" kontrolü. |
| Coin ödenmiyor, draft puanı gelmiyor | `/settle/status` `ok` mu? Değilse secret'ın Build değil Variables and secrets bölümünde Secret olarak durduğuna bak. Sonra Observability > Logs'ta cron çalışmaları. Acil durumda `scripts/ops/settle_supabase.py` elle çalıştırılır. |
| Maç öncesi tahmin donmadı, morning sync gelmedi | `/dispatch/status` `ok` mu? Token süresi dolmuş olabilir (fine-grained token'ların bitiş tarihi vardır); yenisi aynı adla Secret olarak girilir. Actions'ta ilgili iş akışı elle de başlatılabilir (Run workflow). |

## Supabase (giriş ve "Modeli Yen")

### Neden var

Site statik olduğu için kullanıcıya ait veriyi yazacak bir sunucusu yok. Supabase, ücretsiz bir Postgres veritabanı ve giriş servisi verir. Tarayıcı ona doğrudan bağlanır; kuralları veritabanının kendisi uygular. Supabase'de yalnızca oyunun ihtiyacı olan küçük tablolar tutulur; maç detayları, kutu skorları ve play-by-play statik sitede kalır.

### Panelde yapılanlar

- **Proje:** `nbaModelApp`, Frankfurt bölgesi, ücretsiz plan. Adres `https://ajxbgonnqdthlfuvaecq.supabase.co`.
- **Proje ayarları:** Data API açık, "Enable RLS automatically" açık, "Grant API access automatically" kapalı. Bu yüzden her tablo izni SQL'de açıkça verilir.
- **Authentication → URL Configuration:**
  - Site URL: `https://nbamodel.app/`
  - Redirect URLs: `https://nbamodel.app/**` ve `http://localhost:5173/**`
  - Giriş bağlantısı ve Google dönüşü bu adreslere izin verir.
- **Authentication → Sign In / Providers:**
  - E-posta açık.
  - Google açık; Client ID ve Client Secret Google Cloud'daki OAuth istemcisinden girildi.
  - "Skip nonce checks" ve "Allow users without an email" kapalı.
- **Google Cloud Console:** OAuth consent screen'de uygulama adı tanımlandı. Web türünde bir OAuth istemcisi var:
  - JavaScript origins: `https://nbamodel.app` ve localhost.
  - Redirect URI: Supabase'in `/auth/v1/callback` adresi.
- **SQL:** `supabase/migrations` dosyaları sırayla SQL Editor'de çalıştırıldı. Elle çalıştırılan 0001-0003, `supabase_migrations.schema_migrations` tablosuna "uygulandı" diye işaretlendi.
- **GitHub entegrasyonu:** Proje repoya bağlı. Main'e push edilen yeni bir migration dosyasını Supabase kendisi çalıştırır; sonucu commit'te "Supabase Preview" kontrolü olarak görünür.
- **Anahtarlar:**
  - Publishable key herkese açıktır ve frontend kodunda durur.
  - Secret key yalnızca GitHub'da `SUPABASE_SECRET_KEY` repository secret'ı olarak durur. Bu anahtar bütün kuralları aşar; koda, siteye ya da sohbete yazılmaz.

### Veritabanı: [`supabase/migrations/`](../supabase/migrations/)

| Dosya | İçerik |
| :--- | :--- |
| `0001_pickem.sql` | `games` (maç, başlama saati, skor, kazanan, modelin tahmini ve ev sahibi olasılığı), `profiles` (görünen isim), `picks` (kullanıcı başına maç başına bir tahmin), satır güvenliği (RLS), puan tablosu görünümleri (`leaderboard`, `leaderboard_weekly`, `model_record`). |
| `0002_coins.sql` | Coin kuralları: tahmine `stake` ve `odds` eklenir, değiştirme ve silme kaldırılır, bakiye fonksiyonları (`coin_balance`, `my_balance`) ve tahmin tetikleyicisi. |
| `0003_service_role_grants.sql` | Bulut senkronunun (secret key, `service_role`) `games` tablosunu okuyup yazabilmesi. |
| `0004_daily_draft.sql` | Günlük draft: `draft_pool` (günün oyuncuları, ESPN fantezi ortalaması, çarpan), `draft_entries` (kullanıcı başına günde en fazla 5 oyuncu, çarpan eklenince sabitlenir, oyuncu kendi maçı başlayınca kilitlenir), `draft_scores` (maç ve oyuncu başına fantezi puanı), `draft_leaderboard` görünümü. GitHub entegrasyonuyla push'ta kendiliğinden uygulandı. |
| `0005_favorites.sql` | Favoriler: `favorites` (kullanıcının oyuncu ve takımları; sadece sahibi okur, ekler, siler; tür başına en fazla 50). Profil sayfası ve oyuncu ve takım sayfalarındaki Favori düğmesi kullanır. |
| `0006_draft_prizes_and_postponed.sql` | Draft ödülleri ve ertelenen maçlar: `draft_prizes` tablosu, ödülü bakiyeye katan yeni `coin_balance`, ödülleri dağıtan `settle_draft_prizes()` ve `service_role`'e tahmin ve kadro satırı silme izni. |
| `0007_stat_picks.sql` | İstatistik tahmini: `draft_pool`'a hedef başına son 15 maç ortalaması, `draft_scores`'a sayı, ribaund, asist ve üçlük sütunları; `stat_picks` (kullanıcı, gün ve hedef başına bir oyuncu), `stat_pick_results` (günün isabet sayısı ve coin'i), sonucu yazan `settle_stat_picks()` ve bu coin'i bakiyeye katan yeni `coin_balance`. |
| `0008_coin_leaderboard.sql` | Coin sıralaması: `coin_leaderboard_weekly` görünümü, kullanıcı ve hafta başına tahmin net kazancı, draft ödülü, istatistik ödülü ve toplam. |
| `0009_my_balance_signed_in_only.sql` | `my_balance()` yalnızca giriş yapmış kullanıcılara açık; ziyaretçi çağırınca başlangıç bakiyesi olan 100'ü görüyordu. |

**Kurallar veritabanında, tarayıcıda değil.** Tarayıcıdan gelen her tahmin, kaydedilmeden önce `check_pick` tetikleyicisinden geçer:

- Seçilen takım maçtaki iki takımdan biri olmalı, maç başlamamış olmalı (`start_utc`).
- Modelin olasılığı olmalı; yoksa o maça tahmin alınmaz.
- Coin 1 ile 10.000 arasında olmalı ve bakiyeyi aşmamalı. Aynı kullanıcının iki eşzamanlı tahmini aynı coin'i harcayamaz (kullanıcı başına kilit).
- Oran tarayıcıdan alınmaz; tetikleyici, o andaki model olasılığından 1 / olasılık olarak hesaplayıp tahminle birlikte sabitler.
- Tahmin bir kez kaydedilince değiştirilemez ve silinemez. Bunun için güncelleme ve silme izni hiç verilmez.

**Satır güvenliği (RLS):**

- Herkes maçları, isimleri ve puan tablosunu okuyabilir.
- Kullanıcı yalnızca kendi tahminini ekler.
- Başkalarının tahminleri maç başlayana kadar görünmez, böylece kopyalanamaz.

**Bakiye saklanmaz, her seferinde hesaplanır:**

```text
bakiye = 100
       + 10 x (bugün - hesabın açıldığı gün)     İstanbul takvimiyle
       + kazanan tahminlerde floor(coin x oran) - coin
       - kaybeden tahminlerde coin
       - sonucu belli olmayan tahminlerde coin   (kilitli)
```

Bu yüzden ödeme için ayrı bir iş yoktur. Bir maçın `winner` alanı yazıldığı anda o maça tahmin yapan herkesin bakiyesi kendiliğinden düzelir. Tarayıcı yalnızca kendi bakiyesini `my_balance()` ile sorabilir; başkasınınkini soramaz.

### Supabase'e veri yazan iki bulut işi

| İş | Nerede, ne sıklıkla | Ne yazar |
| :--- | :--- | :--- |
| [`scripts/ops/sync_supabase.py`](../scripts/ops/sync_supabase.py) | `pages.yml`, statik dışa aktarımdan hemen sonra (sabah senkronu, yeni tahmin ve yeni sakatlık raporu sonrası) | Dünden bir hafta sonrasına kadar olan maçlar: başlama saati, skor, kazanan. Model olasılığını önce ledger'ın maç öncesi kaydından, yoksa sitenin o çalışmada ürettiği tahmin dosyasından (`site/api/predict/game_full/...`) alır. |
| [`cloudflare/live-relay/src/settle.js`](../cloudflare/live-relay/src/settle.js) (elle çalıştırmak için aynı kurallı [`scripts/ops/settle_supabase.py`](../scripts/ops/settle_supabase.py)) | Worker'ın cron tetikleyicisi, 5 dakikada bir. GitHub Actions'ta artık settle işi yok; Python betiği yalnızca elle çalıştırmak içindir (`SUPABASE_SECRET_KEY=... python3 scripts/ops/settle_supabase.py`). | Başlamış ama kazananı yazılmamış maçları Supabase'e sorar. Varsa ESPN skor tablosundan biten maçların skorunu ve kazananını yazar; coin'ler bu anda ödenir. Bekleyen maç yoksa ESPN'e hiç istek atmaz. |

- **Tasarruf:** Senkron sezonun tamamını değil, sadece kayan bir haftalık pencereyi yazar. Pencereden çıkan satırlar silinmez (tahminler onlara bağlı) ama bir daha güncellenmez.
- **Boyut:** Bir maç satırı yaklaşık 200 bayt, bir sezon 300 KB'tan az. Yer kaplayacak olan kullanıcı tahminleridir.
- **Secret yoksa:** İki betik de durumu yazıp hatasız çıkar. Pages adımı `continue-on-error` ile işaretli, Worker'daki her adımın hatası loglanıp sonrakine geçilir; Supabase'e ulaşılamaması siteyi bozmaz.

### Frontend bağlantısı

- **İstemci:** [`frontend/src/lib/supabase.ts`](../frontend/src/lib/supabase.ts), Supabase istemcisini publishable key ile kurar. Derlemede `VITE_SUPABASE_URL` ve `VITE_SUPABASE_PUBLISHABLE_KEY` ile değiştirilebilir.
- **Giriş durumu:** [`frontend/src/lib/auth.ts`](../frontend/src/lib/auth.ts) giriş durumunu, profili ve bakiyeyi tek bir modül deposunda tutar (`useAuth`). Giriş yolları:
  - Google: `signInWithGoogleIdToken` ve yedek olarak `signInWithGoogle`.
  - E-posta bağlantısı: `sendSignInLink`.
- **Google butonu:** [`frontend/src/components/pickem/GoogleSignInButton.tsx`](../frontend/src/components/pickem/GoogleSignInButton.tsx), Google'ın kendi butonunu (Google Identity Services) gösterir.
  - Google penceresinde Supabase adresi değil, sitenin ve uygulamanın adı görünür.
  - Google'ın verdiği kimlik kartı, nonce ile birlikte Supabase'e iletilir.
  - Google betiği yüklenemezse sade bir butona dönülür; o buton Supabase üzerinden yönlendirmeli girişi kullanır.
  - Client ID herkese açık bir değerdir; derlemede `VITE_GOOGLE_CLIENT_ID` ile değiştirilebilir.
- **Veri katmanı:** [`frontend/src/api/pickem.ts`](../frontend/src/api/pickem.ts) oranları, kullanıcının tahminlerini, bakiyeyi ve puan tablosunu okur, tahmini kaydeder. Veritabanının ret mesajlarını kısa kodlara çevirir: `closed`, `no-odds`, `coins`, `exists`, `unknown`.
- **Arayüz:** [`frontend/src/components/pickem/`](../frontend/src/components/pickem/):
  - `AccountButton`: üst çubukta giriş, isim ve bakiye.
  - `GamePickTab` ve `usePicks`: oynanmamış bir maçın detayındaki "Tahmin" sekmesinde oran, coin girişi, onay ve sonuç. Oranlar ve sonuçlar 2 dakikada bir yenilenir. Fikstür listesi ve kartları oran göstermez.
- **Tahmin Oyunu sayfası:** [`frontend/src/components/PickemTab.tsx`](../frontend/src/components/PickemTab.tsx) iki sekmedir: "Tahmin yapılabilir" (açık maçlar, satırdan hızlı tahmin) ve "Tahminlerim".
- **Sıralama:** [`frontend/src/components/LeaderboardTab.tsx`](../frontend/src/components/LeaderboardTab.tsx), kenar çubuğunda ayrı sayfadır. Bu hafta ya da sezon boyunca kazanılan coin'i gösterir: sonuçlanan tahminlerin net kazancı, draft ödülleri ve istatistik tahmini ödülleri (`coin_leaderboard_weekly` görünümü, `0008`). Başlangıç ve günlük hediye coin sayılmaz.
- **Statik dışa aktarım:** Supabase çağrıları `/frontend-data-api` üzerinden geçmediği için dışa aktarıma bir şey eklemek gerekmez.

### Sorun giderme

| Belirti | Bakılacak yer |
| :--- | :--- |
| Maç detayında "Oranlar maçtan iki gün önce açılır" | Supabase'de `games` tablosunda o maç ve `model_home_prob` var mı? Pages çalışmasının "Sync games to Supabase" adım çıktısı. |
| Senkron 403 "permission denied" | `0003_service_role_grants.sql` uygulanmış mı? |
| Commit'te "Supabase Preview" başarısız | Supabase, `migrations` klasöründeki bir dosyayı çalıştıramadı. Kontrolün çıktısında hangi satır olduğu yazar. Elle çalıştırılmış bir dosyaysa `schema_migrations` tablosuna işaretlenmeli. |
| Google girişi "provider is not enabled" | Supabase'de Google sağlayıcısı açılıp kaydedilmemiş. |
| Google penceresi "origin not allowed" | Google Cloud'da OAuth istemcisinin JavaScript origins listesi. Localhost için hem `http://localhost` hem `http://localhost:5173` gerekebilir. |
| E-posta bağlantısı gelmiyor | Supabase'in ücretsiz e-posta servisi saatte birkaç mesajla sınırlı. Kalabalıkta özel SMTP gerekir; Google girişi bu sınıra takılmaz. |
| Bakiye kartla tutarsız | Kart "Sonuç işleniyor" diyorsa sonuçlandırma işi henüz kazananı yazmamıştır. Cloudflare panelinde `nba-live` Worker'ının Logs sekmesi (cron çalışmaları). |

### Günlük draft

- **Kurallar:** Günün maçlarından pozisyon fark etmeksizin 5 oyuncu seçilir.
- **Puan:** ESPN standart fantezi puanı x çarpan.
  - ESPN puanlaması: sayı +1, isabetli şut +2, atılan şut -1, üçlük +1, isabetli serbest atış +1, atılan serbest atış -1, ribaund +1, asist +2, top çalma +4, blok +4, top kaybı -2.
  - Çarpan: `45 / son 15 maçın ESPN fantezi ortalaması`, 1,0x ile 3,0x arası, oyuncu eklendiği anda sabitlenir. Ortalaması 45'in üstündeki yıldızlar 1,0x oynar; orta ve alt seviyede beklenen puanlar eşitlenir, fark ortalamasının üstüne çıkacak oyuncuyu bulmaktan gelir.
- **Kilit:** Her oyuncu kendi maçının başlama saatinde kilitlenir. Maçı başlamamış oyuncular çıkarılıp yerine başkası eklenebilir.
- **Havuz:** `sync_supabase.py` her Pages çalışmasında bugün ve yarın için havuzu yazar. Giriş şartı: son 15 maçta en az 5 maç ve maç başına 10 dakika. Takım, oyuncunun son kutu skorundaki takımdır, yani takas sonrası yeni takımı.
- **Puanlar:** Sonuçlandırma işi (`settle.js`), içinde draft edilmiş oyuncu olan ve son 12 saatte başlamış her maç için ESPN kutu skorunu okur; 5 dakikada bir canlı puan, maç bitince son puanı yazar. ESPN oyuncuları havuzdaki NBA kimliklerine takım ve isimle eşlenir.
- **Canlı puan (sadece gösterim):** Draft sayfası, maçı süren ve içinde draft edilmiş oyuncu olan maçların ESPN kutu skorunu okur ve puanı tarayıcıda aynı kural ve aynı isim eşleştirmesiyle hesaplar ([`liveScores.ts`](../frontend/src/components/draft/liveScores.ts)). Push açıkken veri hub'ın günlük kutu skoru yayınından gelir (`?box=YYYYMMDD&v=2`: o gün başlamış maçların başlığı ve oyuncu satırları, maç sürerken 15 saniyede bir, yalnızca değişenler); bağlantı yalnızca seçili bir maç başlamış ve sonuçlanmamışken açılır. Bağlantı yoksa relay üzerinden 30 saniyede bir okunur. Kadro ve sıralama bu puanla canlı görünür. Tarayıcı veritabanına hiçbir zaman puan yazmaz; maç bitince kalıcı puanı sonuçlandırma işi yazar ve o andan sonra sayfa onu gösterir. Sekme arka plandayken okuma durur, böylece relay kotası (günde 100.000 istek) korunur.
- **Sakatlık:** Havuzda ve kadroda, resmi sakatlık raporunda adı geçen oyuncunun yanında durum yazar (Oynamayacak, Zayıf ihtimal, Belirsiz, Muhtemel). Kaynak, Sakatlıklar sayfasının kullandığı günlük rapordur; eşleştirme takım ve isimle yapılır.
- **Ödül:** Günün bütün maçları bitince sonuçlandırma işi, veritabanındaki `settle_draft_prizes()` fonksiyonunu çağırır. O günün kadroları puana göre sıralanır (eşit puan aynı sırayı alır) ve coin, kadro sayısına göre yüzdelik dilimlerle ödenir: ilk %1 100, ilk %5 50, ilk %10 30, ilk %20 20, ilk %50 10 coin; ilk yarının altına ödül yok. Bir dilim, sırası `tavan(kadro sayısı x pay)` ve altında olanları kapsar; bu yüzden günün birincisi her zaman 100 alır. Ödül `draft_prizes` tablosuna bir kez yazılır ve bakiyeye eklenir. Sıralama kartı şu anki sıraya göre ödülü, profil sayfası ödenen ödülü gösterir.

### İstatistik tahmini

- **Kurallar:** Her gün dört hedef var: 25+ sayı, 7+ ribaund, 7+ asist, 3+ üçlük. Her hedefe günün draft havuzundan bir oyuncu seçilir; aynı oyuncu iki hedefe konamaz. Katılım ücretsiz.
- **Kilit:** Seçim, oyuncunun maçı başlayınca kilitlenir; o zamana kadar değiştirilebilir ya da çıkarılabilir. Maçta oynamayan oyuncunun hedefi tutmamış sayılır.
- **Veri:** Havuz ve maçlar draft ile ortaktır. `sync_supabase.py` havuza oyuncunun son 15 maçtaki sayı, ribaund, asist ve üçlük ortalamasını da yazar; seçim listesi seçilen hedefe göre bu ortalamayla sıralanır. Sonuçlandırma işi, içinde draft ya da istatistik seçimi olan maçların ESPN kutu skorundan fantezi puanıyla birlikte bu dört değeri de `draft_scores`'a yazar. Canlı değer, draft'taki gibi aynı kutu skoru yayınından (ya da yoksa relay'den) tarayıcıda okunur ([`liveStats.ts`](../frontend/src/components/statpick/liveStats.ts)).
- **Ödül:** Seçilen maçların hepsi bitince sonuçlandırma işi, `settle_stat_picks()` fonksiyonunu çağırır. Her kullanıcının tutan hedefi sayılır ve bir kez yazılır: 4/4 30 coin, 3/4 10 coin, 2/4 ve altı ödülsüz. Sonuç `stat_pick_results` tablosuna yazılır ve bakiyeye eklenir.

## GitHub Actions Kullanımı

Ölçüm (2026-12-09/10, 24 saat), değişikliklerden önce: 236 çalışma, 684 faturalanan dakika. Kalemler: Pages (88 kurulum, ayrı yayın işiyle 270 dk), snapshot içindeki `settle` (113 dk), `ensure-morning-sync` (143 dk), snapshot (153 dk). Repo açıkken bu dakikalar ücretsizdir, gizli repoda kota ayda 2.000 (Pro'da 3.000) dakikadır.

2026-12-10 değişiklikleri:

| Değişiklik | Etki |
| :--- | :--- |
| Sonuçlandırma Worker'a taşındı (`settle.js`) | Actions'tan `settle` işi kalktı |
| Dış cron yerine Worker zamanlayıcısı (`dispatch.js`) | Snapshot günde 143 yerine ~23 çalışma; `ensure-morning-sync` kalktı |
| Pages yalnızca sakatlık raporu içeriği değişince kurulur (`pages_stale.py`, `site.json` içindeki özet) | Aynı içerikle yeniden yayınlanan raporlar kurulum başlatmaz |
| Pages kurulum ve yayını tek işte | Kurulum başına en az 1 dk daha az |
| Morning sync Pages'i yalnızca veri yayınladığında ya da site o gün kurulmadıysa başlatır | Boş sabah çalışmaları kurulum başlatmaz |
| Pages ve morning sync'in GitHub cron'ları kaldırıldı | Gecikmeli ve boş çalışmalar kalktı |

Bir iş düşerse nasıl toparlanır:

| Düşen | Toparlanma |
| :--- | :--- |
| Worker'ın GitHub'a başlatma isteği (GitHub 5xx) | 3 saniye sonra bir kez daha denenir; maç öncesi için 10–15 dakika kala ikinci pencere de vardır. |
| Maç öncesi snapshot | İkinci pencerede yeniden çalışır; dondurulmuş maçlar atlanır. Hata Telegram'a bildirilir. |
| Sonuçlandırma (Worker) | Her 5 dakikada yeniden çalışır; yazılmamış sonuçlar bir sonraki çalışmada yazılır. |
| Pages yayını | Aynı işte 30 saniye sonra bir kez daha denenir. Kurulum yine de düşerse bir sonraki snapshot çalışması (en geç saat başı ya da bir sonraki maç öncesi) siteyi defterin ya da sakatlık raporunun gerisinde görür (`site.json` içindeki `ledger_games` ve rapor özeti) ve yeni kurulum başlatır. Hata Telegram'a bildirilir. |
| Gece morning sync | 07:45 UTC'deki yedek çalışma; site o gün kurulmadıysa kurulumu da başlatır. Hata Telegram'a bildirilir. |

Beklenen kullanım 13 maçlı bir günde ~45–65 dakikadır (ayda ~1.500–2.000). Bu bir tahmindir; kesin değer yeni düzenle bir günlük ölçümle doğrulanmalıdır. En büyük belirsizlik, sakatlık durumlarının gün içinde kaç kez değiştiğidir.

## Bilinen Sınırlar

- **Ertelenen ya da iptal edilen maç:** ESPN maçı ertelendi ya da iptal edildi diye işaretlerse sonuçlandırma işi o maçın tahminlerini, draft kadro satırlarını ve istatistik seçimlerini siler. Yatırılan coin bakiyeye hemen döner; boşalan kadro yerine maçı başlamamış başka bir oyuncu eklenebilir. Maç yeni bir tarihe alınırsa yeniden tahmin yapılabilir.
- Oranlar, site bir maç için tahmin ürettiğinde açılır. Site önümüzdeki 2 günün maçları için tahmin üretir.
- Draft'ta modelin kadrosu henüz yok.
- Maç skoru tahmini henüz yok.
- Coin sanaldır: satın alınamaz ve paraya ya da ödüle çevrilemez. Bu özelliğin bahis sayılmamasının şartı budur.
