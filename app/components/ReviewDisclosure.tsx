"use client";

import {useEffect, useRef, type ReactNode} from "react";

// Only for floating menus. Normal inline disclosures stay open while reading.
export function ReviewDisclosure({children}:{children:ReactNode}) {
  const panel = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const details = panel.current;
    if (!details) return;
    const dismiss = (event:Event) => {
      if (details.open && event.target instanceof Node && !details.contains(event.target)) details.open = false;
    };
    const escape = (event:KeyboardEvent) => {
      if (event.key !== "Escape" || !details.open || event.defaultPrevented) return;
      event.preventDefault();
      details.open = false;
      details.querySelector("summary")?.focus({preventScroll:true});
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  return <details ref={panel}>{children}</details>;
}
