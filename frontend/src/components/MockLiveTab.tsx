import { useEffect, useState } from "react";
import { CalendarDays, Pause, Play, RotateCcw, Shuffle } from "lucide-react";
import { Button, Card, InlineError, PageHeader, Skeleton, Tabs } from "./common";
import { useLanguage } from "../context/useLanguage";
import { MOCK_BASE, fixtureMockOn, mockControl, newMockGame, setFixtureMock, type MockState } from "../api/liveGame";
import { LiveGameCardDetail, useLiveScoreboardState } from "./live";
import type { GameFeedRow } from "../types/gameFeed";
import { US_TZ } from "../lib/dates";

/**
 * Local-only test page (shown on localhost, never on the public site): the replay mock that
 * `scripts/start_all.sh` starts plays a finished game as if it were on. The game detail is shown here;
 * "Show in fixtures" switches this browser tab's fixture list to the mock as well.
 */
export default function MockLiveTab({ onOpenFixtures }: { onOpenFixtures: () => void }) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const [reloadKey, setReloadKey] = useState(0);
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [fixtureMock, setFixtureMockState] = useState(fixtureMockOn);
  const { games, error } = useLiveScoreboardState("", 5_000, MOCK_BASE, reloadKey);
  const game = games?.[0];
  const [mock, setMock] = useState<MockState | null>(null);
  const [busy, setBusy] = useState(false);

  // Replay clock state; read again whenever the game is switched or the page retries.
  useEffect(() => {
    let cancelled = false;
    mockControl("state").then(
      (state) => !cancelled && setMock(state),
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const control = async (action: "pause" | "resume" | "restart" | "speed", speed?: number) => {
    setBusy(true);
    setSwitchError(null);
    try {
      setMock(await mockControl(action, speed));
      if (action === "restart") setReloadKey((k) => k + 1);
    } catch (err) {
      setSwitchError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const newGame = async () => {
    setSwitching(true);
    setSwitchError(null);
    try {
      await newMockGame();
      setReloadKey((k) => k + 1);
    } catch (err) {
      setSwitchError(err instanceof Error ? err.message : String(err));
    } finally {
      setSwitching(false);
    }
  };

  // The game's US calendar day, which the schedule uses.
  const day = game?.date ? new Date(game.date).toLocaleDateString("en-CA", { timeZone: US_TZ }) : "";
  // A schedule row for the detail page, built from the feed (the page only needs teams and date).
  const row: GameFeedRow | null = game
    ? {
        GAME_ID: `mock-${game.id}`,
        GAME_DATE: day,
        SEASON: "2026-27",
        SEASON_TYPE: "Regular Season",
        HOME_TEAM_ABBREVIATION: game.home.abbr,
        AWAY_TEAM_ABBREVIATION: game.away.abbr,
        HOME_TEAM_NAME: game.home.name,
        AWAY_TEAM_NAME: game.away.name,
      }
    : null;

  const showInFixtures = () => {
    if (!day) return;
    setFixtureMock(true);
    setFixtureMockState(true);
    sessionStorage.setItem("nba-results-date", day);
    sessionStorage.removeItem("nba-results-game");
    onOpenFixtures();
  };

  const realFeed = () => {
    setFixtureMock(false);
    setFixtureMockState(false);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Mock Live"
        subtitle={
          tr
            ? "Yalnızca bu bilgisayarda görünür. Bitmiş bir maç canlıymış gibi oynatılır; 1x gerçek maç hızıdır."
            : "Only shown on this machine. A finished game replays as if it were live; 1x is real game speed."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={newGame}
              disabled={switching || (!game && !error)}
              leftIcon={<Shuffle size={14} strokeWidth={1.5} aria-hidden="true" />}
            >
              {switching ? (tr ? "Maç seçiliyor..." : "Picking a game...") : tr ? "Başka maç" : "Another game"}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={showInFixtures}
              disabled={!game?.date}
              leftIcon={<CalendarDays size={14} strokeWidth={1.5} aria-hidden="true" />}
            >
              {tr ? "Fikstürde gör" : "Show in fixtures"}
            </Button>
          </div>
        }
      />

      {game && mock && (
        <Card padding="sm" className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-text-secondary">{tr ? "Hız" : "Speed"}</span>
          <Tabs<string>
            variant="segmented"
            ariaLabel={tr ? "Oynatma hızı" : "Replay speed"}
            activeKey={String(mock.speed)}
            onChange={(k) => control("speed", Number(k))}
            items={[
              { id: "1", label: "1x" },
              { id: "2", label: "2x" },
              { id: "20", label: "20x" },
            ]}
          />
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => control(mock.paused ? "resume" : "pause")}
              disabled={busy}
              leftIcon={
                mock.paused ? (
                  <Play size={14} strokeWidth={1.5} aria-hidden="true" />
                ) : (
                  <Pause size={14} strokeWidth={1.5} aria-hidden="true" />
                )
              }
            >
              {mock.paused ? (tr ? "Devam et" : "Resume") : tr ? "Durdur" : "Pause"}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => control("restart")}
              disabled={busy}
              leftIcon={<RotateCcw size={14} strokeWidth={1.5} aria-hidden="true" />}
            >
              {tr ? "Baştan başlat" : "Restart"}
            </Button>
          </div>
        </Card>
      )}

      {fixtureMock && (
        <Card padding="sm" className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-text-secondary">
            {tr
              ? "Bu sekmede fikstür listesi test akışını okuyor."
              : "In this tab the fixture list reads the test feed."}
          </p>
          <Button variant="ghost" size="sm" onClick={realFeed}>
            {tr ? "Gerçek akışa dön" : "Back to the real feed"}
          </Button>
        </Card>
      )}

      {switchError && <InlineError message={switchError} />}

      {!game ? (
        error ? (
          <Card padding="md" className="space-y-3">
            <InlineError
              message={tr ? "Mock sunucuya ulaşılamadı." : "The mock server is not reachable."}
              onRetry={() => setReloadKey((k) => k + 1)}
            />
            <p className="text-sm text-text-secondary">
              {tr
                ? "scripts/start_all.sh onu kendisi başlatır. Ayrıca başlatmak için:"
                : "scripts/start_all.sh starts it. To start it on its own:"}
            </p>
            <code className="block rounded border border-border bg-background-tertiary px-3 py-2 font-mono text-xs text-text-secondary">
              PYTHONPATH=. python3 scripts/ops/mock_live_espn.py
            </code>
          </Card>
        ) : (
          <Skeleton height={420} />
        )
      ) : (
        row && (
          <LiveGameCardDetail
            key={`${game.id}-${reloadKey}`}
            eventId={game.id}
            base={MOCK_BASE}
            game={row}
            homeRecord={game.home.record ?? undefined}
            awayRecord={game.away.record ?? undefined}
          />
        )
      )}
    </div>
  );
}
