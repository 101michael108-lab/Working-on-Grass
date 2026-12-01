"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, type UseFormReturn } from "react-hook-form";
import * as z from "zod";
import { useLiveCart } from "@/context/cart-context";
import { useToast } from "@/hooks/use-toast";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useUser, useFirestore, useAuth, useDoc, useMemoFirebase } from "@/firebase";
import { serverTimestamp, doc, setDoc } from "firebase/firestore";
import { useState, useRef, useEffect } from "react";
import { signInAnonymously } from "firebase/auth";
import type { SiteSettings } from "@/lib/types";
import { ShieldCheck, User } from "lucide-react";
import { cn, formatRand } from "@/lib/utils";
import { calculateOrderShipping } from "@/lib/shipping";
import { isCourse, parseLines } from "@/lib/courses";
import { getSalePrice, getUnitPrice } from "@/lib/pricing";
import { toGaItem, track, countFunnelStep } from "@/lib/analytics";
import { Container } from "@/components/redesign/ui";

const formSchema = z
  .object({
    email: z.string().email("Please enter a valid email address"),
    firstName: z.string().min(1, "First name is required"),
    lastName: z.string().min(1, "Last name is required"),
    phone: z.string().min(7, "Phone number is required"),
    address: z.string().min(5, "Address is required"),
    city: z.string().min(2, "City is required"),
    postalCode: z.string().min(4, "Postal code is required"),
    country: z.string().min(2, "Country is required"),
    vatNumber: z.string().optional(),
    // Required-ness depends on how many course seats are in the cart, which the
    // schema cannot see. Checked in onSubmit instead.
    attendeeNames: z.string().optional(),
    billingSameAsShipping: z.boolean().default(true),
    billingFirstName: z.string().optional(),
    billingLastName: z.string().optional(),
    billingAddress: z.string().optional(),
    billingCity: z.string().optional(),
    billingPostalCode: z.string().optional(),
    billingCountry: z.string().optional(),
    agreeToTerms: z.boolean().refine((v) => v === true, { message: "You must agree to the terms" }),
  })
  .superRefine((v, ctx) => {
    if (!v.billingSameAsShipping) {
      const req: [keyof typeof v, string, number][] = [
        ["billingFirstName", "First name", 1],
        ["billingLastName", "Last name", 1],
        ["billingAddress", "Address", 5],
        ["billingCity", "City", 2],
        ["billingPostalCode", "Postal code", 4],
        ["billingCountry", "Country", 2],
      ];
      for (const [k, label, min] of req) {
        if (!String(v[k] ?? "").trim() || String(v[k]).trim().length < min) {
          ctx.addIssue({ path: [k as string], code: z.ZodIssueCode.custom, message: `${label} is required` });
        }
      }
    }
  });

type Values = z.infer<typeof formSchema>;

const INPUT =
  "h-11 w-full rounded-[3px] border border-line-strong bg-cream-card px-3.5 font-body text-[14px] text-ink outline-none placeholder:text-body-faint focus:border-forest";

function Field({
  form, name, label, type = "text", placeholder, optional, full, autoComplete, inputMode,
}: {
  form: UseFormReturn<Values>;
  name: keyof Values;
  label: string;
  type?: string;
  placeholder?: string;
  optional?: boolean;
  full?: boolean;
  /** Lets phones autofill the field (e.g. "given-name", "postal-code"). */
  autoComplete?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
}) {
  const err = form.formState.errors[name];
  return (
    <label className={cn("flex flex-col gap-1.5", full && "sm:col-span-2")}>
      <span className="text-[12px] font-semibold text-body-mute">
        {label}
        {optional && <span className="font-normal text-body-faint"> (optional)</span>}
      </span>
      <input type={type} placeholder={placeholder} autoComplete={autoComplete} inputMode={inputMode} {...form.register(name as any)} className={INPUT} />
      {err && <span className="text-[11.5px] text-destructive">{String(err.message)}</span>}
    </label>
  );
}

