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
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

/**
 * The booking panel on a course page.
 *
 * Two doors on purpose. "Book a seat" is the existing shop path and takes the
 * money now. "Reserve a seat" exists because a R4 250 course is routinely paid
 * for by a farm or a department against an invoice, and a single pay-now button
 * sends every one of those buyers away without so much as a name. Once the
 * course is full the same form becomes the waiting list.
 *
 * The reserve form opens in a dialog rather than expanding in place: inline, it
 * roughly tripled the height of the panel and pushed the whole page down under
 * the reader, which is a bad trade for a form most visitors will not open.
 */
export function CourseBooking({ course }: { course: Product }) {
  const { addToCart } = useCart();
  const [seats, setSeats] = useState(1);
  const [reserveOpen, setReserveOpen] = useState(false);

  const { seatsLeft, isSoldOut, label: seatLabel } = seatAvailability(course.stock);
  const unitPrice = getUnitPrice(course);
  const salePrice = getSalePrice(course);
  const maxSeats = Math.min(seatsLeft, 10);

  return (
    <aside className="self-start rounded-[4px] border border-line-strong bg-cream-card p-[18px]">
      <div className="font-headline text-[31px] font-semibold leading-none text-ink">
        {formatRand(unitPrice)}
      </div>
      <p className="mt-1.5 text-[11px] text-body-faint">per person, VAT included</p>

      {salePrice !== null && (
        <p className="mt-2 text-[13px] text-body-soft">
          <s className="text-body-faint">{formatRand(Number(course.price))}</s>{" "}
          <span className="font-semibold text-sale">Early-bird rate</span>
        </p>
      )}

      {seatLabel && (
        <p
          className={cn(
            "mt-3 inline-flex items-center gap-2 rounded-full border px-3 py-1 font-mono text-[11px] font-semibold tracking-[0.04em]",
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
            <span className="text-[13px] font-semibold text-body-mute">Seats</span>
            <select
              id="course-seats"
              value={seats}
              onChange={(e) => setSeats(Number(e.target.value))}
              className="h-11 min-w-[82px] rounded-[3px] border border-line-strong bg-cream-card px-2.5 font-body text-[16px] text-ink outline-none focus:border-forest"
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
            className="mt-3 min-h-[44px] w-full rounded-[3px] bg-forest py-[13px] text-[16px] font-semibold text-ondark-bright transition-colors hover:bg-forest-dark"
          >
            {seats > 1 ? `Book ${seats} seats` : "Book a seat"}
          </button>
        </>
      )}

      <button
        type="button"
        onClick={() => setReserveOpen(true)}
        className={cn(
          "min-h-[44px] w-full rounded-[3px] border border-line-strong py-[13px] text-[16px] font-semibold text-forest transition-colors hover:border-forest",
          isSoldOut ? "mt-4" : "mt-2.5"
        )}
      >
        {isSoldOut ? "Join the waiting list" : "Reserve a seat / request an invoice"}
      </button>

      <p className="mt-3 text-center text-[11px] leading-[1.5] text-body-faint">
        {isSoldOut ? (
          <>Tell us you want a seat and you&rsquo;ll be first to hear about a cancellation or the next course.</>
        ) : (
          <>
            Secure card payment via PayFast. Your booking confirmation and VAT invoice are emailed to
            you as soon as payment clears.
          </>
        )}
      </p>

      <p className="mt-3 border-t border-line pt-3 text-center text-[11px] text-body-faint">
        <Link href="/terms#course-bookings" className="text-body-mute underline-offset-2 hover:underline">
          Booking, cancellation &amp; refund terms
        </Link>
      </p>

      <Dialog open={reserveOpen} onOpenChange={setReserveOpen}>
        <DialogContent className="max-h-[88vh] overflow-y-auto rounded-[4px] border-line-strong bg-cream-card sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle className="font-headline text-[20px] font-semibold text-ink">
              {isSoldOut ? "Join the waiting list" : "Reserve a seat"}
            </DialogTitle>
            <DialogDescription className="text-[13px] leading-[1.55] text-body-soft">
              {isSoldOut
                ? `${course.name} is fully booked. Leave your details and you will hear first about a cancellation or the next course.`
                : `${course.name}. Frits will send you an invoice and hold your seat — no payment now.`}
            </DialogDescription>
          </DialogHeader>
          {/* The form keeps its own confirmation rather than the dialog closing
              on submit: closing instantly would take the only acknowledgement
              the enquirer gets away with it. */}
          <ReserveSeatForm
            courseId={course.id}
            courseName={course.name}
            isWaitingList={isSoldOut}
            defaultSeats={seats}
          />
        </DialogContent>
      </Dialog>
    </aside>
  );
}
