import { useEffect } from "react";

let activeLockCount = 0;
let savedScrollY = 0;
let savedBodyStyle: {
  position: string;
  top: string;
  left: string;
  right: string;
  width: string;
  overflow: string;
} | null = null;
let savedHtmlOverflow = "";

function lockPageScroll() {
  if (activeLockCount === 0) {
    savedScrollY = window.scrollY || window.pageYOffset || 0;
    savedHtmlOverflow = document.documentElement.style.overflow;
    savedBodyStyle = {
      position: document.body.style.position,
      top: document.body.style.top,
      left: document.body.style.left,
      right: document.body.style.right,
      width: document.body.style.width,
      overflow: document.body.style.overflow,
    };
    document.body.style.position = "fixed";
    document.body.style.top = `-${savedScrollY}px`;
    document.body.style.left = "0";
    document.body.style.right = "0";
    document.body.style.width = "100%";
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
  }
  activeLockCount += 1;
}

function unlockPageScroll() {
  if (activeLockCount <= 0) return;
  activeLockCount -= 1;
  if (activeLockCount === 0) {
    const restoreY = savedScrollY;
    if (savedBodyStyle) {
      document.body.style.position = savedBodyStyle.position;
      document.body.style.top = savedBodyStyle.top;
      document.body.style.left = savedBodyStyle.left;
      document.body.style.right = savedBodyStyle.right;
      document.body.style.width = savedBodyStyle.width;
      document.body.style.overflow = savedBodyStyle.overflow;
    }
    document.documentElement.style.overflow = savedHtmlOverflow;
    savedBodyStyle = null;
    window.scrollTo(0, restoreY);
  }
}

/**
 * Reference-counted scroll lock that preserves exact scroll position without
 * shifting fixed headers, plus Escape-to-close handling.
 */
export function useModalScrollLock(active: boolean, onClose: () => void) {
  useEffect(() => {
    if (!active) return;
    lockPageScroll();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      unlockPageScroll();
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [active, onClose]);
}
