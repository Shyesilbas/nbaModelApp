import { useState } from "react";
import { Coins, LogIn } from "lucide-react";
import { Button, Input, Modal } from "../common";
import { useLanguage } from "../../context/useLanguage";
import { openSignIn, saveDisplayName, sendSignInLink, signOut, useAuth } from "../../lib/auth";
import { GoogleSignInButton } from "./GoogleSignInButton";

/**
 * Header control: "Sign in" when signed out; signed in, the user's initials and coin balance open
 * the profile page directly.
 */
export function AccountButton({ onNavigate }: { onNavigate?: (tab: string) => void }) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const auth = useAuth();
  const [accountOpen, setAccountOpen] = useState(false);
  const signedIn = Boolean(auth.session);
  // A new user names themselves once; until then the name window stays up.
  const needsName = signedIn && auth.profileLoaded && !auth.profile;

  if (!auth.ready) return null;

  const name = auth.profile?.display_name ?? (tr ? "Hesap" : "Account");
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  const balance = auth.balance != null ? auth.balance.toLocaleString(tr ? "tr-TR" : "en-US") : null;

  return (
    <>
      {signedIn ? (
        <button
          type="button"
          aria-label={tr ? `Profilim: ${name}` : `My profile: ${name}`}
          title={name}
          onClick={() => onNavigate?.("profile")}
          className="inline-flex h-8 cursor-pointer items-center gap-2 rounded border border-border-light bg-background-primary pl-1 pr-2.5 text-xs font-medium text-text-primary transition-colors hover:border-card-border-hover hover:bg-background-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-xs font-semibold text-text-inverse">
            {initials || "?"}
          </span>
          {balance != null && (
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Coins size={14} strokeWidth={1.5} className="text-text-tertiary" aria-hidden="true" />
              {balance}
            </span>
          )}
        </button>
      ) : (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => openSignIn()}
          leftIcon={<LogIn size={16} strokeWidth={1.5} aria-hidden="true" />}
          aria-label={tr ? "Giriş yap" : "Sign in"}
        >
          <span className="hidden sm:inline">
            {tr ? "Giriş yap" : "Sign in"}
          </span>
        </Button>
      )}
      <SignInModal
        open={auth.signInOpen && !signedIn}
        onClose={() => openSignIn(false)}
        onNavigate={onNavigate}
      />
      <AccountModal
        open={accountOpen || needsName}
        firstTime={needsName}
        onClose={() => setAccountOpen(false)}
      />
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

function AccountModal({
  open,
  firstTime,
  onClose,
}: {
  open: boolean;
  firstTime: boolean;
  onClose: () => void;
}) {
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
      onClose();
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
      onClose={firstTime ? () => undefined : onClose}
      maxWidth="sm"
      title={
        firstTime ? (tr ? "Hoş geldin" : "Welcome") : tr ? "Hesap" : "Account"
      }
      description={
        firstTime
          ? tr
            ? "Puan tablosunda görünecek ismini seç."
            : "Choose the name shown on the leaderboard."
          : (auth.session?.user.email ?? undefined)
      }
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
            onClick={async () => {
              await signOut();
              onClose();
            }}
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
