import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import type { Metadata } from 'next';
import { Container } from '@/components/redesign/ui';
import { getProducts } from '@/lib/products';
import { getUnitPrice, getSalePrice } from '@/lib/pricing';
import { formatRand } from '@/lib/utils';
import {
  courseDateParts,
  courseUrl,
  formatCourseDates,
  hasCourseFinished,
  seatAvailability,
  selectCourses,
} from '@/lib/courses';
import type { Product } from '@/lib/types';

export const metadata: Metadata = {
  title: 'Training Courses',
  description:
    'Practical grass identification and veld management courses presented by Frits van Oudtshoorn, with hands-on field sessions in sweetveld and sourveld.',
  alternates: { canonical: '/training' },
};

function CourseCard({ course }: { course: Product }) {
  const dates = formatCourseDates(course.course);
  const dateParts = courseDateParts(course.course);
  const { isSoldOut, label: seatLabel } = seatAvailability(course.stock);
  const salePrice = getSalePrice(course);

  return (
    <li>
      <Link
        href={courseUrl(course)}
        className="group flex h-full flex-col overflow-hidden rounded-[4px] border border-line bg-cream-card no-underline transition-colors hover:border-line-strong"
      >
        {course.images?.[0] ? (
          <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-line bg-cream-band">
            <Image
              src={course.images[0]}
              alt=""
              fill
              sizes="(max-width: 700px) 92vw, 380px"
              // The flyer is portrait and the card is landscape, so anchor the
              // crop at the top: that is where the course title and dates are.
              className="object-cover object-top"
            />
          </div>
        ) : (
          <div className="flex aspect-[16/10] w-full flex-col items-center justify-center border-b border-line bg-forest-bark p-5">
            {dateParts ? (
              <div className="text-center">
                <span className="block font-mono text-[11px] font-medium uppercase tracking-[0.3em] text-gold">
                  {dateParts.month}
                </span>
                <span className="block font-headline text-[40px] font-semibold leading-[1.05] tracking-[-0.02em] text-ondark-bright">
                  {dateParts.days}
                </span>
                <span className="block font-mono text-[11px] tracking-[0.22em] text-ondark-soft">
                  {dateParts.year}
                </span>
              </div>
            ) : (
              <span className="font-headline text-[20px] font-semibold leading-[1.2] text-ondark-bright">
                {dates || 'Dates to be announced'}
              </span>
            )}
          </div>
        )}

        <div className="flex h-full flex-col gap-3 p-[22px]">
        {dates && (
          <span className="font-mono text-[11.5px] font-medium uppercase tracking-[0.08em] text-gold-deep">
            {dates}
          </span>
        )}
        <h2 className="m-0 font-headline text-[21px] font-semibold leading-[1.22] tracking-[-0.01em] text-ink">
          {course.name}
        </h2>
        {course.description && (
          <p className="m-0 text-[14px] leading-[1.6] text-body-soft">{course.description}</p>
        )}

        <dl className="m-0 mt-auto flex flex-col gap-1 pt-2 text-[13px]">
          {course.course?.venue && (
            <div className="flex gap-2">
              <dt className="text-body-faint">Venue</dt>
              <dd className="m-0 font-medium text-body">
                {course.course.location
                  ? `${course.course.venue}, ${course.course.location}`
                  : course.course.venue}
              </dd>
            </div>
          )}
          {course.course?.presenter && (
            <div className="flex gap-2">
              <dt className="text-body-faint">Presenter</dt>
              <dd className="m-0 font-medium text-body">{course.course.presenter}</dd>
            </div>
          )}
        </dl>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
          <span className="font-headline text-[19px] font-semibold text-ink">
            {formatRand(getUnitPrice(course))}
            <span className="ml-1.5 font-body text-[11.5px] font-normal text-body-faint">
              per person
            </span>
          </span>
          {salePrice !== null && (
            <span className="rounded-[3px] border border-sale-border bg-sale-bg px-2 py-0.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.06em] text-sale">
              Early bird
            </span>
          )}
          {seatLabel && (
            <span
              className={`rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-semibold tracking-[0.04em] ${
                isSoldOut
                  ? 'border-line-strong bg-cream-band text-body-mute'
                  : 'border-stock-border bg-stock-bg text-stock'
              }`}
            >
              {seatLabel}
            </span>
          )}
        </div>

        <span className="text-[13.5px] font-semibold text-forest">
          {isSoldOut ? 'Join the waiting list →' : 'Course details & booking →'}
        </span>
        </div>
      </Link>
    </li>
  );
}

export default async function TrainingPage() {
  const products = await getProducts();
  const courses = selectCourses(products);
  const upcoming = courses.filter((c) => !hasCourseFinished(c.course));
  const past = courses.filter((c) => hasCourseFinished(c.course)).reverse();

  return (
    <div className="bg-cream">
      <section className="border-b border-line bg-cream-band">
        <Container className="pb-[46px] pt-[52px]">
          <div className="mb-3.5 font-mono text-[12px] text-gold-deep">Home / Training</div>
          <h1 className="m-0 font-headline text-[clamp(32px,4vw,50px)] font-medium tracking-[-0.02em] text-ink">
            Training Courses
          </h1>
          <p className="mt-4 max-w-[62ch] text-[16px] leading-[1.6] text-body">
            Courses presented by Frits van Oudtshoorn, built around repeated identification in the
            field rather than slides. Every course works in real veld, and participants receive a
            certificate of attendance.
          </p>
        </Container>
      </section>

      <Container className="py-[42px]">
        {upcoming.length === 0 ? (
          <div className="rounded-[4px] border border-line bg-cream-card p-[30px]">
            <h2 className="m-0 font-headline text-[21px] font-semibold text-ink">
              No courses are scheduled at the moment
            </h2>
            <p className="mt-2.5 max-w-[56ch] text-[15px] leading-[1.65] text-body">
              Dates for the next course are usually announced a few months ahead. Send us your
              details and you will hear about it first.
            </p>
            <Link
              href="/contact"
              className="mt-5 inline-block rounded-[3px] bg-forest px-6 py-[13px] text-[14px] font-semibold text-ondark-bright no-underline"
            >
              Tell me about the next course
            </Link>
          </div>
        ) : (
          // auto-fill, not auto-fit: with a single scheduled course, auto-fit
          // collapses the empty tracks and stretches that one card across the
          // full 1240px, which turns the flyer into a billboard.
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(290px,1fr))] gap-5 p-0">
            {upcoming.map((course) => (
              <CourseCard key={course.id} course={course} />
            ))}
          </ul>
        )}

        {past.length > 0 && (
          <div className="mt-[46px] border-t border-line pt-[30px]">
            <h2 className="m-0 mb-3 font-headline text-[19px] font-medium text-ink">
              Previously presented
            </h2>
            <ul className="m-0 flex list-none flex-col gap-0 p-0">
              {past.map((course) => (
                <li key={course.id}>
                  <Link
                    href={courseUrl(course)}
                    className="flex items-baseline justify-between gap-4 border-b border-line py-2.5 text-[14.5px] text-body-soft no-underline hover:text-forest"
                  >
                    <span>{course.name}</span>
                    <span className="shrink-0 font-mono text-[12px] text-body-faint">
                      {formatCourseDates(course.course)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Container>
    </div>
  );
}
