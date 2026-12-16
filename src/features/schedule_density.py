import numpy as np
import pandas as pd

from src.core.team_locations import NBA_TEAMS_LOCATIONS, haversine_km


def compute_schedule_density_features(df: pd.DataFrame, team_col: str = "TEAM_ABBREVIATION") -> pd.DataFrame:
    out = df.copy()

    if team_col not in out.columns or "GAME_DATE" not in out.columns:
        return out

    out["GAME_DATE"] = pd.to_datetime(out["GAME_DATE"])
    out = out.sort_values([team_col, "GAME_DATE"]).reset_index(drop=True)

    games_7d_list = []
    games_14d_list = []
    travel_7d_list = []
    fatigue_index_list = []

    for team, group in out.groupby(team_col, sort=False):
        dates = group["GAME_DATE"].values
        is_home_vals = group["IS_HOME"].values if "IS_HOME" in group.columns else np.ones(len(group))
        opps = group["OPPONENT_ABBREVIATION"].values if "OPPONENT_ABBREVIATION" in group.columns else [""] * len(group)
        rest_vals = group["DAYS_REST"].values if "DAYS_REST" in group.columns else np.full(len(group), 2.0)
        b2b_vals = group["IS_B2B"].values if "IS_B2B" in group.columns else np.zeros(len(group))
        three_in_four_vals = group["IS_3_IN_4"].values if "IS_3_IN_4" in group.columns else np.zeros(len(group))

        # Determine venue city coordinates for each game
        coords = []
        for i in range(len(group)):
            venue = team if (is_home_vals[i] == 1 or is_home_vals[i] is True) else str(opps[i]).strip().upper()
            loc = NBA_TEAMS_LOCATIONS.get(venue, NBA_TEAMS_LOCATIONS.get(team, {"lat": 40.0, "lon": -80.0}))
            coords.append((loc["lat"], loc["lon"]))

        # Distance between consecutive games
        trip_dists = [0.0]
        for i in range(1, len(group)):
            d = haversine_km(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1])
            trip_dists.append(d)

        for i in range(len(group)):
            cur_date = pd.Timestamp(dates[i])
            cutoff_7d = cur_date - pd.Timedelta(days=7)
            cutoff_14d = cur_date - pd.Timedelta(days=14)

            # Strictly past games in window
            prior_indices_7d = [j for j in range(i) if cutoff_7d <= pd.Timestamp(dates[j]) < cur_date]
            prior_indices_14d = [j for j in range(i) if cutoff_14d <= pd.Timestamp(dates[j]) < cur_date]

            g_7d = len(prior_indices_7d)
            g_14d = len(prior_indices_14d)
            travel_7d = sum(trip_dists[j] for j in prior_indices_7d)

            rest_val = rest_vals[i] if pd.notna(rest_vals[i]) else 2.0
            b2b_val = 1.0 if (b2b_vals[i] == 1 or b2b_vals[i] is True) else 0.0
            three_in_four = 1.0 if (three_in_four_vals[i] == 1 or three_in_four_vals[i] is True) else 0.0

            fatigue = (
                (1.5 * g_7d)
                + (1.2 * b2b_val)
                + (1.0 * three_in_four)
                + (travel_7d / 2000.0)
                - (0.4 * min(float(rest_val), 4.0))
            )
            fatigue = max(0.0, min(10.0, fatigue))

            games_7d_list.append(g_7d)
            games_14d_list.append(g_14d)
            travel_7d_list.append(round(travel_7d, 1))
            fatigue_index_list.append(round(fatigue, 2))

    out["GAMES_LAST_7D"] = games_7d_list
    out["GAMES_LAST_14D"] = games_14d_list
    out["TRAVEL_KM_LAST_7D"] = travel_7d_list
    out["CUMULATIVE_FATIGUE_INDEX"] = fatigue_index_list

    return out
