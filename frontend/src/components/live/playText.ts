import type { LiveAthlete, LivePlay, LiveStatus } from "../../api/liveGame";
import type { ShotKind } from "./feed";

export const SHOT_TR: Record<ShotKind, string> = {
  three: "Üçlük", dunk: "Smaç", alleyoop: "Alley-oop", layup: "Turnike", tip: "Tip-in", hook: "Kanca atışı",
  floater: "Floater", fadeaway: "Fadeaway", stepback: "Step-back şut", pullup: "Pull-up şut", jumper: "Orta mesafe şut",
};
export const SHOT_EN: Record<ShotKind, string> = {
  three: "Three", dunk: "Dunk", alleyoop: "Alley-oop", layup: "Layup", tip: "Tip-in", hook: "Hook shot",
  floater: "Floater", fadeaway: "Fadeaway", stepback: "Step-back jumper", pullup: "Pull-up jumper", jumper: "Jumper",
};

export const TURNOVER_TR: [RegExp, string][] = [
  [/bad pass/i, "kötü pas"], [/lost ball/i, "top kaptırma"], [/travel/i, "adım"], [/offensive foul/i, "hücum faulü"],
  [/shot clock/i, "şut saati"], [/8.second/i, "8 saniye"], [/3.second/i, "3 saniye"], [/back court/i, "geri saha"],
  [/kicked/i, "ayakla oynama"], [/step out|out of bounds/i, "dışarı çıkma"], [/double dribble|discontinued/i, "çift dripling"],
];

export const distanceText = (feet: number | null, tr: boolean): string => {
  if (feet == null || feet < 3) return "";
  return tr ? ` · ${(feet * 0.3048).toFixed(1).replace(".", ",")} m` : ` · ${feet} ft`;
};

export const shotTitle = (shot: ShotKind, made: boolean, blocked: boolean, distance: number | null, tr: boolean): string => {
  const base = (tr ? SHOT_TR : SHOT_EN)[shot];
  const dist = distanceText(distance, tr);
  if (made) return base + dist;
  if (blocked) return (tr ? `${base} bloklandı` : `Blocked ${base.toLowerCase()}`) + dist;
  return (tr ? `${base} kaçtı` : `Missed ${base.toLowerCase()}`) + dist;
};

/**
 * One sentence per play. English keeps ESPN's own wording (tidied); Turkish is built from the play
 * type and its participants, falling back to ESPN's text for rare types without a rule.
 */

type Shot = { made: string; missed: string };

// Turkish shot names: "X <made>" and "X <missed>".
const SHOTS: { match: RegExp; shot: Shot }[] = [
  { match: /alley oop dunk/i, shot: { made: "alley-oop smacı bastı", missed: "alley-oop smacını kaçırdı" } },
  { match: /alley oop/i, shot: { made: "alley-oop ile sayı buldu", missed: "alley-oop denemesini kaçırdı" } },
  { match: /dunk/i, shot: { made: "smaç bastı", missed: "smacı kaçırdı" } },
  { match: /tip/i, shot: { made: "tip-in ile sayı buldu", missed: "tip-in denemesini kaçırdı" } },
  { match: /layup|finger roll/i, shot: { made: "turnike ile sayı buldu", missed: "turnikeyi kaçırdı" } },
  { match: /hook/i, shot: { made: "kanca atışı ile sayı buldu", missed: "kanca atışını kaçırdı" } },
];
const JUMPER: Shot = { made: "şut ile sayı buldu", missed: "şutu kaçırdı" };
const THREE: Shot = { made: "üçlük attı", missed: "üçlüğü kaçırdı" };

const FOULS: [RegExp, string][] = [
  [/shooting foul/i, "şut faulü yaptı"],
  [/offensive foul/i, "hücum faulü yaptı"],
  [/loose ball foul/i, "top mücadelesinde faul yaptı"],
  [/technical/i, "teknik faul aldı"],
  [/flagrant/i, "flagrant faul aldı"],
  [/foul/i, "faul yaptı"],
];

