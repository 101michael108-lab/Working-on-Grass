"use client";

import React, { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { submitInquiry } from "@/lib/submit-inquiry";
import { track } from "@/lib/analytics";
import { HoneypotField } from "@/components/forms/honeypot-field";
import { FormSent } from "@/components/forms/form-sent";

const PAYMENT_METHODS = [
  "Card now, online",
  "EFT against an invoice",
  "Company / department purchase order",
  "Not sure yet",
];

const labelCls = "flex flex-col gap-1.5";
const spanCls = "text-[13px] font-semibold text-body-mute";
const inputCls =
  "h-[42px] rounded-[3px] border border-line-strong bg-cream px-3 font-body text-[13px] text-ink outline-none transition-colors placeholder:text-body-faint focus:border-forest";

/**
 * Captures the buyer who will not pay by card today.
 *
 * Writes to `contactFormEntries` through /api/inquiry, so the lead lands in the
 * admin Inquiries page the owners already watch, and both the enquirer's
 * acknowledgment and the `[NEW LEAD]` alert go out on the existing path.
 */
export function ReserveSeatForm({
  courseId,
  courseName,
  isWaitingList = false,
  defaultSeats = 1,
}: {
  /** The product id, so the server can read the real dates and venue. */
  courseId: string;
  courseName: string;
  isWaitingList?: boolean;
  defaultSeats?: number;
}) {
  const { toast } = useToast();
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    seats: String(defaultSeats),
    payment: PAYMENT_METHODS[isWaitingList ? 3 : 1],
    notes: "",
    website: "",
  });

  const set =
    (key: keyof typeof form) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value }));

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Phone-only is fine. Plenty of farmers would far rather be called back.
    if (!form.name.trim() || (!form.email.trim() && !form.phone.trim())) {
      toast({
        variant: "destructive",
        title: "Please add your name and a phone number or email",
        description: "So Frits can get back to you about the seat.",
      });
      return;
    }

    setSubmitting(true);
    try {
      await submitInquiry("course", {
        name: form.name,
        email: form.email,
        phone: form.phone,
        courseId,
        courseName,
        seats: form.seats,
        paymentMethod: form.payment,
        waitingList: isWaitingList,
        message: form.notes,
        website: form.website,
      });
      track("generate_lead", { currency: "ZAR", lead_type: isWaitingList ? "course_waitlist" : "course_reservation" });
      setSent(true);
    } catch (err) {
      // The server distinguishes "try again" from "this will never work";
      // passing its message through is the difference between the enquirer
      // retrying and the enquirer emailing Frits.
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Please try again, or email frits@workingongrass.co.za.";
      toast({
        variant: "destructive",
        title: "Could not send your request",
        description: message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (sent) {
    return (
      <FormSent
        title={isWaitingList ? "You're on the list" : "Request received"}
        onReset={() => {
          setSent(false);
          setForm((f) => ({ ...f, notes: "" }));
        }}
      >
        {isWaitingList
          ? "We'll be in touch the moment a seat opens up, or when the next course is scheduled."
          : "Frits will send you an invoice and hold your seat. Expect a reply within 1–2 business days."}
      </FormSent>
    );
  }

  return (
    <form onSubmit={onSubmit} className="relative flex flex-col gap-3">
      <HoneypotField value={form.website} onChange={set("website")} />

      <label className={labelCls}>
        <span className={spanCls}>Your name</span>
        <input className={inputCls} value={form.name} onChange={set("name")} autoComplete="name" required />
      </label>

      <label className={labelCls}>
        <span className={spanCls}>Email</span>
        <input
          className={inputCls}
          type="email"
          value={form.email}
          onChange={set("email")}
          autoComplete="email"
          placeholder="you@example.com"
        />
      </label>

      <label className={labelCls}>
        <span className={spanCls}>Phone</span>
        <input
          className={inputCls}
          type="tel"
          value={form.phone}
          onChange={set("phone")}
          autoComplete="tel"
          inputMode="tel"
          placeholder="082 123 4567"
        />
      </label>

      <label className={labelCls}>
        <span className={spanCls}>How many seats?</span>
        <input
          className={inputCls}
          type="number"
          min={1}
          max={30}
          value={form.seats}
          onChange={set("seats")}
          inputMode="numeric"
        />
      </label>

      {!isWaitingList && (
        <label className={labelCls}>
          <span className={spanCls}>How would you like to pay?</span>
          <select className={inputCls} value={form.payment} onChange={set("payment")}>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className={labelCls}>
        <span className={spanCls}>
          Anything else? <span className="font-normal text-body-faint">(optional)</span>
        </span>
        <textarea
          className="min-h-[76px] resize-y rounded-[3px] border border-line-strong bg-cream px-3 py-2.5 font-body text-[13px] text-ink outline-none transition-colors placeholder:text-body-faint focus:border-forest"
          value={form.notes}
          onChange={set("notes")}
          placeholder="Billing details for the invoice, dietary requirements, questions…"
        />
      </label>

      <button
        type="submit"
        disabled={submitting}
        className="mt-1 w-full rounded-[3px] bg-forest py-[13px] text-[13px] font-semibold text-ondark-bright transition-colors hover:bg-forest-dark disabled:opacity-60"
      >
        {submitting ? "Sending…" : isWaitingList ? "Add me to the waiting list" : "Request an invoice"}
      </button>
    </form>
  );
}
