import React, { createContext, forwardRef, useContext } from "react";

/** True inside a card that groups its content: nested cards then render as plain sections. */
const InsideCardGroup = createContext(false);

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

    // Cards sit on the page canvas and separate by tone and shadow, so the edge stays light.
    const hoverStyles = hoverable
      ? "transition duration-150 hover:border-border hover:shadow-md cursor-pointer"
      : "";

    const flat = useContext(InsideCardGroup);
    const surface = flat ? "" : "rounded border border-border-light bg-background-primary shadow-sm";

    return (
      <div ref={ref} className={`${surface} ${paddingStyles} ${flat ? "" : hoverStyles} ${className}`.trim()} {...props}>
        {group ? <InsideCardGroup.Provider value={true}>{children}</InsideCardGroup.Provider> : children}
      </div>
    );
  }
);

Card.displayName = "Card";
