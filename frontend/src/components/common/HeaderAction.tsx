import type { ReactNode } from "react";

/** Small outlined button for a page header (next to the favorite star): icon plus a label from sm up. */
export default function HeaderAction({
  icon,
  onClick,
  children,
  className = "",
}: {
  icon: ReactNode;
  onClick: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={typeof children === "string" ? children : undefined}
      aria-label={typeof children === "string" ? children : undefined}
      className={`inline-flex h-10 items-center gap-1.5 rounded border border-border bg-background-primary px-3 text-sm font-medium text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus sm:h-8 ${className}`}
    >
      {icon}
      <span className="hidden sm:inline">{children}</span>
    </button>
  );
}
