import { useEffect, useState } from "react";
import { ImageOff } from "lucide-react";
import { useLanguage } from "../../context/useLanguage";
import { clearShareParam, loadSharedCard, shareIdFromUrl, type SharedCard } from "../../lib/shareCard/shareLink";
import { Button } from "./Button";
import { EmptyState } from "./EmptyState";
import { Modal } from "./Modal";
import { Skeleton } from "./Skeleton";

/**
 * Opens when the app is reached from a short share link (`?share=<id>`): the shared card, who shared
 * it, and one line on what the site offers, for people who arrive here for the first time.
 */
export function SharedCardModal() {
  const { language } = useLanguage();
  const tr = language === "tr";
  const [id] = useState(shareIdFromUrl);
  const [open, setOpen] = useState(Boolean(id));
  const [result, setResult] = useState<{ card?: SharedCard; error?: string } | null>(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    loadSharedCard(id).then(
      (card) => !cancelled && setResult({ card }),
      (e: Error) => !cancelled && setResult({ error: e.message }),
    );
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (!id) return null;
  const close = () => {
    setOpen(false);
    clearShareParam();
  };
  const card = result?.card;
  const title = card?.sharer
    ? tr
      ? `${card.sharer} bu kartı paylaştı`
      : `${card.sharer} shared this card`
    : tr
      ? "Paylaşılan kart"
      : "Shared card";

  return (
    <Modal isOpen={open} onClose={close} maxWidth="lg" title={title} description={card?.title}>
      <div className="space-y-4">
        {!result ? (
          <Skeleton className="aspect-video w-full" />
        ) : !card ? (
          <EmptyState
            compact
            icon={<ImageOff size={20} strokeWidth={1.5} />}
            title={tr ? "Bu paylaşım bulunamadı" : "This share was not found"}
            description={
              tr ? "Paylaşımlar 30 gün saklanır; bu linkin süresi dolmuş olabilir." : "Shares are kept for 30 days; this link may have expired."
            }
          />
        ) : (
          <>
            <img
              src={card.image}
              alt={card.title}
              width={1200}
              height={675}
              className="aspect-video w-full rounded border border-border-light object-contain"
            />
            {card.text && <p className="text-sm text-text-secondary">{card.text}</p>}
          </>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-light pt-3">
          <p className="text-sm text-text-tertiary">
            {tr
              ? "nbamodel.app: NBA maç ve oyuncu tahminleri, canlı skorlar ve ücretsiz tahmin oyunları."
              : "nbamodel.app: NBA game and player forecasts, live scores and free prediction games."}
          </p>
          <Button variant="primary" size="sm" onClick={close}>
            {tr ? "Siteyi keşfet" : "Explore the site"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
