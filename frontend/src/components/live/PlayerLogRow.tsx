import type React from "react";
import type { LiveGameDetail } from "../../api/liveGame";
import { getTeamShortName } from "../../lib/nbaTeams";
import type { PlayerFeedItem } from "./livePlayerStats";
import { periodLabel, playSentence, shotTitle, TURNOVER_TR } from "./playText";
import { FeedScore } from "./FeedScore";
import { PlayerLink } from "./LivePlayerParts";
import { roleLabel } from "./livePlayerFormat";

/** One play in the player's game log, told from that player's side. */
export function PlayerLogRow({
  item: { entry: e, roles },
  game,
  athleteId,
  tr,
  onSelectAthlete,
}: {
  item: PlayerFeedItem;
  game: LiveGameDetail;
  athleteId: string;
  tr: boolean;
  onSelectAthlete: (athleteId: string) => void;
}) {
  const teamName = (teamId: string | null) => {
    const t = teamId === game.home.id ? game.home : teamId === game.away.id ? game.away : null;
    return t ? getTeamShortName(t.abbr, t.name) : "";
  };
  const playerLink = (id: string | null | undefined) => (
    <PlayerLink game={game} id={id} currentId={athleteId} onSelect={onSelectAthlete} />
  );

  let title: string;
  let detail: React.ReactNode = null;
  let rightText = "";
  let accent = false;

  if (e.kind === "shot") {
    title = shotTitle(e.shot, e.made, Boolean(e.block), e.distance, tr);
    if (roles.includes("actor")) {
      accent = e.made;
      rightText = e.made ? `+${e.points}` : "";
      if (e.assist) {
        detail = (
          <>
            {tr ? "Asist: " : "Assist: "}
            {playerLink(e.assist.athleteId)}
          </>
        );
      } else if (e.block) {
        detail = (
          <>
            {tr ? "Blok: " : "Blocked by: "}
            {playerLink(e.block.athleteId)}
          </>
        );
      } else if (e.andOne) {
        detail = e.andOne.made
          ? tr ? "Faulle birlikte serbest atış soktu" : "And-one free throw made"
          : tr ? "Faulle birlikte serbest atış kaçırdı" : "And-one free throw missed";
      }
    } else {
      const secondary = roles.filter((r) => r !== "actor").map((r) => roleLabel(r, tr)).join(", ");
      title = `${secondary} · ${title}`;
      accent = roles.includes("assist") || roles.includes("block");
      detail = (
        <>
          {tr ? "Şutör: " : "Shooter: "}
          {playerLink(e.actor.athleteId)}
        </>
      );
    }
  } else if (e.kind === "freeThrows") {
    if (roles.includes("actor")) {
      title = `${e.technical ? (tr ? "Teknik faul atışı" : "Technical free throw") : tr ? "Serbest atış" : "Free throws"} ${e.made}/${e.attempts}`;
      accent = e.made > 0;
      rightText = e.made > 0 ? `+${e.points}` : tr ? "Kaçtı" : "Missed";
    } else {
      title = `${tr ? "Ribaund" : "Rebound"} · ${tr ? "Serbest atış sonrası" : "Off missed FT"}`;
      detail = (
        <>
          {tr ? "Atıcı: " : "Shooter: "}
          {playerLink(e.actor.athleteId)}
        </>
      );
    }
  } else if (e.kind === "turnover") {
    const reason = tr
      ? TURNOVER_TR.find(([re]) => re.test(e.label))?.[1]
      : e.label.replace(/\s*turnover\s*/i, " ").replace(/\s+/g, " ").trim().toLowerCase();
    if (roles.includes("steal")) {
      title = tr ? "Top çalma" : "Steal";
      accent = true;
      detail = e.actor?.athleteId ? (
        <>
          {tr ? "Top kaybı: " : "Turnover by: "}
          {playerLink(e.actor.athleteId)}
        </>
      ) : null;
    } else {
      title = `${tr ? "Top kaybı" : "Turnover"}${reason ? ` · ${reason}` : ""}`;
      detail = e.steal?.athleteId ? (
        <>
          {tr ? "Top çalma: " : "Stolen by: "}
          {playerLink(e.steal.athleteId)}
        </>
      ) : null;
    }
  } else if (e.kind === "substitution") {
    const subIn = roles.includes("subIn");
    title = subIn ? (tr ? "Oyuna girdi" : "Entered the game") : tr ? "Oyundan çıktı" : "Left the game";
  } else {
    title = playSentence(e.play, game.athletes, teamName, tr);
  }

  return (
    <li
      key={`${e.id}-${roles.join("-")}`}
      className="flex items-start justify-between gap-3 border-b border-border-light px-4 py-2.5 last:border-b-0 sm:px-5"
    >
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-xs tabular-nums text-text-tertiary">
          {periodLabel(e.period, tr)} {e.clock} · <FeedScore entry={e} away={game.away} home={game.home} />
        </p>
        <p className={`text-sm font-medium ${accent ? "text-accent-blue" : "text-text-primary"}`}>{title}</p>
        {detail && <p className="text-xs text-text-secondary">{detail}</p>}
      </div>
      {rightText && (
        <span
          className={`shrink-0 text-sm tabular-nums ${accent ? "font-semibold text-accent-blue" : "text-text-tertiary"}`}
        >
          {rightText}
        </span>
      )}
    </li>
  );
}
