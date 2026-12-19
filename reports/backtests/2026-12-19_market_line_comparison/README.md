# Model vs market lines (WIN, SCORE margin and total)

Question: the model's winner, handicap and total calls look close to US sportsbook lines. Across five seasons, how far apart are they, which errs less, and does the model add anything to the line?

## Data

- **Market:** pre-game lines from ESPN's public site API (`code/fetch_lines.py`, saved to `data/experimental/market_lines/lines_<season>.csv`, about 9 minutes for 6,615 games). The summary's `pickcenter` block gives consensus lines for 2021-22 and 2022-23 and DraftKings for most of 2025-26. Where it is empty (most of 2023-24 and 2024-25), the core odds list supplies the first pre-game book: DraftKings, then ESPN BET. These are the lines as ESPN shows them after the game, so they are taken as closing lines. The API is undocumented and not licensed for commercial use, so it is used here for research only.
- **Model:** per-game walk-forward predictions of the production configurations (`code/model_predictions.py`, same folds as `scripts/walk_forward_benchmark.py`). Each test season is predicted by models fit only on earlier seasons. WIN is the production logistic regression served with carry-forward availability. SCORE is v18 (carry-forward in training and test). The model sees no injury report here, only who played the previous game.
- **Join:** 6,276 of 6,276 games matched on teams and date. 6,275 have a spread and 6,270 have moneylines. Market win probabilities have the bookmaker margin removed (mean margin 4.3%).
- `code/compare.py` writes `results.md` and `results.json`. CIs come from a date-block bootstrap (10,000 resamples, seed 42). The locked 2026-27 season was not used.

## Result

| | Model | Market | Model - market [95% CI] | Seasons market better |
|---|---:|---:|---|---:|
| Margin MAE | 10.90 | 10.57 | +0.33 [+0.25, +0.41] | 5/5 |
| Total MAE | 14.84 | 14.22 | +0.61 [+0.48, +0.74] | 5/5 (one CI crosses 0) |
| WIN Brier | 0.2129 | 0.2040 | +0.0089 [+0.0065, +0.0112] | 5/5 |
| Winner accuracy | 65.8% | 68.2% | | |

- **The model tracks the line closely.** Its margin correlates 0.88 with the line, and the mean gap is 2.7 points.
- **Against the spread:** taking the model's side wins 50.7% [49.5%, 52.0%] of all games. Among games where the model and the line differ by more than 3 points, it wins 50.6% [48.5%, 52.7%]; above 5 points, 49.6%. Break-even at -110 is 52.4%, and no gap band reaches it.
- **Against the total:** 50.3% overall, falling to 48.4% when the gap is over 5 points.
- **Line plus model:** a leave-one-season-out regression of the result on line and model gives the model a weight of only 0.06-0.11. The blend errs the same as the line alone: +0.001 [-0.008, +0.009].

## Reading

The model reproduces most of what the market knows from team strength, home court, rest and recent form. The market then adds about a third of a point on margin and 0.6 on totals, mostly from information the model lacks: late injury and rest news, starting lineups, and the money placed on the games. Where the two disagree, the market is right as often as the model or more. Once the bookmaker's margin is counted, betting the model's side loses. This holds for the walk-forward model without injury reports; the live model reads the official report, so its live gap may be somewhat smaller, but nothing here suggests an edge.

## Decision

No change to production. The market is not used as a model input. The model's role (paper trading and the pick'em game, whose odds are 1 / model probability with no bookmaker margin) is unaffected.

Rerun:

```bash
PYTHONPATH=. python3 reports/backtests/2026-12-19_market_line_comparison/code/fetch_lines.py
PYTHONPATH=. .venv/bin/python reports/backtests/2026-12-19_market_line_comparison/code/model_predictions.py
PYTHONPATH=. .venv/bin/python reports/backtests/2026-12-19_market_line_comparison/code/compare.py
```