export function tidyEspnText(text: string): string {
  return text.replace(/\s+/g, " ").replace(/ 's\b/g, "'s").trim();
}

export function periodLabel(period: number, tr: boolean): string {
  if (period <= 4) return tr ? `${period}. çeyrek` : `Q${period}`;
  const ot = period - 4;
  return tr ? (ot === 1 ? "Uzatma" : `${ot}. uzatma`) : ot === 1 ? "OT" : `${ot}OT`;
}

export function playSentence(
  play: LivePlay,
  athletes: Record<string, LiveAthlete>,
  teamName: (teamId: string | null) => string,
  tr: boolean,
): string {
  if (!tr) return tidyEspnText(play.text) || play.type;

  const name = (i: number) => {
    const id = play.athleteIds[i];
    return id ? athletes[id]?.shortName ?? null : null;
  };
  const p0 = name(0);
  const p1 = name(1);
  const type = play.type;
  const team = teamName(play.teamId);

  if (type === "End Game") return "Maç sona erdi";
  if (type === "End Period") return `${periodLabel(play.period, true)} sona erdi`;
  if (/timeout/i.test(type)) return team ? `${team} mola aldı` : "Mola";
  if (type === "Substitution" && p0) return p1 ? `${p0} oyuna girdi, ${p1} çıktı` : `${p0} oyuna girdi`;
  if (type === "Jumpball" && p0 && p1) {
    const gains = name(2);
    return gains ? `Hava atışı: ${p0} - ${p1}, top ${gains}'da` : `Hava atışı: ${p0} - ${p1}`;
  }

  const ft = type.match(/Free Throw - (\d) of (\d)/i);
  if (ft && p0) return `${p0} serbest atış ${ft[1]}/${ft[2]} ${play.scoring ? "soktu" : "kaçırdı"}`;

  if (play.shooting && p0) {
    const blocked = /\bblocks\b/i.test(play.text);
    const shot = play.pointsAttempted === 3 ? THREE : SHOTS.find((s) => s.match.test(type))?.shot ?? JUMPER;
    if (play.scoring) return p1 ? `${p0} ${shot.made} (asist: ${p1})` : `${p0} ${shot.made}`;
    return blocked && p1 ? `${p1}, ${p0} karşısında blok yaptı` : `${p0} ${shot.missed}`;
  }

  if (/rebound/i.test(type)) {
    const kind = /offensive/i.test(type) ? "hücum" : "savunma";
    return p0 ? `${p0} ${kind} ribaundu aldı` : `${team || "Takım"} ${kind} ribaundu`;
  }

  if (/turnover/i.test(type)) {
    const who = p0 ?? team ?? "Takım";
    return p1 ? `${who} top kaybı yaptı, ${p1} topu çaldı` : `${who} top kaybı yaptı`;
  }

  if (/goaltending/i.test(type) && p0) return `${p0} sepet müdahalesi ihlali yaptı`;
  const foul = FOULS.find(([re]) => re.test(type));
  if (foul && p0) return `${p0} ${foul[1]}`;

  return tidyEspnText(play.text) || type;
}

export function statusText(status: LiveStatus, tr: boolean): string {
  if (status.state === "pre") return tr ? "Başlamadı" : "Not started";
  if (status.state === "post") return tr ? "Maç sonu" : "Final";
  if (status.halftime) return tr ? "Devre arası" : "Halftime";
  const period = periodLabel(status.period, tr);
  if (status.endOfPeriod) return tr ? `${period} sonu` : `End of ${period}`;
  return `${period} ${status.clock}`;
}

/** Short status for fixture rows: "3.Ç 5:42" / "Q3 5:42". */
export function shortStatusText(status: LiveStatus, tr: boolean): string {
  if (status.state === "pre") return tr ? "Başlıyor" : "Starting";
  if (status.state === "post") return tr ? "Bitti" : "Final";
  if (status.halftime) return tr ? "Devre arası" : "Halftime";
  const p = status.period;
  const label = p <= 4 ? (tr ? `${p}.Ç` : `Q${p}`) : tr ? (p === 5 ? "UZ" : `${p - 4}.UZ`) : p === 5 ? "OT" : `${p - 4}OT`;
  if (status.endOfPeriod) return tr ? `${label} sonu` : `End ${label}`;
  return `${label} ${status.clock}`;
}
