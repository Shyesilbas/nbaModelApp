import React from "react";
import { Inbox } from "lucide-react";
import { Button } from "./Button";

export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
  className?: string;
}

// Takes the place of the list or section it stands for: icon in a soft circle, title, one line, one CTA.
export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  icon,
  actionLabel,
  onAction,
  compact = false,
  className = "",
}) => {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded border border-border-light bg-background-primary text-center shadow-sm ${compact ? "px-6 py-8" : "px-6 py-12"} ${className}`.trim()}
    >
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-background-tertiary text-text-tertiary">
        {icon || <Inbox size={20} strokeWidth={1.5} />}
      </span>
      <h3 className={`mt-3 font-semibold text-text-primary ${compact ? "text-sm" : "text-base"}`}>{title}</h3>
      {description && <p className="mt-1 max-w-md text-sm text-text-secondary">{description}</p>}
      {actionLabel && onAction && (
        <div className="mt-5">
          <Button variant="secondary" size="sm" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      )}
    </div>
  );
};
