import { CARD_PALETTE } from "./theme";
import type { ShareCardPayload, ShareFormat, ShareTheme } from "./types";
import { DIMENSIONS } from "./canvas";
import { drawDraftCard, drawPickemCard, drawStatPickCard } from "./gameCards";
import { drawGameScoreCard, drawModelPredictionCard } from "./matchCards";
import { drawPlayerCompareCard, drawPlayerProfileCard } from "./playerCards";
import { drawTeamProfileCard, drawTradeCard } from "./teamCards";

export async function renderShareCardBlob(
  payload: ShareCardPayload,
  format: ShareFormat,
  theme: ShareTheme,
  tr: boolean,
): Promise<{ blob: Blob; dataUrl: string }> {
  const { w, h } = DIMENSIONS[format];
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  const pal = CARD_PALETTE[theme];

  switch (payload.kind) {
    case "draft":
      await drawDraftCard(ctx, w, h, pal, payload, theme, tr);
      break;
    case "stat-pick":
      await drawStatPickCard(ctx, w, h, pal, payload, theme, tr);
      break;
    case "pickem":
      await drawPickemCard(ctx, w, h, pal, payload, theme, tr);
      break;
    case "model-prediction":
      await drawModelPredictionCard(ctx, w, h, pal, payload, theme, tr);
      break;
    case "player-compare":
      await drawPlayerCompareCard(ctx, w, h, pal, payload, theme, tr);
      break;
    case "game-score":
      await drawGameScoreCard(ctx, w, h, pal, payload, theme, tr);
      break;
    case "player-profile":
      await drawPlayerProfileCard(ctx, w, h, pal, payload, theme, tr);
      break;
    case "team-profile":
      await drawTeamProfileCard(ctx, w, h, pal, payload, theme, tr);
      break;
    case "trade":
      await drawTradeCard(ctx, w, h, pal, payload, theme, tr);
      break;
  }

  const dataUrl = canvas.toDataURL("image/png");
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG export failed"))), "image/png");
  });

  return { blob, dataUrl };
}
