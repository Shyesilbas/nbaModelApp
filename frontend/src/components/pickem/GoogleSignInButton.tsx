import { useEffect, useRef, useState } from "react";
import { Button } from "../common";
import { useLanguage } from "../../context/useLanguage";
import { useTheme } from "../../context/useTheme";
import { signInWithGoogle, signInWithGoogleIdToken } from "../../lib/auth";

/**
 * Google's own "Sign in with Google" button (Google Identity Services). Google's window then names this
 * site and the app, not the Supabase project address; the ID token it returns is handed to Supabase
 * with a nonce. If Google's script cannot load (blocked, offline), a plain button falls back to the
 * redirect flow through Supabase.
 */
const CLIENT_ID =
  import.meta.env.VITE_GOOGLE_CLIENT_ID || "680658600993-up8qd4dphio31bn3uj693rt5480g0onu.apps.googleusercontent.com";
const SCRIPT_SRC = "https://accounts.google.com/gsi/client";

interface GoogleId {
  initialize: (config: Record<string, unknown>) => void;
  renderButton: (el: HTMLElement, options: Record<string, unknown>) => void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

let scriptPromise: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const el = document.createElement("script");
    el.src = SCRIPT_SRC;
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => {
      scriptPromise = null;
      reject(new Error("Google script failed to load"));
    };
    document.head.appendChild(el);
  });
  return scriptPromise;
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function GoogleSignInButton({ onError }: { onError: (message: string) => void }) {
  const { language } = useLanguage();
  const { theme } = useTheme();
  const tr = language === "tr";
  const ref = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  });

  useEffect(() => {
    let cancelled = false;
    const raw = crypto.randomUUID();
    Promise.all([loadScript(), sha256Hex(raw)]).then(
      ([, hashed]) => {
        const el = ref.current;
        const gid = window.google?.accounts.id;
        if (cancelled || !el || !gid) return;
        gid.initialize({
          client_id: CLIENT_ID,
          nonce: hashed,
          ux_mode: "popup",
          callback: async (response: { credential?: string }) => {
            if (!response.credential) return;
            setBusy(true);
            try {
              await signInWithGoogleIdToken(response.credential, raw);
            } catch (err) {
              onErrorRef.current(err instanceof Error ? err.message : String(err));
            } finally {
              setBusy(false);
            }
          },
        });
        el.replaceChildren();
        gid.renderButton(el, {
          type: "standard",
          theme: theme === "dark" ? "filled_black" : "outline",
          size: "large",
          text: "continue_with",
          shape: "rectangular",
          logo_alignment: "center",
          locale: language,
          width: Math.min(400, Math.max(200, el.offsetWidth)),
        });
      },
      () => !cancelled && setFailed(true),
    );
    return () => {
      cancelled = true;
    };
  }, [theme, language]);

  if (failed) {
    return (
      <Button
        variant="secondary"
        className="w-full"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await signInWithGoogle();
          } catch (err) {
            onError(err instanceof Error ? err.message : String(err));
            setBusy(false);
          }
        }}
      >
        {tr ? "Google ile devam et" : "Continue with Google"}
      </Button>
    );
  }

  return <div ref={ref} className={`flex h-10 w-full justify-center ${busy ? "opacity-50" : ""}`} />;
}
