import { useEffect, useRef, type RefObject } from "react";

/**
 * Closes an open menu on a press or focus outside `wrapRef` and on Escape; Escape also returns
 * focus to the menu's trigger (the wrapper's first button).
 */
export function useDismiss(open: boolean, wrapRef: RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: Event) => {
      if (!wrapRef.current?.contains(e.target as Node)) close.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      close.current();
      wrapRef.current?.querySelector("button")?.focus();
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("focusin", onOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("focusin", onOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, wrapRef]);
}
