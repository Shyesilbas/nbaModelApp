import React, { createContext, forwardRef, useContext } from "react";

/** "group": inside a card that groups its content; "page": in a column laid straight on the page. */
const CardGround = createContext<"none" | "group" | "page">("none");

/** Sections straight on the page: cards inside lose their surface and padding, so columns line up. */
export const PlainSections: React.FC<{ className?: string; children: React.ReactNode }> = ({ className, children }) => (
  <CardGround.Provider value="page">
    <div className={className}>{children}</div>
  </CardGround.Provider>
);

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  hoverable?: boolean;
  padding?: "none" | "sm" | "md" | "lg";
  /**
   * One card for a whole page section: cards rendered inside it lose their own edge, fill and
   * shadow, so the page reads as a single surface; the group's layout draws dividers between them.
   */
  group?: boolean;
}

export const Card = forwardRef<HTMLDivElement, CardProps>(
  (
    {
      hoverable = false,
      padding = "md",
      group = false,
      className = "",
      children,
      ...props
    },
    ref
  ) => {
    const paddingStyles = {
      none: "",
      sm: "p-3",
      md: "p-4 sm:p-5",
      lg: "p-6",
    }[padding];

    // Cards sit on the page canvas and separate by tone, so the edge stays light.
    const hoverStyles = hoverable
      ? "transition duration-150 hover:border-border hover:shadow-md cursor-pointer"
      : "";

    const ground = useContext(CardGround);
    const flat = ground !== "none";
    const surface = flat ? "" : "rounded-md border border-border-light bg-background-primary shadow-sm";

    return (
      <div ref={ref} className={`${surface} ${ground === "page" ? "" : paddingStyles} ${flat ? "" : hoverStyles} ${className}`.trim()} {...props}>
        {group ? <CardGround.Provider value="group">{children}</CardGround.Provider> : children}
      </div>
    );
  }
);

Card.displayName = "Card";
