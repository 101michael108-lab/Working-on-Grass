import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { MapPin, UserRound, Award, FileText, ImageIcon, ArrowUpRight } from 'lucide-react';
import { Container } from '@/components/redesign/ui';
import { CourseBooking } from '@/components/training/CourseBooking';
import { MobileBookingBar } from '@/components/training/MobileBookingBar';
import { getProduct, getProducts } from '@/lib/products';
import { getSiteImages } from '@/lib/site-images';
import { extractProductId } from '@/lib/utils';
import { getUnitPrice } from '@/lib/pricing';
import { formatRand } from '@/lib/utils';
import {
  courseUrl,
  formatCourseDates,
  formatCourseDatesShort,
  hasCourseFinished,
  isCourse,
  seatAvailability,
} from '@/lib/courses';
import type { Product } from '@/lib/types';

interface Props {
  params: Promise<{ id: string }>;
}

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://workingongrass.co.za';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const product = await getProduct(extractProductId(id));

  if (product === null) return { title: 'Course not found' };
  if (!product) return { title: 'Training' };

  const dates = formatCourseDates(product.course);
  const path = courseUrl(product);
  const description =
    `${dates ? `${dates}. ` : ''}${product.description ?? ''}`.trim().slice(0, 160) ||
    'A training course presented by Working on Grass.';

  return {
    title: { absolute: `${product.name} | Working on Grass` },
    description,
    alternates: { canonical: path },
    openGraph: {
      title: product.name,
      description,
      type: 'website',
      url: `${SITE_URL}${path}`,
      images: product.images?.[0] ? [{ url: product.images[0], alt: product.name }] : undefined,
    },
  };
}

/** Product bodies are plain text; blank lines separate paragraphs. */
function Prose({ text }: { text: string }) {
  const paragraphs = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return (
    <>
      {paragraphs.map((p, i) => (
        <p key={i} className="m-0 mb-4 font-headline text-[16px] leading-[1.72] text-[#33382F]">
          {p}
        </p>
      ))}
    </>
  );
}

function Heading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="m-0 mb-4 font-headline text-[25px] font-medium tracking-[-0.015em] text-ink">
      {children}
    </h2>
  );
}

/** A reference strip, not a spec table: the facts you check before committing. */
function AtAGlance({ course }: { course: NonNullable<Product['course']> }) {
  const items = [
    course.venue && {
      icon: MapPin,
      label: 'Where',
      value: course.location ? `${course.venue}, ${course.location}` : course.venue,
      href: course.mapUrl,
      hrefLabel: 'Directions on Google Maps',
    },
    course.presenter && { icon: UserRound, label: 'Presented by', value: course.presenter },
    course.certificate && { icon: Award, label: 'On completion', value: course.certificate },
  ].filter(Boolean) as Array<{
    icon: typeof MapPin;
    label: string;
    value: string;
    href?: string;
    hrefLabel?: string;
  }>;

  if (!items.length) return null;

  return (
    <section className="border-b border-line bg-cream-band">
      <Container className="grid grid-cols-3 gap-0 max-[760px]:grid-cols-1">
        {items.map(({ icon: Icon, label, value, href, hrefLabel }, i) => (
          <div
            key={label}
            className={`flex items-start gap-3.5 py-[22px] ${
              i > 0 ? 'min-[761px]:border-l min-[761px]:border-line min-[761px]:pl-7' : ''
            } ${i < items.length - 1 ? 'min-[761px]:pr-7' : ''} max-[760px]:border-t max-[760px]:border-line max-[760px]:first:border-t-0`}
          >
            <Icon className="mt-0.5 h-[18px] w-[18px] shrink-0 text-gold-deep" strokeWidth={1.6} />
            <div className="min-w-0">
              <span className="block font-mono text-[11px] uppercase tracking-[0.12em] text-body-faint">
                {label}
              </span>
              <span className="mt-1 block text-[16px] font-semibold leading-[1.45] text-ink">
                {value}
              </span>
              {href && (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-1 text-[13px] font-semibold text-forest underline decoration-[rgba(47,74,52,0.35)] underline-offset-[3px] hover:decoration-forest"
                >
                  {hrefLabel}
                  <ArrowUpRight aria-hidden className="h-3.5 w-3.5" strokeWidth={2} />
                </a>
              )}
            </div>
          </div>
        ))}
      </Container>
    </section>
  );
}

