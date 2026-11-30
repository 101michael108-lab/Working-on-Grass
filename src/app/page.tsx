import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { getSiteImages } from "@/lib/site-images";
import { getProducts } from "@/lib/products";
import { courseUrl, formatCourseDates, isCourse, upcomingCourses } from "@/lib/courses";
import { getUnitPrice } from "@/lib/pricing";
import { formatRand } from "@/lib/utils";
import type { Product } from "@/lib/types";
import ProductCard from "@/components/shop/ProductCard";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import {
  Container,
  Eyebrow,
  SectionHead,
  InlineArrowLink,
  ctaPrimary,
  ctaLight,
} from "@/components/redesign/ui";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

const WA_CONSULT =
  "https://wa.me/27782280008?text=Hi%20Frits%2C%20I%27d%20like%20to%20request%20a%20consultation.";

// This page is a server component on purpose. It used to be `"use client"`, which
// meant the hero image, the portrait and the featured products all arrived only
// after hydration + a Firestore round-trip — the LCP image did not exist in the
// initial HTML at all. Reading both collections here ships real markup instead.
export default async function Home() {
  const [siteImages, products] = await Promise.all([getSiteImages(), getProducts()]);

  // Courses are kept out of the catalogue row: they are not books or
  // instruments, and the band below gives the next one far better billing than
  // a product card would. Without this the February course would simply take
  // the first of the three slots, being first alphabetically.
  const featured: Product[] = products.filter((p) => !isCourse(p)).slice(0, 3);
  const nextCourse: Product | undefined = upcomingCourses(products)[0];

  const heroImage = siteImages.find((image) => image.id === "hero") ?? null;
  const aboutImage = siteImages.find((image) => image.id === "about-frits") ?? null;

  return (
    <div className="bg-cream">
      {/* ── HERO ─────────────────────────────────────────────── */}
      {/*
        The photograph is the hero, not an illustration beside it. Everything
        sits on the land: the statement, the actions, and the three numbers
        that back them up.

        Two scrims rather than one flat tint. A horizontal one keeps the left
        side dark enough to read long text against while the veld stays open
        on the right, and a shorter vertical one at the foot carries the
        credentials band. A single uniform overlay would have dulled the whole
        photograph to make one corner legible.
      */}
      <section className="relative isolate overflow-hidden bg-forest-bark">
        {/*
          The photograph gets its own band on a phone and becomes the backdrop
          from 721px up.

          The side scrim that makes the headline readable on a wide screen
          covers a narrow one end to end, so the "photo-led" hero arrived on a
          phone as a dark green rectangle with the veld invisible behind the
          text. Giving the picture its own band means it is actually seen, and
          the words sit on clean ground instead of on a darkened photograph.
        */}
        <div className="relative h-[clamp(186px,44vw,240px)] w-full min-[721px]:absolute min-[721px]:inset-0 min-[721px]:h-auto">
          {heroImage && (
            <Image
              src={heroImage.imageUrl}
              alt={heroImage.description || "Open veld under a clear South African sky"}
              fill
              // This is the LCP element. `priority` emits the preload; the explicit
              // fetchPriority marks the request itself as high so it isn't queued
              // behind the stylesheet and hydration chunks.
              priority
              fetchPriority="high"
              sizes="100vw"
              // Biased below centre: the top of the frame is empty sky, and the
              // grass is what the page is about.
              className="animate-slow-zoom object-cover object-[center_72%] motion-reduce:animate-none"
            />
          )}

          {/* Wide screens: dark on the left for the text, open on the right. */}
          <div
            aria-hidden
            // Light enough to stay a photograph. At 0.95/0.86 the left half
            // was effectively opaque, so the hero read as a flat green panel
            // and the page came out 54% dark green. These values keep cream
            // text above 8:1 and the body copy above 5:1, while the grass and
            // sky — the warm half of the palette — come through.
            className="absolute inset-0 hidden bg-[linear-gradient(to_right,rgba(24,32,22,0.88)_0%,rgba(24,32,22,0.7)_36%,rgba(24,32,22,0.38)_68%,rgba(24,32,22,0.14)_100%)] min-[721px]:block"
          />
          {/* Wide screens: carries the credentials band at the foot. */}
          <div
            aria-hidden
            className="absolute inset-x-0 bottom-0 hidden h-56 bg-[linear-gradient(to_top,rgba(21,34,24,0.92),transparent)] min-[721px]:block"
          />
          {/* Phones: only enough to settle the band into the ground below it. */}
          <div
            aria-hidden
            className="absolute inset-x-0 bottom-0 h-24 bg-[linear-gradient(to_top,#1D2E22,transparent)] min-[721px]:hidden"
          />

          {heroImage?.description && (
            // Sits over open sky, which the side scrim barely touches, so it
            // carries its own shadow rather than relying on the overlay.
            <span className="absolute right-[22px] top-5 z-10 font-mono text-[11px] uppercase tracking-[0.16em] text-[rgba(237,239,232,0.92)] [text-shadow:0_1px_8px_rgba(21,34,24,0.95)] min-[940px]:right-10">
              {heroImage.description}
            </span>
          )}
        </div>

        <Container className="relative z-10 flex flex-col justify-center pb-9 pt-8 min-[721px]:min-h-[clamp(480px,58vw,640px)] min-[721px]:pb-[112px] min-[721px]:pt-[clamp(52px,7vw,84px)]">
          <div className="max-w-[680px]">
            <Eyebrow tone="gold" rule className="mb-6">
              Grassland ecology · Southern Africa
            </Eyebrow>
            <h1 className="m-0 text-balance font-headline text-[clamp(31px,5.4vw,61px)] font-medium leading-[1.06] tracking-[-0.025em] text-ondark-bright">
              The trusted authority on{" "}
              {/* Held together: balancing the lines was splitting the phrase
                  across a line break, which reads as two separate things.
                  Gold rather than forest green — green type on a green
                  photograph disappears. */}
              <span className="whitespace-nowrap italic text-gold">veld &amp; pasture</span>{" "}
              management.
            </h1>
            {/* Brighter than ondark-soft: with a lighter scrim the body copy
                now crosses onto sunlit grass, and the softer tone was thinning
                out where it did. */}
            <p className="mt-6 max-w-[540px] text-[16px] leading-[1.66] text-ondark">
              Thirty years of veld assessments, rehabilitation and grazing science, put to work in
              the books, instruments and counsel that South African farmers, reserves and
              rehabilitation teams rely on. Led by ecologist Frits van Oudtshoorn.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-1 max-[560px]:flex-col max-[560px]:items-stretch max-[560px]:gap-y-2">
              {/* Cream on dark. The usual forest-green button would be a dark
                  shape on a dark photograph. */}
              <Link href="/shop" className={`${ctaLight} max-[560px]:w-full`}>
                Browse the shop
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/consulting"
                className="inline-flex min-h-[44px] items-center border-b border-[rgba(217,178,90,0.55)] text-[16px] font-semibold text-gold no-underline transition-colors hover:border-gold max-[720px]:min-h-0 max-[720px]:py-2.5"
              >
                Request a consultation
              </Link>
            </div>
            {/* The whole line is the link, not just the digits. On a phone this
                is a one-thumb action, and a 17px-tall run of text was the
                smallest target on the page. */}
            <a
              href={WA_CONSULT}
              target="_blank"
              rel="noopener noreferrer"
              className="-ml-2 mt-5 inline-flex w-fit items-center gap-2 rounded-[3px] px-2 py-2.5 text-[13px] text-ondark-mute no-underline transition-colors hover:text-ondark-soft"
            >
              <WhatsAppIcon className="h-[18px] w-[18px] shrink-0 text-[#5fb37a]" />
              <span>
                or WhatsApp Frits directly ·{" "}
                <span className="font-mono text-ondark-soft">+27 78 228 0008</span>
              </span>
            </a>
          </div>
        </Container>

        {/* The evidence, sitting on the land it was earned on.

            Pinned to the foot of the photograph on a wide screen, but left in
            the flow on a phone: stacked three rows deep it is tall enough that
            pinning it swallowed the WhatsApp line underneath. */}
        <div className="relative z-10 border-t border-[rgba(237,239,232,0.16)] bg-[rgba(21,34,24,0.55)] backdrop-blur-[2px] min-[721px]:absolute min-[721px]:inset-x-0 min-[721px]:bottom-0">
          <Container className="grid grid-cols-1 max-[720px]:gap-0 min-[721px]:grid-cols-3">
            {[
              ["30", "yr", "Hands-on veld assessment & fieldwork"],
              ["390", "", "Grass species documented across Southern Africa"],
              ["3", "", "Standard-reference books authored & in print"],
            ].map(([num, unit, label], i) => (
              <div
                key={i}
                className={`flex items-center gap-4 py-[18px] ${i > 0 ? "min-[721px]:border-l min-[721px]:border-[rgba(237,239,232,0.16)] min-[721px]:pl-[30px]" : ""} ${i < 2 ? "min-[721px]:pr-[30px]" : ""} max-[720px]:border-t max-[720px]:border-[rgba(237,239,232,0.16)] max-[720px]:py-3 max-[720px]:first:border-t-0`}
              >
                <span className="font-headline text-[31px] font-semibold leading-none text-gold">
                  {num}
                  {unit && <span className="text-[16px]">{unit}</span>}
                </span>
                <span className="text-[13px] font-medium leading-[1.45] text-ondark-soft">{label}</span>
              </div>
            ))}
          </Container>
        </div>
      </section>

      {/* ── NEXT COURSE ──────────────────────────────────────── */}
      {nextCourse && (
        <section className="border-b border-line bg-cream">
          <Container className="py-[clamp(28px,3.5vw,45px)]">
            <Link
              href={courseUrl(nextCourse)}
              className="grid grid-cols-[1fr_auto] items-center gap-7 rounded-[4px] border border-gold-border bg-gold-bg px-[clamp(20px,3vw,34px)] py-[clamp(22px,3vw,30px)] no-underline transition-colors hover:border-gold max-[740px]:grid-cols-1 max-[740px]:gap-4"
            >
              <div className="min-w-0">
                <Eyebrow tone="goldOnLight">Next course</Eyebrow>
                <h2 className="m-0 mt-2.5 font-headline text-[clamp(20px,2.6vw,31px)] font-medium leading-[1.18] tracking-[-0.015em] text-ink">
                  {nextCourse.name}
                </h2>
                <p className="m-0 mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-body">
                  <span className="font-semibold text-gold-text">
                    {formatCourseDates(nextCourse.course)}
                  </span>
                  {nextCourse.course?.venue && (
                    <>
                      <span aria-hidden className="h-[13px] w-px bg-gold-border" />
                      <span>
                        {nextCourse.course.location
                          ? `${nextCourse.course.venue}, ${nextCourse.course.location}`
                          : nextCourse.course.venue}
                      </span>
                    </>
                  )}
                  <span aria-hidden className="h-[13px] w-px bg-gold-border" />
                  <span>{formatRand(getUnitPrice(nextCourse))} per person</span>
                </p>
              </div>
              <span className={`${ctaPrimary} max-[740px]:w-full`}>
                Course details <ArrowRight className="h-4 w-4" strokeWidth={2} />
              </span>
            </Link>
          </Container>
        </section>
      )}

      {/* ── FROM THE SHOP ────────────────────────────────────── */}
      <Container className="py-[clamp(56px,7vw,90px)]">
        <div className="mb-11 flex items-end justify-between gap-5 border-b border-line pb-[22px] max-[560px]:mb-7 max-[560px]:flex-col max-[560px]:items-start max-[560px]:gap-3">
          <SectionHead eyebrow="The Catalogue" title="Books & field instruments" />
          <InlineArrowLink href="/shop">View all</InlineArrowLink>
        </div>
        <div className="grid grid-cols-1 gap-[26px] min-[560px]:grid-cols-2 min-[880px]:grid-cols-3">
          {featured.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      </Container>

      {/* ── MEET FRITS (dark band) ───────────────────────────── */}
      <section className="border-t border-line bg-forest-bark text-ondark">
        <Container>
          <div className="grid grid-cols-1 min-[940px]:grid-cols-[0.85fr_1.15fr]">
            <div className="relative min-h-[340px] overflow-hidden bg-[rgba(255,255,255,0.03)] min-[940px]:min-h-[520px] min-[940px]:border-r min-[940px]:border-[rgba(237,239,232,0.14)]">
              {aboutImage && (
                <Image
                  src={aboutImage.imageUrl}
                  alt={aboutImage.description || "Frits van Oudtshoorn"}
                  fill
                  sizes="(min-width:940px) 40vw, 100vw"
                  className="object-cover"
                />
              )}
            </div>
            <div className="flex flex-col justify-center py-[clamp(56px,7vw,90px)] min-[940px]:pl-16">
              <div className="mb-[22px] font-body text-[11px] font-bold uppercase tracking-[0.18em] text-gold">
                The Author
              </div>
              <blockquote className="m-0 mb-7 font-headline text-[clamp(20px,2.4vw,31px)] font-normal italic leading-[1.42] tracking-[-0.01em] text-ondark-bright">
                &ldquo;My goal is to bridge the gap between science and the farmer, because
                sustainable land builds resilient, profitable businesses for generations.&rdquo;
              </blockquote>
              <p className="m-0 max-w-[560px] text-[16px] leading-[1.7] text-ondark-soft">
                Frits van Oudtshoorn has spent three decades on veld assessments, rehabilitation
                projects and grazing-capacity studies across Southern Africa. He is the author of the{" "}
                <span className="font-medium text-ondark">Guide to Grasses of Southern Africa</span>{" "}
                and{" "}
                <span className="font-medium text-ondark">Veld Management: Principles &amp; Practices</span>,
                co-author of{" "}
                <span className="font-medium text-ondark">Planted Pastures and Forage Crops</span>,
                and a registered Barenbrug seed agent.
              </p>
              <div className="mt-[26px] flex flex-wrap gap-9 border-t border-[rgba(237,239,232,0.14)] pt-[26px]">
                <div>
                  <div className="font-headline text-[16px] text-ondark">MSc Nature Conservation</div>
                  <div className="mt-[3px] text-[11px] text-ondark-mute">Ecological Restoration</div>
                </div>
                <div>
                  <div className="font-headline text-[16px] text-ondark">Barenbrug SA</div>
                  <div className="mt-[3px] text-[11px] text-ondark-mute">Registered seed agent</div>
                </div>
              </div>
              <Link href="/about" className={`mt-[34px] self-start ${ctaLight}`}>
                More about Frits
                <ArrowRight className="h-[15px] w-[15px]" />
              </Link>
            </div>
          </div>
        </Container>
      </section>

      {/* ── TWO PATHS ────────────────────────────────────────── */}
      <Container className="py-[clamp(56px,7vw,90px)]">
        <SectionHead center eyebrow="Where to begin" title="How can we help you?" className="mb-11" />
        <div className="grid grid-cols-1 gap-[26px] min-[720px]:grid-cols-2">
          <div className="flex flex-col border border-line bg-cream-card p-[clamp(28px,4vw,44px)] shadow-lifted">
            <div className="mb-[22px] flex h-11 w-11 items-center justify-center rounded-[3px] bg-cream-band">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#2E4A34" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M7 20h10M10 20c5.5-2.5.42-8.5-1-11-1.42 2.5-6.5 8.5-1 11M12 9v11" /></svg>
            </div>
            <h3 className="m-0 mb-3 font-headline text-[25px] font-semibold text-ink">Need a consultation?</h3>
            <p className="m-0 mb-7 flex-grow text-[13px] leading-[1.6] text-body-soft">
              Frits works directly with farmers, game reserves and land managers, veld assessments,
              grazing-capacity studies, rehabilitation plans and grazing management, tailored to your
              specific land.
            </p>
            <div className="flex flex-wrap gap-3">
              <a href={WA_CONSULT} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-[3px] bg-forest px-[22px] py-3 text-[13px] font-semibold text-ondark-bright no-underline hover:bg-forest-dark">
                <WhatsAppIcon className="h-4 w-4" /> WhatsApp Frits
              </a>
              <Link href="/consulting" className="inline-flex items-center rounded-[3px] border border-line-strong px-[18px] py-3 text-[13px] font-semibold text-forest no-underline hover:border-forest">
                View services
              </Link>
            </div>
          </div>

          <div className="flex flex-col border border-line bg-cream-card p-[clamp(28px,4vw,44px)] shadow-lifted">
            <div className="mb-[22px] flex h-11 w-11 items-center justify-center rounded-[3px] bg-cream-band">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#2E4A34" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18M16 10a4 4 0 0 1-8 0" /></svg>
            </div>
            <h3 className="m-0 mb-3 font-headline text-[25px] font-semibold text-ink">Looking for books or tools?</h3>
            <p className="m-0 mb-7 flex-grow text-[13px] leading-[1.6] text-body-soft">
              The <span className="font-medium text-ink">Guide to Grasses</span>, Disc Pasture Meters,
              field charts and the GrassPro app, every resource Frits uses and recommends, available
              to order directly.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/shop" className="inline-flex items-center gap-2 rounded-[3px] bg-forest px-[22px] py-3 text-[13px] font-semibold text-ondark-bright no-underline hover:bg-forest-dark">
                Browse the shop
              </Link>
              <Link href="/seeds" className="inline-flex items-center rounded-[3px] border border-line-strong px-[18px] py-3 text-[13px] font-semibold text-forest no-underline hover:border-forest">
                Seed enquiries
              </Link>
            </div>
          </div>
        </div>
      </Container>
    </div>
  );
}
