import { useEffect, useRef, useState, type ReactNode } from "react";
import FavoriteButton from "../profile/FavoriteButton";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
import PlayerPhoto from "../PlayerPhoto";
import TeamLogo from "../TeamLogo";
import { Card } from "../common";
import { TEAM_NAME_BY_ABBR, isKnownTeamAbbr } from "../../lib/nbaTeams";
import type { PlayerProfile, SeasonAverages } from "./types";
import { useLanguage } from "../../context/useLanguage";
import { formatHeight } from "../../lib/formatHeight";

/* ─────────── Season selector ─────────── */

function SeasonSelector({
  seasons,
  selected,
  onChange,
  teamFor,
  tr,
}: {
  seasons: string[];
  selected: string;
  onChange: (s: string) => void;
  teamFor: (s: string) => string | null;
  tr: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const label = (s: string) => {
    const team = teamFor(s);
    return (
      <>
        {team && <TeamLogo abbr={team} name="" size={20} />}
        <span className="tabular-nums font-medium">{s}</span>
        {team && <span className="text-text-secondary">{team}</span>}
      </>
    );
  };

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={tr ? `Sezon seç, şu an ${selected}` : `Select season, currently ${selected}`}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-9 cursor-pointer items-center gap-2 rounded border border-border-light bg-background-primary shadow-sm px-3 text-sm text-text-primary hover:border-card-border-hover focus-visible:border-border-focus focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-border-focus"
      >
        {label(selected)}
        <ChevronDown size={16} strokeWidth={1.5} className="text-text-muted" aria-hidden="true" />
      </button>
      {open && (
        <ul
          role="listbox"
          aria-label={tr ? "Sezonlar" : "Seasons"}
          className="absolute right-0 z-dropdown mt-1 max-h-72 min-w-full overflow-y-auto rounded border border-border-light bg-background-primary shadow-sm py-1 shadow-md"
        >
          {[...seasons].reverse().map((sn) => (
            <li key={sn} role="presentation">
              <button
                type="button"
                role="option"
                aria-selected={sn === selected}
                onClick={() => {
                  onChange(sn);
                  setOpen(false);
                }}
                className="flex h-10 w-full cursor-pointer items-center gap-2 px-3 text-left text-sm text-text-primary hover:bg-background-tertiary focus-visible:bg-background-tertiary focus-visible:outline-none"
              >
                {label(sn)}
                {sn === selected && (
                  <Check size={16} strokeWidth={1.5} className="ml-auto text-text-muted" aria-hidden="true" />
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ─────────── Bio ─────────── */

function draftText(p: PlayerProfile, tr: boolean): string {
  if (!p.DRAFT_YEAR) return tr ? "Draft edilmedi" : "Undrafted";
  return [
    p.DRAFT_YEAR,
    p.DRAFT_ROUND ? (tr ? `${p.DRAFT_ROUND}. tur` : `Rd ${p.DRAFT_ROUND}`) : null,
    p.DRAFT_NUMBER ? (tr ? `${p.DRAFT_NUMBER}. sıra` : `Pick ${p.DRAFT_NUMBER}`) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/* ─────────── Hero card ─────────── */

interface PlayerHeroCardProps {
  player: PlayerProfile;
  season: string;
  seasons: string[];
  avgs: SeasonAverages | null;
  onSeasonChange: (s: string) => void;
  teamFor: (s: string) => string | null;
  /** Season stats shown under the identity row (the league-rank grid). */
  children?: ReactNode;
  /** Buttons next to the favorite star (e.g. compare). */
  actions?: ReactNode;
}

export default function PlayerHeroCard({
  player,
  season,
  seasons,
  avgs,
  onSeasonChange,
  teamFor,
  children,
  actions,
}: PlayerHeroCardProps) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const playedTeams = avgs?.teams ?? [];
  const seasonTeam = teamFor(season);
  const teams =
    playedTeams.length > 0
      ? seasonTeam && playedTeams[playedTeams.length - 1] !== seasonTeam
        ? [...playedTeams, seasonTeam]
        : playedTeams
      : seasonTeam
        ? [seasonTeam]
        : player.CURRENT_TEAM
          ? [player.CURRENT_TEAM]
          : [];
  const bio = [
    { label: tr ? "Boy" : "Height", value: formatHeight(player.HEIGHT) || null },
    { label: tr ? "Kilo" : "Weight", value: player.WEIGHT ? `${player.WEIGHT} lbs` : null },
    { label: tr ? "Ülke" : "Country", value: player.COUNTRY },
    { label: tr ? "Okul" : "College", value: player.COLLEGE },
    { label: "Draft", value: draftText(player, tr) },
  ];

  const bioLine = bio
    .filter((b) => b.value)
    .map((b) => (b.label === "Draft" ? `Draft ${b.value}` : b.value))
    .join(" · ");

  return (
    <Card padding="md" aria-labelledby="player-hero-name">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <PlayerPhoto
            playerId={player.PLAYER_ID}
            name={player.PLAYER_NAME ?? ""}
            size={56}
            className="shrink-0 border border-border"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
              <h1 id="player-hero-name" className="mr-1 text-xl font-semibold text-text-primary">
                {player.PLAYER_NAME}
              </h1>
              <FavoriteButton
                kind="player"
                refId={player.PLAYER_ID}
                name={player.PLAYER_NAME ?? String(player.PLAYER_ID)}
                iconOnly
                className="h-8 w-8 shrink-0"
              />
              {actions}
            </div>
            {teams.length > 0 && (
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-text-secondary">
                {teams.map((abbr, i) => (
                  <span key={`${abbr}-${i}`} className="inline-flex items-center gap-1.5">
                    {i > 0 && <ChevronRight size={14} strokeWidth={1.5} className="text-text-muted" aria-hidden="true" />}
                    <TeamLogo abbr={abbr} name="" size={18} />
                    <span>{isKnownTeamAbbr(abbr) ? TEAM_NAME_BY_ABBR[abbr] : abbr}</span>
                  </span>
                ))}
                {player.OFFICIAL_POSITION && <span className="text-text-muted">· {player.OFFICIAL_POSITION}</span>}
              </div>
            )}
            {bioLine && <p className="mt-1 text-xs text-text-muted">{bioLine}</p>}
          </div>
        </div>

        {seasons.length > 0 && (
          <SeasonSelector seasons={seasons} selected={season} onChange={onSeasonChange} teamFor={teamFor} tr={tr} />
        )}
      </div>

      {children && <div className="mt-4 border-t border-border-light pt-3.5">{children}</div>}
    </Card>
  );
}
