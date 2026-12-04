"use client";

import React, { useEffect, useState } from "react";

/**
 * A slim price-and-button bar pinned to the bottom of a phone screen.
 *
 * On a phone the course page is one long column, and the booking panel comes
 * after the description, the daily programme and the flyer: a couple of
 * thousand pixels down. This keeps "Book a seat" a thumb away the whole time,
 * and steps aside whenever the real panel is on screen so the two never sit
 * on top of each other. Wide screens have the panel in the sidebar already.
 */
export function MobileBookingBar({
  targetId,
  price,
  note,
  cta,
}: {
  /** id of the booking panel the button scrolls to. */
  targetId: string;
  price: string;
  /** e.g. "per person · 5 seats left". */
  note: string;
  cta: string;
}) {
  // Starts hidden so the server render and a phone that lands on the panel
  // (a #book link) never flash the bar.
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const target = document.getElementById(targetId);
    if (!target || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(!entry.isIntersecting),
      { threshold: 0 }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [targetId]);

  const goToPanel = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const target = document.getElementById(targetId);
    if (!target) return;
    e.preventDefault();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };

  return (
    <div
      aria-hidden={!visible}
      className={`fixed inset-x-0 bottom-0 z-40 border-t border-line-strong bg-cream-card shadow-[0_-6px_20px_rgba(23,38,27,0.12)] transition-transform duration-300 motion-reduce:transition-none min-[881px]:hidden ${
        visible ? "translate-y-0" : "pointer-events-none translate-y-full"
      }`}
    >
      <div className="mx-auto flex max-w-[640px] items-center gap-4 px-4 pb-[max(10px,env(safe-area-inset-bottom))] pt-2.5">
        <div className="min-w-0 flex-1">
          <div className="font-headline text-[20px] font-semibold leading-tight text-ink">{price}</div>
          <div className="truncate text-[11px] text-body-faint">{note}</div>
        </div>
        <a
          href={`#${targetId}`}
          onClick={goToPanel}
          tabIndex={visible ? 0 : -1}
          className="flex min-h-[44px] shrink-0 items-center rounded-[3px] bg-forest px-5 text-[16px] font-semibold text-ondark-bright no-underline"
        >
          {cta}
        </a>
      </div>
    </div>
  );
}