function List({ title, items, tone }: { title: string; items: string[]; tone: 'in' | 'out' }) {
  if (!items.length) return null;
  return (
    <div>
      <h3 className="m-0 mb-2.5 font-headline text-[16px] font-semibold text-ink">{title}</h3>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {items.map((item) => (
          <li key={item} className="grid grid-cols-[16px_1fr] items-start gap-2.5 text-[16px] leading-[1.55] text-body">
            <span
              aria-hidden
              className={
                tone === 'in'
                  ? 'mt-[7px] block h-[7px] w-[7px] rounded-full bg-stock'
                  : 'mt-[10px] block h-[1.5px] w-[9px] bg-body-faint'
              }
            />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One day of the programme as a timetable: the time column lines up down the page. */
function Timetable({ sessions }: { sessions: Array<{ time: string; activity: string }> }) {
  return (
    <ol className="m-0 mt-3 list-none p-0">
      {sessions.map((s, i) => (
        <li
          key={`${s.time}-${i}`}
          className="grid grid-cols-[52px_1fr] gap-3 border-t border-dashed border-line py-2 first:border-t-0 first:pt-0"
        >
          <time className="pt-[3px] font-mono text-[13px] tabular-nums text-gold-deep">{s.time}</time>
          <span className="text-[16px] leading-[1.5] text-body">{s.activity}</span>
        </li>
      ))}
    </ol>
  );
}

type Download = { href: string; label: string; meta: string; icon: typeof FileText };

/**
 * The documents a booker forwards to a manager or prints for the bakkie.
 * Plain links to the files themselves: they open in the browser on a phone and
 * save with a sensible name on a desktop.
 */
function Downloads({ items }: { items: Download[] }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="course-downloads" className="rounded-[3px] border border-line-strong bg-cream-card">
      <h2
        id="course-downloads"
        className="m-0 border-b border-line px-[18px] pb-2.5 pt-3.5 font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-body-faint"
      >
        Download
      </h2>
      <ul className="m-0 list-none p-0">
        {items.map(({ href, label, meta, icon: Icon }) => (
          <li key={href} className="border-b border-line last:border-b-0">
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex min-h-[56px] items-center gap-3 px-[18px] py-3 text-ink no-underline hover:bg-cream-band"
            >
              <Icon aria-hidden className="h-5 w-5 shrink-0 text-gold-deep" strokeWidth={1.6} />
              <span className="min-w-0 flex-1">
                <span className="block text-[16px] font-semibold leading-[1.3] group-hover:text-forest">
                  {label}
                </span>
                <span className="mt-0.5 block text-[13px] text-body-faint">{meta}</span>
              </span>
              <ArrowUpRight aria-hidden className="h-4 w-4 shrink-0 text-body-faint group-hover:text-forest" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function CoursePage({ params }: Props) {
  const { id } = await params;
  const docId = extractProductId(id);
  const [product, allProducts, siteImages] = await Promise.all([
    getProduct(docId),
    getProducts(),
    getSiteImages(),
  ]);

  if (product === null) notFound();

  // The Firestore read failed rather than the course not existing. A 404 here
  // would hand Google a dead page for a course that is on sale, so the page
  // stays up and points at a human instead.
  if (!product) {
    return (
      <div className="bg-cream">
        <Container className="py-[72px]">
          <h1 className="m-0 font-headline text-[31px] font-medium text-ink">
            Course details are temporarily unavailable
          </h1>
          <p className="mt-3 max-w-[52ch] text-[16px] leading-[1.65] text-body">
            We could not load this page just now. Please try again in a moment, or email{' '}
            <a href="mailto:frits@workingongrass.co.za" className="text-forest">
              frits@workingongrass.co.za
            </a>{' '}
            and we will book your seat by hand.
          </p>
          <Link href="/training" className="mt-6 inline-block text-[13px] font-semibold text-forest">
            ← All courses
          </Link>
        </Container>
      </div>
    );
  }

  if (!isCourse(product)) notFound();

  const course = product.course;
  const dates = formatCourseDates(course);
  const finished = hasCourseFinished(course);
  const { isSoldOut, label: seatLabel } = seatAvailability(product.stock);
  const path = courseUrl(product);
  const price = getUnitPrice(product);
  const included = course?.included ?? [];
  const excluded = course?.excluded ?? [];
  const programme = course?.programme ?? [];
  const isTimetable = programme.some((item) => (item.sessions?.length ?? 0) > 0);
  const whatToBring = course?.whatToBring ?? [];

  // On a course the "guide" is the information pack, so it is public here. On
  // any other product it is what the buyer paid for, which is why this page
  // (courses only) is the one place it is ever linked.
  const downloads: Download[] = [
    product.guideUrl && {
      href: product.guideUrl,
      label: 'Course information',
      meta: 'Programme, what to bring and directions · PDF',
      icon: FileText,
    },
    product.images?.[0] && {
      href: product.images[0],
      label: 'Course flyer',
      meta: 'To print or share · image',
      icon: ImageIcon,
    },
  ].filter(Boolean) as Download[];

  // Real photographs the site already has. The veld shot is what tells a
  // visitor in half a second that this is three days outdoors rather than a
  // subscription, so it opens the page.
  const veldImage = siteImages.find((i) => i.id === 'hero') ?? null;
  const fritsImage = siteImages.find((i) => i.id === 'about-frits') ?? null;

  const otherCourses: Product[] = allProducts
    .filter((p) => isCourse(p) && p.id !== product.id && !hasCourseFinished(p.course))
    .slice(0, 3);

  const availability = finished || isSoldOut
    ? 'https://schema.org/SoldOut'
    : 'https://schema.org/InStock';

  const offer = {
    '@type': 'Offer',
    category: 'Paid',
    price: price.toFixed(2),
    priceCurrency: 'ZAR',
    availability,
    url: `${SITE_URL}${path}`,
  };

  const courseJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Course',
    name: product.name,
    description: product.description,
    ...(product.images?.[0] ? { image: product.images[0] } : {}),
    url: `${SITE_URL}${path}`,
    provider: { '@type': 'Organization', name: 'Working on Grass', url: SITE_URL },
    offers: [offer],
    ...(course?.startDate
      ? {
          hasCourseInstance: [
            {
              '@type': 'CourseInstance',
              courseMode: 'Onsite',
              startDate: course.startDate,
              ...(course.endDate ? { endDate: course.endDate } : {}),
              ...(course.presenter
                ? { instructor: { '@type': 'Person', name: course.presenter } }
                : {}),
              location: {
                '@type': 'Place',
                name: course.venue || 'Working on Grass',
                address: {
                  '@type': 'PostalAddress',
                  ...(course.location ? { addressLocality: course.location } : {}),
                  addressCountry: 'ZA',
                },
              },
              offers: [offer],
            },
          ],
        }
      : {}),
  };

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
      { '@type': 'ListItem', position: 2, name: 'Training', item: `${SITE_URL}/training` },
      { '@type': 'ListItem', position: 3, name: product.name, item: `${SITE_URL}${path}` },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(courseJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />

      {/* Room at the bottom of a phone screen for the pinned booking bar. */}
      <div className={`bg-cream ${finished ? '' : 'max-[880px]:pb-[72px]'}`}>
        {/* ── Field banner ─────────────────────────────────────── */}
        <section className="relative isolate overflow-hidden bg-forest-bark">
          {veldImage && (
            <Image
              src={veldImage.imageUrl}
              alt=""
              fill
              sizes="100vw"
              priority
              className="object-cover"
            />
          )}
          {/* Scrim: the photograph is a backdrop, the words have to stay legible. */}
          <div
            aria-hidden
            className="absolute inset-0 bg-[linear-gradient(to_right,rgba(23,38,27,0.93)_0%,rgba(23,38,27,0.82)_52%,rgba(23,38,27,0.55)_100%)]"
          />
          <Container className="relative py-[clamp(44px,6vw,76px)]">
            <div className="max-w-[640px]">
              <div className="mb-4 font-mono text-[11px] text-ondark-sage">
                <Link href="/" className="text-ondark-sage no-underline hover:text-white">
                  Home
                </Link>{' '}
                /{' '}
                <Link href="/training" className="text-ondark-sage no-underline hover:text-white">
                  Training
                </Link>
              </div>

              <span className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-gold">
                Field course
              </span>

              <h1 className="m-0 mt-3 font-headline text-[clamp(31px,4.6vw,61px)] font-medium leading-[1.08] tracking-[-0.025em] text-ondark-bright">
                {product.name}
              </h1>

              {dates && (
                <p className="m-0 mt-5 font-headline text-[clamp(20px,2.2vw,25px)] font-medium text-gold">
                  {dates}
                </p>
              )}

              {product.description && (
                <p className="m-0 mt-4 max-w-[52ch] text-[16px] leading-[1.62] text-ondark-soft">
                  {product.description}
                </p>
              )}

              {finished ? (
                <p className="mt-6 inline-flex items-center rounded-full border border-[rgba(237,239,232,0.3)] px-3.5 py-1 font-mono text-[11px] font-semibold tracking-[0.04em] text-ondark-soft">
                  This course has run
                </p>
              ) : (
                seatLabel && (
                  <p className="mt-6 inline-flex items-center gap-2 rounded-full border border-[rgba(217,178,90,0.5)] bg-[rgba(217,178,90,0.14)] px-3.5 py-1 font-mono text-[11px] font-semibold tracking-[0.04em] text-gold">
                    {!isSoldOut && <span className="block h-1.5 w-1.5 rounded-full bg-gold" />}
                    {seatLabel}
                  </p>
                )
              )}
            </div>
          </Container>
        </section>

        {course && <AtAGlance course={course} />}

        {/* ── Body ─────────────────────────────────────────────── */}
        <Container className="grid grid-cols-[1.55fr_minmax(290px,1fr)] items-start gap-[44px] py-[clamp(34px,4vw,54px)] max-[880px]:grid-cols-1 max-[880px]:gap-9">
          <div className="min-w-0">
            {product.longDescription && (
              <section className="mb-11">
                <Heading>About this course</Heading>
                <Prose text={product.longDescription} />
              </section>
            )}

            {programme.length > 0 && (
              <section className="mb-11">
                <Heading>{isTimetable ? 'Daily programme' : 'What the course covers'}</Heading>
                <ol className="m-0 list-none border-t border-line p-0">
                  {programme.map((item, i) => (
                    <li
                      key={item.title}
                      className="grid grid-cols-[38px_1fr] gap-4 border-b border-line py-[18px] max-[480px]:grid-cols-1 max-[480px]:gap-1.5"
                    >
                      <span className="pt-0.5 font-mono text-[13px] tabular-nums text-gold-deep">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <div className="min-w-0">
                        <h3 className="m-0 font-headline text-[16px] font-semibold leading-[1.35] text-ink">
                          {item.title}
                        </h3>
                        {item.sessions?.length ? (
                          <Timetable sessions={item.sessions} />
                        ) : item.detail && (
                          <p className="m-0 mt-1.5 text-[16px] leading-[1.6] text-body">
                            {item.detail}
                          </p>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
                {product.guideUrl && (
                  <p className="m-0 mt-4 text-[13px] leading-[1.6] text-body-soft">
                    The full programme, what to bring and directions are in the{' '}
                    <a
                      href={product.guideUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-forest"
                    >
                      course information PDF
                    </a>
                    .
                  </p>
                )}
              </section>
            )}

            {product.targetAudience && (
              <section className="mb-11">
                <Heading>Who should come</Heading>
                <Prose text={product.targetAudience} />
              </section>
            )}

            {(included.length > 0 || excluded.length > 0) && (
              <section className="grid grid-cols-2 gap-8 border-t border-line pt-7 max-[560px]:grid-cols-1 max-[560px]:gap-6">
                <List title="What the fee covers" items={included} tone="in" />
                <List title="Not included" items={excluded} tone="out" />
              </section>
            )}

            {whatToBring.length > 0 && (
              <section className="mt-11">
                <Heading>What to bring</Heading>
                <ul className="m-0 grid list-none grid-cols-2 gap-x-8 gap-y-2.5 p-0 max-[560px]:grid-cols-1">
                  {whatToBring.map((item) => (
                    <li
                      key={item}
                      className="grid grid-cols-[16px_1fr] items-start gap-2.5 text-[16px] leading-[1.5] text-body"
                    >
                      <span
                        aria-hidden
                        className="mt-[5px] block h-3 w-3 rounded-[2px] border-[1.5px] border-gold-deep"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          <div className="flex flex-col gap-5">
            {product.images?.[0] && (
              <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[3px] border border-line-strong shadow-lifted">
                <Image
                  src={product.images[0]}
                  alt={`${product.name} flyer`}
                  fill
                  sizes="(max-width: 880px) 90vw, 330px"
                  className="object-cover"
                />
              </div>
            )}

            {finished ? (
              <aside className="self-start rounded-[3px] border border-line-strong bg-cream-card p-[18px]">
                <h2 className="m-0 font-headline text-[20px] font-semibold text-ink">
                  This course has already run
                </h2>
                <p className="mt-2 text-[13px] leading-[1.6] text-body-soft">
                  Let us know you are interested and you will hear first when the next one is
                  scheduled.
                </p>
                <Link
                  href="/contact"
                  className="mt-4 block rounded-[3px] bg-forest py-[13px] text-center text-[13px] font-semibold text-ondark-bright no-underline"
                >
                  Tell me about the next course
                </Link>
              </aside>
            ) : (
              // scroll-mt clears the sticky site header when the phone bar jumps here.
              <div id="book" className="scroll-mt-[84px]">
                <CourseBooking course={product} />
              </div>
            )}

            <Downloads items={downloads} />
          </div>
        </Container>

        {/* ── The presenter ────────────────────────────────────── */}
        {course?.presenter && (
          <section className="border-t border-line bg-forest-bark text-ondark">
            <Container className="grid grid-cols-[220px_1fr] items-center gap-10 py-[clamp(34px,4vw,52px)] max-[700px]:grid-cols-1 max-[700px]:gap-6">
              {fritsImage ? (
                <div className="relative aspect-square w-full max-w-[220px] overflow-hidden rounded-full border border-[rgba(237,239,232,0.18)]">
                  <Image
                    src={fritsImage.imageUrl}
                    alt={course.presenter}
                    fill
                    sizes="220px"
                    className="object-cover"
                  />
                </div>
              ) : null}
              <div className="min-w-0">
                <span className="font-mono text-[11px] font-medium uppercase tracking-[0.2em] text-gold">
                  Your presenter
                </span>
                <h2 className="m-0 mt-3 font-headline text-[clamp(25px,2.6vw,31px)] font-medium tracking-[-0.015em] text-ondark-bright">
                  {course.presenter}
                </h2>
                <p className="m-0 mt-3.5 max-w-[58ch] text-[16px] leading-[1.7] text-ondark-soft">
                  For three decades Frits has worked across the grasslands and savannas of Southern
                  Africa, conducting veld assessments, grazing-capacity studies and rehabilitation
                  projects. He holds a Master&rsquo;s in Nature Conservation and wrote the{' '}
                  <em>Guide to Grasses of Southern Africa</em> and{' '}
                  <em>Veld Management: Principles &amp; Practices</em>.
                </p>
                <Link
                  href="/about"
                  className="mt-4 inline-block border-b border-[rgba(217,178,90,0.5)] pb-0.5 text-[13px] font-semibold text-gold no-underline hover:border-gold"
                >
                  More about Frits →
                </Link>
              </div>
            </Container>
          </section>
        )}

        {otherCourses.length > 0 && (
          <section className="border-t border-line">
            <Container className="py-[38px]">
              <h2 className="m-0 mb-4 font-headline text-[20px] font-medium text-ink">
                Other upcoming courses
              </h2>
              <ul className="m-0 flex list-none flex-col gap-0 p-0">
                {otherCourses.map((c) => (
                  <li key={c.id}>
                    <Link
                      href={courseUrl(c)}
                      className="flex items-baseline justify-between gap-4 border-b border-line py-2.5 text-[16px] font-semibold text-ink no-underline hover:text-forest"
                    >
                      <span>{c.name}</span>
                      <span className="shrink-0 font-mono text-[13px] font-normal text-body-faint">
                        {formatCourseDates(c.course)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Container>
          </section>
        )}
      </div>

      {!finished && (
        <MobileBookingBar
          targetId="book"
          price={formatRand(price)}
          note={[formatCourseDatesShort(course), seatLabel || 'VAT included'].filter(Boolean).join(' · ')}
          cta={isSoldOut ? 'Join waiting list' : 'Book a seat'}
        />
      )}
    </>
  );
}
