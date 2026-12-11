import { useState } from "react";

/**
 * A live score that slides in and briefly turns green when it changes, so a new basket is
 * noticed without a jump in layout. Nothing happens on first render; under reduced motion only the color fades, nothing slides.
 */
export function LiveScore({ value, className = "" }: { value: number | null | undefined; className?: string }) {
  // Previous value kept in state (adjusted during render): a change bumps `tick`, which remounts the
  // inner span and restarts its CSS animation.
  const [seen, setSeen] = useState({ value, tick: 0 });
  if (seen.value !== value) {
    setSeen({ value, tick: seen.value != null && value != null ? seen.tick + 1 : seen.tick });
  }
  return (
    <span className={`inline-block overflow-hidden align-bottom ${className}`}>
      <span key={seen.tick} className={`inline-block ${seen.tick > 0 ? "animate-score-tick" : ""}`}>
        {value ?? "-"}
      </span>
    </span>
  );
}
