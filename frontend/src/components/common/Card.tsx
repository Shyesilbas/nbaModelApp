import React, { forwardRef } from "react";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  hoverable?: boolean;
  padding?: "none" | "sm" | "md" | "lg";
}

export const Card = forwardRef<HTMLDivElement, CardProps>(
  (
    {
      hoverable = false,
      padding = "md",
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

    return (
      <div
        ref={ref}
        className={`rounded border border-border-light bg-background-primary shadow-sm ${paddingStyles} ${hoverStyles} ${className}`.trim()}
        {...props}
      >
        {children}
      </div>
    );
  }
);

Card.displayName = "Card";
