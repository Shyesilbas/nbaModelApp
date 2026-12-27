import React, { useEffect, useRef } from "react";

export interface TabItem<K extends string> {
  id: K;
  label: React.ReactNode;
  icon?: React.ReactNode;
  count?: number;
  disabled?: boolean;
  /** Accessible name when the visible label is hidden (icon-only on small screens). */
  ariaLabel?: string;
}

const UNDERLINE_TAB =
  "-mb-px inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-1 py-2.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-focus disabled:cursor-not-allowed disabled:opacity-50";

const SEGMENTED_TAB =
  "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-sm px-2.5 py-1 text-sm font-medium tabular-nums transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:cursor-not-allowed disabled:opacity-50";

// The track uses the card tone: visible on the page canvas, invisible inside a card.
const SEGMENTED_TRACK = "scrollbar-none inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded bg-background-primary p-0.5";

const segmentedState = (active: boolean) =>
  active ? "bg-accent-blue-50 text-accent-blue-800" : "text-text-secondary hover:bg-background-tertiary hover:text-text-primary";

function Count({ value, active }: { value: number; active: boolean }) {
  return <span className={`tabular-nums ${active ? "text-text-secondary" : "text-text-tertiary"}`}>{value}</span>;
}

/**
 * Shared tab bar with roving tabindex and arrow-key navigation. The row never wraps: on narrow
 * screens it scrolls sideways and keeps the active tab in view.
 */
export function Tabs<K extends string>({
  items,
  activeKey,
  onChange,
  ariaLabel,
  variant = "underline",
  bordered = true,
  className = "",
}: {
  items: TabItem<K>[];
  activeKey: K;
  onChange: (key: K) => void;
  ariaLabel: string;
  variant?: "underline" | "segmented";
  /** Underline variant only: false drops the row's bottom line when the container already draws one. */
  bordered?: boolean;
  className?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const enabled = items.map((it, i) => (it.disabled ? -1 : i)).filter((i) => i !== -1);
  const activeIdx = items.findIndex((it) => it.id === activeKey);

  // A narrow row scrolls sideways: bring the active tab into view (on load, deep links and changes)
  // by moving the row itself, never the page.
  useEffect(() => {
    const el = refs.current[activeIdx];
    const row = el?.parentElement;
    if (!el || !row || row.scrollWidth <= row.clientWidth) return;
    const r = row.getBoundingClientRect();
    const b = el.getBoundingClientRect();
    if (b.left < r.left || b.right > r.right) row.scrollLeft += b.left - r.left - (r.width - b.width) / 2;
  }, [activeIdx]);

  const select = (idx: number) => {
    const item = items[idx];
    if (!item || item.disabled) return;
    onChange(item.id);
    const el = refs.current[idx];
    el?.focus();
    el?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  };

  const onKeyDown = (e: React.KeyboardEvent, idx: number) => {
    const pos = enabled.indexOf(idx);
    if (pos === -1) return;
    const next =
      e.key === "ArrowRight" ? enabled[(pos + 1) % enabled.length]
        : e.key === "ArrowLeft" ? enabled[(pos - 1 + enabled.length) % enabled.length]
          : e.key === "Home" ? enabled[0]
            : e.key === "End" ? enabled[enabled.length - 1]
              : null;
    if (next != null) {
      e.preventDefault();
      select(next);
    }
  };

  const segmented = variant === "segmented";
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`${segmented ? SEGMENTED_TRACK : `scrollbar-none flex gap-5 overflow-x-auto ${bordered ? "border-b border-border-light" : ""}`} ${className}`.trim()}
    >
      {items.map((item, idx) => {
        const active = item.id === activeKey;
        const state = segmented
          ? segmentedState(active)
          : active
            ? "border-accent-blue text-text-primary"
            : "border-transparent text-text-secondary hover:text-text-primary";
        return (
          <button
            key={item.id}
            ref={(el) => {
              refs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={item.ariaLabel}
            tabIndex={active ? 0 : -1}
            disabled={item.disabled}
            onClick={() => select(idx)}
            onKeyDown={(e) => onKeyDown(e, idx)}
            className={`${segmented ? SEGMENTED_TAB : UNDERLINE_TAB} cursor-pointer ${state}`}
          >
            {item.icon}
            {item.label}
            {item.count != null && <Count value={item.count} active={active} />}
          </button>
        );
      })}
    </div>
  );
}

/** Segmented filter or view switch (buttons with aria-pressed, not tabs). */
export function SegmentedControl<K extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  className = "",
}: {
  items: TabItem<K>[];
  value: K;
  onChange: (key: K) => void;
  ariaLabel: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={ariaLabel} className={`${SEGMENTED_TRACK} ${className}`.trim()}>
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            aria-label={item.ariaLabel}
            disabled={item.disabled}
            onClick={() => onChange(item.id)}
            className={`${SEGMENTED_TAB} cursor-pointer ${segmentedState(active)}`}
          >
            {item.icon}
            {item.label}
            {item.count != null && <Count value={item.count} active={active} />}
          </button>
        );
      })}
    </div>
  );
}
