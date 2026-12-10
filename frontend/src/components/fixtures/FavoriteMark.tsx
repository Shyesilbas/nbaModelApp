import { Star } from "lucide-react";
import { useLanguage } from "../../context/useLanguage";
import { useFavorites } from "../../lib/favorites";

/** Small filled star after a team name when the signed-in user follows that team. */
export function FavoriteMark({ abbr }: { abbr: string }) {
  const { language } = useLanguage();
  const fav = useFavorites();
  if (!fav.isFavorite("team", abbr)) return null;
  const label = language === "tr" ? "Favori takım" : "Favorite team";
  return (
    <Star
      size={14}
      strokeWidth={1.5}
      className="inline-block shrink-0 fill-current align-text-top text-accent-blue"
      aria-label={label}
      role="img"
    />
  );
}
