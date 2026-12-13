# UI Components Module

Presentation views, feature tabs, domain subpackages, and restrained shared UI primitives for the NBA Intelligence Lab dashboard.

> [!NOTE]
> **Related Documentation & Standards:**
> - **Design System:** [`restrained-ui-design-standard`](../../../.agents/skills/restrained-ui-design-standard/SKILL.md) · [`tokens-and-components.md`](../../../.agents/skills/restrained-ui-design-standard/references/tokens-and-components.md)
> - **Frontend Overview:** [`frontend/README.md`](../../README.md)
> - **Key Entry Points:** [`common/index.ts`](common/index.ts) · [`fixtures/FixturesScheduleView.tsx`](fixtures/FixturesScheduleView.tsx) · [`game-results/GameCardDetail.tsx`](game-results/GameCardDetail.tsx) · [`prediction/MatchupHeroCard.tsx`](prediction/MatchupHeroCard.tsx) · [`player/PlayerHeroCard.tsx`](player/PlayerHeroCard.tsx) · [`paper/PaperBaselines.tsx`](paper/PaperBaselines.tsx)

## Tab Views & Subpackages
- **Top-Level Tabs (`App.tsx`):** `GameResults` (`FixturesTab`), `PlayerPage`, `PlayerCompare`, `TeamExplorer`, `TradeBoard`, `NbaPrediction`, `PaperTrading`, `InjuriesTab`, plus global `CommandPalette` and `PublishSnapshotButton`.
- **Shared Primitives (`common/`):** `Button`, `Input`, `Select`, `DatePicker`, `Card`, `Badge`, `Modal`, `PageContainer`, `PageHeader`, `Tabs`, `SegmentedControl`, `ChartPoint`, `ChartTooltip`, `Skeleton`, `EmptyState`, `InlineError`, `ErrorBoundary`, `ThemeToggle`, `LanguageToggle`, `ShareModal` (card PNG, short link) and `SharedCardModal` (opens a `?share=` link).
- **Domain Subpackages:** `fixtures/` (schedule, standings, `DraftShortcut`), `game-results/` (`GameCard`, `PlayerBoxTable`, `QuarterBreakdown`, `ShootingSummary`, `HighlightsTab`, `TopPerformers`, `OfficialsCard`), `prediction/` (`GamePredictionPanel`, `WinProbabilityArc`, `MatchupTacticalHub`, `ModelExplanationSection`, `PlayerSpotlight`, `PlayerMatchupModal`, `InjuryReportPanel`), `player/` (`PlayerGameCard`), `ranks/` (`TeamStatRanks`, `PlayerStatRanks`, `RankingModal`, `statDefs.ts` shared with the share cards), `paper/` (`BacktestCalibration`, `PaperCharts`, `MarginBands`), and `live/` (`LiveGameCardDetail`, `feed.ts`, `liveBox.ts`, `useLiveScoreboard`). `pickem/` (`AccountButton`, `GamePickTab`, `useGamePick`, `PickPanel`, `MyPicks`, `OpenGamesCard`), `PickemTab`, `DraftTab` (`draft/`: `useDraft`, `liveScores.ts`, `useLiveBoxes`), `StatPickTab` (`statpick/`: `useStatPick`, `PicksCard`, `PlayerPicker`), `LeaderboardTab`, `DocsTab` (game rules & coin economy), `ProfileTab` (`profile/FormCard`: per game streak, this week, this season and all time; `profile/useLiveDay` gives the day windows live points from the hub's box feed while a game is on), `notifications/NotificationBell` (settled coin alerts in header), `profile/FavoriteButton`, `team/TeamGamesCard`, `layout/MobileTabBar`, and `MockLiveTab` (`LOCAL_DEV`).

## Component Rules
- **Primitives First:** All buttons, form fields, cards, modals, skeletons, empty states, and errors must use `common/` components rather than ad-hoc HTML elements.
- **Visual Ceiling & Four States:** `rounded-md` max radius, semantic tokens without opacity hacks, one h1 per tab through `PageHeader`, `tabular-nums` on every metric/score, zero emojis, and all four data states (loading `Skeleton`, `EmptyState`, `InlineError`, disabled pending). Tab rows use `Tabs` (views) or `SegmentedControl` (filters); chart marks use `ChartPoint` + `ChartTooltip` so hover, focus and tap all show the same card. Optional enrichment requests may fall back silently, but only with a comment naming the fallback.
- **Model reasons:** `mergeStrength` joins Elo, net rating and record.
- **Change rule:** Run `npm run lint:design && npm run lint && npm run build` inside `frontend/` after editing any component.
