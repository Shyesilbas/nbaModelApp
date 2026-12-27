import { useEffect, useState } from "react";
import { ChevronRight, Layers, LogOut, Pencil, Star, UserCircle } from "lucide-react";
import { Button, Card, EmptyState, InlineError, Input, PageHeader, Skeleton, Tabs } from "./common";
import PlayerPhoto from "./PlayerPhoto";
import TeamLogo from "./TeamLogo";
import { useLanguage } from "../context/useLanguage";
import { openSignIn, saveDisplayName, signOut, useAuth } from "../lib/auth";
import { toggleFavorite, useFavorites, type Favorite } from "../lib/favorites";
import {
  fetchMyHistory,
  fetchMySlips,
  fmtLine,
  historyKey,
  pickPayout,
  pickStatusOf,
  slipPayout,
  slipStatusOf,
  slipTotalOdds,
  type BetHistoryRow,
  type SlipHistoryRow,
  type SlipStatus,
} from "../api/pickem";
import { fetchMyDraftDays, fetchMyDraftHistory, type DraftDayPrize, type DraftDayResult } from "../api/draft";
import {
  fetchMyBestStatHit,
  fetchMyStatPickHistory,
  fetchMyStatResults,
  type StatPickDaySummary,
  type StatPickHit,
  type StatResult,
} from "../api/statPick";
import { TEAM_NAME_BY_ABBR, isKnownTeamAbbr } from "../lib/nbaTeams";
import { useNextGames } from "./profile/useNextGames";
import { DraftDayModal } from "./profile/DraftDayModal";
import { StatPickDayModal } from "./profile/StatPickDayModal";
import { FormCard } from "./profile/FormCard";
import { netGameCoins } from "./profile/personalForm";
import type { UpcomingGame } from "../api/draft";
import { TR_TZ } from "../lib/dates";

interface Props {
  /** "history" comes from `?tab=profile&view=history` (My picks in the account menu). */
  section: "overview" | "history";
  onSectionChange: (section: "overview" | "history") => void;
  onOpenTeam: (abbr: string) => void;
  onOpenPlayer: (playerId: number) => void;
  onOpenTab: (tab: string) => void;
}

type Status = SlipStatus;
const statusOf = pickStatusOf;

const RECENT = 8;

