import { useId, useRef, useState } from "react";
import { ChevronRight, Settings2 } from "lucide-react";
import { Button, Input, Modal } from "../common";
import { useLanguage } from "../../context/useLanguage";
import { openSignIn, saveDisplayName, sendSignInLink, signOut, useAuth } from "../../lib/auth";
import { PreferenceControls } from "../layout/PreferenceControls";
import { useDismiss } from "../layout/useDismiss";
import { GoogleSignInButton } from "./GoogleSignInButton";

const MENU_ITEM =
  "flex w-full items-center gap-3 rounded px-3 py-2 text-left text-sm font-semibold text-text-primary transition-colors hover:bg-background-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-focus";

/**
 * Header account menu (desktop): profile, own picks, language, theme and sign-out. Phones use the
 * bottom bar's profile page instead; the sign-in and name windows are mounted here for both.
 */
export function AccountButton({ onNavigate }: { onNavigate: (tab: string, view?: string) => void }) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const auth = useAuth();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  useDismiss(open, wrapRef, () => setOpen(false));
  const signedIn = Boolean(auth.session);
  // A new user names themselves once; until then the name window stays up.
  const needsName = signedIn && auth.profileLoaded && !auth.profile;

  const name = auth.profile?.display_name ?? (tr ? "Hesap" : "Account");
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  const balance = auth.balance != null ? auth.balance.toLocaleString(tr ? "tr-TR" : "en-US") : null;

  const go = (tab: string, view?: string) => {
    setOpen(false);
    onNavigate(tab, view);
  };

  return (
    <>
      <div className="hidden items-center gap-2 lg:flex">
        {auth.ready && !signedIn && (
          <Button variant="primary" onClick={() => openSignIn()}>
            {tr ? "Giriş yap" : "Sign in"}
          </Button>
        )}
        <div ref={wrapRef} className="relative">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={signedIn ? (tr ? `Hesap menüsü: ${name}` : `Account menu: ${name}`) : tr ? "Dil ve tema" : "Language and theme"}
            onClick={() => setOpen((v) => !v)}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-background-tertiary text-xs font-semibold text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
          >
            {signedIn ? initials || "?" : <Settings2 size={16} strokeWidth={1.5} aria-hidden="true" />}
          </button>
          {open && (
            <div
              id={panelId}
              className="absolute right-0 top-full z-dropdown mt-2 w-72 rounded-md border border-border-light bg-background-primary p-2 shadow-md"
            >
              {signedIn && (
                <>
                  <button
                    type="button"
                    onClick={() => go("profile")}
                    className="group flex w-full cursor-pointer items-center gap-3 rounded px-3 py-2 text-left transition-colors hover:bg-background-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-focus"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-background-tertiary text-sm font-semibold text-text-primary">
                      {initials || "?"}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-text-primary group-hover:underline">{name}</span>
                      {balance != null && <span className="block text-xs tabular-nums text-text-secondary">{balance} coin</span>}
                    </span>
                    <ChevronRight
                      size={16}
                      strokeWidth={1.5}
                      className="shrink-0 text-text-muted transition-colors group-hover:text-text-primary"
                      aria-hidden="true"
                    />
                  </button>
                  <div className="my-1.5 border-t border-border-light" />
                </>
              )}
              <PreferenceControls />
              {signedIn && (
                <>
                  <div className="my-1.5 border-t border-border-light" />
                  <button
                    type="button"
                    className={MENU_ITEM}
                    onClick={() => {
                      setOpen(false);
                      void signOut();
                    }}
                  >
                    {tr ? "Çıkış yap" : "Sign out"}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
      <SignInModal
        open={auth.signInOpen && !signedIn}
        onClose={() => openSignIn(false)}
        onNavigate={onNavigate}
      />
      <NameModal open={needsName} />
    </>
  );
}

function SignInModal({
  open,
  onClose,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate?: (tab: string) => void;
}) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      await sendSignInLink(email.trim());
      setSentTo(email.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      maxWidth="sm"
      title={tr ? "Giriş yap" : "Sign in"}
      description={
        tr
          ? "Tahmin oyununa katılmak için giriş yap. Şifre yok."
          : "Sign in to join the pick'em game. No password."
      }
    >
      <div className="space-y-4">
        <GoogleSignInButton onError={setError} />
        <div className="flex items-center gap-3 text-xs text-text-tertiary">
          <span className="h-px flex-1 bg-border-light" />
          {tr
            ? "veya e-postana bağlantı gönderelim"
            : "or get a link by e-mail"}
          <span className="h-px flex-1 bg-border-light" />
        </div>
        {sentTo ? (
          <div className="space-y-3">
            <p className="text-sm text-text-primary">
              {tr
                ? `Bağlantıyı ${sentTo} adresine gönderdik.`
                : `We sent the link to ${sentTo}.`}
            </p>
            <p className="text-sm text-text-secondary">
              {tr
                ? "E-postandaki bağlantıya bu cihazda tıkla; site açılır ve giriş yapmış olursun."
                : "Open the link in the e-mail on this device; the site opens signed in."}
            </p>
            <Button variant="ghost" size="sm" onClick={() => setSentTo(null)}>
              {tr ? "Başka bir adres kullan" : "Use another address"}
            </Button>
          </div>
        ) : (
          <form onSubmit={send} className="space-y-3">
            <Input
              type="email"
              required
              autoComplete="email"
              label={tr ? "E-posta" : "E-mail"}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={error ?? undefined}
            />
            <Button
              type="submit"
              variant="primary"
              disabled={sending || !email.trim()}
              className="w-full"
            >
              {sending
                ? tr
                  ? "Gönderiliyor..."
                  : "Sending..."
                : tr
                  ? "Giriş bağlantısı gönder"
                  : "Send sign-in link"}
            </Button>
          </form>
        )}
        <p className="border-t border-border-light pt-3 text-xs leading-relaxed text-text-tertiary">
          {tr ? "Giriş yaparak " : "By signing in, you agree to the "}
          <a
            href="/privacy"
            onClick={(e) => {
              e.preventDefault();
              onClose();
              onNavigate?.("privacy");
            }}
            className="font-medium text-accent-blue hover:underline"
          >
            {tr ? "Gizlilik Politikası" : "Privacy Policy"}
          </a>
          {tr ? " ve " : " and "}
          <a
            href="/terms"
            onClick={(e) => {
              e.preventDefault();
              onClose();
              onNavigate?.("terms");
            }}
            className="font-medium text-accent-blue hover:underline"
          >
            {tr ? "Kullanım Şartları" : "Terms of Use"}
          </a>
          {tr ? " metinlerini kabul etmiş olursunuz." : "."}
        </p>
      </div>
    </Modal>
  );
}

/** First sign-in: the user picks the name shown on the leaderboard. */
function NameModal({ open }: { open: boolean }) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const auth = useAuth();
  const [name, setName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const value = name ?? auth.profile?.display_name ?? "";
  const valid = value.trim().length >= 2 && value.trim().length <= 24;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await saveDisplayName(value);
      setName(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(
        msg === "taken"
          ? tr
            ? "Bu isim alınmış."
            : "This name is taken."
          : msg,
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={open}
      onClose={() => undefined}
      maxWidth="sm"
      title={tr ? "Hoş geldin" : "Welcome"}
      description={tr ? "Sıralamada görünecek ismini seç." : "Choose the name shown on the leaderboard."}
    >
      <form onSubmit={save} className="space-y-3">
        <Input
          label={tr ? "Görünen isim" : "Display name"}
          value={value}
          maxLength={24}
          onChange={(e) => setName(e.target.value)}
          helperText={tr ? "2-24 karakter" : "2-24 characters"}
          error={error ?? undefined}
        />
        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void signOut()}
          >
            {tr ? "Çıkış yap" : "Sign out"}
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={saving || !valid}
          >
            {saving
              ? tr
                ? "Kaydediliyor..."
                : "Saving..."
              : tr
                ? "Kaydet"
                : "Save"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
