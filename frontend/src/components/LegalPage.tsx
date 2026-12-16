import { Card, PageHeader } from "./common";
import { useLanguage } from "../context/useLanguage";
import { longDayLabel } from "../lib/dates";

const CONTACT_EMAIL = "shyesilbas@gmail.com";
const LAST_UPDATED_ISO = "2026-12-16";

interface LegalPageProps {
  mode: "privacy" | "terms";
  onSwitch: (tab: "privacy" | "terms") => void;
}

interface Section {
  heading: string;
  body: string[];
}

export default function LegalPage({ mode, onSwitch }: LegalPageProps) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const updatedLabel = longDayLabel(LAST_UPDATED_ISO, tr);

  const privacySections: Section[] = tr
    ? [
        {
          heading: "1. Toplanan Veriler",
          body: [
            "nbamodel.app, tahmin ve istatistik sayfalarını hesap açmadan kullanmanıza izin verir. Hesap oluşturduğunuzda veya giriş yaptığınızda yalnızca oyuna katılım için gereken veriler toplanır:",
            "• Hesap bilgileri: E-posta adresiniz, Google ile giriş yapıyorsanız Google hesap kimliğiniz ve seçtiğiniz görünen ad.",
            "• Oyun ve tercih verileri: Maç tahminleriniz (pick'em ve handikap), günlük draft kadrolarınız, istatistik tahminleriniz, favori takım/oyuncularınız, sanal coin bakiyeniz ve liderlik tablosu sıralamanız.",
            "• Teknik erişim verileri: Sayfa sunumu ve canlı skor aktarımı sırasında altyapı sağlayıcıları (Cloudflare, Supabase) tarafından standart HTTP erişim kayıtları (IP adresi, tarayıcı bilgisi, zaman damgası) işlenebilir.",
          ],
        },
        {
          heading: "2. Verilerin Kullanım Amacı",
          body: [
            "• Oturumunuzu açmak, tahmin ve draft kayıtlarınızı saklamak ve maç sonuçlandığında sanal coin bakiyenizi güncellemek.",
            "• Haftalık liderlik tablosunda yalnızca seçtiğiniz görünen ad ve puan bilgilerini göstermek (e-posta adresiniz hiçbir zaman diğer kullanıcılara gösterilmez).",
            "• Hizmet güvenliğini ve kötüye kullanım önlemlerini sağlamak.",
            "Verileriniz reklam, profilleme veya üçüncü taraflara satış amacıyla kullanılmaz.",
          ],
        },
        {
          heading: "3. Çerezler ve Yerel Depolama (localStorage)",
          body: [
            "Site yalnızca çalışması için zorunlu tarayıcı depolamasını kullanır: oturum belirteci (Supabase Auth), tema tercihi (açık/koyu) ve dil seçimi (TR/EN). Üçüncü taraf reklam veya takip çerezi yerleştirilmez.",
          ],
        },
        {
          heading: "4. Altyapı Sağlayıcıları ve Veri Saklama",
          body: [
            "• Kimlik doğrulama ve oyun veritabanı: Supabase (PostgreSQL ve Auth).",
            "• Site barındırma ve canlı skor aktarımı: Cloudflare Pages ve Cloudflare Workers.",
            "Verileriniz hesabınız aktif olduğu sürece saklanır. Hesabınızın ve ilişkili tüm tahmin/oyun verilerinizin silinmesini istediğiniz zaman talep edebilirsiniz.",
          ],
        },
        {
          heading: "5. Haklarınız ve Veri Silme Talebi (KVKK / GDPR)",
          body: [
            `Hesabınızla ilişkili verilerinize erişmek, düzeltmek veya hesabınızın tamamen silinmesini talep etmek için kayıtlı e-posta adresinizden ${CONTACT_EMAIL} adresine yazabilirsiniz. Talepler en geç 30 gün içinde işleme alınır.`,
          ],
        },
      ]
    : [
        {
          heading: "1. Data We Collect",
          body: [
            "You can browse predictions, scores and stats on nbamodel.app without an account. When you sign in, we collect only the data needed to run the games:",
            "• Account data: Your e-mail address, your Google account identifier if you sign in with Google, and the display name you choose.",
            "• Game and preference data: Your pick'em and handicap entries, daily draft lineups, stat picks, favorite teams/players, virtual coin balance and weekly leaderboard entries.",
            "• Technical access logs: Standard HTTP access metadata (IP address, user agent, timestamp) processed by infrastructure providers (Cloudflare, Supabase) to deliver the site and live scores.",
          ],
        },
        {
          heading: "2. How We Use Data",
          body: [
            "• Authenticate your session, save your picks and drafts, and settle virtual coin balances when games finish.",
            "• Display your chosen display name and score on the weekly leaderboard (your e-mail address is never shown to other users).",
            "• Maintain service reliability and prevent abuse.",
            "We never sell your data or use it for third-party advertising.",
          ],
        },
        {
          heading: "3. Cookies & Local Storage",
          body: [
            "The site uses only essential browser storage: session tokens (Supabase Auth), theme preference (light/dark) and language preference (TR/EN). No third-party advertising or tracking cookies are used.",
          ],
        },
        {
          heading: "4. Infrastructure & Retention",
          body: [
            "• Authentication and game database: Supabase (PostgreSQL and Auth).",
            "• Static hosting and live score relay: Cloudflare Pages and Cloudflare Workers.",
            "Data is retained while your account remains active. You may request deletion of your account and all associated game records at any time.",
          ],
        },
        {
          heading: "5. Your Rights & Deletion Requests",
          body: [
            `To request access, correction or permanent deletion of your account and data, e-mail ${CONTACT_EMAIL} from your registered address. Requests are processed within 30 days.`,
          ],
        },
      ];

  const termsSections: Section[] = tr
    ? [
        {
          heading: "1. Hizmetin Kapsamı",
          body: [
            "nbamodel.app, kamuya açık basketbol istatistikleri üzerine kurulmuş makine öğrenmesi tahminleri, canlı skor takibi ve ücretsiz sanal coin oyunları sunan bağımsız bir bilgilendirme ve eğlence platformudur.",
          ],
        },
        {
          heading: "2. Sanal Coin'ler ve Bahis Reddi",
          body: [
            "• Sitedeki sanal coin'lerin hiçbir gerçek para değeri yoktur; satın alınamaz, satılamaz, devredilemez veya nakde/ödüle çevrilemez.",
            "• Pick'em, handikap, günlük draft ve istatistik tahmin oyunları yalnızca eğlence amaçlıdır; kumar veya bahis hizmeti değildir.",
            "• Sitede paylaşılan model olasılıkları, skor ve oyuncu projeksiyonları istatistiksel tahminlerdir; bahis, yatırım veya finansal tavsiye niteliği taşımaz. Bu bilgilere dayanarak alınan kararların tüm sorumluluğu kullanıcıya aittir.",
          ],
        },
        {
          heading: "3. Hesap Kullanımı ve Adil Oyun",
          body: [
            "• Her kullanıcı yalnızca bir hesap kullanmalıdır; liderlik tablosunu veya coin sistemini manipüle etmeye yönelik otomatik/çoklu hesap kullanımı tespit edildiğinde hesap kısıtlanabilir veya kaldırılabilir.",
            "• Hakaret, nefret söylemi veya yanıltıcı görünen adlar yönetici tarafından değiştirilebilir veya kaldırılabilir.",
          ],
        },
        {
          heading: "4. Fikri Mülkiyet ve Marka Reddi",
          body: [
            "nbamodel.app bağımsız bir projedir; NBA, NBA takımları veya ESPN ile herhangi bir resmi ortaklığı, sponsorluğu veya bağlantısı yoktur. Tüm takım adları ve ticari markalar ilgili hak sahiplerine aittir.",
          ],
        },
        {
          heading: "5. Değişiklikler ve İletişim",
          body: [
            "Hizmetin özellikleri, oyun kuralları veya bu şartlar gerektiğinde güncellenebilir; güncel sürüm her zaman bu sayfada yayınlanır.",
            `Sorularınız veya bildirimleriniz için iletişim adresi: ${CONTACT_EMAIL}.`,
          ],
        },
      ]
    : [
        {
          heading: "1. Scope of Service",
          body: [
            "nbamodel.app is an independent informational and entertainment platform offering machine learning basketball predictions, live score tracking and free virtual-coin games based on public statistics.",
          ],
        },
        {
          heading: "2. Virtual Coins & No-Betting Disclaimer",
          body: [
            "• Virtual coins on this site have zero monetary value; they cannot be purchased, sold, transferred or redeemed for cash or real-world prizes.",
            "• Pick'em, handicap, daily draft and stat-pick games are strictly for entertainment and do not constitute gambling or wagering.",
            "• Model win probabilities, score and player projections are statistical estimates, not betting or financial advice. You are solely responsible for any decisions made using information on this site.",
          ],
        },
        {
          heading: "3. Accounts & Fair Play",
          body: [
            "• One account per person; automated abuse or multi-accounting to manipulate coins or leaderboards may result in account restriction or removal.",
            "• Offensive or misleading display names may be modified or removed.",
          ],
        },
        {
          heading: "4. Trademarks & Non-Affiliation",
          body: [
            "nbamodel.app is an independent project and is not affiliated with, endorsed by or sponsored by the NBA, its member teams or ESPN. All team names and trademarks belong to their respective owners.",
          ],
        },
        {
          heading: "5. Changes & Contact",
          body: [
            "Features, game rules or these terms may be updated from time to time; the latest version is always published on this page.",
            `For questions or requests, contact ${CONTACT_EMAIL}.`,
          ],
        },
      ];

  const sections = mode === "privacy" ? privacySections : termsSections;
  const title =
    mode === "privacy"
      ? tr
        ? "Gizlilik Politikası"
        : "Privacy Policy"
      : tr
        ? "Kullanım Şartları"
        : "Terms of Use";

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader
        title={title}
        subtitle={
          tr ? `Son güncelleme: ${updatedLabel} · nbamodel.app` : `Last updated: ${updatedLabel} · nbamodel.app`
        }
        actions={
          <div className="flex items-center gap-4 text-sm">
            <button
              type="button"
              onClick={() => onSwitch("privacy")}
              className={
                mode === "privacy"
                  ? "font-semibold text-accent-blue"
                  : "cursor-pointer font-medium text-text-secondary transition-colors hover:text-text-primary"
              }
            >
              {tr ? "Gizlilik Politikası" : "Privacy Policy"}
            </button>
            <button
              type="button"
              onClick={() => onSwitch("terms")}
              className={
                mode === "terms"
                  ? "font-semibold text-accent-blue"
                  : "cursor-pointer font-medium text-text-secondary transition-colors hover:text-text-primary"
              }
            >
              {tr ? "Kullanım Şartları" : "Terms of Use"}
            </button>
          </div>
        }
      />

      <Card padding="lg">
        <div className="space-y-6">
          {sections.map((sec) => (
            <section key={sec.heading} className="space-y-2 border-b border-border-light pb-5 last:border-b-0 last:pb-0">
              <h2 className="text-base font-semibold text-text-primary">{sec.heading}</h2>
              {sec.body.map((paragraph, i) => (
                <p key={i} className="text-sm leading-relaxed text-text-secondary">
                  {paragraph}
                </p>
              ))}
            </section>
          ))}

          <div className="border-t border-border-light pt-4 text-sm text-text-secondary">
            {tr ? "İletişim: " : "Contact: "}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="font-medium text-accent-blue transition-colors hover:underline"
            >
              {CONTACT_EMAIL}
            </a>
          </div>
        </div>
      </Card>
    </div>
  );
}
