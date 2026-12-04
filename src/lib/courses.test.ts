import { describe, it, expect } from 'vitest';
import {
  courseDateParts,
  courseUrl,
  formatCourseDates,
  formatCourseDatesShort,
  hasCourseFinished,
  isCourse,
  parseCourseDate,
  formatSessions,
  parseLines,
  parseSessions,
  productPageUrl,
  seatAvailability,
  upcomingCourses,
} from './courses';
import type { Product } from './types';

const course = (over: Partial<Product> = {}): Product =>
  ({
    id: 'abc123',
    name: 'Advanced Grass Identification Course',
    price: 4250,
    stock: 16,
    description: '',
    category: 'Training',
    course: { startDate: '2027-02-16', endDate: '2027-02-18' },
    ...over,
  }) as Product;

describe('isCourse', () => {
  it('matches anything in the Training category', () => {
    expect(isCourse({ category: 'Training' })).toBe(true);
  });

  it('matches a product carrying course dates even under another category', () => {
    expect(isCourse({ category: 'Workshops', course: { startDate: '2027-02-16' } })).toBe(true);
  });

  it('leaves ordinary goods alone', () => {
    expect(isCourse({ category: 'Books' })).toBe(false);
    expect(isCourse(undefined)).toBe(false);
  });

  // A course saved before its dates are filled in must still be treated as a
  // course, or it lands in the Google Merchant feed as a shippable good.
  it('matches a Training product with no dates yet', () => {
    expect(isCourse({ category: 'Training', course: undefined })).toBe(true);
  });
});

describe('parseCourseDate', () => {
  it('reads an ISO date as UTC', () => {
    expect(parseCourseDate('2027-02-16')?.toISOString()).toBe('2027-02-16T00:00:00.000Z');
  });

  it('rejects malformed and impossible dates', () => {
    expect(parseCourseDate('16 Feb 2027')).toBeNull();
    expect(parseCourseDate('2027-02-31')).toBeNull();
    expect(parseCourseDate('')).toBeNull();
    expect(parseCourseDate(undefined)).toBeNull();
  });
});

describe('formatCourseDates', () => {
  it('collapses a range inside one month', () => {
    expect(formatCourseDates({ startDate: '2027-02-16', endDate: '2027-02-18' })).toBe(
      '16–18 February 2027'
    );
  });

  it('spells out both months when the range crosses one', () => {
    expect(formatCourseDates({ startDate: '2027-02-28', endDate: '2027-03-02' })).toBe(
      '28 February – 2 March 2027'
    );
  });

  it('spells out both years when the range crosses one', () => {
    expect(formatCourseDates({ startDate: '2027-12-30', endDate: '2028-01-02' })).toBe(
      '30 December 2027 – 2 January 2028'
    );
  });

  it('shows a single day when there is no end date', () => {
    expect(formatCourseDates({ startDate: '2027-02-16' })).toBe('16 February 2027');
  });

  it('treats an end date on the start date as a single day', () => {
    expect(formatCourseDates({ startDate: '2027-02-16', endDate: '2027-02-16' })).toBe(
      '16 February 2027'
    );
  });

  it('prefers an explicit label over the dates', () => {
    expect(
      formatCourseDates({ startDate: '2027-02-16', endDate: '2027-02-18', dateLabel: 'Two Saturdays in March' })
    ).toBe('Two Saturdays in March');
  });

  it('returns empty rather than guessing when the date is unusable', () => {
    expect(formatCourseDates({ startDate: 'soon' })).toBe('');
    expect(formatCourseDates(undefined)).toBe('');
  });
});

describe('formatCourseDatesShort', () => {
  it('abbreviates the month', () => {
    expect(formatCourseDatesShort({ startDate: '2027-02-16', endDate: '2027-02-18' })).toBe(
      '16–18 Feb 2027'
    );
  });
});

describe('hasCourseFinished', () => {
  it('is false on the middle day of a running course', () => {
    expect(
      hasCourseFinished({ startDate: '2027-02-16', endDate: '2027-02-18' }, new Date('2027-02-17T09:00:00Z'))
    ).toBe(false);
  });

  // Somebody checking the site on the last afternoon should not be told it is over.
  it('is false during the final day', () => {
    expect(
      hasCourseFinished({ startDate: '2027-02-16', endDate: '2027-02-18' }, new Date('2027-02-18T16:00:00Z'))
    ).toBe(false);
  });

  it('is true the day after it ends', () => {
    expect(
      hasCourseFinished({ startDate: '2027-02-16', endDate: '2027-02-18' }, new Date('2027-02-19T06:00:00Z'))
    ).toBe(true);
  });

  it('never hides a course whose dates are not set', () => {
    expect(hasCourseFinished({ startDate: '' }, new Date('2030-01-01T00:00:00Z'))).toBe(false);
  });
});

