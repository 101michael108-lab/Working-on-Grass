/**
 * Training courses: the rules that tell a course apart from a product in a box,
 * and the formatting every surface shares.
 *
 * A course is an ordinary document in `products` carrying a `course` map, which
 * is what lets a booking reuse checkout, PayFast, the VAT invoice, the
 * confirmation email, the `[SALES]` alert and the atomic stock decrement
 * without any of them knowing courses exist. The cost of that reuse is that a
 * few places which assume "product = thing in a box" have to ask. They all ask
 * here rather than testing `category === 'Training'` on their own.
 */
import type { CourseDetails, CourseSnapshot, Product } from '@/lib/types';
import { slugify } from '@/lib/utils';

/** The category that puts a product in the training section of the catalogue. */
export const TRAINING_CATEGORY = 'Training';

/** Both optional: callers include cart lines and shipping rows, which carry
 *  only the fields they need. */
type CourseLike = Partial<Pick<Product, 'category' | 'course'>>;

/**
 * True for anything that is a course booking rather than goods.
 *
 * Deliberately generous: the category alone is enough. A course added with the
 * dates still blank must already be excluded from the Google Merchant feed and
 * must already skip the delivery-address wording, because getting either wrong
 * is worse than showing a course page with no dates on it yet.
 */
export function isCourse(product: CourseLike | null | undefined): boolean {
  if (!product) return false;
  return product.category === TRAINING_CATEGORY || typeof product.course?.startDate === 'string';
}

/** Courses only, newest start date first missing dates last. */
export function selectCourses(products: Product[]): Product[] {
  return products.filter(isCourse).sort(compareByStartDate);
}

function compareByStartDate(a: Product, b: Product): number {
  const aDate = a.course?.startDate ?? '';
  const bDate = b.course?.startDate ?? '';
  if (!aDate && !bDate) return a.name.localeCompare(b.name);
  if (!aDate) return 1;
  if (!bDate) return -1;
  return aDate.localeCompare(bDate);
}

/**
 * Parse an ISO `YYYY-MM-DD` as a UTC date, or null if it isn't one.
 *
 * UTC on purpose. `new Date('2027-02-16')` is midnight UTC, and formatting that
 * in South African time is still the 16th — but a server running west of
 * Greenwich would render it as the 15th. Every read and format in this module
 * pins UTC so the date on the page is the date that was typed in.
 */
export function parseCourseDate(value: string | undefined | null): Date | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const [, y, m, d] = match;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  // Rejects 2027-02-31 and friends, which Date would silently roll forward.
  if (date.getUTCMonth() !== Number(m) - 1 || date.getUTCDate() !== Number(d)) return null;
  return date;
}

const DAY = (d: Date) => d.getUTCDate();
const MONTH = (d: Date) => d.toLocaleDateString('en-ZA', { month: 'long', timeZone: 'UTC' });
const YEAR = (d: Date) => d.getUTCFullYear();

/**
 * The date range as a person would write it: "16–18 February 2027",
 * "28 February – 2 March 2027", "30 December 2027 – 2 January 2028".
 *
 * An explicit `dateLabel` always wins, so a course that doesn't fit a range
 * ("Two Saturdays in March") can still say so.
 */
export function formatCourseDates(course: CourseDetails | undefined | null): string {
  if (!course) return '';
  if (course.dateLabel?.trim()) return course.dateLabel.trim();

  const start = parseCourseDate(course.startDate);
  if (!start) return '';
  const end = parseCourseDate(course.endDate);

  if (!end || end.getTime() <= start.getTime()) {
    return `${DAY(start)} ${MONTH(start)} ${YEAR(start)}`;
  }
  if (YEAR(start) !== YEAR(end)) {
    return `${DAY(start)} ${MONTH(start)} ${YEAR(start)} – ${DAY(end)} ${MONTH(end)} ${YEAR(end)}`;
  }
  if (MONTH(start) !== MONTH(end)) {
    return `${DAY(start)} ${MONTH(start)} – ${DAY(end)} ${MONTH(end)} ${YEAR(end)}`;
  }
  return `${DAY(start)}–${DAY(end)} ${MONTH(start)} ${YEAR(start)}`;
}

/** Short form for cards and the homepage band: "16–18 Feb 2027". */
export function formatCourseDatesShort(course: CourseDetails | undefined | null): string {
  const start = parseCourseDate(course?.startDate);
  if (!start) return course?.dateLabel?.trim() || '';
  const end = parseCourseDate(course?.endDate);
  const shortMonth = (d: Date) => d.toLocaleDateString('en-ZA', { month: 'short', timeZone: 'UTC' });
  if (!end || end.getTime() <= start.getTime()) {
    return `${DAY(start)} ${shortMonth(start)} ${YEAR(start)}`;
  }
  if (YEAR(start) !== YEAR(end) || shortMonth(start) !== shortMonth(end)) {
    return `${DAY(start)} ${shortMonth(start)} – ${DAY(end)} ${shortMonth(end)} ${YEAR(end)}`;
  }
  return `${DAY(start)}–${DAY(end)} ${shortMonth(start)} ${YEAR(start)}`;
}

/**
 * Has the course finished?
 *
 * Measured against the last day it runs, so a course is still "on" while it is
 * happening — somebody checking the site on the middle morning of a three-day
 * course should not be told it is over. `now` is injectable for tests.
 */
export function hasCourseFinished(
  course: CourseDetails | undefined | null,
  now: Date = new Date()
): boolean {
  const last = parseCourseDate(course?.endDate) ?? parseCourseDate(course?.startDate);
  if (!last) return false; // No date yet: never hide it.
  // The course runs until the end of its last day.
  return now.getTime() > last.getTime() + 24 * 60 * 60 * 1000 - 1;
}

