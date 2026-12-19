import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Button, Card, PageHeader, Tabs } from "./common";
import { useLanguage } from "../context/useLanguage";
import { PRIZE_TIERS } from "./draft/format";
import { STAT_PRIZES, STAT_RARITY_MAX_MULTIPLIER, STAT_TARGET } from "../api/statPick";
import { MAX_STAKE, MIN_STAKE } from "./pickem/useGamePick";

type DocSection = "pickem" | "draft" | "stat-pick" | "economy";

const DRAFT_SCORING: [string, string, string][] = [
  ["Sayı", "Point", "+1"],
  ["İsabetli şut", "FG made", "+2"],
  ["Atılan şut", "FG attempt", "-1"],
  ["Üçlük isabeti", "3PT made", "+1"],
  ["Serbest atış isabeti", "FT made", "+1"],
  ["Serbest atış denemesi", "FT attempt", "-1"],
  ["Ribaund", "Rebound", "+1"],
  ["Asist", "Assist", "+2"],
  ["Top çalma", "Steal", "+4"],
  ["Blok", "Block", "+4"],
  ["Top kaybı", "Turnover", "-2"],
];

interface Props {
  onOpenTab?: (tab: string) => void;
}

function KeyRow({ items }: { items: { label: string; value: string; tone?: "success" | "default" }[] }) {
  return (
    <dl className="grid grid-cols-1 divide-y divide-border-light border-b border-border-light sm:grid-cols-3 sm:divide-x sm:divide-y-0">
      {items.map((item) => (
        <div key={item.label} className="px-5 py-3.5">
          <dt className="text-xs text-text-tertiary">{item.label}</dt>
          <dd
            className={`mt-1 text-base font-semibold tabular-nums ${
              item.tone === "success" ? "text-status-success-text" : "text-text-primary"
            }`}
          >
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function RuleList({ items }: { items: { title: string; body: string }[] }) {
  return (
    <ul className="divide-y divide-border-light text-sm text-text-secondary">
      {items.map((r) => (
        <li key={r.title} className="px-5 py-3">
          <span className="font-medium text-text-primary">{r.title}:</span> {r.body}
        </li>
      ))}
    </ul>
  );
}

/** Clean tabbed game rules and coin economy reference. */
export default function DocsTab({ onOpenTab }: Props) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const locale = tr ? "tr-TR" : "en-US";
  const int = (n: number) => n.toLocaleString(locale);
  const [section, setSection] = useState<DocSection>("pickem");

  const statTargets: [string, string, number][] = [
    ["Sayı", "Points", STAT_TARGET.pts],
    ["Ribaund", "Rebounds", STAT_TARGET.reb],
    ["Asist", "Assists", STAT_TARGET.ast],
    ["Üçlük", "Threes made", STAT_TARGET.fg3m],
  ];

  return (
    <div className="space-y-4">
      <PageHeader title={tr ? "Oyun Kuralları" : "Game Rules"} />

      <Tabs
        ariaLabel={tr ? "Kural bölümleri" : "Rule sections"}
        activeKey={section}
        onChange={(k) => setSection(k as DocSection)}
        items={[
          { id: "pickem", label: tr ? "Tahmin Oyunu" : "Pick'em" },
          { id: "draft", label: tr ? "Günlük Draft" : "Daily Draft" },
          { id: "stat-pick", label: tr ? "İstatistik Tahmini" : "Stat Picks" },
          { id: "economy", label: tr ? "Coin & Sıralama" : "Coins & Rank" },
        ]}
      />

      {section === "pickem" && (
        <Card padding="none">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-light px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-text-primary">{tr ? "Tahmin Oyunu (Pick'em)" : "Prediction Game (Pick'em)"}</h2>
              <p className="mt-0.5 text-sm text-text-secondary">
                {tr
                  ? "Maç başlamadan kazananı veya handikapı seç, model oranlarıyla coin oyna."
                  : "Pick the winner or handicap before tip-off using the model's odds."}
              </p>
            </div>
            {onOpenTab && (
              <Button variant="secondary" size="sm" rightIcon={<ArrowRight size={14} strokeWidth={1.5} />} onClick={() => onOpenTab("pickem")}>
                {tr ? "Oyuna git" : "Open game"}
              </Button>
            )}
          </div>
          <KeyRow
            items={[
              { label: tr ? "Bahis limiti" : "Stake limit", value: `${int(MIN_STAKE)}–${int(MAX_STAKE)} coin` },
              { label: tr ? "Kupon sınırı" : "Slip size", value: tr ? "1–20 maç (maç başı 1 bahis)" : "1–20 games (1 market/game)" },
              { label: tr ? "Kapanış" : "Lock", value: tr ? "Maç başlama saati" : "Tip-off" },
            ]}
          />
          <RuleList
            items={[
              {
                title: tr ? "Maç başına tek market" : "One market per game",
                body: tr
                  ? "Her maç için ya Kazanan ya da Handikap seçilebilir, ikisi birden alınamaz. Handikap çizgisi .5'li olduğu için beraberlik olmaz."
                  : "Pick either Winner or Handicap per game, never both. Handicap lines end in .5, so there are no pushes.",
              },
              {
                title: tr ? "Kupon (slip) mantığı" : "Multi-game slips",
                body: tr
                  ? "Sağ alttaki kupon kutusunda en fazla 20 maçı birleştirebilirsin. Toplam oran tüm maç oranlarının çarpımıdır; kazanmak için kupondaki tüm maçların tutması gerekir."
                  : "Combine up to 20 games in the bottom-right slip box. Total odds multiply across legs, and all legs must hit to win.",
              },
              {
                title: tr ? "Oran, ödeme ve erteleme" : "Odds, payout & postponements",
                body: tr
                  ? "Oranlar onay anında sabitlenir; tutan tahmin veya kupon floor(coin × toplam oran) öder. Onaylanan tahmin değiştirilemez. Ertelenen maçlarda tekli tahmin iade edilir; kupondaki ertelenen maç 1,00x sayılır (tüm maçlar ertelenirse coin iade edilir)."
                  : "Odds lock on confirm; winning picks or slips pay floor(stake × total odds). Confirmed entries are final. Postponed games refund singles and void matching slip legs at 1.00x (full refund if all legs void).",
              },
            ]}
          />
        </Card>
      )}

      {section === "draft" && (
        <Card padding="none">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-light px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-text-primary">{tr ? "Günlük Draft" : "Daily Draft"}</h2>
              <p className="mt-0.5 text-sm text-text-secondary">
                {tr
                  ? "Ücretsiz katıl, 5 oyuncu seç ve çarpanlı fantezi puanıyla ilk yarıya gir."
                  : "Free to play: draft 5 players and finish in the top half with multiplied fantasy points."}
              </p>
            </div>
            {onOpenTab && (
              <Button variant="secondary" size="sm" rightIcon={<ArrowRight size={14} strokeWidth={1.5} />} onClick={() => onOpenTab("draft")}>
                {tr ? "Draft'a git" : "Open draft"}
              </Button>
            )}
          </div>
          <KeyRow
            items={[
              { label: tr ? "Katılım" : "Entry", value: tr ? "Ücretsiz" : "Free", tone: "success" },
              { label: tr ? "Kadro" : "Lineup", value: tr ? "5 oyuncu (pozisyon serbest)" : "5 players (any position)" },
              { label: tr ? "Değer çarpanı" : "Value multiplier", value: tr ? "1,0x – 3,0x" : "1.0x – 3.0x" },
            ]}
          />
          <RuleList
            items={[
              {
                title: tr ? "Puanlama" : "Scoring",
                body: tr
                  ? "Oyuncu puanı = ESPN fantezi puanı × çarpan. Çarpan son 15 maç ortalamasına göre (45 / ortalama) eklediğin anda sabitlenir."
                  : "Player score = ESPN fantasy points × multiplier (45 / last-15 average), locked when added.",
              },
              {
                title: tr ? "Kilit zamanı" : "Lock time",
                body: tr
                  ? "Her oyuncu kendi maçı başlayınca kilitlenir; maçı başlamamış oyuncuları değiştirebilirsin."
                  : "Each player locks at tip-off; players whose games have not started can be swapped freely.",
              },
              {
                title: tr ? "Ödül dağılımı" : "Prizes",
                body: tr
                  ? "Dilimler günün toplam kadro sayısına göre belirlenir; eşit puan aynı sırayı paylaşır. İlk yarının altına ödül yoktur."
                  : "Tiers scale with daily entrants; ties share a rank. First place is always in the top tier; no prize below the top half.",
              },
            ]}
          />
          <div className="grid grid-cols-1 divide-y divide-border-light border-t border-border-light lg:grid-cols-2 lg:divide-x lg:divide-y-0">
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
            </div>
            <div className="px-5 py-4">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-tertiary">
                {tr ? "ESPN fantezi puanları" : "ESPN fantasy scoring"}
              </h3>
              <div className="grid grid-cols-2 gap-x-6 text-sm">
                {DRAFT_SCORING.map(([trLabel, enLabel, pts]) => (
                  <div key={enLabel} className="flex items-center justify-between border-b border-border-light py-1.5">
                    <span className="text-text-secondary">{tr ? trLabel : enLabel}</span>
                    <span
                      className={`font-semibold tabular-nums ${
                        pts.startsWith("-") ? "text-status-error-text" : "text-status-success-text"
                      }`}
                    >
                      {pts}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Card>
      )}

      {section === "stat-pick" && (
        <Card padding="none">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-light px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-text-primary">{tr ? "İstatistik Tahmini (Stat Picks)" : "Stat Picks"}</h2>
              <p className="mt-0.5 text-sm text-text-secondary">
                {tr
                  ? "Ücretsiz katıl, 4 farklı hedef için 4 farklı oyuncu seç ve en az 3'ünü tuttur."
                  : "Free to play: pick 4 distinct players for 4 daily targets and hit at least 3."}
              </p>
            </div>
            {onOpenTab && (
              <Button variant="secondary" size="sm" rightIcon={<ArrowRight size={14} strokeWidth={1.5} />} onClick={() => onOpenTab("stat-pick")}>
                {tr ? "Tahmine git" : "Open stat picks"}
              </Button>
            )}
          </div>
          <KeyRow
            items={[
              { label: tr ? "Katılım" : "Entry", value: tr ? "Ücretsiz" : "Free", tone: "success" },
              { label: tr ? "Ödül eşiği" : "Prize threshold", value: tr ? "En az 3/4 isabet" : "At least 3/4 hits" },
              {
                label: tr ? "Sürpriz çarpanı" : "Rarity multiplier",
                value: tr ? `1,0x – ${STAT_RARITY_MAX_MULTIPLIER.toFixed(1).replace(".", ",")}x` : `1.0x – ${STAT_RARITY_MAX_MULTIPLIER.toFixed(1)}x`,
              },
            ]}
          />
          <RuleList
            items={[
              {
                title: tr ? "Farklı oyuncu kuralı" : "Distinct players",
                body: tr
                  ? "Aynı gün içinde bir oyuncu yalnızca tek bir hedefe seçilebilir."
                  : "Each target requires a different player; no player can be picked twice on the same day.",
              },
              {
                title: tr ? "Sürpriz çarpanı" : "Rarity multiplier",
                body: tr
                  ? `Son 15 maç ortalaması hedefin %80'i ve üstünde olanlar 1,0x oynar. Daha düşük ortalamalı seçimler ${STAT_RARITY_MAX_MULTIPLIER.toFixed(1).replace(".", ",")}x'e kadar çarpan alır.`
                  : `Players averaging at least 80% of the target play at 1.0x. Lower-average picks scale up to ${STAT_RARITY_MAX_MULTIPLIER.toFixed(1)}x.`,
              },
              {
                title: tr ? "Ödül & kilit" : "Payout & lock",
                body: tr
                  ? "Sadece tutan seçimlerin ortalama çarpanı temel ödülle (15 veya 50 coin) çarpılır. Oyuncu süre almazsa hedef tutmamış sayılır."
                  : "Only hitting picks set the average multiplier applied to the base prize (15 or 50 coins). DNPs count as misses.",
              },
            ]}
          />
          <div className="grid grid-cols-1 divide-y divide-border-light border-t border-border-light sm:grid-cols-2 sm:divide-x sm:divide-y-0">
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
        </Card>
      )}

      {section === "economy" && (
        <Card padding="none">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-light px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-text-primary">{tr ? "Coin Ekonomisi & Sıralama" : "Coins & Leaderboard"}</h2>
              <p className="mt-0.5 text-sm text-text-secondary">
                {tr
                  ? "Tüm oyunlar maddi değeri olmayan sanal coinlerle oynanır; gerçek para veya bahis içermez."
                  : "All games use virtual coins with no monetary value; no real money or betting is involved."}
              </p>
            </div>
            {onOpenTab && (
              <Button variant="secondary" size="sm" rightIcon={<ArrowRight size={14} strokeWidth={1.5} />} onClick={() => onOpenTab("leaderboard")}>
                {tr ? "Sıralamaya git" : "Open leaderboard"}
              </Button>
            )}
          </div>
          <KeyRow
            items={[
              { label: tr ? "Başlangıç bakiyesi" : "Starting balance", value: "100 coin" },
              { label: tr ? "Günlük hediye" : "Daily gift", value: "+10 coin", tone: "success" },
              { label: tr ? "Sıralama kriteri" : "Leaderboard basis", value: tr ? "Yalnızca oyun kazancı" : "Game winnings only" },
            ]}
          />
          <RuleList
            items={[
              {
                title: tr ? "Sıralama hesabı" : "Leaderboard scoring",
                body: tr
                  ? "Başlangıç (100) ve günlük hediye (+10) coinler sıralamaya katılmaz; genel tablonun yanında her oyunun ayrı lider tablosu vardır."
                  : "Starting (100) and daily gift (+10) coins are excluded. Each game also has its own separate leaderboard tab.",
              },
              {
                title: tr ? "Hafta sınırı" : "Week boundary",
                body: tr
                  ? "Haftalık sıralama Pazartesi başlayan ABD maç günlerine göre hesaplanır; eşit puandakiler aynı sırayı paylaşır."
                  : "Weekly standings follow US game dates starting Monday; equal totals share a rank.",
              },
              {
                title: tr ? "Profil, Form & Bildirimler" : "Profile, Form & Notifications",
                body: tr
                  ? "Kazanılan coinler üst bardaki bildirim zilinde görünür. Profil sayfasında her oyunun serisi, geçmiş draft/istatistik kadroları ve oyunlardan net kazancın yer alır."
                  : "Settled payouts appear in the header notification bell. Your Profile tracks per-game streaks, clickable past lineups, and net coins from games.",
              },
            ]}
          />
        </Card>
      )}
    </div>
  );
}
