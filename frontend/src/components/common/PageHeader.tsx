import React from "react";

export interface PageHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  eyebrow?: React.ReactNode;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

// One h1 per page. No decorative icon next to the title: the title carries the page.
export const PageHeader: React.FC<PageHeaderProps> = ({ title, subtitle, eyebrow, badge, actions, className = "" }) => (
  <div className={`flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4 ${className}`.trim()}>
    <div className="min-w-0">
      {eyebrow && <p className="mb-1.5 text-sm font-medium text-text-tertiary">{eyebrow}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-semibold text-text-primary">{title}</h1>
        {badge}
      </div>
      {subtitle && <p className="mt-2 max-w-2xl text-sm text-text-secondary">{subtitle}</p>}
    </div>
    {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
  </div>
);