/** The signed-in user's page: identity, coin and draft numbers, favorites, recent picks, draft days. */
export default function ProfileTab({ section, onSectionChange, onOpenTeam, onOpenPlayer, onOpenTab }: Props) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const auth = useAuth();
  const fav = useFavorites();
  const next = useNextGames();
  const userId = auth.session?.user.id ?? null;
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedDraft, setSelectedDraft] = useState<DraftDayResult | null>(null);
  const [selectedStatDay, setSelectedStatDay] = useState<StatPickDaySummary | null>(null);
  const [data, setData] = useState<{
    key: string;
    picks: BetHistoryRow[];
    slips: SlipHistoryRow[];
    drafts: DraftDayResult[];
    statDays: StatPickDaySummary[];
    draftDays: DraftDayPrize[];
    statResults: StatResult[];
    bestHit: StatPickHit | null;
    error: string | null;
    at: number;
  } | null>(null);
  const key = `${userId}|${reloadKey}`;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    // The best stat hit is extra: when it fails the rest of the profile still loads.
    const bestHit = fetchMyBestStatHit(userId).catch(() => null);
    // Picks, slips, draft days and stat results over all time (1000 rows each, more than a season holds).
    Promise.all([
      fetchMyHistory(userId, 1000),
      fetchMySlips(userId, 1000).catch(() => [] as SlipHistoryRow[]),
      fetchMyDraftHistory(userId),
      fetchMyStatPickHistory(userId),
      fetchMyDraftDays(userId),
      fetchMyStatResults(userId, 1000),
      bestHit,
    ]).then(
      ([picks, slips, drafts, statDays, draftDays, statResults, best]) =>
        !cancelled && setData({ key, picks, slips, drafts, statDays, draftDays, statResults, bestHit: best, error: null, at: Date.now() }),
      (err) =>
        !cancelled &&
        setData({
          key,
          picks: [],
          slips: [],
          drafts: [],
          statDays: [],
          draftDays: [],
          statResults: [],
          bestHit: null,
          error: err instanceof Error ? err.message : String(err),
          at: Date.now(),
        }),
    );
    return () => {
      cancelled = true;
    };
  }, [key, userId]);

  const locale = tr ? "tr-TR" : "en-US";
  const int = (n: number) => n.toLocaleString(locale);
  const dec = (n: number) => n.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const dateFmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" });
  const longDate = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" });

  if (!auth.ready) return <Skeleton className="h-40 w-full" />;

  if (!userId) {
    return (
      <div className="space-y-6">
        <PageHeader title={tr ? "Profil" : "Profile"} />
        <EmptyState
          icon={<UserCircle size={20} strokeWidth={1.5} />}
          title={tr ? "Profilini görmek için giriş yap" : "Sign in to see your profile"}
          description={
            tr
              ? "Tahminlerin, draft sonuçların ve favori oyuncu ve takımların burada toplanır."
              : "Your picks, draft results and favorite players and teams live here."
          }
          actionLabel={tr ? "Giriş yap" : "Sign in"}
          onAction={() => openSignIn()}
        />
      </div>
    );
  }

  const current = data?.key === key ? data : null;
  const picks = current?.picks ?? [];
  const slips = current?.slips ?? [];
  const now = current?.at ?? 0;
  const wonCount =
    picks.filter((r) => statusOf(r, now) === "won").length +
    slips.filter((s) => slipStatusOf(s, now) === "won").length;
  const lostCount =
    picks.filter((r) => statusOf(r, now) === "lost").length +
    slips.filter((s) => slipStatusOf(s, now) === "lost").length;
  const settled = wonCount + lostCount;
  // All games together, from the balance itself, so it always agrees with it (see netGameCoins).
  const openSlipStakes = slips
    .filter((s) => {
      const st = slipStatusOf(s, now);
      return st === "open" || st === "settling";
    })
    .reduce((sum, s) => sum + s.stake, 0);
  const openStakes = picks.filter((r) => !r.winner).reduce((s, r) => s + r.stake, 0) + openSlipStakes;
  const createdAt = auth.session?.user.created_at;
  const net = current && auth.balance != null && createdAt ? netGameCoins(auth.balance, new Date(createdAt), new Date(now), openStakes) : null;
  const draftDayCount = current?.draftDays.length ?? 0;
  const drafts = current?.drafts ?? [];
  const statDays = current?.statDays ?? [];
  const ranked = drafts.filter((d) => d.rank != null);
  const bestRank = ranked.length ? Math.min(...ranked.map((d) => d.rank as number)) : null;
  const teams = fav.items.filter((f) => f.kind === "team");
  const players = fav.items.filter((f) => f.kind === "player");
  const memberSince = auth.session?.user.created_at ? longDate.format(new Date(auth.session.user.created_at)) : null;

  const hitPct = settled ? Math.round((wonCount / settled) * 100) : null;
  const stats: { label: string; value: string; tone?: string }[] = [
    { label: tr ? "Bakiye" : "Balance", value: auth.balance != null ? `${int(auth.balance)} coin` : "-" },
    {
      label: tr ? "Tahmin" : "Picks",
      value: settled ? `${wonCount}-${lostCount}` : "-",
    },
    { label: tr ? "İsabet" : "Hit rate", value: hitPct != null ? (tr ? `%${hitPct}` : `${hitPct}%`) : "-" },
    {
      label: tr ? "Oyunlardan net" : "Net from games",
      value: net != null ? `${net > 0 ? "+" : ""}${int(net)}` : "-",
      tone: net != null && net > 0 ? "text-status-success-text" : net != null && net < 0 ? "text-status-error-text" : undefined,
    },
    { label: tr ? "Draft günü" : "Draft days", value: draftDayCount ? int(draftDayCount) : "-" },
    { label: tr ? "En iyi sıra" : "Best finish", value: bestRank ? (tr ? `${bestRank}.` : `#${bestRank}`) : "-" },
  ];

  return (
    <div className="space-y-5">
      <ProfileHeader
        name={auth.profile?.display_name ?? (tr ? "İsimsiz" : "No name")}
        memberSince={memberSince}
        tr={tr}
      />

      <Card padding="none">
        <dl className="grid grid-cols-2 border-border-light sm:grid-cols-3 lg:grid-cols-6 lg:divide-x">
          {stats.map((s, idx) => (
            <div
              key={s.label}
              className={`px-5 py-4 ${idx < 4 ? "border-b border-border-light lg:border-b-0" : ""} ${idx < 3 ? "sm:border-b sm:border-border-light lg:border-b-0" : "sm:border-b-0"}`}
            >
              <dt className="text-xs text-text-tertiary">{s.label}</dt>
              <dd className={`mt-1 text-xl font-semibold tabular-nums ${s.tone ?? "text-text-primary"}`}>
                {current ? s.value : <Skeleton className="h-6 w-16" />}
              </dd>
            </div>
          ))}
        </dl>
      </Card>

      {current?.error && (
        <InlineError title={tr ? "Profil verisi yüklenemedi" : "Profile data failed to load"} message={current.error} onRetry={() => setReloadKey((k) => k + 1)} />
      )}

      <Tabs<"overview" | "history">
        variant="underline"
        ariaLabel={tr ? "Profil bölümleri" : "Profile sections"}
        activeKey={section}
        onChange={onSectionChange}
        items={[
          { id: "overview", label: tr ? "Genel bakış" : "Overview" },
          { id: "history", label: tr ? "Geçmiş" : "History" },
        ]}
      />

      {section === "overview" ? (
        <div className="space-y-6">
          {!current?.error && (
            <section className="space-y-3">
              <SectionTitle title={tr ? "Formun" : "Your form"} />
              <FormCard data={current} tr={tr} onOpenPlayer={onOpenPlayer} />
            </section>
          )}

          <section className="space-y-3">
            <SectionTitle title={tr ? "Favoriler" : "Favorites"} />
            {!fav.loaded ? (
              <Skeleton className="h-28 w-full" />
            ) : fav.items.length === 0 ? (
              <EmptyState
                compact
                icon={<Star size={20} strokeWidth={1.5} />}
                title={tr ? "Henüz favorin yok" : "No favorites yet"}
                description={
                  tr
                    ? "Oyuncu ve takım sayfalarındaki Favori düğmesiyle ekle; hepsi burada toplanır."
                    : "Use the Favorite button on player and team pages; they all gather here."
                }
              />
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                <FavoriteList
                  title={tr ? "Takımlar" : "Teams"}
                  items={teams}
                  empty={tr ? "Takım sayfasından ekleyebilirsin." : "Add one from a team page."}
                  render={(f) => (
                    <>
                      <TeamLogo abbr={f.ref} size={32} className="shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-text-primary">
                          {isKnownTeamAbbr(f.ref) ? TEAM_NAME_BY_ABBR[f.ref] : (f.name ?? f.ref)}
                        </span>
                        <NextGameLine game={next.nextFor(f.ref)} team={f.ref} tr={tr} />
                      </span>
                    </>
                  )}
                  onOpen={(f) => onOpenTeam(f.ref)}
                  tr={tr}
                />
                <FavoriteList
                  title={tr ? "Oyuncular" : "Players"}
                  items={players}
                  empty={tr ? "Oyuncu sayfasından ekleyebilirsin." : "Add one from a player page."}
                  render={(f) => (
                    <>
                      <PlayerPhoto playerId={f.ref} name={f.name ?? f.ref} size={32} className="shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-text-primary">{f.name ?? f.ref}</span>
                        <NextGameLine
                          game={next.nextFor(next.teamOf.get(Number(f.ref)))}
                          team={next.teamOf.get(Number(f.ref))}
                          tr={tr}
                        />
                      </span>
                    </>
                  )}
                  onOpen={(f) => onOpenPlayer(Number(f.ref))}
                  tr={tr}
                />
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid items-start gap-5 lg:grid-cols-3">
            <section className="space-y-3">
            <SectionTitle
              title={tr ? "Son tahminler" : "Recent picks"}
              action={picks.length + slips.length > 0 ? { label: tr ? "Tümü" : "All", onClick: () => onOpenTab("pickem") } : undefined}
            />
            <Card padding="none">
              {!current ? (
                <ListSkeleton />
              ) : picks.length + slips.length === 0 ? (
                <EmptyLine
                  text={tr ? "Henüz tahmin yapmadın." : "No picks yet."}
                  action={tr ? "Fikstüre git" : "Open fixtures"}
                  onAction={() => onOpenTab("game-results")}
                />
              ) : (
                <ul className="divide-y divide-border-light">
                  {[
                    ...picks.map((r) => ({ kind: "single" as const, sortTime: r.created_at, row: r })),
                    ...slips.map((s) => ({ kind: "slip" as const, sortTime: s.created_at, slip: s })),
                  ]
                    .sort((a, b) => b.sortTime.localeCompare(a.sortTime))
                    .slice(0, RECENT)
                    .map((item) => {
                      if (item.kind === "slip") {
                        const s = item.slip;
                        const st = slipStatusOf(s, now);
                        const totalOdds = slipTotalOdds(s.legs);
                        const payout = slipPayout(s.stake, totalOdds);
                        return (
                          <li key={`slip:${s.id}`} className="flex items-center gap-3 px-4 py-3">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-blue-50 text-accent-blue-800">
                              <Layers size={14} strokeWidth={1.5} aria-hidden="true" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium text-text-primary">
                                {tr ? `Kupon · ${s.legs.length} maç` : `Slip · ${s.legs.length} games`}
                              </p>
                              <p className="text-xs tabular-nums text-text-tertiary">
                                {dateFmt.format(new Date(s.created_at))} · {int(s.stake)} coin ·{" "}
                                {totalOdds.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x
                              </p>
                            </div>
                            <PickStatusCell status={st} payout={payout} stake={s.stake} int={int} tr={tr} />
                          </li>
                        );
                      }
                      const r = item.row;
                      const st = statusOf(r, now);
                      const payout = pickPayout(r.stake, r.odds);
                      const opp = r.pick === r.home ? r.away : r.home;
                      return (
                        <li key={historyKey(r)} className="flex items-center gap-3 px-4 py-3">
                          <TeamLogo abbr={r.pick} size={26} className="shrink-0" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-text-primary">
                              {r.pick}
                              {r.market === "spread" && r.line != null && <span className="ml-1 tabular-nums">{fmtLine(r.line)}</span>}{" "}
                              <span className="font-normal text-text-tertiary">{r.pick === r.home ? "vs" : "@"} {opp}</span>
                            </p>
                            <p className="text-xs tabular-nums text-text-tertiary">
                              {dateFmt.format(new Date(`${r.game_date}T12:00:00Z`))} · {int(r.stake)} coin ·{" "}
                              {r.odds.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x
                            </p>
                          </div>
                          <PickStatusCell status={st} payout={payout} stake={r.stake} int={int} tr={tr} />
                        </li>
                      );
                    })}
                </ul>
              )}
            </Card>
          </section>

          <section className="space-y-3">
            <SectionTitle
              title={tr ? "Draft sonuçları" : "Draft results"}
              action={{ label: tr ? "Tümü" : "All", onClick: () => onOpenTab("draft") }}
            />
            <Card padding="none">
              {!current ? (
                <ListSkeleton />
              ) : drafts.length === 0 ? (
                <EmptyLine
                  text={tr ? "Henüz draft kadrosu kurmadın." : "No draft lineups yet."}
                  action={tr ? "Kadro kur" : "Build lineup"}
                  onAction={() => onOpenTab("draft")}
                />
              ) : (
                <ul className="divide-y divide-border-light">
                  {drafts.slice(0, RECENT).map((d) => (
                    <li key={d.game_date}>
                      <button
                        type="button"
                        onClick={() => setSelectedDraft(d)}
                        className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-background-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-focus"
                      >
                        <div className="w-10 shrink-0 text-center">
                          <p className={`text-base font-semibold tabular-nums ${d.rank === 1 ? "text-accent-blue" : "text-text-primary"}`}>
                            {d.rank != null ? (tr ? `${d.rank}.` : `#${d.rank}`) : "-"}
                          </p>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-text-primary">{dateFmt.format(new Date(`${d.game_date}T12:00:00Z`))}</p>
                          <p className="truncate text-xs tabular-nums text-text-tertiary">
                            {d.rank != null
                              ? tr
                                ? `${int(d.entrants)} kadro · ${d.scored}/${d.players}`
                                : `of ${int(d.entrants)} · ${d.scored}/${d.players}`
                              : tr
                                ? `${d.players}/5 oyuncu`
                                : `${d.players}/5 players`}
                          </p>
                        </div>
                        <p className="shrink-0 text-right">
                          <span className="block text-sm font-semibold tabular-nums text-text-primary">{dec(d.points)}</span>
                          {d.prize != null ? (
                            <span className="block text-xs tabular-nums text-status-success-text">+{int(d.prize)}</span>
                          ) : (
                            <span className="block text-xs text-text-tertiary">{tr ? "puan" : "pts"}</span>
                          )}
                        </p>
                        <ChevronRight size={15} strokeWidth={1.5} className="shrink-0 text-text-tertiary" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </section>

          <section className="space-y-3">
            <SectionTitle
              title={tr ? "İstatistik tahminleri" : "Stat picks"}
              action={{ label: tr ? "Tümü" : "All", onClick: () => onOpenTab("stat-pick") }}
            />
            <Card padding="none">
              {!current ? (
                <ListSkeleton />
              ) : statDays.length === 0 ? (
                <EmptyLine
                  text={tr ? "Henüz istatistik tahmini yapmadın." : "No stat picks yet."}
                  action={tr ? "Hedef seç" : "Pick targets"}
                  onAction={() => onOpenTab("stat-pick")}
                />
              ) : (
                <ul className="divide-y divide-border-light">
                  {statDays.slice(0, RECENT).map((s) => (
                    <li key={s.game_date}>
                      <button
                        type="button"
                        onClick={() => setSelectedStatDay(s)}
                        className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-background-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-focus"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-text-primary">{dateFmt.format(new Date(`${s.game_date}T12:00:00Z`))}</p>
                          <p className="truncate text-xs tabular-nums text-text-tertiary">
                            {s.hits != null
                              ? tr
                                ? `${s.hits}/${s.picks} hedef tuttu`
                                : `${s.hits}/${s.picks} targets hit`
                              : tr
                                ? `${s.picks}/4 hedef · bekliyor`
                                : `${s.picks}/4 picked · pending`}
                          </p>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          {s.hits != null ? (
                            <>
                              <span className="block text-sm font-semibold text-text-primary">
                                {s.hits}/{s.picks}
                              </span>
                              {s.coins != null && s.coins > 0 ? (
                                <span className="block text-xs text-status-success-text">+{int(s.coins)}</span>
                              ) : (
                                <span className="block text-xs text-text-tertiary">0</span>
                              )}
                            </>
                          ) : (
                            <span className="text-xs text-text-tertiary">{tr ? "Bekliyor" : "Pending"}</span>
                          )}
                        </div>
                        <ChevronRight size={15} strokeWidth={1.5} className="shrink-0 text-text-tertiary" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </section>
          </div>
        </div>
      )}

      <DraftDayModal
        userId={userId}
        draft={selectedDraft}
        tr={tr}
        onClose={() => setSelectedDraft(null)}
        onOpenPlayer={onOpenPlayer}
      />
      <StatPickDayModal
        userId={userId}
        daySummary={selectedStatDay}
        tr={tr}
        onClose={() => setSelectedStatDay(null)}
        onOpenPlayer={onOpenPlayer}
      />
    </div>
  );
}

function ProfileHeader({ name, memberSince, tr }: { name: string; memberSince: string | null; tr: boolean }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await saveDisplayName(draft);
      setEditing(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg === "taken" ? (tr ? "Bu isim alınmış." : "That name is taken.") : tr ? "2 ile 24 karakter arası bir isim gir." : "Use 2 to 24 characters.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-4">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary text-lg font-semibold text-text-inverse">
          {initials || "?"}
        </span>
        <div className="min-w-0">
          {editing ? (
            <form
              className="mt-1 flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              <h1 className="sr-only">{name}</h1>
              <Input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={24} aria-label={tr ? "Görünen ad" : "Display name"} autoFocus />
              <Button type="submit" size="sm" disabled={saving}>
                {saving ? "..." : tr ? "Kaydet" : "Save"}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
                {tr ? "Vazgeç" : "Cancel"}
              </Button>
            </form>
          ) : (
            <h1 className="truncate text-2xl font-bold text-text-primary">{name}</h1>
          )}
          {memberSince && !editing && (
            <p className="mt-0.5 text-sm text-text-secondary">{tr ? `Üyelik: ${memberSince}` : `Member since ${memberSince}`}</p>
          )}
          {error && <p className="mt-1 text-sm text-status-error-text">{error}</p>}
        </div>
      </div>
      {!editing && (
        <div className="flex shrink-0 gap-2">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Pencil size={14} strokeWidth={1.5} />}
            onClick={() => {
              setDraft(name);
              setEditing(true);
            }}
          >
            {tr ? "İsmi değiştir" : "Rename"}
          </Button>
          <Button variant="ghost" size="sm" leftIcon={<LogOut size={14} strokeWidth={1.5} />} onClick={() => void signOut()}>
            {tr ? "Çıkış yap" : "Sign out"}
          </Button>
        </div>
      )}
    </div>
  );
}

function SectionTitle({
  title,
  action,
}: {
  title: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-base font-semibold text-text-primary">{title}</h2>
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="inline-flex cursor-pointer items-center gap-0.5 rounded-sm text-sm font-medium text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
        >
          {action.label}
          <ChevronRight size={14} strokeWidth={1.5} />
        </button>
      )}
    </div>
  );
}

/** "Next: @ CHA · Today 03:00" under a favorite; nothing when no game is known. */
function NextGameLine({ game, team, tr }: { game: UpcomingGame | null; team: string | undefined; tr: boolean }) {
  if (!game || !team) return null;
  const opp = game.home === team ? `${tr ? "-" : "vs"} ${game.away}` : `@ ${game.home}`;
  const tz = TR_TZ;
  const locale = tr ? "tr-TR" : "en-US";
  const dayOf = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: tz });
  const start = new Date(game.start_utc);
  const today = new Date();
  const tomorrow = new Date(today.getTime() + 86_400_000);
  const day =
    dayOf(start) === dayOf(today)
      ? tr ? "Bugün" : "Today"
      : dayOf(start) === dayOf(tomorrow)
        ? tr ? "Yarın" : "Tomorrow"
        : start.toLocaleDateString(locale, { timeZone: tz, weekday: "short", day: "numeric", month: "short" });
  const time = start.toLocaleTimeString(locale, { timeZone: tz, hour: "2-digit", minute: "2-digit" });
  const live = start.getTime() <= today.getTime();
  return (
    <span className="flex items-center gap-1.5 text-xs tabular-nums text-text-tertiary">
      {live && <span className="h-1.5 w-1.5 rounded-full bg-status-success" aria-hidden />}
      {team} {opp} · {live ? (tr ? "Oynanıyor" : "In progress") : `${day} ${time}`}
    </span>
  );
}

function FavoriteList({
  title,
  items,
  empty,
  render,
  onOpen,
  tr,
}: {
  title: string;
  items: Favorite[];
  empty: string;
  render: (f: Favorite) => React.ReactNode;
  onOpen: (f: Favorite) => void;
  tr: boolean;
}) {
  return (
    <Card padding="none">
      <div className="flex items-baseline justify-between px-4 pb-2 pt-4">
        <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
        <span className="text-xs tabular-nums text-text-tertiary">{items.length}</span>
      </div>
      {items.length === 0 ? (
        <p className="border-t border-border-light px-4 py-4 text-sm text-text-tertiary">{empty}</p>
      ) : (
        <ul className="divide-y divide-border-light border-t border-border-light">
          {items.map((f) => (
            <li key={f.ref} className="flex items-center gap-1 pr-2">
              <button
                type="button"
                onClick={() => onOpen(f)}
                className="flex min-w-0 flex-1 items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-background-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-focus"
              >
                {render(f)}
              </button>
              <button
                type="button"
                onClick={() => void toggleFavorite(f.kind, f.ref, f.name)}
                aria-label={tr ? `${f.name ?? f.ref} favorilerden çıkar` : `Remove ${f.name ?? f.ref} from favorites`}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm text-accent-blue transition-colors hover:bg-background-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus sm:h-8 sm:w-8"
              >
                <Star size={16} strokeWidth={1.5} className="fill-current" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function PickStatusCell({
  status,
  payout,
  stake,
  int,
  tr,
}: {
  status: Status;
  payout: number;
  stake: number;
  int: (n: number) => string;
  tr: boolean;
}) {
  const label = {
    open: tr ? "Bekliyor" : "Open",
    settling: tr ? "Sonuç bekleniyor" : "Settling",
    won: tr ? "Kazandı" : "Won",
    lost: tr ? "Kaybetti" : "Lost",
    void: tr ? "İade" : "Void",
  }[status];
  const dot = {
    open: "bg-text-tertiary",
    settling: "bg-status-warning",
    won: "bg-status-success",
    lost: "bg-status-error",
    void: "bg-text-tertiary",
  }[status];
  const amount =
    status === "won"
      ? `+${int(payout - stake)}`
      : status === "lost"
        ? `-${int(stake)}`
        : status === "void"
          ? tr
            ? "İade"
            : "Refund"
          : tr
            ? `en çok ${int(payout)}`
            : `up to ${int(payout)}`;
  const tone = status === "won" ? "text-status-success-text" : status === "lost" ? "text-status-error-text" : "text-text-secondary";
  return (
    <div className="shrink-0 text-right">
      <p className={`text-sm font-semibold tabular-nums ${tone}`}>
        {amount}
      </p>
      <p className="flex items-center justify-end gap-1.5 text-xs text-text-tertiary">
        <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden />
        {label}
      </p>
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-3 p-4">
      {Array.from({ length: 4 }, (_, i) => (
        <Skeleton key={i} className="h-10 w-full" />
      ))}
    </div>
  );
}

function EmptyLine({ text, action, onAction }: { text: string; action: string; onAction: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-text-secondary">{text}</p>
      <Button variant="secondary" size="sm" className="shrink-0" onClick={onAction}>
        {action}
      </Button>
    </div>
  );
}
