"use client";

import React, { useState } from "react";
import Link from "next/link";
import type { Product } from "@/lib/types";
import { useCart } from "@/context/cart-context";
import { getSalePrice, getUnitPrice } from "@/lib/pricing";
import { formatRand } from "@/lib/utils";
import { seatAvailability } from "@/lib/courses";
import { cn } from "@/lib/utils";
import { ReserveSeatForm } from "@/components/training/ReserveSeatForm";

/**
 * The booking panel on a course page.
 *
 * Two doors on purpose. "Book a seat" is the existing shop path and takes the
 * money now. "Reserve a seat" exists because a R4 250 course is routinely paid
 * for by a farm or a department against an invoice, and a single pay-now button
 * sends every one of those buyers away without so much as a name. Once the
 * course is full the same form becomes the waiting list, which is the list
 * worth having when the next course is announced.
 */
export function CourseBooking({ course }: { course: Product }) {
  const { addToCart } = useCart();
  const [seats, setSeats] = useState(1);
  const [showReserve, setShowReserve] = useState(false);

  const { seatsLeft, isSoldOut, label: seatLabel } = seatAvailability(course.stock);
  const unitPrice = getUnitPrice(course);
  const salePrice = getSalePrice(course);
  const maxSeats = Math.min(seatsLeft, 10);

  return (
    <aside className="self-start rounded-[4px] border border-line-strong bg-cream-card p-[18px]">
      <div className="font-headline text-[32px] font-semibold leading-none text-ink">
        {formatRand(unitPrice)}
      </div>
      <p className="mt-1.5 text-[12px] text-body-faint">per person, VAT included</p>

      {salePrice !== null && (
        <p className="mt-2 text-[13px] text-body-soft">
          <s className="text-body-faint">{formatRand(Number(course.price))}</s>{" "}
          <span className="font-semibold text-sale">Early-bird rate</span>
        </p>
      )}

      {seatLabel && (
        <p
          className={cn(
            "mt-3 inline-flex items-center gap-2 rounded-full border px-3 py-1 font-mono text-[11.5px] font-semibold tracking-[0.04em]",
            isSoldOut
              ? "border-line-strong bg-cream-band text-body-mute"
              : "border-stock-border bg-stock-bg text-stock"
          )}
        >
          {!isSoldOut && <span className="block h-1.5 w-1.5 rounded-full bg-stock" />}
          {seatLabel}
        </p>
      )}

      {!isSoldOut && (
        <>
          <label className="mt-4 flex items-center justify-between gap-3">
            <span className="text-[12.5px] font-semibold text-body-mute">Seats</span>
            <select
              id="course-seats"
              value={seats}
              onChange={(e) => setSeats(Number(e.target.value))}
              className="h-10 min-w-[82px] rounded-[3px] border border-line-strong bg-cream-card px-2.5 font-body text-[14px] text-ink outline-none focus:border-forest"
            >
              {Array.from({ length: Math.max(1, maxSeats) }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={() => addToCart(course, seats)}
            className="mt-3 w-full rounded-[3px] bg-forest py-[13px] text-[14px] font-semibold text-ondark-bright transition-colors hover:bg-forest-dark"
          >
            {seats > 1 ? `Book ${seats} seats` : "Book a seat"}
          </button>
        </>
      )}

      <button
        type="button"
        onClick={() => setShowReserve((v) => !v)}
        aria-expanded={showReserve}
        aria-controls="reserve-seat-panel"
        className={cn(
          "w-full rounded-[3px] border border-line-strong py-[13px] text-[14px] font-semibold text-forest transition-colors hover:border-forest",
          isSoldOut ? "mt-4" : "mt-2.5"
        )}
      >
        {isSoldOut ? "Join the waiting list" : "Reserve a seat / request an invoice"}
      </button>

      {showReserve && (
        <div id="reserve-seat-panel" className="mt-4 border-t border-line pt-4">
          <ReserveSeatForm
            courseName={course.name}
            isWaitingList={isSoldOut}
            defaultSeats={seats}
          />
        </div>
      )}

      {!showReserve && (
        <p className="mt-3 text-center text-[11.5px] leading-[1.5] text-body-faint">
          {isSoldOut ? (
            <>Tell us you want a seat and you&rsquo;ll be first to hear about a cancellation or the next course.</>
          ) : (
            <>
              Secure card payment via PayFast. Your VAT invoice and joining instructions are emailed to
              you as soon as payment clears.
            </>
          )}
        </p>
      )}

      <p className="mt-3 border-t border-line pt-3 text-center text-[11.5px] text-body-faint">
        <Link href="/terms#course-bookings" className="text-body-mute underline-offset-2 hover:underline">
          Booking, cancellation &amp; refund terms
        </Link>
      </p>
    </aside>
  );
}
