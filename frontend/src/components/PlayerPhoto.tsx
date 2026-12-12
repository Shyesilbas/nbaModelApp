import React from "react";
import { getPlayerHeadshotUrl } from "../lib/nbaTeams";

type Props = {
  playerId: number | string;
  name: string;
  /** Image to use instead of the NBA headshot (e.g. ESPN's for players without a known NBA id). */
  src?: string | null;
  size?: number;
  frameless?: boolean;
  className?: string;
  style?: React.CSSProperties;
};

function PlayerPhotoComponent({ playerId, name, src: srcOverride, size = 44, frameless = false, className = "", style }: Props) {

  const [failedId, setFailedId] = React.useState<number | string | null>(null);
  const [loadedSrc, setLoadedSrc] = React.useState<string | null>(null);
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
        className={`flex shrink-0 items-center justify-center text-xs font-medium uppercase text-text-secondary ${
          frameless ? "" : "rounded-full bg-background-media"
        } ${className}`}
        style={{ width: size, height: size, ...style }}
        title={name}
        aria-label={name}
      >
        {initials}
      </div>
    );
  }

  // Initials sit on the disc until the photo arrives, so a slow image never looks like a broken one.
  const loaded = loadedSrc === src;
  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden ${
        frameless ? "" : "rounded-full bg-background-media ring-1 ring-border-light"
      } ${className}`}
      style={{ width: size, height: size, ...style }}
      title={name}
    >
      {!loaded && size >= 24 && (
        <span aria-hidden className="text-xs font-medium uppercase text-text-tertiary">
          {initials}
        </span>
      )}
      <img
        src={src}
        alt={name}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        // Transparent text so a broken image never spills its alt text.
        className={`absolute inset-0 h-full w-full ${frameless ? "object-contain" : "object-cover"} text-transparent transition-opacity ${loaded ? "opacity-100" : "opacity-0"}`}
        onLoad={() => setLoadedSrc(src)}
        onError={() => setFailedId(src)}
      />
    </span>
  );
}

export default React.memo(PlayerPhotoComponent);
