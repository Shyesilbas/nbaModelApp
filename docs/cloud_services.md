# Bulut Servisleri: Cloudflare (Pages, DNS, Worker) ve Supabase

Bu rapor, sunucusuz sitenin dayandığı ücretsiz bulut servislerini anlatır: sitenin barındırılması ve alan adı için **Cloudflare Pages ve DNS**, canlı skor ve play-by-play, oyun sonuçlarının işlenmesi, paylaşım linkleri ve GitHub iş akışlarının zamanlaması için **Cloudflare Worker**, giriş ve coin'li tahmin oyunu ("Modeli Yen") için **Supabase**. Siteyi kuran iş **GitHub Actions**'ta çalışır. Her bölüm üç soruyu cevaplar: panelde ne kuruldu, kod onu nasıl kullanıyor, bir şey bozulursa nereye bakılır.

> [!IMPORTANT]
> Bu dosya panellerde yapılan ayarların tek kaydıdır. Bir iş akışı, secret, DNS kaydı, alan adı, Worker yolu ya da bağlaması, Supabase tablosu ya da yönlendirme adresi değiştiğinde bu dosya aynı commit'te güncellenir.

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
                 +--------+-- pages.yml (statik siteyi kurar, Cloudflare Pages'e yükler)
```

Adresler:

| Adres | Ne | Nerede |
| :--- | :--- | :--- |
| `https://nbamodel.app` | Site | Cloudflare Pages projesi `nbamodel` |
| `https://www.nbamodel.app` | 301 ile `https://nbamodel.app`'e yönlenir (yol ve sorgu korunur) | Cloudflare Redirect Rule |
| `https://nbamodel.app/s/<kod>` | Paylaşım linki önizlemesi (tahmin, draft, stat pick, pick'em, takas kartları) | Pages Function (`frontend/functions/s/`), Worker `nba-live`'a iletir |
| `https://nba-live.shyesilbas.workers.dev` | Canlı skor relay'i, canlı push hub'ı, paylaşım API'si, sitenin canlı belgeleri (`/docs`) | Worker `nba-live` |
| `https://nbamodel.pages.dev` | Pages projesinin kendi adresi; kullanılmaz | Cloudflare Pages |
| `https://ajxbgonnqdthlfuvaecq.supabase.co` | Giriş ve oyun veritabanı | Supabase |

- Site hâlâ sunucusuz: maç, oyuncu ve tahmin verisi statik JSON dosyalarından gelir. Dosyaları GitHub Actions üretir, Cloudflare Pages sunar (2026-12-13'e kadar GitHub Pages sunuyordu).
- Canlı skor ve play-by-play maç sırasında Worker üzerinden okunur. Repoya commit yapılmaz, site yeniden kurulmaz.
- Kurulumlar arasında değişen birkaç dosya (güncel defter, bugünün sakatlık raporu, bugünün ve yarının tahminleri ile sakatlık değişiklikleri, data-sync damgaları) Worker'da da durur ("Canlı belgeler", aşağıda). Site bunları önce Worker'dan ister; yeni bir defter kaydı ya da değişen bir sakatlık raporu Pages kurulumu beklemeden saniyeler içinde görünür.
- Worker'ın iki cron tetikleyicisi 5 dakikada bir çalışır: biri GitHub iş akışlarını maç saatlerine göre başlatır, 2 dakika sonra gelen diğeri oyun sonuçlarını Supabase'e yazar (coin ödemesi). Dışarıda başka bir cron servisi kullanılmaz.
- Kullanıcıya ait her şey Supabase'de durur: hesap, görünen isim, tahminler, bakiye. Tarayıcı Supabase'e doğrudan bağlanır.
- İkisi de ücretsiz katmanda kalır. Ücretli tek seçenek (Supabase özel alan adı) kullanılmadı.

## Site Barındırma ve Alan Adı (Cloudflare Pages, DNS)

### Alan adı ve DNS

- **Kayıt firması:** `nbamodel.app` name.com'da kayıtlı; 2026-12-10'da GitHub Student Pack ile ilk yılı ücretsiz alındı. Yenileme 2027 sonunda. Yeni kayıtlar 60 gün başka firmaya taşınamaz. Yenilemeden önce name.com'un `.app` fiyatı Cloudflare Registrar'ınkiyle (maliyet fiyatı) karşılaştırılmalı; Cloudflare'e transfer süreye 1 yıl ekler ve yenileme yerine geçer.
- **DNS Cloudflare'de (2026-12-12'den beri):** name.com'da nameserver'lar `donovan.ns.cloudflare.com` ve `sofia.ns.cloudflare.com` yapıldı. DNSSEC kapalı (name.com'da DS kaydı yok). Cloudflare'de alan adı ücretsiz planda; kurulumdaki "Share site and page insights" seçeneği kapatıldı.
- **Kayıtlar** (Cloudflare → nbamodel.app → DNS → Records); ikisi de proxy'li (turuncu bulut):

| Ad | Tür | Hedef | Nasıl oluştu |
| :--- | :--- | :--- | :--- |
| `nbamodel.app` | CNAME | `nbamodel.pages.dev` | Pages → Custom domains'e eklenince Cloudflare kendisi yazdı; eski 4 GitHub A kaydının yerine geçti |
| `www` | CNAME | `nbamodel.pages.dev` | Aynı şekilde; eski `shyesilbas.github.io` CNAME'inin yerine geçti |

- **Yönlendirme kuralı:** Rules → Redirect Rules → "Redirect from WWW to root [Template]": `https://www.*` → `https://${1}`, 301, sorgu dizesi korunur (`?gameId=...` linkleri bozulmasın). Ücretsiz planda 10 kuraldan 1'i kullanılıyor.
- **SSL:** Cloudflare kendisi sertifika verir ve yeniler; elle bir ayar yok.
- **Web Analytics:** Panelde tek site `nbamodel.app`, kurulum modu "Enable with JS Snippet installation": betik otomatik eklenmez, `frontend/index.html` içindeki betik (çerezsiz) sitenin token'ını taşır. Token herkese açık bir site kimliğidir, secret değildir; panelde Web Analytics → `nbamodel.app` → Manage site sayfasında görünür. Betikteki token paneldeki siteyle eşleşmezse Cloudflare ölçümü (`cloudflareinsights.com/cdn-cgi/rum`) CORS hatasıyla reddeder ve panel sıfır gösterir: 2026-12-13'e kadar betikte silinmiş eski bir sitenin token'ı vardı, otomatik ekleme de Pages sayfasına betik koymuyordu. Ölçüm yalnızca `nbamodel.app` adresinden kabul edilir; localhost ve `nbamodel.pages.dev` konsola aynı CORS hatasını yazar, bu beklenir. Reklam engelleyiciler betiği engelleyebilir, o ziyaretler sayılmaz.
- **E-posta:** `@nbamodel.app` adresine posta kaydı (MX) yok. İleride Cloudflare Email Routing ile ücretsiz yönlendirme kurulabilir.
- **Geri dönüş:** Site Pages'te sorun çıkarırsa Pages → Custom domains'den `nbamodel.app` ve `www` kaldırılır, DNS'e GitHub Pages kayıtları geri yazılır: `nbamodel.app` için 4 A kaydı (185.199.108.153, 185.199.109.153, 185.199.110.153, 185.199.111.153), `www` için `shyesilbas.github.io` CNAME'i, ikisi de "DNS only". GitHub Pages yayını 2026-12-13'te `pages.yml`'dan kaldırıldı; geri dönmek için iş akışına `actions/upload-pages-artifact` ve `actions/deploy-pages` adımları, `pages: write` ve `id-token: write` izinleri, `environment: github-pages` ve `frontend/public/CNAME` (içeriği `nbamodel.app`) geri eklenir; Worker'ın izinli kaynaklarına `https://shyesilbas.github.io` de eklenebilir (git geçmişinde 9948c7d sürümü).

### Cloudflare Pages (site)

- **Proje:** `nbamodel`, "Direct Upload" türünde: Cloudflare repoyu kendisi kurmaz, dosyaları GitHub Actions yükler. Bu yüzden Cloudflare'in ayda 500 kurulum sınırı bizi etkilemez (günde ~30 yayın var). Custom domains: `nbamodel.app` ve `www.nbamodel.app`.
- **Yayın:** `pages.yml`'daki "Deploy to Cloudflare Pages" adımı `wrangler pages deploy dist --project-name nbamodel --branch main` çalıştırır. wrangler `frontend/package.json`'da sabit sürümlü geliştirme bağımlılığıdır (önbellekteki `node_modules` ile gelir, her yayında indirilmez; iş akışı bu yüzden Node 22 kullanır; adım ~9 saniye, bunun ~4 saniyesi Cloudflare'in yayını açması). Güncellemek için `cd frontend && npm install --save-dev --save-exact wrangler@4`. Proje 2026-12-12'de oluşturuldu; silinirse `cd frontend && npx wrangler pages project create nbamodel --production-branch main` ile yeniden açılır (yayın adımı artık kendisi oluşturmaz). Cloudflare yalnızca içeriği değişen dosyaları yükler: ilk yayın 2.926 dosya ve 15 saniye sürdü, sonrakiler genelde birkaç düzine dosya ve 1-2 saniye.
- **GitHub tarafındaki anahtarlar:**
  - `CLOUDFLARE_API_TOKEN` (repository **secret**): Cloudflare → My Profile → API Tokens → Create Custom Token. İzin yalnızca `Account` → `Cloudflare Pages` → `Edit`; Account Resources: bu hesap; IP filtresi yok (Actions her çalışmada farklı IP'den gelir); süresiz. Değeri yalnızca token'ın kendisidir (`Bearer` ya da `curl` komutu değil); yanlış yapıştırılırsa yayın `Authentication failed [code: 9106]` verir. Girmek için: `gh secret set CLOUDFLARE_API_TOKEN` (değeri sorar).
  - `CLOUDFLARE_ACCOUNT_ID` (repository **variable**, gizli değil): `84c5cc367a5ffe4c2ebca4d08887ba41`.
  - İkisinden biri yoksa adım "skipped" yazıp geçer.
- **Dosya sınırları:** Ücretsiz planda bir yayında en fazla 20.000 dosya ve dosya başına 25 MB. Bunun için kapanmış sezonların maç başına dosyaları yayından önce paketlenir (aşağıda). Sitede yaklaşık 2.900 dosya var; sezon sonunda ~6.500'e çıkar, sezon kapanınca paketlenip yeniden düşer.
- **Önbellek:** [`frontend/public/_headers`](../frontend/public/_headers) derlenmiş kod dosyalarını (`/assets/*`, adları içerik özetli) bir yıl önbelleğe aldırır. Diğer her dosya (sayfa, JSON) `max-age=0, must-revalidate` ile gelir; frontend de `cache: "no-cache"` ile ETag'e göre tazeler, böylece yeni bir tahmin yayınlandığı anda görünür.
- **404:** [`frontend/public/404.html`](../frontend/public/404.html) olmasa Pages olmayan her adrese ana sayfayı 200 ile döndürür ve uygulama eksik veri yerine JSON hatası görür. Dosya varken olmayan dosya 404 döner ve uygulama "Bu veri demo sürümünde yok" der. Uygulamanın yolları sorgu parametresiyle çalıştığı için başka yönlendirme gerekmez.
- **pages.dev erişimi:** Türkiye'deki bazı internet sağlayıcıları `*.pages.dev` adreslerini engelliyor (bağlantı TLS'de zaman aşımına uğrar). Site `nbamodel.app` üzerinden açıldığı için kullanıcılar etkilenmez; yayın adresini (`<hash>.nbamodel.pages.dev`) test için açmak gerekirse geçici bir alt alan adı (ör. `preview.nbamodel.app`) Custom domains'e eklenip iş bitince kaldırılır.

### Pages Functions (paylaşım linkleri)

- `frontend/functions/` içindeki iki dosya `wrangler pages deploy` ile birlikte yüklenir (Actions adımı `frontend/` klasöründe çalıştığı için onları kendisi bulur): `s/[id].js` `nbamodel.app/s/<kod>` isteğini, `share/[file].js` `nbamodel.app/share/<kod>.jpg` ve `.json` isteklerini Worker'ın (`https://nba-live.shyesilbas.workers.dev`) aynı yollarına iletir. Pages yalnızca bu iki yol için kod çalıştırır; diğer her dosya statik kalır.
- Her çağrı Workers ücretsiz kotasından sayılır (günde 100.000 istek, Worker ile ortak).
- Yerelde deneme: `cd frontend && npx wrangler pages dev dist` (canlı Worker'a gider).

### Kapanmış sezon paketleri

- Statik dışa aktarım her biten maç için üç küçük dosya yazar: detay, play-by-play ve çeyrekler (`frontend-data-api/<tür>/<GAME_ID>/season_<sezon>.json`, ~10 KB). Kapanmış sezonlar (2020-21'den 2025-26'ya) bunlardan 10.356 dosya tutuyordu.
- [`scripts/ops/bundle_static_site.py`](../scripts/ops/bundle_static_site.py) yayına giden kopyada (`frontend/dist/api`) bu dosyaları GAME_ID'nin son iki hanesi atılarak 100'erli paketlere toplar: `frontend-data-api/bundles/<tür>/<sezon>/<GAME_ID[:-2]>.json`, içinde `{"<GAME_ID>": ...}`. Toplam 170 paket; bir paket ~1 MB JSON, sıkıştırılmış ~130 KB. `bundles/index.json` paketlenen sezonları listeler.
- `demo-data` release'indeki `static-api.tar.gz` paketlenmez; artımlı dışa aktarım ve ESPN tamamlama tek dosyalarla çalışmaya devam eder.
- Frontend ([`staticData.ts`](../frontend/src/lib/staticData.ts), `bundleFor`) kapanmış bir sezonun maç dosyası istendiğinde paketi bir kez indirir, sayfa açık kaldıkça önbellekte tutar. [`tests/test_static_site.py`](../tests/test_static_site.py) iki tarafın aynı adı ürettiğini kontrol eder.
- Yeni sezon başladığında `get_default_season()` değişir, biten sezon bir sonraki yayında kendiliğinden paketlenir.

### GitHub Pages (artık kullanılmıyor)

- 2026-12-13'te `pages.yml`'dan GitHub Pages yayını, ona ait izinler ve `frontend/public/CNAME` kaldırıldı; Worker ve `share.js` artık `shyesilbas.github.io` kaynağını kabul etmiyor. Site yalnızca Cloudflare Pages'e yüklenir ve oradaki hata işi gerçekten düşürür (Telegram bildirimi gider).
- O gün Google, Cloudflare ve Quad9 DNS'leri yeni nameserver'ları gösteriyordu; bazı internet sağlayıcıları eski cevabı 48 saate kadar tutabildiği için o ziyaretçiler bir süre GitHub Pages'teki son yayını (2026-12-13) görebilir. Bu kendiliğinden düzelir.
- Repo ayarlarında GitHub Pages (Settings → Pages) hâlâ açık ve son yayını sunuyor; DNS önbellekleri tamamen yenilendikten sonra oradan kapatılabilir. Kapatmak siteyi etkilemez.

### Sorun giderme

| Belirti | Bakılacak yer |
| :--- | :--- |
| Site güncellenmedi | Actions'ta son `pages demo` çalışması ve "Deploy to Cloudflare Pages" adımı. Cloudflare → Workers & Pages → `nbamodel` → Deployments'ta son yayının commit'i ve saati. |
| Yayın `Authentication failed [code: 9106]` ya da `[code: 10000]` | `CLOUDFLARE_API_TOKEN` yanlış ya da izni eksik; yeni token oluşturup `gh secret set CLOUDFLARE_API_TOKEN` ile yeniden girin. |
| Yayın "No Cloudflare token or account id: skipped" | Secret ya da `CLOUDFLARE_ACCOUNT_ID` değişkeni eksik (`gh secret list`, `gh variable list`). |
| Eski bir maç "Bu veri demo sürümünde yok" | `bundles/index.json` o sezonu listeliyor mu, paket dosyası var mı? Yayın kaydındaki "Bundled ... into ... bundles" satırı. |
| Yeni bir alt alan adı kendi bilgisayarında açılmıyor | Önce `dig +short <ad> @1.1.1.1` ile Cloudflare'in cevabına bakın. Orada varsa sorun yerel DNS önbelleğidir (modem ya da internet sağlayıcısı "yok" cevabını 30 dakikaya kadar tutar); test için `curl --resolve <ad>:443:<ip>` kullanılır. |
| `www` yönlenmiyor | Rules → Redirect Rules'ta kural açık mı; `www` kaydı proxy'li mi? |

## Cloudflare Worker (canlı skor, sonuçlar, zamanlayıcı)

### Neden var

ESPN'in herkese açık JSON API'si (`site.api.espn.com`) tarayıcıdan gelen istekleri Akamai üzerinden "Access Denied" ile reddeder, sunuculardan gelenleri ise cevaplar. Worker, Cloudflare'in sunucusunda çalışan küçük bir aracıdır: isteği ESPN'e kendisi atar, cevaba CORS başlığı ekler ve tarayıcıya geri verir.

### Panelde yapılanlar

- Cloudflare hesabında `nba-live` adlı bir Worker var, adresi `https://nba-live.shyesilbas.workers.dev`.
- Worker GitHub reposuna bağlı (Workers Builds). Kök klasörü `cloudflare/live-relay`. Cloudflare Worker'ı kendisi yeniden kurar, ama yalnızca main'e gelen push `cloudflare/live-relay/` altında bir dosyayı değiştirdiyse (Settings → Build → Build watch paths, "Include paths" `cloudflare/live-relay/*`, 2026-12-13'ten beri). Her kurulum canlı hub bağlantılarını bir kez düşürdüğü için site, veri ve doküman push'ları Worker'ı kurmaz. Önceden her push kuruluyordu: 2026-12-12/13'te 24 saatte 52 sürüm. Elle `wrangler deploy` gerekmez.
- Ayar dosyası [`cloudflare/live-relay/wrangler.toml`](../cloudflare/live-relay/wrangler.toml): ad, giriş dosyası, `workers_dev = true`.
- Ücretsiz katman günde 100.000 istek verir.
- **Secret'lar:** `SUPABASE_SECRET_KEY`, `GITHUB_DISPATCH_TOKEN` ve `DOCS_WRITE_KEY` (canlı belgeleri yazma anahtarı, aşağıda). İkisi de Worker > Settings > **Variables and secrets** bölümüne türü **Secret** seçilerek eklenir. Settings > **Build** altındaki aynı adlı bölüm yalnızca derleme sırasında kullanılır; oraya eklenen değeri çalışan Worker görmez (`/settle/status` bu durumda `missing` der).
- **Zamanlanmış işler (cron):** `wrangler.toml` içindeki `[triggers]` iki tetikleyici tanımlar ve her biri ayrı bir çalışmadır, yani kendi CPU bütçesini kullanır (ücretsiz planda çalışma başına 10 ms): `*/5 * * * *` GitHub zamanlayıcısını, 2 dakika sonra gelen `2-59/5 * * * *` Supabase sonuçlandırma işini çalıştırır ([`settle.js`](../cloudflare/live-relay/src/settle.js); `src/index.js` içindeki `SETTLE_CRON` bu ikinci değerle aynı olmalı). 2026-12-13'e kadar ikisi tek çalışmadaydı ve bir çalışma 14-25 ms CPU harcıyordu; Cloudflare kesmedi ama sınırın üstündeydi. Bölündükten sonra zamanlayıcı 0-1 ms harcadı; sonuç işi ise draft'lı iki maç sürerken 10 ve 15 ms harcadı, çünkü 5 dakikada bir canlı draft puanı yazmak için skor tablosunu ve maç özetlerini (her biri ~460 KB metin) okuyordu. Bu yüzden aynı gün puanlar maç başına bir kez, maç bitince yazılır hale geldi (aşağıda Puanlar); maç sürerken sonuç işi kutu skoru okumaz. Bu sürümün ilk çalışması (01:27 UTC, üç maç sürerken) 6 ms harcadı; o çalışmada da skor tablosu yalnızca Pages senkronunun boşalttığı bir kazananı yeniden yazmak için okundu, o hata da aynı gün düzeltildi. CPU'nun çoğu ESPN skor tablosunu (yaklaşık 150 KB JSON) ayrıştırmaya gider; bu yüzden sonuç adımı başlamasının üzerinden 2 saat 15 dakika geçmemiş maçlara bakmaz (hiçbir NBA maçı daha erken bitmez). Ertelenen maçın bahisleri de bu yüzden en erken bu sürenin sonunda iade edilir. CPU süresi: Worker → Observability → bir cron olayını açınca `cpuTimeMs`. Bunun için Worker'da `SUPABASE_SECRET_KEY` gerekir; Cloudflare panelinde Worker > Settings > Variables and Secrets bölümünde türü **Secret** seçilerek eklenir. Düz "Text" değişken olarak eklenirse de çalışır (`keep_vars = true` deploy'da silinmesini önler), ama değer panelde açık görünür. Secret yoksa her çalışma bunu loglayıp durur. Worker adresinde `/settle/status` anahtarı göstermeden durumunu söyler: `ok`, `missing` ya da `rejected <kod>`. Loglar `[observability]` ile Cloudflare panelindeki Logs sekmesinde görünür.
- **GitHub zamanlayıcısı:** Birinci cron (`*/5`), GitHub iş akışlarını maç saatlerine göre başlatır ([`dispatch.js`](../cloudflare/live-relay/src/dispatch.js)). Maç saatlerini Supabase'deki `games.start_utc`'den okur. `snapshot.yml` bir maçın başlamasına 25–30 dakika kala (maçı dondurur), 10–15 dakika kala (ikinci şans; yalnızca maç ledger'da henüz yoksa, aşağıda) ve maç günlerinde 15:00 UTC'den son maça kadar saatte bir (Pages sakatlık güncellemesi) başlatılır; `morning-sync.yml` gecenin son maçı final olduktan 30–35 dakika sonra başlatılır (son 16 saatte başlamış her maçın kazananı yazılmış ve önümüzdeki 8 saatte maç yok); böylece sonuçlar ve Paper Trading notları sabahı beklemez. 07:45 UTC'deki çalışma yedektir (ertelenen maç, kaçan çalışma, maçsız gün). 13 maçlı bir gün, ikinci şans çalışmaları ayıklanmadan önce yaklaşık 23-25 snapshot çalışması demekti (eskiden dış cron ile günde 143). İkinci şans çalışması 2026-12-13'ten beri yalnızca gerektiğinde başlar: maç ikinci penceresine girince Worker, son 45 dakikadaki ledger commit'lerinin (`data/predictions/`) farkını GitHub'dan okur (bir-iki küçük istek, 1 MB'lık ledger'ın kendisi değil) ve maçın satırı oradaysa çalışmayı başlatmaz. Önceden ilk pencerede dondurulan her maç için boş bir çalışma daha oluyordu, ki her biri gizli repoda en az 1 dakika faturalanır. GitHub okunamazsa çalışma eskisi gibi başlar; Worker loglarında `second window: N game(s), M already frozen` satırı görünür. Worker'da `GITHUB_DISPATCH_TOKEN` secret'ı gerekir: GitHub'da `cfworker` adlı, yalnızca bu repo için fine-grained token. İzinleri "Actions: Read and write" (iş akışlarını başlatır) ve "Contents: Read-only" (ledger commit'lerini okur; repo herkese açıkken gerekmiyordu, gizli repo için 2026-12-13'te eklendi). Bu izin olmazsa gizli repoda ledger okunamaz ve ikinci şans çalışmaları yine her maç için başlar. Token'ın süresi yoktur (2026-12-13'te "No expiration" ile yeniden oluşturuldu; önceki 2027-01-09'da dolacaktı). Yeniden oluşturmak (GitHub → Settings → Developer settings → Fine-grained tokens → `cfworker` → Regenerate) eski değeri hemen geçersiz kılar; yeni değer Worker'a aynı adla Secret olarak girilene kadar snapshot ve morning sync başlamaz. İzin eklemek ya da çıkarmak token'ın değerini değiştirmez. Durumu `/dispatch/status` adresi söyler (`ok`, `missing`, `rejected <kod>`).
- **İşlemci sınırı:** Ücretsiz planda bir çalışma yaklaşık 10 ms işlemci süresi kullanabilir. Bir maçın ESPN özeti yaklaşık 460 KB olduğu için sadece baştaki kutu skoru parçası (yaklaşık 26 KB, 0,4 ms) ayrıştırılır ve bir çalışmada en fazla 6 maç okunur; daha çok maç varsa ardışık çalışmalar sırayla alır.

### Kod: [`cloudflare/live-relay/src/index.js`](../cloudflare/live-relay/src/index.js)

- Cevaplanan yollar:
  - `/espn/scoreboard` (bir günün maçları, `?dates=YYYYMMDD`) ve `/espn/summary` (tek maçın play-by-play, kutu skoru ve kazanma olasılığı, `?event=`).
  - `/live/ws`: canlı push hub'ına WebSocket bağlantısı (aşağıda).
  - `/img?url=`: paylaşım kartı çizilirken oyuncu fotoğrafı ve takım logosu bu yoldan alınır, çünkü tarayıcı başka sitenin görselini kanvasa CORS'suz çizemez. Yalnızca `a.espncdn.com`, `cdn.nba.com` ve `ak-static.cms.nba.com` görselleri, 7 gün önbellekle.
  - `POST /share`, `/share/<kod>.jpg|json`, `/s/<kod>`: paylaşım linkleri (aşağıda).
  - `PUT /docs`, `GET /docs`, `GET /docs/<dosya>`: sitenin canlı belgeleri (aşağıda).
  - `/settle/status` ve `/dispatch/status`: secret'ları göstermeden `ok`, `missing` ya da `rejected <kod>`. Cevapları 5 dakika önbellekte tutulur: her kontrol secret'la bir Supabase ya da GitHub isteği harcar ve yoğun istek GitHub token'ının saatlik limitini bitirip zamanlayıcıyı durdurmamalıdır. Secret değiştirildikten sonra yeni durum en geç 5 dakikada görünür. Başka her yol 404 döner, yani Worker genel amaçlı bir proxy olarak kullanılamaz.
- `scheduled` işleyicisi cron değerine göre ya [`settle.js`](../cloudflare/live-relay/src/settle.js) ya da [`dispatch.js`](../cloudflare/live-relay/src/dispatch.js) çalıştırır. GitHub API 5xx dönerse başlatma 3 saniye sonra bir kez daha denenir.
- **Önbellek:** Her cevap Cloudflare'in kenar sunucusunda 3 saniye tutulur (`CACHE_SECONDS`). Maçı kaç kişi izlerse izlesin, ESPN her adres için 3 saniyede en fazla bir istek görür. Biten maç detayı `&final=1` ile istenir ve 7 gün tutulur (`FINAL_CACHE_SECONDS`); canlı yoldan ayrı önbellek kaydı kullanır; ayrıntı: [live_data_flow.md](live_data_flow.md) bölüm 8.
- **Kim kullanabilir:** Sadece `https://nbamodel.app`, `https://www.nbamodel.app`, Pages projesinin kendi adresleri (`nbamodel.pages.dev` ve `<hash>.nbamodel.pages.dev`) ve localhost/127.0.0.1 kaynaklı tarayıcılar cevap alır. Başka bir siteden gelen istek, ESPN'e gidilmeden 403 alır; böylece başkası günlük kotayı harcayamaz. Origin başlığı olmayan istekler (curl, adresi doğrudan açmak) test için cevaplanır.
- Cevaplara `X-Upstream-Status` başlığı eklenir; ESPN'in verdiği durum kodunu gösterir.
- **Paylaşım linkleri ([`share.js`](../cloudflare/live-relay/src/share.js)):** Paylaşım penceresi yatay kartı JPEG olarak `POST /share`'e yükler. Kısa link yalnızca tahmin, draft, stat pick, pick'em ve takas kartlarında yapılır (`ShareModal` içindeki `SHORT_LINK_KINDS`); takım, oyuncu, maç ve karşılaştırma kartları herkese aynı görünen sayfanın kendi adresini paylaşır. Link `https://nbamodel.app/s/<kod>` olur; bu adres önizleme etiketli (Open Graph) küçük bir sayfa döndürür, bu yüzden WhatsApp, X, Telegram ve Reddit kartın görselini gösterir. Linki açan kişi kartın paylaşıldığı sayfaya `?share=<kod>` ile yönlendirilir ve uygulama "X bu kartı paylaştı" penceresini açar (`SharedCardModal`). Kartlar ikinci bir SQLite Durable Object'te (`ShareStore`) 30 gün tutulur; giriş gerekmez, ama görsel en fazla 600 KB, IP başına saatte 30 ve günde toplam 2000 paylaşım sınırı vardır (IP'ler özetlenerek saklanır). Link sitenin Pages Function'ından Worker'a gider (yukarıda "Pages Functions"). 2026-12-12/13'te kullanılan `s.nbamodel.app` adresi 2026-12-13'te kaldırıldı; o günkü birkaç test linki artık açılmaz. Cloudflare → Workers & Pages → Durable Objects listesinde `ShareStore` (bağlı Worker `nba-live`) olarak görünür.
- **Canlı belgeler ([`docs.js`](../cloudflare/live-relay/src/docs.js), 2026-12-13):** Pages kurulumları arasında değişen dosyalar üçüncü bir SQLite Durable Object'te (`DocStore`) tutulur. Hangi dosyalar olduğu `build_static_site.py` içindeki `LIVE_PREFIXES` ile `frontend/src/lib/staticData.ts` içindeki aynı adlı listede yazar (test sabitler): `paper-trading`, `injuries`, `injury-changes`, `data-sync` ve `predict/game_full`, bir de `site.json`.
  - **Yazan:** [`scripts/ops/live_docs.py`](../scripts/ops/live_docs.py). `pages.yml` yayından sonra dışa aktardığı canlı belgeleri yükler (`upload`). `snapshot.yml` Worker'daki `site.json` ile kendi checkout'unu karşılaştırır (`refresh`): defter daha fazla dondurulmuş tahmin içeriyorsa yalnızca defter belgesini, en yeni sakatlık raporunun içeriği farklıysa ya da gün değiştiyse sakatlık raporunu, tahminleri ve sakatlık değişikliklerini yeniden üretip yükler. Değişiklik yoksa `current` yazıp ~2 saniyede çıkar.
  - **Biçim:** `PUT /docs` çok parçalı form: `manifest` (`generated_at` ve dosya listesi) ve dosya başına gzip'li JSON. Betik istek başına en fazla 12 dosya gönderir: 45 dosyalık tek istek (122 KB) Worker'ın ücretsiz plandaki 10 ms CPU sınırının 7 ms'sini harcadı. 12'lik parçalar 4-5 ms harcıyor (2026-12-13 ölçümü). `Authorization: Bearer <DOCS_WRITE_KEY>` ister; yanlışsa 401, Worker'da secret yoksa 503. Worker dosyaları açmaz ve ayrıştırmaz (istek başına 10 ms CPU sınırı); gzip baytlarını olduğu gibi saklar ve `Content-Encoding: gzip`, ETag ve `Cache-Control: no-cache` ile sunar (değişmeyen dosya 304). Her kenar sunucusu cevabı 15 saniye tutar; yazma o dosyaların önbellek kaydını siler.
  - **Pages kurulumunda geri alma (2026-12-14):** Tam dışa aktarım yalnızca bugünün ve yarının tahminlerini ve sakatlık değişikliklerini yazar; dünün maçlarının snapshot'ların Worker'a yüklediği son (maç öncesi) sürümleri siteye hiç geçmiyordu. `pages.yml` artık önceki dışa aktarımı açtıktan sonra `live_docs.py pull` çalıştırır: önceki dışa aktarımın yazmadığı her Worker belgesini, yazdıklarından ise ondan sonra güncellenenleri siteye kopyalar (okuma; anahtar gerekmez, düşerse kurulum devam eder). Aynı gün bulunan ikinci boşluk: bir gün "bugün"ken dışa aktarılan sakatlık sayfası (öğleden sonraki rapor, `live: true`) ertesi gün `--keep-existing` yüzünden sonsuza kadar kalıyordu; 13 Aralık sitede 02:15 PM raporuyla, Worker'da 08:30 PM raporuyla duruyordu. `export_past_injury_days` böyle bir günü bir kez daha, final raporuyla dışa aktarır. Bunun için günün geçmiş dosyasında olması gerekir: `injury_history.csv` 2026-12-14'e kadar git'te değildi, CI her çalışmada en eski 14 günü yeniden çekiyordu ve sitedeki tarih seçici 20 Ekim–2 Kasım'da bitiyordu ("önceki gün" 14 Aralık'tan 2 Kasım'a atlıyordu). Dosya artık izleniyor ve sabah senkronu yeni günleri ekleyip commit'liyor; sayfa da geçmiş bir günü, belge `live` dese bile canlı göstermez.
  - **Sıra:** Her yükleme dışa aktarımın başladığı zamanı taşır. Saklanandan eski bir dosya atlanır; böylece snapshot'tan sonra biten uzun bir Pages kurulumu yeni veriyi eskisiyle değiştirmez.
  - **Okuyan:** Site, bu yollar için önce `https://nba-live.shyesilbas.workers.dev/docs/<dosya>`'yı ister. Dosya yoksa (404; geçmiş günler, kapanmış sezonlar), Worker hata verirse ya da 4 saniyede cevap vermezse sitenin kendi kopyasını okur. 7 günden eski satırlar silinir.
  - **Anahtar:** `DOCS_WRITE_KEY` iki yerde aynı değerle durur: Worker secret'ı ve GitHub repository secret'ı. Yeniden oluşturmak için `openssl rand -hex 32 | pbcopy` ve iki yere de yapıştırmak yeterlidir; yalnızca birinde değişirse yüklemeler 401 alır ve snapshot yedek olarak Pages kurulumu başlatır.
  - **Kontrol:** `curl https://nba-live.shyesilbas.workers.dev/docs` saklanan dosyaları ve zamanlarını listeler; `curl --compressed .../docs/site.json` Worker'ın gördüğü defter sayısını ve sakatlık raporu özetini gösterir.
- **Canlı push (`/live/ws`, [`hub.js`](../cloudflare/live-relay/src/hub.js)):** Maç sayfası, fikstür listesi, Draft, İstatistik Tahmini ve profildeki gün pencereleri canlı veriyi tek bir Durable Object'ten (`LiveHub`) WebSocket ile alır; polling yalnızca yedektir. Yayınlar, mesaj biçimi, zamanlama, maliyet ve sorun giderme: [live_data_flow.md](live_data_flow.md).

### Frontend bağlantısı

- [`frontend/src/api/liveGame.ts`](../frontend/src/api/liveGame.ts):
  - `RELAY_BASE` Worker adresidir; derleme sırasında `VITE_LIVE_BASE_URL` ile değiştirilebilir.
  - `fetchLiveScoreboard` ve `fetchLiveGame` ESPN cevabını uygulamanın tiplerine çevirir.
  - `liveOverlay`, canlı skorun kayıtlı skorun yerine ne zaman geçeceğine karar verir.
- [`frontend/src/components/live/`](../frontend/src/components/live/):
  - Fikstür, gösterilen gün bugün ya da dünse ve programlanan başlama saati geçmiş bitmemiş bir maç varsa 5 saniyede bir sorar; ilk maçın saatinden önce hiç sormaz. Açık maç detayı 3 saniyede bir sorulur (ESPN cevabını zaten 7 saniye önbellekte tutar); o sırada liste 30 saniyede bir sorulur. Push açıksa ikisi de sorulmaz: liste ve maç detayı kendi WebSocket'ini kullanır ve bu aralıklar yalnızca bağlantı koptuğunda geçerlidir. Sekme gizliyse sorgu da bağlantı da durur. Tarayıcıdaki bütün aralıklar [`lib/refresh.ts`](../frontend/src/lib/refresh.ts) içindedir.
  - Canlı maç detayı (`LiveGameCardDetail`), bitmiş maçla aynı sayfayı kullanır. Sekmeler: Akış, Maç, iki takım.

### Sorun giderme

| Belirti | Bakılacak yer |
| :--- | :--- |
| Canlı skor gelmiyor | Tarayıcıda Worker adresini `/espn/scoreboard` ile aç; 200 ve JSON dönmeli. `X-Upstream-Status` 403 ise ESPN Cloudflare'i de reddediyordur. |
| Konsolda CORS hatası | Siteyi açan adres `ALLOWED_ORIGINS` listesinde mi? Yeni bir alan adı eklenirse oraya yazılıp push'lanmalı. |
| Paylaşım linki önizleme göstermiyor | Linkin kendisini curl ile aç: `og:image` etiketi olmalı ve `/share/<kod>.jpg` 200 dönmeli. 429 IP sınırı, 503 günlük sınır demektir. Önizlemeyi sosyal ağlar önbelleğe alır; aynı link düzeltmeden sonra eski görüntüyü bir süre gösterebilir. |
| Değişiklik yayına çıkmadı | Cloudflare panelinde Workers Builds geçmişi ve commit'in "Workers Builds: nba-live" kontrolü. Commit `cloudflare/live-relay/` dışında kaldıysa kurulum beklenmez (Build watch paths). |
| Coin ödenmiyor, draft puanı gelmiyor | `/settle/status` `ok` mu? Değilse secret'ın Build değil Variables and secrets bölümünde Secret olarak durduğuna bak. Sonra Observability > Logs'ta cron çalışmaları. Acil durumda `scripts/ops/settle_supabase.py` elle çalıştırılır. |
| Maç öncesi tahmin donmadı, morning sync gelmedi | `/dispatch/status` `ok` mu? Token iptal edilmiş ya da yeniden oluşturulup Worker'a girilmemiş olabilir (`cfworker`, süresiz); yenisi aynı adla Secret olarak girilir. Actions'ta ilgili iş akışı elle de başlatılabilir (Run workflow). |

## Supabase (giriş ve "Modeli Yen")

### Neden var

Site statik olduğu için kullanıcıya ait veriyi yazacak bir sunucusu yok. Supabase, ücretsiz bir Postgres veritabanı ve giriş servisi verir. Tarayıcı ona doğrudan bağlanır; kuralları veritabanının kendisi uygular. Supabase'de yalnızca oyunun ihtiyacı olan küçük tablolar tutulur; maç detayları, kutu skorları ve play-by-play statik sitede kalır.

### Panelde yapılanlar

- **Proje:** `nbaModelApp`, Frankfurt bölgesi, ücretsiz plan. Adres `https://ajxbgonnqdthlfuvaecq.supabase.co`.
- **Proje ayarları:** Data API açık, "Enable RLS automatically" açık, "Grant API access automatically" kapalı. Bu yüzden her tablo izni SQL'de açıkça verilir.
- **Authentication → URL Configuration:**
  - Site URL: `https://nbamodel.app/`
  - Redirect URLs: `https://nbamodel.app/**` ve `http://localhost:5173/**`
  - Site 2026-12-13'te GitHub Pages'ten Cloudflare Pages'e taşındığında adres değişmediği için burada ve Google Cloud'da bir şey değiştirilmedi. `www.nbamodel.app` ana adrese yönlendiği, `*.pages.dev` adresleri de listede olmadığı için giriş yalnızca `https://nbamodel.app` üzerinde çalışır.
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
| `0010_handicap_picks.sql` | Handikap tahmini: `games.spread_home_line` ve `spread_home_prob` (senkron, modelin kendi skor farkından yazar; geride kalan taraf farkın tam kısmı + 0,5 alır, piyasa verisi yok), `spread_picks` (kullanıcı ve maç başına bir tahmin, çizgi ve oran tahmin anında sabitlenir), `spread_won()`, bakiye ve haftalık sıralamaya eklenmesi. |
| `0011_stat_pick_cooldown_and_stake_cap.sql` | Pick'em ve handikap tahmininde tahmin başına en fazla 200 coin (`check_pick`, `check_spread_pick`). Aynı dosyadaki istatistik tahmini ödül ayarı ve 3 günlük oyuncu bekleme süresi 0012'de değişti. |
| `0012_stat_pick_rarity_multiplier.sql` | İstatistik tahmininde bekleme süresi yerine nadirlik çarpanı: her seçim, oyuncunun o hedefteki son 15 maç ortalamasından hesaplanan 1,0x-4,0x çarpanı sabitler (`stat_pick_multiplier`); ödül tutan seçimlerin ortalama çarpanıyla çarpılır. |

**Kurallar veritabanında, tarayıcıda değil.** Tarayıcıdan gelen her tahmin, kaydedilmeden önce `check_pick` tetikleyicisinden geçer:

- Seçilen takım maçtaki iki takımdan biri olmalı, maç başlamamış olmalı (`start_utc`).
- Modelin olasılığı olmalı; yoksa o maça tahmin alınmaz.
- Coin 1 ile 200 arasında olmalı (0011'den beri; tablo sütunu 10.000'e kadar izin verir, sınırı tetikleyici koyar) ve bakiyeyi aşmamalı. Aynı kullanıcının iki eşzamanlı tahmini aynı coin'i harcayamaz (kullanıcı başına kilit).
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
| [`scripts/ops/sync_supabase.py`](../scripts/ops/sync_supabase.py) | `pages.yml`, statik dışa aktarımdan hemen sonra (sabah senkronu, yeni tahmin ve yeni sakatlık raporu sonrası) | Dünden bir hafta sonrasına kadar olan maçlar: başlama saati, skor, kazanan. Skor, kazanan ve durum yalnızca statik veride biten maçlar için gönderilir; böylece sonuç işinin maç bitince yazdığı kazanan silinmez (2026-12-13'e kadar her Pages çalışması sabah senkronundan önce kazananı boşaltıyordu ve biten maçın coin'leri sonuç işi yeniden yazana kadar, en fazla 5 dakika, bakiyeden düşüyordu; düzeltmeden sonra 2026-12-13 02:02 UTC'deki senkron biten MIL @ MEM'in kazananını korudu, sonuç işi onu bir daha yazmadı). Supabase'de kazananı zaten yazılmış maçlara hiç dokunmaz (2026-12-14): onları yeniden yazmak `updated_at`'i ileri itiyordu, Worker bunu "gecenin son sonucu az önce geldi" diye okuyup 35 dakika sonra ikinci bir sabah senkronu başlatıyordu (14 Aralık 05:05 senkronunun Pages'i 05:07'de altı maçı yeniden yazdı, 05:40'ta boş bir senkron daha çalıştı). Model olasılığını önce ledger'ın maç öncesi kaydından, yoksa sitenin o çalışmada ürettiği tahmin dosyasından (`site/api/predict/game_full/...`) alır. Kurulumlar arasında `snapshot.yml` aynı betiği `--odds-only` ile çalıştırır (canlı belgeler güncellendiğinde): yalnızca bugünün ve yarının bitmemiş maçlarının model sütunlarını yazar, maç listesini Supabase'in kendisinden okur (store gerekmez), olasılığı ledger'dan ya da Worker'daki tahmin dosyasından alır; ikisi de yoksa maçın oranına dokunmaz. |
| [`cloudflare/live-relay/src/settle.js`](../cloudflare/live-relay/src/settle.js) (elle çalıştırmak için aynı kurallı [`scripts/ops/settle_supabase.py`](../scripts/ops/settle_supabase.py)) | Worker'ın ikinci cron tetikleyicisi, 5 dakikada bir (her 5 dakikalık dilimin 2. dakikası). GitHub Actions'ta artık settle işi yok; Python betiği yalnızca elle çalıştırmak içindir (`SUPABASE_SECRET_KEY=... python3 scripts/ops/settle_supabase.py`). | En az 2 saat 15 dakika önce başlamış ama kazananı yazılmamış maçları Supabase'e sorar. Varsa ESPN skor tablosundan biten maçların skorunu ve kazananını yazar; coin'ler bu anda ödenir. Sonra kazananı yazılmış, içinde draft ya da stat pick olan ve final puanı henüz yazılmamış maçların ESPN kutu skorunu bir kez okuyup final puanları `draft_scores`'a yazar. Bekleyen maç yoksa ESPN'e hiç istek atmaz. |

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
- **Puanlar:** Sonuçlandırma işi (`settle.js`), içinde draft ya da istatistik seçimi olan her maç için, maç bitip kazananı yazıldıktan sonra ESPN'in final kutu skorunu bir kez okur ve puanları final olarak `draft_scores`'a yazar; final satırı olan maça bir daha bakmaz. Maç sürerken veritabanına puan yazılmaz (2026-12-13'e kadar 5 dakikada bir yazılıyordu; sayfalar canlı puanı zaten kendisi hesapladığı için bu yazmalar görünmüyordu ve sonuç işinin CPU'sunu 10 ms'nin üstüne çıkarıyordu). ESPN oyuncuları havuzdaki NBA kimliklerine takım ve isimle eşlenir.
- **Canlı puan (sadece gösterim):** Draft sayfası, maçı süren ve içinde draft edilmiş oyuncu olan maçların ESPN kutu skorunu okur ve puanı tarayıcıda aynı kural ve aynı isim eşleştirmesiyle hesaplar ([`liveLines.ts`](../frontend/src/components/live/liveLines.ts)). Push açıkken veri hub'ın günlük kutu skoru yayınından gelir (`?box=YYYYMMDD&v=2`: o gün başlamış maçların başlığı ve oyuncu satırları, maç sürerken 15 saniyede bir, yalnızca değişenler); bağlantı yalnızca seçili bir maç başlamış ve sonuçlanmamışken açılır. Bağlantı yoksa relay üzerinden 30 saniyede bir okunur. Kadro ve sıralama bu puanla canlı görünür. Tarayıcı veritabanına hiçbir zaman puan yazmaz; maç bitince kalıcı puanı sonuçlandırma işi yazar ve o andan sonra sayfa onu gösterir. Profildeki gün penceresi de maçı süren günlerde aynı yayından canlı puanı gösterir ([`useLiveDay.ts`](../frontend/src/components/profile/useLiveDay.ts)); biten günlerde yalnızca veritabanını okur. Sekme arka plandayken okuma durur, böylece relay kotası (günde 100.000 istek) korunur.
- **Sakatlık:** Havuzda ve kadroda, resmi sakatlık raporunda adı geçen oyuncunun yanında durum yazar (Oynamayacak, Zayıf ihtimal, Belirsiz, Muhtemel). Kaynak, Sakatlıklar sayfasının kullandığı günlük rapordur; eşleştirme takım ve isimle yapılır.
- **Ödül:** Günün bütün maçları bitince sonuçlandırma işi, veritabanındaki `settle_draft_prizes()` fonksiyonunu çağırır. O günün kadroları puana göre sıralanır (eşit puan aynı sırayı alır) ve coin, kadro sayısına göre yüzdelik dilimlerle ödenir: ilk %1 100, ilk %5 50, ilk %10 30, ilk %20 20, ilk %50 10 coin; ilk yarının altına ödül yok. Bir dilim, sırası `tavan(kadro sayısı x pay)` ve altında olanları kapsar; bu yüzden günün birincisi her zaman 100 alır. Ödül `draft_prizes` tablosuna bir kez yazılır ve bakiyeye eklenir. Sıralama kartı şu anki sıraya göre ödülü, profil sayfası ödenen ödülü gösterir.

### İstatistik tahmini

- **Kurallar:** Her gün dört hedef var: 25+ sayı, 7+ ribaund, 7+ asist, 3+ üçlük. Her hedefe günün draft havuzundan bir oyuncu seçilir; aynı oyuncu iki hedefe konamaz. Katılım ücretsiz. Aynı oyuncu her gün yeniden seçilebilir.
- **Nadirlik çarpanı:** Seçim anında sabitlenir. Oyuncunun son 15 maçtaki ortalaması hedefin %80'i (sayıda 20, ribaund ve asistte 5,6, üçlükte 2,4) ya da üstündeyse 1,0x; altındaysa `(0,8 x hedef / ortalama)^2`, en fazla 4,0x, bir ondalık.
- **Kilit:** Seçim, oyuncunun maçı başlayınca kilitlenir; o zamana kadar değiştirilebilir ya da çıkarılabilir. Maçta oynamayan oyuncunun hedefi tutmamış sayılır.
- **Veri:** Havuz ve maçlar draft ile ortaktır. `sync_supabase.py` havuza oyuncunun son 15 maçtaki sayı, ribaund, asist ve üçlük ortalamasını da yazar; seçim listesi seçilen hedefe göre bu ortalamayla sıralanır. Sonuçlandırma işi, içinde draft ya da istatistik seçimi olan maçlar bitince ESPN'in final kutu skorundan fantezi puanıyla birlikte bu dört değeri de bir kez `draft_scores`'a yazar. Canlı değer, draft'taki gibi aynı kutu skoru yayınından (ya da yoksa relay'den) tarayıcıda okunur ([`liveLines.ts`](../frontend/src/components/live/liveLines.ts)).
- **Ödül:** Seçilen maçların hepsi bitince sonuçlandırma işi, `settle_stat_picks()` fonksiyonunu çağırır. Her kullanıcının tutan hedefi sayılır ve bir kez yazılır: 4/4 50 coin, 3/4 15 coin, yalnızca tutan seçimlerin ortalama çarpanıyla çarpılıp yuvarlanır (4/4 50-200, 3/4 15-60); 2/4 ve altı ödülsüz. Sonuç `stat_pick_results` tablosuna yazılır ve bakiyeye eklenir.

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

2026-12-12/13 değişiklikleri: kapanmış sezon dosyaları yayından önce paketlenir (13.100 dosya yerine ~2.900) ve site Cloudflare Pages'e yüklenir (yalnızca değişen dosyalar, 1-2 saniye). GitHub Pages yayını 2026-12-13'te kaldırıldı.

2026-12-13: `pages.yml` kurulu Python ortamını (`~/.venv-site`) önbelleğe alır; `pip install` önbellekli pip ile bile her çalışmada 15-21 saniye sürüyordu. Pages işi 123 saniyeden 76 saniyeye indi (önbellek dolu ikinci çalışma). Gizli repoda dakikaya yukarı yuvarlanarak faturalandığı için bu, kurulum başına 3 yerine 2 dakika demektir. Önbellek anahtarı Python sürümünü ve `requirements-snapshot.txt` özetini taşır; ikisinden biri değişince ilk çalışma ortamı yeniden kurar (~130 saniye). Snapshot ve morning sync zaten 1 dakikanın altında (~40 saniye), orada önbellek faturayı değiştirmez.

2026-12-13 (push tetikleyicisi): `pages.yml` artık `.md` dosyalarında ve siteyi hiç etkilemeyen betiklerde (`settle_supabase.py`, `cloud_morning_sync.py`, `mock_live_espn.py`, `install_auto_catch_up.sh`) push'ta kurulmaz; her kurulum ~2 dk faturalanır. Saatlik sakatlık çalışmalarını Worker'a taşımak denendi ve yapılamadı: NBA her 15 dakikada yeni bir PDF yayınlar, dosyanın baytları ve içindeki akışlar içerik aynı kalsa da her seferinde değişir (yayın saati gömülü), yani içerik özetini ancak PDF'i ayrıştırarak çıkarmak mümkündür; Worker'ın 10 ms CPU sınırında ve yalıtımda bunu yapmak kırılgan olur. Saatlik çalışma ~40 sn, 1 dk faturalanır, gecede ~10 tane.

2026-12-13 (canlı belgeler): `snapshot.yml` artık Pages kurulumu başlatmaz. Önceden her ledger commit'i ve her sakatlık değişikliği bir Pages kurulumu demekti (bir maç gecesi ~16 kurulum, ~2 dk'dan). Şimdi snapshot değişen belgeleri kendisi üretip Worker'a yükler. Yalnızca defter değiştiyse bu kısa bir iştir; sakatlık raporu değiştiyse iki günün maçları yeniden tahmin edilir (GitHub'da 2026-12-13 18:01 UTC: 38 belge 26 saniyede üretilip yüklendi; yerelde ~60 sn). Pages yalnızca sabah senkronundan sonra, koda push'ta ya da Worker'a yazılamadığında (yedek) kurulur. Snapshot da Pages ile aynı Python ortamı önbelleğini kullanır (aynı anahtar); değişiklik olmayan bir snapshot işi ~40 saniyeden 13 saniyeye indi (2026-12-13 elle çalıştırma, `Live documents: current`). İlk maç gecesi (2026-12-13 19:30 – 12-14 08:00 UTC, 6 maç) ölçüldü: 11 snapshot (44–72 sn, 14 faturalanan dk), 3 sabah senkronu (3 dk), 1 Pages (2 dk), toplam 19 dakika; hiçbir snapshot Pages başlatmadı. Önceki gecede aynı aralık Pages'le birlikte ~50 dakikaydı. Üç sabah senkronundan biri gereksizdi (yukarıda Supabase tablosu, `sync_supabase.py`), düzeltildi.

İş akışları ve secret'ları:

| İş akışı | Ne zaman | Ne yapar | Kullandığı secret / değişken |
| :--- | :--- | :--- | :--- |
| `pages.yml` ("pages demo") | Morning sync'ten sonra, snapshot Worker'a yazamadığında (yedek), siteyi etkileyen bir push'ta (`frontend/`, `src/`, `scripts/ops/`, `config/`, iş akışının kendisi) ve elle | `demo-data` release'ini indirir; güncel sezonun kutu skorlarını ve store'unu kurar; ESPN'den yeni maçların play-by-play'ini çeker; statik API'yi dışa aktarır; Supabase'e maçları ve oranları yazar; dışa aktarımı release'e geri yükler; frontend'i derler; kapanmış sezonları paketler; Cloudflare Pages'e yayınlar; canlı belgeleri Worker'a yükler; hata olursa Telegram'a yazar | `SUPABASE_SECRET_KEY`, `DOCS_WRITE_KEY`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (değişken), `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` |
| `snapshot.yml` | Worker: maç öncesi iki pencere ve maç günlerinde saat başı | Maç öncesi tahminleri deftere dondurur, commit'ler; Worker'daki canlı belgeleri günceller (`live_docs.py refresh`, Worker'daki `site.json` ile karşılaştırır) ve pick'em oranlarını yazar (`sync_supabase.py --odds-only`); Worker'a yazamazsa `pages.yml`'ı başlatır | `DOCS_WRITE_KEY`, `SUPABASE_SECRET_KEY`, `TELEGRAM_*` |
| `morning-sync.yml` | Worker: gecenin son maçından 30-35 dk sonra ve 07:45 UTC | Veriyi günceller, biten günlerin final sakatlık raporunu `raw/injury_history.csv`'ye ekleyip veriyle commit'ler, defteri notlar, gerekirse `pages.yml`'ı başlatır (siteyi `https://nbamodel.app/api/site.json` ile kontrol eder) | `TELEGRAM_*` |

Bir iş düşerse nasıl toparlanır:

| Düşen | Toparlanma |
| :--- | :--- |
| Worker'ın GitHub'a başlatma isteği (GitHub 5xx) | 3 saniye sonra bir kez daha denenir; maç öncesi için 10–15 dakika kala ikinci pencere de vardır. |
| Maç öncesi snapshot | İkinci pencerede yeniden çalışır; dondurulmuş maçlar atlanır. Hata Telegram'a bildirilir. |
| Sonuçlandırma (Worker) | Her 5 dakikada yeniden çalışır; yazılmamış sonuçlar bir sonraki çalışmada yazılır. |
| Pages yayını | Cloudflare Pages yüklemesi tek denemedir. Düşerse site o sabahki kurulumda kalır; canlı belgeler (defter, sakatlık, tahminler) snapshot'tan Worker'a gelmeye devam eder. Hata Telegram'a bildirilir. |
| Canlı belgelerin Worker'a yüklenmesi | Pages'te düşerse kurulum hata verir (Telegram); bir sonraki snapshot Worker'daki `site.json`'u defterin ya da raporun gerisinde görüp yeniden yükler. Snapshot'ta düşerse aynı çalışma yedek olarak Pages kurulumu başlatır. |
| Gece morning sync | 07:45 UTC'deki yedek çalışma; site o gün kurulmadıysa kurulumu da başlatır. Hata Telegram'a bildirilir. |

Beklenen kullanım 13 maçlı bir günde ~45–65 dakikadır (ayda ~1.500–2.000). Ölçüldü (2026-12-12/13, 24 saat, 8 maçlı gece): Pages 17 çalışma ~34 dk, snapshot 25 çalışma ~16 dk, morning sync 5 çalışma ~3 dk, toplam ~53 dk. Aynı gün koda yapılan push'lar 35 Pages çalışması (~69 dk) daha ekledi; bunlar geliştirme yapılan günlere özgüdür. En büyük belirsizlik, sakatlık durumlarının gün içinde kaç kez değiştiğidir.

## Kullanım ve Ücretsiz Plan Sınırları

Her servisin panelden okunan kullanımı ve ücretsiz plan sınırı. Ölçüm: 2026-12-13 11:25 UTC, aksi yazılmadıkça son 24 saat (12 Aralık maç gecesinin tamamı). Yeniden ölçmek için her satırda panel yolu var; bir değişiklik bu sayıları belirgin biçimde etkiliyorsa tablo aynı commit'te güncellenir.

**Cloudflare Worker `nba-live`** (Workers & Pages → nba-live → Metrics; hesap toplamı Workers & Pages ana sayfasında "Requests today"):

| Ölçüm | Değer | Sınır |
| :--- | :--- | :--- |
| Worker çalışması | 1,52k (576'sı cron; kalanı liste, bağlantı, paylaşım ve durum istekleri) | 100.000 istek/gün |
| Hata | 0 (CPU aşımı, bellek aşımı, yakalanmamış hata dahil) | - |
| CPU, bütün çalışmalar | P50 2,3 ms, P90 6,0 ms, P99 7,4 ms; "Exceeded CPU Time Limits" 0 | 10 ms/çalışma |
| CPU, cron çalışması (Observability'de olaya tıklayınca `cpuTimeMs`) | Tek cron iken (2026-12-13 00:05-00:55 UTC, maçlar sürerken) 5-25 ms, çoğu 9-14 ms. Bölündükten sonra (01:05-01:12 UTC): zamanlayıcı 0-1 ms; sonuç işi iki canlı maçın draft satırlarını yazarken 10 ve 15 ms. Puanlar maç başına bir kez yazılınca (01:27 UTC): 6 ms | 10 ms/çalışma; aşımlarda çalışma kesilmedi (`outcome: ok`) |
| Bellek | P99 1,9 MB | 128 MB |
| Dışarıya istek (subrequest) | 2,84k: neredeyse hepsi Supabase ve ESPN (panel ikisini de yuvarlayıp "2k" gösteriyor), ESPN CDN 39, NBA statik görseller 32, GitHub 30, NBA CDN 1; hepsi 2xx | Çalışma başına 50; günlük kotaya sayılmaz |
| Observability olayı | 336 (2026-12-13 00:00-01:00 UTC) | 200.000/gün (0,5 GB) |
| Kurulan sürüm | 52 (o gün her push'ta bir; 2026-12-13'ten beri yalnızca Worker değişince) | - |

- Observability'deki "Sun Dec 13 2026 01:14:48 GMT..." biçimindeki satırlar log değil, LiveHub alarmlarıdır (olay mesajı alarmın zamanı). Sıklıkları hub'ın zamanlamasına bağlıdır (maç sürerken en sık 2 saniye; [live_data_flow.md](live_data_flow.md) bölüm 5).

- **Supabase'e günde ~2.000 istek normaldir:** cron günde 288 kez çalışır ve her seferinde en az 5 küçük sorgu atar (bekleyen sonuç, son 3 günün biten maçları, iki ödül fonksiyonu, zamanlayıcının maç saatleri; ~1.440). 2026-12-13'e kadar maç gecelerinde draft ve stat pick satırları için 12 saat boyunca çalışma başına 3 sorgu daha geliyordu (~430); artık puanlar maç başına bir kez yazıldığı için bunun yerini çalışma başına 3 küçük sorgu (biten maçlar varken) ve maç başına bir yazma aldı. Supabase ücretsiz planında API istek sınırı yoktur.

**Durable Objects** (Workers & Pages → Durable Objects → nba-live_LiveHub → Metrics):

| Ölçüm | LiveHub | ShareStore | Sınır |
| :--- | :--- | :--- | :--- |
| İstek | ~2k (~1,8k alarm, 210 bağlantı) | 5 | 100.000/gün |
| Faturalanan süre | 11,51 GB-sn | ~0,02 GB-sn | 13.000 GB-sn/gün |
| CPU | P50 1,7 ms, P99 6,5 ms | - | - |
| Bellek | P99 10 MB | - | 128 MB |
| Depolama | 16 KB | 168 KB | 5 GB |
| Satır yazma/okuma | 38 / 66 | 5 / 21 (01:00 UTC ölçümü) | 100.000 yazma, 5 milyon okuma/gün |

- **"Errors" sayısı (210, ~%10) gerçek hata değildir:** her WebSocket bağlantısı kapandığında Cloudflare onu hata sayar; hata sayısı bağlantı (HTTP) sayısıyla birebir aynıdır. "Worker threw exception", "Internal", CPU ve bellek aşımı 0.

**Cloudflare Pages `nbamodel`** ([limitler](https://developers.cloudflare.com/pages/platform/limits/)):

| Ölçüm | Değer | Sınır |
| :--- | :--- | :--- |
| Dosya | 2.926 | 20.000/yayın |
| Yayın | ~40/gün (Direct Upload) | Aylık 500 derleme sınırı yalnızca Git'e bağlı projelerin Cloudflare derlemeleri için; Direct Upload yayınları sayılmaz (resmi sayfada açıkça yazmıyor, topluluk cevaplarına göre) |
| Saklanan yayın | Son 100 + üretimdeki | 30 günden eskiler silinir; günde ~40 yayınla geri dönülebilecek en eski yayın 2-3 gün öncesidir |
| Pages Functions | `/s/*` ve `/share/*` istekleri Worker kotasından sayılır | 100.000/gün (Worker ile ortak) |

**Supabase** (Organization → Usage; dönem 17 Kasım – 17 Aralık):

| Ölçüm | Değer | Sınır |
| :--- | :--- | :--- |
| Veritabanı boyutu | 27 MB | 500 MB |
| Giden veri (egress) | 0,019 GB | 5 GB/ay |
| Log kaydı | 0,015 GB (günde ~6 MB'a kadar) | 1 GB/ay (ücretlendirme 2027 başında) |
| Aylık aktif kullanıcı | 1 | 50.000 |
| Storage, Realtime, Edge Functions | 0 | - |
| Duraklatma | 7 gün istek gelmezse proje durur; Worker 5 dakikada bir sorguladığı için olmaz | - |

- **Advisors (Project → Advisors), 2026-12-13:** güvenlikte 0 hata, 14 uyarı; performansta 0 hata, 3 uyarı, 3 öneri. Uyarıların hiçbiri gerçek açık değil, bilerek bırakıldı:
  - 12 uyarı, "SECURITY DEFINER fonksiyonu giriş yapmadan/giriş yapınca çağrılabilir": `check_pick`, `check_spread_pick`, `check_stat_pick`, `check_draft_entry` ve `check_favorite` tetikleyici (trigger) fonksiyonlarıdır ve Postgres bunların doğrudan çağrılmasına izin vermez; `rls_auto_enable` bizim migration'larımızda yok, Supabase'in kendi yardımcısı gibi görünüyor (doğrulanmadı).
  - `my_balance`'ın yalnızca giriş yapanlarca çağrılması bilerek böyle (migration 0009).
  - "Leaked Password Protection kapalı": sitede şifreyle giriş yok (Google ve e-posta linki).
  - Performans: `favorites` erişim kuralları `auth.uid()`'yi satır başına okuyor; tablo çok küçük, fark edilmez. Temizlemek istenirse kurallarda `(select auth.uid())` kullanan küçük bir migration yeter.

**GitHub Actions** (repo herkese açık; dakikalar ücretsiz ve sınırsız). Son 7 gün (2026-12-06/13; 2026-12-10'daki zamanlayıcı değişikliğinden önceki günler dahil):

| Ölçüm | Değer | Sınır |
| :--- | :--- | :--- |
| `pages.yml` | 275 çalışma, ~590 dakika, 2 hata (ikisi de 2026-12-13'te düzeltildi) | - |
| `snapshot.yml` | 665 çalışma, ~430 dakika; hata yok (1 iptal, 1 başlatılamadı) | - |
| `morning-sync.yml` | 30 çalışma, ~21 dakika, 0 hata | - |
| Actions önbelleği | 385 MB (5 kayıt; 7 gün kullanılmayan silinir) | 10 GB |
| Artifact'ler | 25 kayıt, 748 MB, hepsi eski GitHub Pages yükleri; 1 günlük saklama, sonuncusu 2026-12-13 21:34 UTC'de kendiliğinden silinir; yenisi oluşmaz | Herkese açık repoda ücretsiz |
| `demo-data` release | 59 MB (`static-api.tar.gz` 31 MB, `stores-closed.tar.gz` 29 MB) | Dosya başına 2 GB |

## Bilinen Sınırlar

- **Ertelenen ya da iptal edilen maç:** ESPN maçı ertelendi ya da iptal edildi diye işaretlerse sonuçlandırma işi o maçın tahminlerini, draft kadro satırlarını ve istatistik seçimlerini siler. Yatırılan coin bakiyeye döner (sonuç adımı maça başlangıcından 2 saat 15 dakika sonra bakmaya başladığı için en erken o zaman); boşalan kadro yerine maçı başlamamış başka bir oyuncu eklenebilir. Maç yeni bir tarihe alınırsa yeniden tahmin yapılabilir.
- Oranlar, site bir maç için tahmin ürettiğinde açılır. Site önümüzdeki 2 günün maçları için tahmin üretir.
- Draft'ta modelin kadrosu henüz yok.
- Maç skoru tahmini henüz yok.
- Coin sanaldır: satın alınamaz ve paraya ya da ödüle çevrilemez. Bu özelliğin bahis sayılmamasının şartı budur.
