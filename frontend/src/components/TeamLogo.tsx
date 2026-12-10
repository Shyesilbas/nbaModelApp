import React from "react";
import { getTeamLogoUrl, isKnownTeamAbbr } from "../lib/nbaTeams";
import { useTheme } from "../context/useTheme";

type Props = {
  abbr: string;
  name?: string | null;
  size?: number;
  className?: string;
  fallbackClassName?: string;
};

function TeamLogoComponent({ abbr, name, size = 36, className = "", fallbackClassName = "" }: Props) {
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  const [loadedSrc, setLoadedSrc] = React.useState<string | null>(null);
  const { theme } = useTheme();
  const label = name || abbr;
  const src = isKnownTeamAbbr(abbr) ? getTeamLogoUrl(abbr, size, theme === "dark") : "";
  const failed = !src || failedSrc === src;
  // Small logos have no room for the letters; they show a plain disc until the image arrives.
  const showText = size >= 28;

  if (failed) {
    return (
      <div
        className={`team-logo-fallback ${fallbackClassName} ${className}`}
        style={{ width: size, height: size }}
        aria-label={label}
        title={label}
      >
        {showText ? abbr : null}
      </div>
    );
  }

  const loaded = loadedSrc === src;
  return (
    <span
      className={`relative inline-flex items-center justify-center overflow-hidden rounded-full ${loaded ? "" : "bg-background-tertiary"} ${className}`}
      style={{ width: size, height: size }}
      title={label}
    >
      {!loaded && showText && (
        <span aria-hidden className="text-xs font-medium uppercase text-text-tertiary">
          {abbr}
        </span>
      )}
      <img
        src={src}
        alt={label}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        className={`team-logo-image absolute inset-0 h-full w-full transition-opacity ${loaded ? "opacity-100" : "opacity-0"}`}
        onLoad={() => setLoadedSrc(src)}
        onError={() => setFailedSrc(src)}
      />
    </span>
  );
}

export default React.memo(TeamLogoComponent);
