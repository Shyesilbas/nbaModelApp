import React from "react";
import { useLanguage } from "../../context/useLanguage";

interface FormDotsProps {
  form: ("W" | "L")[];
  className?: string;
}

/** Last five results, oldest to newest (the rightmost dot is the most recent game). */
export const FormDots: React.FC<FormDotsProps> = ({ form, className = "" }) => {
  const { language } = useLanguage();
  const tr = language === "tr";
  if (form.length === 0) return null;
  const wins = form.filter((r) => r === "W").length;
  const sequence = form
    .map((r) => (r === "W" ? (tr ? "G" : "W") : tr ? "M" : "L"))
    .join("-");
  const label = tr
    ? `Son ${form.length} maç (${sequence}): ${wins} galibiyet, ${form.length - wins} mağlubiyet · altı çizili nokta son maç`
    : `Last ${form.length} games (${sequence}): ${wins} wins, ${form.length - wins} losses · underlined dot is most recent`;
  const shortLabel = tr ? `Son ${form.length}` : `Last ${form.length}`;

  return (
    <span
      className={`inline-flex items-center gap-1.5 ${className}`}
      role="img"
      aria-label={label}
      title={label}
    >
      <span className="text-xs font-normal text-text-tertiary">{shortLabel}</span>
      <span className="inline-flex items-center gap-1.5">
        {form.map((res, i) => {
          const isLatest = i === form.length - 1;
          return (
            <span
              key={i}
              className="relative inline-flex items-center justify-center"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  res === "W" ? "bg-status-success" : "bg-status-error"
                }`}
              />
              {isLatest && (
                <span
                  aria-hidden="true"
                  className="absolute top-full mt-0.5 h-0.5 w-2 rounded-full bg-text-primary"
                />
              )}
            </span>
          );
        })}
      </span>
    </span>
  );
};
