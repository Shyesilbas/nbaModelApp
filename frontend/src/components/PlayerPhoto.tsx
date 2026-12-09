import React from "react";
import { getPlayerHeadshotUrl } from "../lib/nbaTeams";

type Props = {
  playerId: number | string;
  name: string;
  /** Image to use instead of the NBA headshot (e.g. ESPN's for players without a known NBA id). */
  src?: string | null;
  size?: number;
  className?: string;
  style?: React.CSSProperties;
};

function PlayerPhotoComponent({ playerId, name, src: srcOverride, size = 44, className = "", style }: Props) {

  const [failedId, setFailedId] = React.useState<number | string | null>(null);
  const src = srcOverride || getPlayerHeadshotUrl(playerId);
  const failed = (!playerId && !srcOverride) || failedId === src;
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("");

  if (failed) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center rounded-full bg-background-media text-xs font-medium uppercase text-text-secondary ${className}`}
        style={{ width: size, height: size, ...style }}
        title={name}
        aria-label={name}
      >
        {initials}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      title={name}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      style={{ width: size, height: size, ...style }}
      // Fixed box and transparent text so a slow or broken image never spills its alt text.
      className={`shrink-0 overflow-hidden rounded-full bg-background-media object-cover text-transparent ring-1 ring-border-light ${className}`}

      onError={() => setFailedId(src)}
    />
  );
}

export default React.memo(PlayerPhotoComponent);
