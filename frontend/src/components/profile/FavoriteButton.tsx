import { Star } from "lucide-react";
import { useLanguage } from "../../context/useLanguage";
import { toggleFavorite, useFavorites, type FavoriteKind } from "../../lib/favorites";

/** Star toggle for a player or team; signed-out users get the sign-in window. */
export default function FavoriteButton({
  kind,
  refId,
  name,
  iconOnly = false,
  className = "",
}: {
  kind: FavoriteKind;
  refId: string | number;
  name: string;
  iconOnly?: boolean;
  className?: string;
}) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const fav = useFavorites();
  const on = fav.isFavorite(kind, refId);
  const label = on ? (tr ? "Favorilerden çıkar" : "Remove from favorites") : tr ? "Favorilere ekle" : "Add to favorites";

  if (iconOnly) {
    return (
      <button
        type="button"
        aria-pressed={on}
        aria-label={`${label}: ${name}`}
        title={label}
        onClick={(e) => {
          e.stopPropagation();
          void toggleFavorite(kind, refId, name);
        }}
        className={`inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded transition-colors hover:bg-background-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus ${
          on ? "text-accent-blue" : "text-text-secondary hover:text-text-primary"
        } ${className}`}
      >
        <Star size={18} strokeWidth={1.75} className={on ? "fill-current" : ""} aria-hidden />
      </button>
    );
  }

  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={`${label}: ${name}`}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        void toggleFavorite(kind, refId, name);
      }}
      className={`inline-flex h-10 items-center gap-1.5 rounded border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus sm:h-8 ${
        on
          ? "border-accent-blue bg-accent-blue-50 text-accent-blue-800"
          : "border-border bg-background-primary text-text-secondary hover:text-text-primary"
      } ${className}`}
    >
      <Star size={16} strokeWidth={1.5} className={on ? "fill-current" : ""} aria-hidden />
      <span className="hidden sm:inline">{on ? (tr ? "Favoride" : "Favorite") : tr ? "Favori" : "Favorite"}</span>
    </button>
  );
}
