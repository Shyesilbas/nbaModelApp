import { useState } from "react";
import { Coins, LogIn, UserCircle } from "lucide-react";
import { Button, Input, Modal } from "../common";
import { useLanguage } from "../../context/useLanguage";
import { openSignIn, saveDisplayName, sendSignInLink, signOut, useAuth } from "../../lib/auth";
import { GoogleSignInButton } from "./GoogleSignInButton";

/** Header control: "Sign in" (e-mail link), then the user's name with rename and sign-out. */
export function AccountButton() {
  const { language } = useLanguage();
  const tr = language === "tr";
  const auth = useAuth();
  const [accountOpen, setAccountOpen] = useState(false);
  const signedIn = Boolean(auth.session);
  // A new user names themselves once; until then the name window stays up.
  const needsName = signedIn && auth.profileLoaded && !auth.profile;

  if (!auth.ready) return null;

  return (
    <>
      {signedIn ? (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setAccountOpen(true)}
          aria-label={auth.profile?.display_name ?? (tr ? "Hesap" : "Account")}
          leftIcon={
            <UserCircle size={16} strokeWidth={1.5} aria-hidden="true" />
          }
          className="max-w-56"
        >
          <span className="hidden truncate sm:inline">
            {auth.profile?.display_name ?? (tr ? "Hesap" : "Account")}
          </span>
          {auth.balance != null && (
            <span className="inline-flex items-center gap-1 tabular-nums text-text-secondary">
              <Coins size={14} strokeWidth={1.5} aria-hidden="true" />
              {auth.balance.toLocaleString(tr ? "tr-TR" : "en-US")}
            </span>
          )}
        </Button>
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
}: {
  open: boolean;
  onClose: () => void;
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