describe('upcomingCourses', () => {
  it('drops finished courses and sorts the rest soonest first', () => {
    const past = course({ id: 'past', name: 'Past', course: { startDate: '2026-02-16' } });
    const later = course({ id: 'later', name: 'Later', course: { startDate: '2027-09-01' } });
    const soon = course({ id: 'soon', name: 'Soon', course: { startDate: '2027-02-16' } });
    const book = course({ id: 'book', name: 'Book', category: 'Books', course: undefined });

    const result = upcomingCourses([past, later, soon, book], new Date('2027-01-01T00:00:00Z'));
    expect(result.map((p) => p.id)).toEqual(['soon', 'later']);
  });
});

describe('seatAvailability', () => {
  it('says nothing about numbers while there is plenty of room', () => {
    const a = seatAvailability(16);
    expect(a.label).toBe('');
    expect(a.isScarce).toBe(false);
    expect(a.isSoldOut).toBe(false);
  });

  it('counts down once seats get scarce', () => {
    expect(seatAvailability(3).label).toBe('3 seats remaining');
  });

  it('uses the singular for the last seat', () => {
    expect(seatAvailability(1).label).toBe('Last seat available');
  });

  it('reports a sold-out course', () => {
    const a = seatAvailability(0);
    expect(a.isSoldOut).toBe(true);
    expect(a.label).toBe('Fully booked');
  });

  it('treats missing or negative stock as sold out rather than as seats', () => {
    expect(seatAvailability(undefined).isSoldOut).toBe(true);
    expect(seatAvailability(-4).seatsLeft).toBe(0);
  });
});

describe('productPageUrl', () => {
  it('sends a course to /training', () => {
    expect(courseUrl({ id: 'abc123', name: 'Advanced Grass Identification Course' })).toBe(
      '/training/advanced-grass-identification-course--abc123'
    );
    expect(productPageUrl(course())).toBe('/training/advanced-grass-identification-course--abc123');
  });

  it('leaves ordinary products in /shop', () => {
    const book = course({ id: 'xy', name: 'Veld Management', category: 'Books', course: undefined });
    expect(productPageUrl(book)).toBe('/shop/veld-management--xy');
  });
});

describe('parseLines', () => {
  it('splits lines and strips bullet characters', () => {
    expect(parseLines('- Lunch each day\n• Course notes\n\n  Certificate  ')).toEqual([
      'Lunch each day',
      'Course notes',
      'Certificate',
    ]);
  });

  it('returns nothing for a blank field', () => {
    expect(parseLines('')).toEqual([]);
    expect(parseLines(undefined)).toEqual([]);
  });
});

describe('parseSessions', () => {
  it('reads the time formats people actually type', () => {
    expect(
      parseSessions('8:30 Registration\n09h00 - Welcome\n11.00 Tea break\n13:00: Lunch')
    ).toEqual([
      { time: '08:30', activity: 'Registration' },
      { time: '09:00', activity: 'Welcome' },
      { time: '11:00', activity: 'Tea break' },
      { time: '13:00', activity: 'Lunch' },
    ]);
  });

  it('folds a line without a time into the session above it', () => {
    expect(parseSessions('08:30 Registration\ncoffee, tea and rusks\n09:00 Welcome')).toEqual([
      { time: '08:30', activity: 'Registration coffee, tea and rusks' },
      { time: '09:00', activity: 'Welcome' },
    ]);
  });

  it('does not invent a time from a number that is not one', () => {
    expect(parseSessions('25:00 Never\n9:75 Nor this')).toEqual([]);
  });

  it('round-trips through the admin textarea', () => {
    const sessions = [
      { time: '08:00', activity: 'Recap of the previous day' },
      { time: '16:30', activity: 'Course closure' },
    ];
    expect(parseSessions(formatSessions(sessions))).toEqual(sessions);
  });
});

describe('courseDateParts', () => {
  it('splits a same-month range into tile pieces', () => {
    expect(courseDateParts({ startDate: '2027-02-16', endDate: '2027-02-18' })).toEqual({
      days: '16–18',
      month: 'FEB',
      year: '2027',
    });
  });

  it('handles a single day', () => {
    expect(courseDateParts({ startDate: '2027-02-16' })).toEqual({
      days: '16',
      month: 'FEB',
      year: '2027',
    });
  });

  // A tile reading "28–2 FEB" would be wrong, so the caller falls back to prose.
  it('declines a range that crosses a month or year', () => {
    expect(courseDateParts({ startDate: '2027-02-28', endDate: '2027-03-02' })).toBeNull();
    expect(courseDateParts({ startDate: '2027-12-30', endDate: '2028-01-02' })).toBeNull();
  });

  it('returns null without a usable start date', () => {
    expect(courseDateParts({ startDate: 'soon' })).toBeNull();
    expect(courseDateParts(undefined)).toBeNull();
  });
});
