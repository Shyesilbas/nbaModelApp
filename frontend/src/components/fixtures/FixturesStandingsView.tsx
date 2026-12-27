import React, { useMemo, useState } from "react";
import { Trophy } from "lucide-react";
import TeamLogo from "../TeamLogo";
import { EmptyState, SegmentedControl } from "../common";
import type { ConferenceFilter, TeamStanding } from "./types";
import type { GameFeedRow } from "../../types/gameFeed";
import { computeSeasonTeamRecords } from "../../lib/teamRecords";
import { useLanguage } from "../../context/useLanguage";
import { NbaCupBracket } from "./NbaCupBracket";

/** The bracket is offered from this season on. */
const NBA_CUP_FIRST_SEASON = "2026-27";

interface FixturesStandingsViewProps {
  /** Shows the NBA Cup bracket instead of the table. */
  cup: boolean;
  games: GameFeedRow[];
  allSeasonGames?: GameFeedRow[];
  season: string;
  onSelectTeam?: (abbr: string) => void;
  onOpenGame?: (gameId: string) => void;
}

export const FixturesStandingsView: React.FC<FixturesStandingsViewProps> = ({
  cup,
  games,
  allSeasonGames,
  season,
  onSelectTeam,
  onOpenGame,
}) => {
  const { t, language } = useLanguage();
  const [activeFilter, setConferenceFilter] = useState<ConferenceFilter>("all");

  const standings = useMemo(() => {
    const recordsMap = computeSeasonTeamRecords(games);
    const allList: TeamStanding[] = [];

    for (const s of recordsMap.values()) {
      const last10 = s.history.slice(-10);
      const l10Wins = last10.filter((x) => x === "W").length;
      const l10Losses = last10.length - l10Wins;

      allList.push({
        rank: 0,
        abbr: s.abbr,
        fullName: s.fullName,
        name: s.name,
        conference: s.conference,
        gp: s.gp,
        w: s.w,
        l: s.l,
        pct: s.pct,
        pctFormatted: s.pctFormatted,
        gb: "-",
        ptsFor: s.ptsFor,
        ptsAgainst: s.ptsAgainst,
        ppg: s.ppg,
        oppPpg: s.oppPpg,
        diff: s.diff,
        diffNum: s.diffNum,
        homeRecord: s.homeRecord,
        awayRecord: s.awayRecord,
        l10: `${l10Wins}-${l10Losses}`,
        streak: s.streak,
        form: s.form,
      });
    }

    return allList;
  }, [games]);

  const conferenceRankByAbbr = useMemo(() => {
    const compareStandings = (a: TeamStanding, b: TeamStanding) => {
      if (b.pct !== a.pct) return b.pct - a.pct;
      if (b.w !== a.w) return b.w - a.w;
      return b.diffNum - a.diffNum;
    };
    const ranks = new Map<string, number>();
    for (const conf of ["East", "West"] as const) {
      standings
        .filter((team) => team.conference === conf)
        .sort(compareStandings)
        .forEach((team, idx) => {
          ranks.set(team.abbr, idx + 1);
        });
    }
    return ranks;
  }, [standings]);

  const displayedStandings = useMemo(() => {
    let pool = [...standings];
    if (activeFilter === "east") pool = pool.filter((t) => t.conference === "East");
    else if (activeFilter === "west") pool = pool.filter((t) => t.conference === "West");

    // Sort by Win percentage descending, then total wins, then net point diff
    pool.sort((a, b) => {
      if (b.pct !== a.pct) return b.pct - a.pct;
      if (b.w !== a.w) return b.w - a.w;
      return b.diffNum - a.diffNum;
    });

    const leader = pool[0];
    return pool.map((t, index) => {
      let gb = "-";
      if (leader && index > 0) {
        const gbNum = ((leader.w - t.w) + (t.l - leader.l)) / 2;
        gb = gbNum <= 0 ? "-" : String(gbNum % 1 === 0 ? gbNum : gbNum.toFixed(1));
      }
      return {
        ...t,
        rank: index + 1,
        conferenceRank: conferenceRankByAbbr.get(t.abbr) ?? index + 1,
        gb,
      };
    });
  }, [standings, activeFilter, conferenceRankByAbbr]);

  const filterItems: { id: ConferenceFilter; label: string }[] = [
    { id: "all", label: t.common.all },
    { id: "east", label: t.fixtures.easternConference },
    { id: "west", label: t.fixtures.westernConference },
  ];

  if (cup) {
    if (season < NBA_CUP_FIRST_SEASON) {
      return (
        <EmptyState
          icon={<Trophy size={20} strokeWidth={1.5} />}
          title={language === "tr" ? `${season} kupa eşleşmeleri yok` : `No cup bracket for ${season}`}
          description={
            language === "tr"
              ? "Kupa ağacı 2026-27 sezonundan itibaren gösteriliyor."
              : "The cup bracket is available from the 2026-27 season."
          }
        />
      );
    }
    return <NbaCupBracket games={allSeasonGames ?? games} season={season} onOpenGame={onOpenGame} onSelectTeam={onSelectTeam} />;
  }

  return (
    <div className="space-y-3">
      <SegmentedControl
        ariaLabel={language === "tr" ? "Konferans filtresi" : "Conference filter"}
        value={activeFilter}
        onChange={setConferenceFilter}
        items={filterItems}
      />

      {/* Standings Table */}
      <div className="overflow-x-auto rounded border border-border-light bg-background-primary shadow-sm">
        <h2 className="sr-only">{t.fixtures.standingsSubtitle.replace("{season}", season)}</h2>
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-border bg-background-secondary text-xs font-semibold text-text-secondary">
              <th scope="col" className="w-8 px-2 py-2.5 text-center sm:w-12 sm:px-3">#</th>
              <th scope="col" className="px-2 py-2.5 sm:min-w-44 sm:px-3">{t.common.team}</th>
              <th scope="col" className="w-10 px-2 py-2.5 text-center" title={language === "tr" ? "Oynanan maç" : "Games Played"}>
                {language === "tr" ? "O" : "GP"}
              </th>
              <th scope="col" className="w-10 px-2 py-2.5 text-center" title={language === "tr" ? "Galibiyet" : "Wins"}>
                {language === "tr" ? "G" : "W"}
              </th>
              <th scope="col" className="w-10 px-2 py-2.5 text-center" title={language === "tr" ? "Mağlubiyet" : "Losses"}>
                {language === "tr" ? "M" : "L"}
              </th>
              <th scope="col" className="w-12 px-2 py-2.5 text-center font-semibold text-text-primary" title={t.fixtures.winRate}>
                {t.fixtures.pct}
              </th>
              <th scope="col" className="hidden w-12 px-2 py-2.5 text-center sm:table-cell" title={t.fixtures.gamesBehind}>
                {t.fixtures.gamesBehind}
              </th>
              <th scope="col" className="hidden w-14 px-2 py-2.5 text-center md:table-cell" title={t.fixtures.pointsFor}>
                {language === "tr" ? "Sayı" : "PPG"}
              </th>
              <th scope="col" className="hidden w-14 px-2 py-2.5 text-center md:table-cell" title={t.fixtures.pointsAgainst}>
                {language === "tr" ? "Y.Sayı" : "OPP"}
              </th>
              <th scope="col" className="w-12 px-2 py-2.5 text-center" title={t.fixtures.pointDiff}>
                {language === "tr" ? "AV" : "DIFF"}
              </th>
              <th scope="col" className="hidden w-16 px-2 py-2.5 text-center lg:table-cell" title={language === "tr" ? "İç saha" : "Home record"}>
                {t.fixtures.homeRecord}
              </th>
              <th scope="col" className="hidden w-16 px-2 py-2.5 text-center lg:table-cell" title={language === "tr" ? "Deplasman" : "Away record"}>
                {t.fixtures.awayRecord}
              </th>
              <th scope="col" className="hidden w-14 px-2 py-2.5 text-center sm:table-cell" title={language === "tr" ? "Son 10 maç" : "Last 10"}>
                {t.fixtures.l10}
              </th>
              <th scope="col" className="hidden w-12 px-2 py-2.5 text-center sm:table-cell" title={language === "tr" ? "Mevcut seri" : "Streak"}>
                {t.fixtures.streak}
              </th>
              <th scope="col" className="hidden w-28 px-3 py-2.5 text-center sm:table-cell" title={t.fixtures.recentForm}>
                Form
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {displayedStandings.map((t) => {
              const seedRank = activeFilter === "all" ? t.conferenceRank : t.rank;
              const isDirectPlayoff = seedRank <= 6;
              const isPlayIn = seedRank >= 7 && seedRank <= 10;
              const isLottery = seedRank > 10;

              return (
                <tr
                  key={t.abbr}
                  className="group transition-colors hover:bg-background-tertiary"
                >
                  {/* Rank */}
                  <td className="px-2 py-2.5 text-center font-semibold tabular-nums text-text-secondary sm:px-3">
                    <div className="flex items-center justify-center gap-1.5">
                      {isDirectPlayoff && (
                        <span
                          className="h-2 w-2 shrink-0 rounded-full bg-status-success"
                          title={language === "tr" ? "Doğrudan Playoff (1-6)" : "Playoffs Seed (1-6)"}
                        />
                      )}
                      {isPlayIn && (
                        <span
                          className="h-2 w-2 shrink-0 rounded-full bg-status-warning"
                          title={language === "tr" ? "Play-In Turnuvası (7-10)" : "Play-In Tournament (7-10)"}
                        />
                      )}
                      {isLottery && (
                        <span
                          className="h-2 w-2 shrink-0 rounded-full bg-text-muted"
                          title={language === "tr" ? "Piyango / Elenenler (11-15)" : "Lottery / Eliminated (11-15)"}
                        />
                      )}
                      <span className="min-w-4 text-right">{t.rank}</span>
                    </div>
                  </td>

                  {/* Team */}
                  <td className="px-2 py-2.5 sm:px-3">
                    <div className="flex items-center gap-2.5">
                      <TeamLogo abbr={t.abbr} name={t.name} size={22} className="shrink-0" />
                      <button
                        type="button"
                        onClick={() => onSelectTeam?.(t.abbr)}
                        className="truncate text-left font-semibold text-text-primary transition-colors hover:text-accent-blue hover:underline"
                        title={t.fullName || t.name}
                      >
                        <span className="hidden md:inline">{t.name}</span>
                        <span className="inline md:hidden">{t.abbr}</span>
                      </button>
                      <span className="hidden text-xs font-medium tabular-nums text-text-secondary lg:inline">
                        {t.abbr}
                      </span>
                    </div>
                  </td>

                  {/* Stats */}
                  <td className="px-2 py-2.5 text-center font-semibold tabular-nums text-text-primary">{t.gp}</td>
                  <td className="px-2 py-2.5 text-center font-semibold tabular-nums text-status-success-text">{t.w}</td>
                  <td className="px-2 py-2.5 text-center tabular-nums text-text-secondary">{t.l}</td>
                  <td className="px-2 py-2.5 text-center font-semibold tabular-nums text-text-primary">{t.pctFormatted}</td>
                  <td className="hidden px-2 py-2.5 text-center tabular-nums text-text-secondary sm:table-cell">{t.gb}</td>
                  <td className="hidden px-2 py-2.5 text-center tabular-nums text-text-secondary md:table-cell">{t.ppg}</td>
                  <td className="hidden px-2 py-2.5 text-center tabular-nums text-text-secondary md:table-cell">{t.oppPpg}</td>
                  <td className={`px-2 py-2.5 text-center font-semibold tabular-nums ${t.diffNum > 0 ? "text-status-success-text" : t.diffNum < 0 ? "text-status-error-text" : "text-text-secondary"
                    }`}>
                    {t.diff}
                  </td>
                  <td className="hidden px-2 py-2.5 text-center tabular-nums text-text-secondary lg:table-cell">{t.homeRecord}</td>
                  <td className="hidden px-2 py-2.5 text-center tabular-nums text-text-secondary lg:table-cell">{t.awayRecord}</td>
                  <td className="hidden px-2 py-2.5 text-center tabular-nums text-text-secondary sm:table-cell">{t.l10}</td>
                  <td
                    className={`hidden px-2 py-2.5 text-center font-semibold tabular-nums sm:table-cell ${
                      /^W/i.test(String(t.streak ?? ""))
                        ? "text-status-success-text"
                        : /^L/i.test(String(t.streak ?? ""))
                          ? "text-status-error-text"
                          : "text-text-secondary"
                    }`}
                  >
                    {t.streak}
                  </td>

                  {/* Form */}
                  <td className="hidden px-3 py-2.5 text-center sm:table-cell">
                    <div className="flex items-center justify-center gap-1">
                      {t.form.map((res, i) => (
                        <span
                          key={i}
                          className={`flex h-5 w-5 items-center justify-center rounded-full text-xs font-semibold text-white ${res === "W" ? "bg-status-success" : "bg-status-error"
                            }`}
                          title={res === "W" ? (language === "tr" ? "Galibiyet" : "Win") : (language === "tr" ? "Mağlubiyet" : "Loss")}
                        >
                          {res === "W" ? (language === "tr" ? "G" : "W") : (language === "tr" ? "M" : "L")}
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Legend Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-xs font-medium text-text-secondary">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-status-success" />
            <span>{language === "tr" ? "Doğrudan Playoff (1-6)" : "Playoffs Seed (1-6)"}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-status-warning" />
            <span>{language === "tr" ? "Play-In Turnuvası (7-10)" : "Play-In Tournament (7-10)"}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-text-muted" />
            <span>{language === "tr" ? "Piyango / Elenenler (11-15)" : "Lottery / Eliminated (11-15)"}</span>
          </div>
        </div>

        <div className="tabular-nums text-xs text-text-secondary">
          {language === "tr"
            ? "O: oynanan • G: galibiyet • M: mağlubiyet • GYZ: galibiyet yüzdesi • Fark: lider farkı • AV: sayı averajı"
            : "GP: games played • W: wins • L: losses • PCT: win pct • GB: games behind • DIFF: point diff"}
        </div>
      </div>
    </div>
  );
};