/** Upcoming courses, soonest first. */
export function upcomingCourses(products: Product[], now: Date = new Date()): Product[] {
  return selectCourses(products).filter((p) => !hasCourseFinished(p.course, now));
}

export type SeatAvailability = {
  seatsLeft: number;
  isSoldOut: boolean;
  /** True when the count is low enough to be worth showing. */
  isScarce: boolean;
  /** Ready-to-render sentence, or '' when the count should stay private. */
  label: string;
};

/**
 * How many seats are left, and whether to say so.
 *
 * The count is only shown when it is both known and low. "19 seats remaining"
 * three months out advertises an empty room; "3 seats remaining" sells the last
 * three. Below the threshold the page simply says nothing about numbers, which
 * is honest in a way that a fake countdown is not.
 */
export const SCARCITY_THRESHOLD = 8;

export function seatAvailability(
  stock: number | undefined | null,
  threshold: number = SCARCITY_THRESHOLD
): SeatAvailability {
  const seatsLeft = Math.max(0, Math.floor(Number(stock ?? 0)) || 0);
  const isSoldOut = seatsLeft === 0;
  const isScarce = !isSoldOut && seatsLeft <= threshold;

  let label = '';
  if (isSoldOut) label = 'Fully booked';
  else if (seatsLeft === 1) label = 'Last seat available';
  else if (isScarce) label = `${seatsLeft} seats remaining`;

  return { seatsLeft, isSoldOut, isScarce, label };
}

/**
 * The date broken into the pieces a calendar tile needs: `16–18`, `FEB`, `2027`.
 *
 * Used by the placeholder that stands in for a course flyer. The tile has to
 * read as a graphic rather than as the same sentence the page already prints
 * twice, which is why it is split instead of reusing formatCourseDates.
 * Returns null for a range that spans months, where a tile would mislead.
 */
export function courseDateParts(
  course: CourseDetails | undefined | null
): { days: string; month: string; year: string } | null {
  const start = parseCourseDate(course?.startDate);
  if (!start) return null;
  const end = parseCourseDate(course?.endDate);
  const month = start
    .toLocaleDateString('en-ZA', { month: 'short', timeZone: 'UTC' })
    .toUpperCase();

  if (!end || end.getTime() <= start.getTime()) {
    return { days: String(DAY(start)), month, year: String(YEAR(start)) };
  }
  if (YEAR(start) !== YEAR(end) || MONTH(start) !== MONTH(end)) return null;
  return { days: `${DAY(start)}–${DAY(end)}`, month, year: String(YEAR(start)) };
}

/** Canonical course URL: /training/course-name--DOCID */
export function courseUrl(course: { id: string; name: string }): string {
  return `/training/${slugify(course.name)}--${course.id}`;
}

/**
 * Where a product's own page lives.
 *
 * Courses have two possible homes — they appear in the catalogue like anything
 * else, but their real page is under /training. Everything that links to a
 * product asks this so the two never drift apart and Google is never offered
 * the same course at two URLs.
 */
export function productPageUrl(product: Product): string {
  if (isCourse(product)) return courseUrl(product);
  return `/shop/${slugify(product.name)}--${product.id}`;
}

/**
 * Read a timetable typed one session per line, e.g. "08:30 Registration".
 *
 * Accepts 8:30, 08:30, 08h30 and 8.30, with or without a dash after the time,
 * and writes the time back as HH:MM so a column of them lines up. A line with
 * no leading time is folded into the session before it, so a wrapped line in
 * the admin form does not become a session with no time.
 */
export function parseSessions(
  value: string | undefined | null
): Array<{ time: string; activity: string }> {
  const sessions: Array<{ time: string; activity: string }> = [];
  for (const raw of parseLines(value)) {
    const m = raw.match(/^(\d{1,2})\s*[:h.]\s*(\d{2})\s*[-–—:]?\s*(.+)$/i);
    if (m && Number(m[1]) < 24 && Number(m[2]) < 60) {
      sessions.push({ time: `${m[1].padStart(2, '0')}:${m[2]}`, activity: m[3].trim() });
    } else if (sessions.length) {
      const last = sessions[sessions.length - 1];
      last.activity = `${last.activity} ${raw}`;
    }
  }
  return sessions;
}

/** The inverse of `parseSessions`, for putting a timetable back in a textarea. */
export function formatSessions(
  sessions: Array<{ time: string; activity: string }> | undefined | null
): string {
  return (sessions ?? []).map((s) => `${s.time} ${s.activity}`).join('\n');
}

/** Split a newline- or comma-separated admin field into clean list items. */
export function parseLines(value: string | undefined | null): string[] {
  if (typeof value !== 'string') return [];
  return value
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-•*]\s*/, '').trim())
    .filter(Boolean);
}

/**
 * What gets copied onto an order line when a seat is bought.
 *
 * Built without `undefined` values: the Admin SDK refuses to write a document
 * containing one, which would fail the whole checkout over a course that simply
 * has no presenter set.
 */
export function courseSnapshotOf(
  product: Pick<Product, 'category' | 'course'>
): CourseSnapshot | undefined {
  if (!isCourse(product)) return undefined;
  const c = product.course;
  const snap: CourseSnapshot = { dates: formatCourseDates(c) || 'Dates to be confirmed' };
  if (c?.venue?.trim()) snap.venue = c.venue.trim();
  if (c?.location?.trim()) snap.location = c.location.trim();
  if (c?.presenter?.trim()) snap.presenter = c.presenter.trim();
  return snap;
}

/** "ALUT training farm, Modimolle", or whichever half exists. */
export function courseWhere(c: { venue?: string; location?: string } | undefined | null): string {
  return [c?.venue, c?.location].filter((v) => v && v.trim()).join(', ');
}
