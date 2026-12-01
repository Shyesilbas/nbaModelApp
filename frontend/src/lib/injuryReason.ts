// Readable labels for the official NBA injury report.
// Reasons arrive as "<Category> - <Side> <Body part> <Condition>", e.g.
// "Injury/Illness - Right Hamstring Strain". English strips the category prefix;
// Turkish is rebuilt from known parts and falls back to the stripped English text.

export type InjuryStatus = "Out" | "Doubtful" | "Questionable" | "Probable" | "Available";

export const STATUS_LABEL: Record<InjuryStatus, { tr: string; en: string }> = {
  Out: { tr: "Oynamayacak", en: "Out" },
  Doubtful: { tr: "Zayıf ihtimal", en: "Doubtful" },
  Questionable: { tr: "Belirsiz", en: "Questionable" },
  Probable: { tr: "Muhtemel", en: "Probable" },
  Available: { tr: "Oynayabilir", en: "Available" },
};

export const statusLabel = (status: string | null | undefined, tr: boolean) => {
  if (!status) return tr ? "Belirtilmedi" : "Not specified";
  const label = STATUS_LABEL[status as InjuryStatus];
  return label ? (tr ? label.tr : label.en) : status;
};

const WHOLE_TR: Record<string, string> = {
  "g league - two-way": "G League, iki yönlü sözleşme",
  "g league - on assignment": "G League görevinde",
  "not with team": "Takımla birlikte değil",
  "personal reasons": "Kişisel nedenler",
  personal: "Kişisel nedenler",
  rest: "Dinlenme",
  "injury/illness - rest": "Dinlenme",
  "league suspension": "Lig cezası",
  "team suspension": "Takım cezası",
  concussion: "Beyin sarsıntısı",
  "concussion protocol": "Beyin sarsıntısı protokolü",
  "face mask": "Yüz maskesi uyumu",
  illness: "Hastalık",
  "gastrointestinal illness": "Mide-bağırsak rahatsızlığı",
  "upper respiratory illness": "Üst solunum yolu enfeksiyonu",
  "lumbar disc herniation": "Bel fıtığı",
};

const SIDE_TR: Record<string, string> = {
  left: "Sol",
  right: "Sağ",
  bilateral: "Çift taraflı",
};

// Longest phrases first so "medial ankle" wins over "ankle".
const BODY_TR: [string, string][] = [
  ["achilles tendon", "aşil tendonu"],
  ["patellar tendon", "patella tendonu"],
  ["posterior tibialis", "arka tibialis kası"],
  ["rotator cuff", "rotator manşet"],
  ["5th metatarsal", "5. tarak kemiği"],
  ["medial ankle", "iç ayak bileği"],
  ["great toe", "ayak başparmağı"],
  ["low back", "bel"],
  ["lower back", "bel"],
  ["lumbar disc", "bel diski"],
  ["plantar fascia", "taban fasyası"],
  ["metacarpal", "el tarak kemiği"],
  ["metatarsal", "ayak tarak kemiği"],
  ["hamstring", "arka adale"],
  ["quadriceps", "ön adale"],
  ["adductor", "iç bacak kası"],
  ["meniscus", "menisküs"],
  ["oblique", "yan karın kası"],
  ["abdominal", "karın kası"],
  ["shoulder", "omuz"],
  ["achilles", "aşil tendonu"],
  ["ankle", "ayak bileği"],
  ["thumb", "başparmak"],
  ["finger", "parmak"],
  ["elbow", "dirsek"],
  ["wrist", "el bileği"],
  ["thigh", "uyluk"],
  ["groin", "kasık"],
  ["glute", "kalça kası"],
  ["knee", "diz"],
  ["calf", "baldır"],
  ["foot", "ayak"],
  ["heel", "topuk"],
  ["hand", "el"],
  ["hip", "kalça"],
  ["toe", "ayak parmağı"],
  ["neck", "boyun"],
  ["back", "sırt"],
  ["face", "yüz"],
  ["nose", "burun"],
  ["eye", "göz"],
  ["rib", "kaburga"],
  ["acl", "ön çapraz bağ"],
  ["mcl", "iç yan bağ"],
  ["lcl", "dış yan bağ"],
];

const CONDITION_TR: [string, string][] = [
  ["contusion / bone bruise", "kemik ezilmesi"],
  ["tightness / soreness", "gerginlik ve ağrı"],
  ["inflammation / soreness", "iltihap ve ağrı"],
  ["repair / surgery", "ameliyat sonrası"],
  ["rupture / tear", "kopma"],
  ["injury management", "sakatlık yönetimi"],
  ["stress reaction", "stres reaksiyonu"],
  ["stress fracture", "stres kırığı"],
  ["bone bruise", "kemik ezilmesi"],
  ["fasciitis", "fasiit"],
  ["inflammation", "iltihap"],
  ["impingement", "sıkışma"],
  ["arthroscopy", "artroskopi"],
  ["herniation", "fıtık"],
  ["dislocation", "çıkık"],
  ["tendinopathy", "tendinopati"],
  ["tendinitis", "tendinit"],
  ["contusion", "darbe"],
  ["soreness", "ağrı"],
  ["tightness", "gerginlik"],
  ["fracture", "kırık"],
  ["surgery", "ameliyat"],
  ["sprain", "burkulma"],
  ["strain", "zorlanma"],
  ["spasms", "spazm"],
  ["pointer", "darbe"],
  ["injury", "sakatlık"],
  ["bruise", "ezilme"],
  ["tear", "yırtık"],
];

const stripCategory = (reason: string) => reason.replace(/^(Injury\/Illness|Illness|Injury)\s*-\s*/i, "").trim();

function toTurkish(reason: string): string | null {
  const whole = WHOLE_TR[reason.toLowerCase()];
  if (whole) return whole;
  let rest = stripCategory(reason).toLowerCase();
  if (WHOLE_TR[rest]) return WHOLE_TR[rest];
  if (rest === "plantar fasciitis" || rest.endsWith(" plantar fasciitis")) {
    const side = SIDE_TR[rest.split(" ")[0]];
    return side ? `${side} ayak tabanı · plantar fasiit` : "Ayak tabanı · plantar fasiit";
  }

  let side = "";
  const sideWord = rest.split(" ")[0];
  if (SIDE_TR[sideWord]) {
    side = SIDE_TR[sideWord];
    rest = rest.slice(sideWord.length).trim();
  }
  const condition = CONDITION_TR.find(([en]) => rest.endsWith(en));
  if (!condition) return null;
  const bodyEn = rest.slice(0, rest.length - condition[0].length).trim();
  const body = BODY_TR.find(([en]) => en === bodyEn);
  if (!body) return null;
  const place = side ? `${side} ${body[1]}` : body[1].charAt(0).toLocaleUpperCase("tr") + body[1].slice(1);
  return `${place} · ${condition[1]}`;
}

export function formatInjuryReason(reason: string | null | undefined, tr: boolean): string {
  if (!reason) return "—";
  const english = stripCategory(reason) || reason;
  if (!tr) return english;
  return toTurkish(reason) ?? english;
}
