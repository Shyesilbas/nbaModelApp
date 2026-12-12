import type { StatKey } from "../../api/statPick";

/** Target names ("25+ sayı") and the plain stat name for column heads. */
export const TARGET_LABEL: Record<StatKey, [string, string]> = {
  pts: ["25+ sayı", "25+ points"],
  reb: ["7+ ribaund", "7+ rebounds"],
  ast: ["7+ asist", "7+ assists"],
  fg3m: ["3+ üçlük", "3+ threes"],
};

export const STAT_NAME: Record<StatKey, [string, string]> = {
  pts: ["Sayı", "Points"],
  reb: ["Ribaund", "Rebounds"],
  ast: ["Asist", "Assists"],
  fg3m: ["Üçlük", "Threes"],
};

export const PICK_ERRORS: Record<string, [string, string]> = {
  started: ["Bu oyuncunun maçı başladı.", "This player's game has started."],
  pool: ["Bu oyuncu bu günün havuzunda değil.", "This player is not in this day's pool."],
  cooldown: ["Bu oyuncuyu son 3 günde seçtin. Tekrar seçmek için 3 gün geçmeli.", "You picked this player in the last 3 days. Wait 3 days before picking him again."],
  used: ["Bu oyuncuyu başka bir hedefte seçtin. Her hedefe farklı oyuncu gerekir.", "You picked this player for another target. Each target needs a different player."],
  taken: ["Bu hedefte zaten bir seçimin var.", "You already have a pick for this target."],
  locked: ["Maçı başladığı için değiştirilemez.", "Locked: his game has started."],
};
