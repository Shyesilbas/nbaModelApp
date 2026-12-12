import { ArrowRight } from "lucide-react";
import { Button, Card, PageHeader } from "./common";
import { useLanguage } from "../context/useLanguage";
import { PRIZE_TIERS } from "./draft/format";
import { STAT_PRIZES, STAT_RARITY_MAX_MULTIPLIER, STAT_TARGET } from "../api/statPick";
import { MAX_STAKE } from "./pickem/useGamePick";

const DRAFT_SCORING: [string, string, string][] = [
  ["Sayı", "Point", "+1"],
  ["İsabetli şut", "Field goal made", "+2"],
  ["Atılan şut", "Field goal attempt", "-1"],
  ["Üçlük isabeti", "Three-pointer made", "+1"],
  ["Serbest atış isabeti", "Free throw made", "+1"],
  ["Serbest atış denemesi", "Free throw attempt", "-1"],
  ["Ribaund", "Rebound", "+1"],
  ["Asist", "Assist", "+2"],
  ["Top çalma", "Steal", "+4"],
  ["Blok", "Block", "+4"],
  ["Top kaybı", "Turnover", "-2"],
];

interface Props {
  onOpenTab?: (tab: string) => void;
}

/** Game rules and coin economy reference page for Pick'em, Daily Draft, Stat Picks, and Leaderboard. */
export default function DocsTab({ onOpenTab }: Props) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const locale = tr ? "tr-TR" : "en-US";
  const int = (n: number) => n.toLocaleString(locale);

  const statTargets: [string, string, number][] = [
    ["Sayı", "Points", STAT_TARGET.pts],
    ["Ribaund", "Rebounds", STAT_TARGET.reb],
    ["Asist", "Assists", STAT_TARGET.ast],
    ["Üçlük", "Threes made", STAT_TARGET.fg3m],
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Docs"
        title={tr ? "Oyun Kuralları" : "Game Rules"}
        subtitle={
          tr
            ? "Tahmin Oyunu, Günlük Draft, İstatistik Tahmini, coin ekonomisi ve sıralama kurallarının özeti."
            : "How the Prediction Game, Daily Draft, Stat Picks, coin economy, and leaderboard work."
        }
      />

      {/* Coin Economy */}
      <Card padding="none">
        <div className="border-b border-border-light px-5 py-4">
          <h2 className="text-base font-semibold text-text-primary">{tr ? "Coin Ekonomisi" : "Coin Economy"}</h2>
          <p className="mt-1 text-sm text-text-secondary">
            {tr
              ? "Tüm oyunlar maddi değeri olmayan sanal coinlerle oynanır; gerçek para veya bahis içermez."
              : "All games use virtual coins of no monetary value; no real money or betting is involved."}
          </p>
        </div>
        <dl className="grid grid-cols-1 divide-y divide-border-light sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="px-5 py-4">
            <dt className="text-xs text-text-tertiary">{tr ? "Başlangıç bakiyesi" : "Starting balance"}</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums text-text-primary">100 coin</dd>
            <p className="mt-1 text-xs text-text-secondary">
              {tr ? "Hesap açtığın anda tanımlanır." : "Granted as soon as you create an account."}
            </p>
          </div>
          <div className="px-5 py-4">
            <dt className="text-xs text-text-tertiary">{tr ? "Günlük hediye" : "Daily gift"}</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums text-status-success-text">+10 coin</dd>
            <p className="mt-1 text-xs text-text-secondary">
              {tr ? "Her gün İstanbul gece yarısında otomatik eklenir." : "Added automatically every day at Istanbul midnight."}
            </p>
          </div>
          <div className="px-5 py-4">
            <dt className="text-xs text-text-tertiary">{tr ? "Maç başı tavan" : "Per-pick cap"}</dt>
            <dd className="mt-1 text-lg font-semibold tabular-nums text-text-primary">{int(MAX_STAKE)} coin</dd>
            <p className="mt-1 text-xs text-text-secondary">
              {tr ? "Tahmin Oyunu'nda tek maça en fazla koyulabilecek miktar." : "Maximum stake on a single Prediction Game pick."}
            </p>
          </div>
        </dl>
      </Card>

      {/* Prediction Game */}
      <Card padding="none">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-light px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-text-primary">{tr ? "1. Tahmin Oyunu (Pick'em)" : "1. Prediction Game (Pick'em)"}</h2>
            <p className="mt-0.5 text-sm text-text-secondary">
              {tr
                ? "Maç başlamadan kazananı ya da handikapı seç, modelin oranlarıyla coin oyna."
                : "Before tip-off, pick the winner or the handicap and stake coins against the model's odds."}
            </p>
          </div>
          {onOpenTab && (
            <Button variant="secondary" size="sm" rightIcon={<ArrowRight size={14} strokeWidth={1.5} />} onClick={() => onOpenTab("pickem")}>
              {tr ? "Oyuna git" : "Open game"}
            </Button>
          )}
        </div>
        <ul className="divide-y divide-border-light text-sm text-text-secondary">
          <li className="px-5 py-3">
            <span className="font-medium text-text-primary">{tr ? "İki market:" : "Two markets:"}</span>{" "}
            {tr
              ? "Her maç için ayrı ayrı Kazanan (ML) ve Handikap tahmini yapılabilir. Handikap çizgisi modelin skor farkından .5'li olarak üretilir, beraberlik (iade) olmaz."
              : "Each game supports both a Winner (ML) pick and a Handicap pick. The handicap line comes from the model's projected margin ending in .5, so there are no pushes."}
          </li>
          <li className="px-5 py-3">
            <span className="font-medium text-text-primary">{tr ? "Oran ve kazanç:" : "Odds and payout:"}</span>{" "}
            {tr
              ? "Oranlar doğrudan modelin kazanma olasılığından (1 / olasılık) hesaplanır ve onayladığın anda sabitlenir. Tutan tahmin floor(coin x oran) öder; sıralamaya net kâr (ödeme - koyulan coin) yansır."
              : "Odds come directly from the model's win probability (1 / probability) and lock when placed. A winning pick pays floor(stake x odds); net profit (payout minus stake) counts on the leaderboard."}
          </li>
          <li className="px-5 py-3">
            <span className="font-medium text-text-primary">{tr ? "Limit ve kapanış:" : "Limits and lock:"}</span>{" "}
            {tr
              ? `Tek tahmin için en az 1, en fazla ${int(MAX_STAKE)} coin (ve en fazla mevcut bakiyen kadar) koyulabilir. Tahminler maç başlama saatinde kapanır; onaylanan tahmin değiştirilemez veya iptal edilemez.`
              : `Each pick takes 1 to ${int(MAX_STAKE)} coins (up to your free balance). Picks close at tip-off and are final once confirmed.`}
          </li>
          <li className="px-5 py-3">
            <span className="font-medium text-text-primary">{tr ? "Ertelenen maçlar:" : "Postponed games:"}</span>{" "}
            {tr
              ? "Bir maç ertelenir veya iptal edilirse o maça ait tahminler silinir ve koyduğun coin bakiyene geri döner."
              : "If a game is postponed or cancelled, its picks are removed and your staked coins return to your balance."}
          </li>
        </ul>
      </Card>

      {/* Daily Draft */}
      <Card padding="none">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-light px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-text-primary">{tr ? "2. Günlük Draft" : "2. Daily Draft"}</h2>
            <p className="mt-0.5 text-sm text-text-secondary">
              {tr
                ? "Ücretsiz katılım: günün maçlarından 5 oyuncu seç, çarpanlı fantezi puanıyla ilk yarıya gir."
                : "Free to play: pick 5 players from the day's slate and finish in the top half with multiplied fantasy points."}
            </p>
          </div>
          {onOpenTab && (
            <Button variant="secondary" size="sm" rightIcon={<ArrowRight size={14} strokeWidth={1.5} />} onClick={() => onOpenTab("draft")}>
              {tr ? "Draft'a git" : "Open draft"}
            </Button>
          )}
        </div>
        <div className="divide-y divide-border-light">
          <ul className="space-y-2 px-5 py-4 text-sm text-text-secondary">
            <li>
              <span className="font-medium text-text-primary">{tr ? "Kadro ve çarpan:" : "Lineup and multiplier:"}</span>{" "}
              {tr
                ? "Pozisyon kısıtı olmadan 5 oyuncu seçilir. Oyuncunun puanı = ESPN fantezi puanı x çarpan. Çarpan 45 / son 15 maç ortalaması (1,0x ile 3,0x arası) olarak hesaplanır ve oyuncuyu eklediğin anda sabitlenir."
                : "Pick 5 players of any position. Score = ESPN fantasy points x multiplier (45 / last-15 average, clamped between 1.0x and 3.0x), locked when you add the player."}
            </li>
            <li>
              <span className="font-medium text-text-primary">{tr ? "Kilit zamanı:" : "Lock time:"}</span>{" "}
              {tr
                ? "Her oyuncu kendi maçı başlayınca kilitlenir; maçı başlamamış oyuncuları değiştirebilir veya çıkarabilirsin."
                : "Each player locks at his own tip-off; players whose games have not started can still be swapped or removed."}
            </li>
          </ul>
          <div className="grid grid-cols-1 divide-y divide-border-light lg:grid-cols-2 lg:divide-x lg:divide-y-0">
            <div className="px-5 py-4">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-tertiary">
                {tr ? "Günlük ödül dilimleri" : "Daily prize tiers"}
              </h3>
              <table className="w-full text-sm">
                <tbody className="divide-y divide-border-light">
                  {PRIZE_TIERS.map((tier, i) => (
                    <tr key={tier.share}>
                      <td className="py-2 text-text-secondary">
                        {i === 0 ? (tr ? "İlk %1" : "Top 1%") : tr ? `İlk %${tier.share * 100}` : `Top ${tier.share * 100}%`}
                      </td>
                      <td className="py-2 text-right font-semibold tabular-nums text-status-success-text">+{int(tier.coins)} coin</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-text-tertiary">
                {tr
                  ? "Dilimler o günkü toplam kadro sayısına göre belirlenir; eşit puan aynı sırayı paylaşır. Günün birincisi her zaman ilk dilimdedir; ilk yarının altına ödül yoktur."
                  : "Tiers scale with the day's total lineups; ties share a rank. First place is always in the top tier; no prize below the top half."}
              </p>
            </div>
            <div className="px-5 py-4">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-tertiary">
                {tr ? "ESPN fantezi puanlama tablosu" : "ESPN fantasy scoring"}
              </h3>
              <table className="w-full text-sm">
                <tbody className="divide-y divide-border-light">
                  {DRAFT_SCORING.map(([trLabel, enLabel, pts]) => (
                    <tr key={enLabel}>
                      <td className="py-1.5 text-text-secondary">{tr ? trLabel : enLabel}</td>
                      <td
                        className={`py-1.5 text-right font-semibold tabular-nums ${
                          pts.startsWith("-") ? "text-status-error-text" : "text-status-success-text"
                        }`}
                      >
                        {pts}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </Card>

      {/* Stat Picks */}
      <Card padding="none">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-light px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-text-primary">{tr ? "3. İstatistik Tahmini (Stat Picks)" : "3. Stat Picks"}</h2>
            <p className="mt-0.5 text-sm text-text-secondary">
              {tr
                ? "Ücretsiz katılım: dört günlük hedef için dört farklı oyuncu seç, en az 3 hedefi tuttur."
                : "Free to play: pick four different players for four daily stat targets and hit at least 3."}
            </p>
          </div>
          {onOpenTab && (
            <Button variant="secondary" size="sm" rightIcon={<ArrowRight size={14} strokeWidth={1.5} />} onClick={() => onOpenTab("stat-pick")}>
              {tr ? "Tahmine git" : "Open stat picks"}
            </Button>
          )}
        </div>
        <div className="grid grid-cols-1 divide-y divide-border-light lg:grid-cols-2 lg:divide-x lg:divide-y-0">
          <ul className="space-y-2.5 px-5 py-4 text-sm text-text-secondary">
            <li>
              <span className="font-medium text-text-primary">{tr ? "Farklı oyuncu kuralı:" : "Distinct players:"}</span>{" "}
              {tr
                ? "Her hedefe farklı bir oyuncu koymalısın; aynı oyuncu iki hedefe birden seçilemez."
                : "Each target requires a different player; the same player cannot be used twice on the same day."}
            </li>
            <li>
              <span className="font-medium text-text-primary">{tr ? "Sürpriz (rarity) çarpanı:" : "Rarity multiplier:"}</span>{" "}
              {tr
                ? `Son 15 maç ortalaması hedefin %80'i ve üstünde olan oyuncular 1,0x oynar (ör. 20+ sayı, 5,6+ ribaund/asist, 2,4+ üçlük). Daha düşük ortalamalı sürpriz seçimler karesel olarak ${STAT_RARITY_MAX_MULTIPLIER.toFixed(1).replace(".", ",")}x'e kadar çarpan alır.`
                : `Players averaging at least 80% of the target play at 1.0x (e.g. 20+ pts, 5.6+ reb/ast, 2.4+ threes). Lower averages scale quadratically up to ${STAT_RARITY_MAX_MULTIPLIER.toFixed(1)}x.`}
            </li>
            <li>
              <span className="font-medium text-text-primary">{tr ? "Ödül hesabı:" : "Payout calculation:"}</span>{" "}
              {tr
                ? "Gün sonunda yalnızca tutan seçimlerin ortalama çarpanı temel ödülle (15 veya 50 coin) çarpılır; tutmayan bir seçim çarpan katkısı vermez."
                : "At settlement, only hitting picks set the average multiplier applied to the base prize (15 or 50 coins); missed picks do not boost your multiplier."}
            </li>
            <li>
              <span className="font-medium text-text-primary">{tr ? "Kilit ve oynamama:" : "Lock and DNP:"}</span>{" "}
              {tr
                ? "Seçim oyuncunun maçı başlayınca kilitlenir. Oyuncu maçta süre almazsa hedef tutmamış sayılır; maç ertelenirse seçim silinir."
                : "Picks lock at each player's tip-off. A player who does not play misses; postponed games remove the pick."}
            </li>
          </ul>
          <div className="divide-y divide-border-light">
            <div className="px-5 py-4">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-tertiary">
                {tr ? "Günlük hedefler" : "Daily targets"}
              </h3>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm tabular-nums">
                {statTargets.map(([trName, enName, target]) => (
                  <div key={enName} className="flex items-baseline justify-between border-b border-border-light pb-1.5">
                    <dt className="text-text-secondary">{tr ? trName : enName}</dt>
                    <dd className="font-semibold text-text-primary">{target}+</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="px-5 py-4">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-tertiary">
                {tr ? "Gün sonu ödülleri" : "Daily prizes"}
              </h3>
              <table className="w-full text-sm">
                <tbody className="divide-y divide-border-light">
                  {STAT_PRIZES.map((p) => (
                    <tr key={p.hits}>
                      <td className="py-1.5 text-text-secondary">
                        {p.hits}/4 {tr ? "hedef tutarsa" : "targets hit"}
                      </td>
                      <td className="py-1.5 text-right font-semibold tabular-nums text-status-success-text">
                        +{int(p.coins)}–{int(p.coins * STAT_RARITY_MAX_MULTIPLIER)} coin
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </Card>

      {/* Leaderboard & Tracking */}
      <Card padding="none">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-light px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-text-primary">{tr ? "4. Sıralama, Profil ve Bildirimler" : "4. Leaderboard, Profile & Notifications"}</h2>
            <p className="mt-0.5 text-sm text-text-secondary">
              {tr
                ? "Haftalık ve sezonluk tablolar yalnızca oyunlardan kazanılan coinleri sayar."
                : "Weekly and season tables count only coins won in games."}
            </p>
          </div>
          {onOpenTab && (
            <Button variant="secondary" size="sm" rightIcon={<ArrowRight size={14} strokeWidth={1.5} />} onClick={() => onOpenTab("leaderboard")}>
              {tr ? "Sıralamaya git" : "Open leaderboard"}
            </Button>
          )}
        </div>
        <ul className="divide-y divide-border-light text-sm text-text-secondary">
          <li className="px-5 py-3">
            <span className="font-medium text-text-primary">{tr ? "Sıralama hesabı:" : "Leaderboard scoring:"}</span>{" "}
            {tr
              ? "Başlangıç (100) ve günlük hediye (+10) coinler sıralamaya dahil edilmez. Genel tablonun yanında Tahmin Oyunu, Günlük Draft ve İstatistik Tahmini sekmelerinden her oyunun lideri ayrı takip edilebilir."
              : "Starting (100) and daily gift (+10) coins are excluded. Alongside the Overall table, you can filter by Prediction Game, Daily Draft, and Stat Picks."}
          </li>
          <li className="px-5 py-3">
            <span className="font-medium text-text-primary">{tr ? "Hafta tanımı:" : "Week boundary:"}</span>{" "}
            {tr
              ? "Haftalık sıralama Pazartesi başlayan ABD maç günlerine göre hesaplanır. Eşit puandaki oyuncular aynı sırayı paylaşır."
              : "Weekly standings follow US game dates starting on Monday. Equal totals share a rank."}
          </li>
          <li className="px-5 py-3">
            <span className="font-medium text-text-primary">{tr ? "Bildirimler ve Profil:" : "Notifications and Profile:"}</span>{" "}
            {tr
              ? "Maçlar bittiğinde ve gün sonu ödülleri yattığında üst bardaki bildirim zilinden kazanılan coinleri görebilir, Profil sayfasından geçmiş draft ve istatistik kadrolarına tıklayarak oyuncu bazlı detayları inceleyebilirsin. Profildeki Formun kartı her oyun için ayrı serini (Tahmin Oyunu: üst üste doğru tahmin; Draft ve İstatistik Tahmini: üst üste ödül alınan gün), bu hafta, geçen hafta ve tüm zamanlar sonuçlarını (Tahmin Oyunu için tutan ve yatan tahminlerin ortalama oranı, İstatistik Tahmini için kaç kez 4/4, 3/4 ... tutturduğun) ve coin'ini gösterir. Profilin üstündeki “Oyunlardan net”, bakiyenden başlangıç ve günlük coin'ler çıkarıldıktan sonra üç oyundan toplam kazancındır."
              : "Settled picks and daily prizes appear in the header notification bell, and past Draft and Stat Picks days can be opened from your Profile page for player-by-player breakdowns. The Your form card on the Profile shows, for each game, your streak (Predictions: correct picks in a row; Draft and Stat Picks: prize days in a row), this week, last week and all time (for Predictions, the average odds of picks that won and lost; for Stat Picks, how many times you hit 4/4, 3/4 and so on) with coins. “Net from games” at the top of the Profile is your balance minus the start and daily coins: what all three games won or lost."}
          </li>
        </ul>
      </Card>
    </div>
  );
}
