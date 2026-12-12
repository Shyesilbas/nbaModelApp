import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Download, Link2, Share2 } from "lucide-react";
import { useLanguage } from "../../context/useLanguage";
import { useTheme } from "../../context/useTheme";
import {
  buildRedditSubmitUrl,
  buildShareMeta,
  buildTwitterIntentUrl,
  buildTelegramShareUrl,
  buildWhatsAppShareUrl,
  renderShareCardBlob,
  type ShareCardPayload,
  type ShareFormat,
} from "../../lib/shareCard";
import { BrandIcon } from "./BrandIcon";
import { Button } from "./Button";
import { Modal } from "./Modal";
import { Skeleton } from "./Skeleton";
import { SegmentedControl } from "./Tabs";

interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  payload: ShareCardPayload | null;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Previewable PNG share card modal supporting X, Instagram, Reddit, WhatsApp, copy, and download. */
export function ShareModal({ isOpen, onClose, payload }: ShareModalProps) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const { theme } = useTheme();
  const [format, setFormat] = useState<ShareFormat>("landscape");
  const [rendered, setRendered] = useState<{
    key: string;
    blob: Blob | null;
    dataUrl: string | null;
    error: string | null;
  } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  // Rows the user switched off on a comparison card; kept per payload so a new card starts with every row.
  const [hidden, setHidden] = useState<{ payload: ShareCardPayload | null; keys: string[] }>({ payload: null, keys: [] });
  const hiddenKeys = useMemo(() => (hidden.payload === payload ? hidden.keys : []), [hidden, payload]);
  const toggleRow = (key: string) =>
    setHidden((prev) => {
      const keys = prev.payload === payload ? prev.keys : [];
      return { payload, keys: keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key] };
    });

  const cardPayload = useMemo<ShareCardPayload | null>(() => {
    if (!payload || payload.kind !== "player-compare" || hiddenKeys.length === 0) return payload;
    return { ...payload, rows: payload.rows.filter((r) => !hiddenKeys.includes(r.key)) };
  }, [payload, hiddenKeys]);

  const meta = useMemo(() => (payload ? buildShareMeta(payload, tr) : null), [payload, tr]);
  const renderKey = payload
    ? `${payload.kind}|${format}|${theme}|${tr ? "tr" : "en"}|${meta?.title ?? ""}|${hiddenKeys.join(",")}`
    : null;

  useEffect(() => {
    if (!isOpen || !cardPayload || !renderKey) return;
    let cancelled = false;
    renderShareCardBlob(cardPayload, format, theme, tr).then(
      ({ blob, dataUrl }) => {
        if (!cancelled) setRendered({ key: renderKey, blob, dataUrl, error: null });
      },
      (err) => {
        if (!cancelled) {
          setRendered({
            key: renderKey,
            blob: null,
            dataUrl: null,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [isOpen, cardPayload, format, theme, tr, renderKey]);

  const current = renderKey && rendered?.key === renderKey ? rendered : null;
  const active = current?.blob && current?.dataUrl ? { blob: current.blob, dataUrl: current.dataUrl } : null;
  const renderError = current?.error ?? null;

  const flash = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback((cur) => (cur === msg ? null : cur)), 2600);
  };

  const handleDownload = () => {
    if (!active || !meta) return;
    triggerDownload(active.blob, meta.filename);
    flash(tr ? "PNG indirildi." : "PNG downloaded.");
  };

  const handleCopyImage = async () => {
    if (!active || !meta) return;
    try {
      if (navigator.clipboard && typeof ClipboardItem !== "undefined") {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": active.blob })]);
        flash(tr ? "Görsel panoya kopyalandı." : "Image copied to clipboard.");
        return;
      }
    } catch {
      // Fallback to download below when clipboard image write is blocked
    }
    triggerDownload(active.blob, meta.filename);
    flash(tr ? "Tarayıcı görsel kopyalamayı desteklemiyor; PNG indirildi." : "Clipboard image unavailable; PNG downloaded.");
  };

  const handleCopyLink = async () => {
    if (!meta) return;
    try {
      await navigator.clipboard.writeText(meta.url);
      flash(tr ? "Bağlantı kopyalandı." : "Link copied.");
    } catch {
      flash(tr ? "Bağlantı kopyalanamadı." : "Could not copy link.");
    }
  };

  const handleInstagram = async () => {
    if (!cardPayload || !meta) return;
    let blobToShare = active?.blob ?? null;
    if (format !== "portrait") {
      setFormat("portrait");
      try {
        const res = await renderShareCardBlob(cardPayload, "portrait", theme, tr);
        blobToShare = res.blob;
      } catch {
        // Use currently rendered blob if portrait fails
      }
    }
    if (!blobToShare) return;

    const file = new File([blobToShare], meta.filename, { type: "image/png" });
    const canNativeShare =
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function" &&
      navigator.canShare({ files: [file] });

    if (canNativeShare) {
      try {
        await navigator.share({
          files: [file],
          title: meta.title,
          text: `${meta.text}\n${meta.url}`,
        });
        return;
      } catch {
        // User cancelled or native share rejected; fall through to download
      }
    }

    triggerDownload(blobToShare, meta.filename);
    try {
      await navigator.clipboard.writeText(`${meta.text}\n${meta.url}`);
      flash(
        tr
          ? "Dikey PNG indirildi ve açıklama kopyalandı. Instagram'da paylaşabilirsin."
          : "Portrait PNG downloaded and caption copied for Instagram.",
      );
    } catch {
      flash(tr ? "Dikey PNG indirildi. Instagram'da paylaşabilirsin." : "Portrait PNG downloaded for Instagram.");
    }
  };

  const openExternal = (url: string) => {
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <Modal
      isOpen={isOpen && Boolean(payload)}
      onClose={onClose}
      maxWidth="lg"
      title={tr ? "Kartı Paylaş" : "Share Card"}
      description={tr ? "Görseli indir, kopyala veya sosyal medyada paylaş." : "Download, copy, or share this card."}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SegmentedControl
            ariaLabel={tr ? "Kart boyutu" : "Card format"}
            value={format}
            onChange={(v) => setFormat(v as ShareFormat)}
            items={[
              { id: "landscape", label: tr ? "Yatay (X · Reddit)" : "Landscape (X · Reddit)" },
              { id: "portrait", label: tr ? "Dikey (Instagram)" : "Portrait (Instagram)" },
            ]}
          />
          <span className="text-xs tabular-nums text-text-muted">
            {format === "landscape" ? "1200 × 675" : "1080 × 1350"}
          </span>
        </div>

        <div className="flex items-center justify-center overflow-hidden rounded border border-border-light p-2">
          {renderError ? (
            <p className="py-8 text-center text-sm text-status-error-text">{renderError}</p>
          ) : !active ? (
            <Skeleton className="h-56 w-full" />
          ) : (
            <img
              src={active.dataUrl}
              alt={meta?.title ?? ""}
              className="w-auto max-w-full rounded object-contain shadow-sm"
              style={{ maxHeight: format === "portrait" ? 360 : 300 }}
            />
          )}
        </div>

        {payload?.kind === "player-compare" && payload.rows.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs text-text-tertiary">
              {tr ? "Kartta görünecek istatistikler (kapatmak için dokun)" : "Stats on the card (tap to switch off)"}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {payload.rows.map((r) => {
                const on = !hiddenKeys.includes(r.key);
                // Keep at least one row on the card.
                const locked = on && payload.rows.length - hiddenKeys.length <= 1;
                return (
                  <button
                    key={r.key}
                    type="button"
                    aria-pressed={on}
                    disabled={locked}
                    onClick={() => toggleRow(r.key)}
                    className={`inline-flex h-10 items-center rounded border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:cursor-not-allowed sm:h-8 ${
                      on
                        ? "border-accent-blue bg-accent-blue-50 text-accent-blue-800"
                        : "border-border-light text-text-tertiary line-through hover:text-text-primary"
                    }`}
                  >
                    {r.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Social share channels */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => meta && openExternal(buildTwitterIntentUrl(meta))}
            disabled={!meta}
            leftIcon={<BrandIcon name="x" />}
          >
            X
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleInstagram}
            disabled={!active}
            leftIcon={<BrandIcon name="instagram" />}
          >
            Instagram
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => meta && openExternal(buildRedditSubmitUrl(meta))}
            disabled={!meta}
            leftIcon={<BrandIcon name="reddit" />}
          >
            Reddit
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => meta && openExternal(buildWhatsAppShareUrl(meta))}
            disabled={!meta}
            leftIcon={<BrandIcon name="whatsapp" />}
          >
            WhatsApp
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => meta && openExternal(buildTelegramShareUrl(meta))}
            disabled={!meta}
            leftIcon={<BrandIcon name="telegram" />}
          >
            Telegram
          </Button>
        </div>

        {/* Copy / Download actions */}
        <div className="flex flex-wrap items-center gap-2 border-t border-border-light pt-3">
          <Button
            variant="primary"
            size="sm"
            onClick={handleDownload}
            disabled={!active}
            leftIcon={<Download size={14} strokeWidth={1.75} />}
          >
            {tr ? "PNG İndir" : "Download PNG"}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleCopyImage}
            disabled={!active}
            leftIcon={<Copy size={14} strokeWidth={1.75} />}
          >
            {tr ? "Görseli Kopyala" : "Copy Image"}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleCopyLink}
            disabled={!meta}
            leftIcon={<Link2 size={14} strokeWidth={1.75} />}
          >
            {tr ? "Linki Kopyala" : "Copy Link"}
          </Button>
        </div>

        {feedback && (
          <p role="status" className="flex items-center gap-1.5 text-xs text-status-success-text">
            <Check size={14} strokeWidth={2} aria-hidden="true" />
            <span>{feedback}</span>
          </p>
        )}
      </div>
    </Modal>
  );
}

interface ShareButtonProps {
  /** Called only when the user clicks Share, so payload assembly stays lazy; may load data first. */
  getPayload: () => ShareCardPayload | null | Promise<ShareCardPayload | null>;
  label?: string;
  compact?: boolean;
  iconOnly?: boolean;
  className?: string;
}

/** Compact share trigger that lazily builds the card payload and opens ShareModal. */
export function ShareButton({
  getPayload,
  label,
  compact = false,
  iconOnly = false,
  className = "",
}: ShareButtonProps) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const [payload, setPayload] = useState<ShareCardPayload | null>(null);
  const [pending, setPending] = useState(false);

  const handleOpen = async () => {
    setPending(true);
    try {
      const next = await getPayload();
      if (next) setPayload(next);
    } finally {
      setPending(false);
    }
  };

  const title = label ?? (tr ? "Paylaş" : "Share");

  return (
    <>
      {iconOnly ? (
        <button
          type="button"
          onClick={() => void handleOpen()}
          disabled={pending}
          aria-label={title}
          title={title}
          className={`inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded text-text-secondary transition-colors hover:bg-background-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:opacity-50 ${className}`}
        >
          <Share2 size={17} strokeWidth={1.75} aria-hidden="true" />
        </button>
      ) : (
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void handleOpen()}
          disabled={pending}
          leftIcon={<Share2 size={14} strokeWidth={1.75} />}
          aria-label={title}
          className={className}
        >
          {!compact && title}
        </Button>
      )}
      <ShareModal isOpen={Boolean(payload)} onClose={() => setPayload(null)} payload={payload} />
    </>
  );
}