export default function CheckoutPage() {
  const { cartItems, isHydrated } = useLiveCart();
  const { toast } = useToast();
  const router = useRouter();
  const { user } = useUser();
  const auth = useAuth();
  const firestore = useFirestore();
  const [isProcessing, setIsProcessing] = useState(false);
  const [payfastConfig, setPayfastConfig] = useState<Record<string, string> | null>(null);
  const [payfastUrl, setPayfastUrl] = useState("");
  const payfastFormRef = useRef<HTMLFormElement>(null);

  const settingsRef = useMemoFirebase(() => doc(firestore, "settings", "public"), [firestore]);
  const { data: settings } = useDoc<Pick<SiteSettings, "storeName" | "shippingFee">>(settingsRef);

  const globalShippingFee = settings?.shippingFee ?? 150;
  const shippingFee = calculateOrderShipping(cartItems, globalShippingFee);

  // Nothing in this cart gets posted anywhere, so asking for a "delivery
  // address" reads as a mistake. The fields stay — a VAT invoice wants an
  // address on it — but they are labelled for what they are actually for.
  const hasPhysicalItems = cartItems.some((item) => !item.product.isDigital && !isCourse(item.product));
  const courseSeats = cartItems.reduce(
    (sum, item) => (isCourse(item.product) ? sum + item.quantity : sum),
    0
  );
  const subtotal = cartItems.reduce((sum, item) => sum + getUnitPrice(item.product) * item.quantity, 0);
  const savings = cartItems.reduce((sum, item) => sum + (Number(item.product.price) - getUnitPrice(item.product)) * item.quantity, 0);
  const total = subtotal + shippingFee;

  const form = useForm<Values>({
    resolver: zodResolver(formSchema),
    shouldFocusError: false,
    defaultValues: {
      email: user?.email || "",
      firstName: user?.displayName?.split(" ")[0] || "",
      lastName: user?.displayName?.split(" ")[1] || "",
      phone: "", address: "", city: "", postalCode: "", country: "South Africa",
      vatNumber: "",
      attendeeNames: "",
      billingSameAsShipping: true,
      billingFirstName: "", billingLastName: "", billingAddress: "", billingCity: "", billingPostalCode: "", billingCountry: "",
      agreeToTerms: false,
    },
  });

  const sameBilling = form.watch("billingSameAsShipping");

  useEffect(() => {
    if (user && !form.getValues().email) {
      form.reset({
        ...form.getValues(),
        email: user.email || "",
        firstName: user.displayName?.split(" ")[0] || "",
        lastName: user.displayName?.split(" ")[1] || "",
      });
    }
  }, [user, form]);

  useEffect(() => {
    if (payfastConfig && payfastFormRef.current) payfastFormRef.current.submit();
  }, [payfastConfig]);

  // Funnel step for GA4: reached checkout with a non-empty cart (once per visit).
  const beganCheckout = useRef(false);
  useEffect(() => {
    if (!isHydrated || cartItems.length === 0 || beganCheckout.current) return;
    beganCheckout.current = true;
    countFunnelStep("begin_checkout");
    track("begin_checkout", {
      currency: "ZAR",
      value: subtotal,
      items: cartItems.map(({ product, quantity }) => toGaItem(product, quantity)),
    });
  }, [isHydrated, cartItems, subtotal]);

  // Pressing Back from PayFast can restore this page from the back/forward cache
  // still showing "Proceeding to payment". Reset to the form so the buyer can retry.
  useEffect(() => {
    const onPageShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      setPayfastConfig(null);
      setIsProcessing(false);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  async function onSubmit(values: Values) {
    // A multi-seat booking without the names leaves the owner chasing them by
    // email before they can print certificates, so it is caught here rather
    // than discovered in February.
    const attendeeNames = parseLines(values.attendeeNames);
    if (courseSeats > 1 && attendeeNames.length < courseSeats) {
      form.setError("attendeeNames", {
        type: "manual",
        message: `Please list all ${courseSeats} names, one per line.`,
      });
      toast({
        variant: "destructive",
        title: "Who is attending?",
        description: `You have booked ${courseSeats} seats. We need a name for each one.`,
      });
      document.getElementById("attendeeNames")?.focus();
      return;
    }

    setIsProcessing(true);

    let effectiveUser = user;
    if (!effectiveUser) {
      try {
        const cred = await signInAnonymously(auth);
        effectiveUser = cred.user;
        await setDoc(doc(firestore, "users", effectiveUser.uid), {
          id: effectiveUser.uid,
          email: values.email,
          displayName: `${values.firstName} ${values.lastName}`,
          role: "user",
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        toast({ variant: "destructive", title: "Could not start a guest session." });
        setIsProcessing(false);
        return;
      }
    }

    const billingInfo = values.billingSameAsShipping
      ? undefined
      : {
          firstName: values.billingFirstName,
          lastName: values.billingLastName,
          address: values.billingAddress,
          city: values.billingCity,
          postalCode: values.billingPostalCode,
          country: values.billingCountry,
        };

    try {
      const idToken = await effectiveUser.getIdToken();
      const res = await fetch("/api/checkout/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({
          items: cartItems.map((item) => ({ productId: item.product.id, quantity: item.quantity })),
          shippingInfo: {
            email: values.email, firstName: values.firstName, lastName: values.lastName, phone: values.phone,
            address: values.address, city: values.city, postalCode: values.postalCode, country: values.country,
            vatNumber: values.vatNumber,
          },
          billingInfo,
          ...(attendeeNames.length ? { attendeeNames: attendeeNames.join("\n") } : {}),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        // A refused checkout is a sale lost at the final step and leaves no
        // order behind, so without this it is invisible to the owner.
        countFunnelStep("checkout_failed", data?.reason || `http_${res.status}`);
        toast({ variant: "destructive", title: "Checkout problem", description: data?.error || "Could not start payment. Please try again." });
        setIsProcessing(false);
        return;
      }

      // The step that was missing: they completed the form and are being sent
      // to PayFast. Everything lost after this point is lost at the payment
      // provider, not on this site.
      countFunnelStep("payment_started");
      // The cart is deliberately NOT cleared here: a buyer who cancels on PayFast
      // (or presses Back) must come back to their cart intact. It is cleared on
      // /checkout/success once payment has actually gone through.
      setPayfastUrl(data.payfastUrl);
      setPayfastConfig(data.payfastData);
    } catch (error: any) {
      countFunnelStep("checkout_failed", "network_error");
      toast({ variant: "destructive", title: "Uh oh!", description: error?.message || "Checkout failed." });
      setIsProcessing(false);
    }
  }

  // On a failed submit, tell the buyer what to fix (react-hook-form focuses the
  // first invalid field automatically) so they never click "Place order" and
  // wonder why nothing happened.
  function onInvalid(errors: Record<string, unknown>) {
    setIsProcessing(false);
    toast({
      variant: "destructive",
      title: "Almost there",
      description: "Please complete the highlighted fields to place your order.",
    });
    if (typeof document === "undefined") return;
    // Jump to the top-most invalid field so the buyer starts in the right place.
    const el = Object.keys(errors)
      .map((n) => document.querySelector<HTMLElement>(`[name="${n}"]`))
      .filter((e): e is HTMLElement => !!e)
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)[0];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.focus({ preventScroll: true });
    }
  }

  useEffect(() => {
    if (isHydrated && cartItems.length === 0 && !payfastConfig) router.replace("/shop");
  }, [isHydrated, cartItems.length, payfastConfig, router]);

  if (payfastConfig) {
    return (
      <div className="bg-cream">
        <Container className="flex min-h-[70vh] items-center justify-center py-16 text-center">
          <div className="w-full max-w-lg rounded-[4px] border border-line bg-cream-card p-10 shadow-lifted">
            <h1 className="m-0 font-headline text-[28px] font-semibold text-ink">Proceeding to payment</h1>
            <p className="mt-2 text-[14px] text-body-soft">You&rsquo;re being redirected to PayFast securely.</p>
            <div className="mx-auto mt-8 h-10 w-10 animate-spin rounded-full border-4 border-forest border-t-transparent" />
            <form ref={payfastFormRef} action={payfastUrl} method="post">
              {Object.entries(payfastConfig).map(([key, value]) => (
                <input key={key} type="hidden" name={key} value={value as string} />
              ))}
            </form>
          </div>
        </Container>
      </div>
    );
  }

  return (
    <div className="bg-cream">
      <Container className="pb-28 pt-[clamp(40px,5vw,56px)] min-[940px]:pb-[clamp(48px,6vw,80px)]">
        <div className="mb-3.5 font-mono text-[12px] text-gold-deep">Home / Cart / Checkout</div>
        <h1 className="m-0 mb-8 font-headline text-[clamp(30px,3.6vw,44px)] font-medium tracking-[-0.02em] text-ink">Checkout</h1>

        <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="grid grid-cols-1 items-start gap-11 min-[940px]:grid-cols-[1fr_340px]">
          {/* Left: details */}
          <div>
            {(!user || user.isAnonymous) && (
              <div className="mb-5 flex items-center gap-2.5 rounded-[3px] border border-line bg-cream-band px-4 py-3 text-[13px] text-body">
                <User className="h-4 w-4 text-forest" strokeWidth={1.6} />
                <span>
                  Checking out as a guest.{" "}
                  <Link href="/login?redirect=/checkout" className="font-semibold text-forest no-underline">Log in</Link> for faster checkout.
                </span>
              </div>
            )}

            <h2 className="m-0 mb-4 font-headline text-[19px] font-semibold text-ink">
              {hasPhysicalItems ? "Contact & delivery" : "Contact & invoice details"}
            </h2>
            {!hasPhysicalItems && (
              <p className="m-0 mb-4 text-[13px] leading-[1.55] text-body-soft">
                Nothing in this order gets posted to you. We still need an address for your VAT
                invoice.
              </p>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field form={form} name="firstName" label="First name" autoComplete="shipping given-name" />
              <Field form={form} name="lastName" label="Last name" autoComplete="shipping family-name" />
              <Field form={form} name="email" label="Email" type="email" placeholder="you@example.com" autoComplete="email" />
              <Field form={form} name="phone" label="Phone" type="tel" placeholder="+27 82 000 0000" autoComplete="tel" />
              <Field
                form={form}
                name="address"
                label={hasPhysicalItems ? "Delivery address" : "Invoice address"}
                placeholder="Street address"
                full
                autoComplete="shipping street-address"
              />
              <Field form={form} name="city" label="Town / city" autoComplete="shipping address-level2" />
              <Field form={form} name="postalCode" label="Postal code" autoComplete="shipping postal-code" inputMode="numeric" />
              <Field form={form} name="country" label="Country" full autoComplete="shipping country-name" />
              <Field form={form} name="vatNumber" label="VAT number" placeholder="e.g. 4123456789" optional full autoComplete="off" inputMode="numeric" />
            </div>

            {/* Who is actually going on the course. The buyer often isn't. */}
            {courseSeats > 0 && (
              <>
                <h2 className="m-0 mb-1.5 mt-8 font-headline text-[19px] font-semibold text-ink">
                  Who is attending?
                </h2>
                <p className="m-0 mb-3 text-[13px] leading-[1.55] text-body-soft">
                  {courseSeats > 1
                    ? `One name per line — all ${courseSeats} of them. We print these on the certificates.`
                    : "Leave this blank if the seat is for you. We print this name on the certificate."}
                </p>
                <label className="flex flex-col gap-1.5">
                  <span className="sr-only">Attendee names</span>
                  <textarea
                    id="attendeeNames"
                    rows={Math.min(Math.max(courseSeats, 2), 6)}
                    placeholder={courseSeats > 1 ? "Thandi Mokoena\nJan van Wyk" : "Thandi Mokoena"}
                    {...form.register("attendeeNames")}
                    className="w-full resize-y rounded-[3px] border border-line-strong bg-cream-card px-3.5 py-2.5 font-body text-[14px] text-ink outline-none placeholder:text-body-faint focus:border-forest"
                  />
                  {form.formState.errors.attendeeNames && (
                    <span className="text-[11.5px] text-destructive">
                      {String(form.formState.errors.attendeeNames.message)}
                    </span>
                  )}
                </label>
              </>
            )}

            {/* Billing */}
            <h2 className="m-0 mb-3 mt-8 font-headline text-[19px] font-semibold text-ink">Billing address</h2>
            <label className="flex cursor-pointer items-center gap-2.5 text-[13.5px] text-body">
              <input type="checkbox" {...form.register("billingSameAsShipping")} className="h-4 w-4 accent-[#2E4A34]" />
              {hasPhysicalItems ? "Billing address is the same as delivery" : "Billing address is the same as above"}
            </label>
            {!sameBilling && (
              <div className="mt-4 grid grid-cols-1 gap-4 rounded-[3px] border border-line bg-cream-band/60 p-4 sm:grid-cols-2">
                <Field form={form} name="billingFirstName" label="First name" autoComplete="billing given-name" />
                <Field form={form} name="billingLastName" label="Last name" autoComplete="billing family-name" />
                <Field form={form} name="billingAddress" label="Billing address" placeholder="Street address" full autoComplete="billing street-address" />
                <Field form={form} name="billingCity" label="Town / city" autoComplete="billing address-level2" />
                <Field form={form} name="billingPostalCode" label="Postal code" autoComplete="billing postal-code" inputMode="numeric" />
                <Field form={form} name="billingCountry" label="Country" full autoComplete="billing country-name" />
              </div>
            )}

            {/* Payment */}
            <h2 className="m-0 mb-4 mt-8 font-headline text-[19px] font-semibold text-ink">Payment</h2>
            <div className="flex items-center gap-3 rounded-[3px] border border-forest bg-cream-band p-4">
              <span className="h-[18px] w-[18px] rounded-full border-[5px] border-forest" />
              <div>
                <div className="text-[14px] font-semibold text-ink">PayFast — card, EFT &amp; instant EFT</div>
                <div className="text-[12px] text-body-mute">You&rsquo;ll be redirected to PayFast to complete payment securely.</div>
              </div>
            </div>

            {/* Terms */}
            <label className="mt-6 flex cursor-pointer items-start gap-2.5 text-[13px] text-body">
              <input type="checkbox" {...form.register("agreeToTerms")} className="mt-0.5 h-4 w-4 accent-[#2E4A34]" />
              <span>
                I agree to the <Link href="/terms" target="_blank" className="font-semibold text-forest">Terms &amp; Conditions</Link> and{" "}
                <Link href="/privacy" target="_blank" className="font-semibold text-forest">Privacy Policy</Link>.
              </span>
            </label>
            {form.formState.errors.agreeToTerms && (
              <span className="mt-1 block text-[11.5px] text-destructive">{String(form.formState.errors.agreeToTerms.message)}</span>
            )}
          </div>

          {/* Right: summary */}
          <div className="rounded-[4px] border border-line bg-cream-card p-[26px] shadow-lifted min-[940px]:sticky min-[940px]:top-24">
            <h2 className="m-0 mb-[18px] font-headline text-[19px] font-semibold text-ink">Order summary</h2>
            {cartItems.map(({ product, quantity }) => (
              <div key={product.id} className="flex justify-between gap-3 py-[7px] text-[13px]">
                <span className="text-ink">{quantity} × {product.name}</span>
                {getSalePrice(product) !== null ? (
                  <span className="flex items-baseline gap-1.5 whitespace-nowrap">
                    <span className="sr-only">Regular price </span>
                    <s className="text-[12px] text-body-faint">{formatRand(product.price * quantity)}</s>
                    <span className="font-semibold text-sale">{formatRand(getUnitPrice(product) * quantity)}</span>
                  </span>
                ) : (
                  <span className="whitespace-nowrap font-semibold text-ink">{formatRand(product.price * quantity)}</span>
                )}
              </div>
            ))}
            <div className="mt-2.5 border-t border-line pt-3">
              <div className="flex justify-between py-1.5 text-[14px] text-body-soft"><span>Subtotal</span><span className="font-semibold text-ink">{formatRand(subtotal)}</span></div>
              <div className="flex justify-between py-1.5 text-[14px] text-body-soft"><span>Delivery</span><span className="font-semibold text-ink">{shippingFee === 0 ? "Free" : formatRand(shippingFee)}</span></div>
              <div className="mt-2 flex justify-between border-t border-line pt-3 text-[17px] font-bold text-ink"><span>Total</span><span>{formatRand(total)}</span></div>
              <span className="text-[11px] text-body-faint">Incl. VAT</span>
              {savings > 0 && (
                <div className="mt-3 rounded-[2px] border border-sale-border bg-sale-bg px-3 py-2 text-center text-[12.5px] font-semibold text-sale">
                  You&rsquo;re saving {formatRand(savings)} on sale items
                </div>
              )}
            </div>
            {/* Desktop CTA lives in the sticky summary; mobile uses the bar below. */}
            <div className="hidden min-[940px]:block">
              <button
                type="submit"
                disabled={isProcessing}
                className="mt-5 h-[50px] w-full rounded-[3px] bg-forest font-body text-[14.5px] font-semibold text-ondark-bright transition-colors hover:bg-forest-dark disabled:opacity-60"
              >
                {isProcessing ? "Processing…" : "Place order"}
              </button>
              <div className="mt-3.5 flex items-center justify-center gap-2 text-[11.5px] text-body-faint">
                <ShieldCheck className="h-3.5 w-3.5 text-forest" strokeWidth={1.6} /> Secure checkout with PayFast
              </div>
            </div>
          </div>

          {/* Persistent mobile place-order bar — always reachable, no hunting. */}
          <div className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-3 border-t border-line bg-cream-card px-[22px] py-3 shadow-[0_-2px_10px_rgba(27,42,30,0.06)] min-[940px]:hidden">
            <div className="flex flex-col leading-tight">
              <span className="text-[11px] text-body-faint">Total incl. VAT</span>
              <span className="font-body text-[18px] font-bold text-ink">{formatRand(total)}</span>
            </div>
            <button
              type="submit"
              disabled={isProcessing}
              className="h-[46px] w-[200px] rounded-[3px] bg-forest font-body text-[14.5px] font-semibold text-ondark-bright transition-colors hover:bg-forest-dark disabled:opacity-60"
            >
              {isProcessing ? "Processing…" : "Place order"}
            </button>
          </div>
        </form>
      </Container>
    </div>
  );
}
