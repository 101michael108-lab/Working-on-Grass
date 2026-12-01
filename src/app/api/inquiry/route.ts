import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminFirestore, hasAdminCredentials } from '@/lib/firebase-admin';
import {
  sendInquiryAcknowledgmentEmail,
  sendAdminInquiryNotification,
  sendCourseReservationAcknowledgmentEmail,
} from '@/services/email-service';
import { courseSnapshotOf, courseWhere } from '@/lib/courses';
import { enforceRateLimit } from '@/lib/rate-limit';
import type { CourseSnapshot, Product, SiteSettings } from '@/lib/types';
import { resolveAdminRecipients, resolveReplyToEmail, resolveSenderEmail } from '@/lib/email-recipients';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type InquiryEmailInput = {
  db: ReturnType<typeof getAdminFirestore>;
  adminTo: string[];
  emailMeta: { storeName?: string; fromEmail?: string };
  name: string;
  email: string;
  service: string;
  message: string;
  details: Array<[string, string | undefined]>;
  /** Where a reply to the acknowledgment should go — the business, not the sending domain. */
  replyTo?: string;
  /**
   * Replaces the generic acknowledgment. Course reservations send their own,
   * which repeats back the course, dates and seats.
   */
  acknowledge?: () => Promise<unknown>;
};

/**
 * Queue the enquirer's acknowledgment and the owners' notification.
 *
 * Independently, and never throwing. Awaiting the acknowledgment first meant a
 * customer who mistyped their own address took the lead notification down with
 * them: the enquiry was saved but nobody was ever told about it. The lead is
 * already written by the time this runs, so a failure here costs visibility,
 * not data — and it is recorded in the admin Email Log either way.
 */
async function queueInquiryEmails({
  db,
  adminTo,
  emailMeta,
  name,
  email,
  service,
  message,
  details,
  replyTo,
  acknowledge,
}: InquiryEmailInput): Promise<void> {
  const attempts: Array<Promise<unknown>> = [
    sendAdminInquiryNotification(
      { to: adminTo, customerName: name, customerEmail: email, service, message, details, ...emailMeta },
      db
    ).catch((e) => {
      console.error('Inquiry: admin notification could not be queued:', e);
    }),
  ];

  if (email) {
    const send = acknowledge
      ?? (() => sendInquiryAcknowledgmentEmail({ to: email, customerName: name, service, replyTo, ...emailMeta }, db));
    attempts.push(
      send().catch((e) => {
        console.error('Inquiry: customer acknowledgment could not be queued:', e);
      })
    );
  }

  await Promise.all(attempts);
}

/**
 * Handles public contact / seed / consultation form submissions server-side.
 *
 * Writes the lead document and queues the acknowledgment + admin-notification
 * emails using the Admin SDK. This is the ONLY way these emails get sent — the
 * `mail` and lead collections are no longer client-writable, which closes the
 * open email-relay vector (clients could previously inject arbitrary `mail`
 * documents with attacker-controlled from/to/body).
 */
const str = (v: unknown, max = 2000): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : '';

export async function POST(req: NextRequest) {
  const limited = enforceRateLimit(req, 'inquiry', 5, 60_000);
  if (limited) return limited;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const kind = str(body.kind);
  const entry = (body.entry && typeof body.entry === 'object' ? body.entry : {}) as Record<string, unknown>;

  // Honeypot: the forms render a visually-hidden "website" field people never
  // see. Bots fill it in. Pretend success so they don't retry, and send nothing.
  if (str(entry.website)) {
    return NextResponse.json({ ok: true });
  }

  const name = str(entry.name, 200);
  if (!name) {
    return NextResponse.json({ error: 'Name is required' }, { status: 400 });
  }

  // Say so plainly when the server has no Admin SDK credentials, the way
  // /api/checkout/create-order already does. Without this the route falls
  // through to an uncredentialed Firestore write, throws, and answers every
  // enquiry with "Could not submit your enquiry. Please try again" — which
  // sends the enquirer round a loop that cannot succeed and tells whoever is
  // debugging it nothing.
  if (!hasAdminCredentials()) {
    console.error('Inquiry API: no Admin SDK credentials; cannot record the lead.');
    return NextResponse.json(
      {
        error: 'Enquiries are temporarily unavailable. Please email frits@workingongrass.co.za.',
        reason: 'not_configured',
      },
      { status: 503 }
    );
  }

  try {
    const db = getAdminFirestore();
    const settingsSnap = await db.collection('settings').doc('config').get();
    const settings = settingsSnap.exists ? (settingsSnap.data() as SiteSettings) : null;

    const emailMeta = {
      storeName: settings?.storeName,
      // Validated, so one malformed value in Settings cannot stop all mail.
      fromEmail: resolveSenderEmail(settings),
    };
    const adminTo = resolveAdminRecipients(settings);

    if (kind === 'consultation') {
      const contactDetail = str(entry.contactDetail, 300);
      const needs = str(entry.needs, 4000);
      const service = str(entry.service, 200) || 'General Inquiry';
      const serviceType = `Consultation: ${service}`;
      // Newer forms send email/phone separately; older ones only `contactDetail`.
      const email = str(entry.email, 300) || (contactDetail.includes('@') ? contactDetail : '');
      const phone = str(entry.phone, 100) || (contactDetail && !contactDetail.includes('@') ? contactDetail : '');
      const location = str(entry.location, 300);
      const propertySize = str(entry.propertySize, 100);

      await db.collection('consultationRequests').add({
        name,
        contactDetail: contactDetail || email || phone,
        email,
        phone,
        location,
        propertySize,
        needs,
        service,
        type: 'consultation',
        submissionDate: FieldValue.serverTimestamp(),
      });

      await queueInquiryEmails({
        db,
        adminTo,
        emailMeta,
        replyTo: resolveReplyToEmail(settings),
        name,
        email,
        service: serviceType,
        message: needs,
        details: [
          ['Phone', phone],
          ['Email', email],
          ['Location', location],
          ['Property size', propertySize && `${propertySize} ha`],
        ],
      });
    } else if (kind === 'course') {
      // Course reservations and waiting-list requests. These write to
      // contactFormEntries like any other lead so they appear in the admin
      // Inquiries page the owners already watch, rather than in a collection
      // nothing displays.
      const email = str(entry.email, 300);
      const phone = str(entry.phone, 100);
      const isWaitingList = entry.waitingList === true;

      // The course's name, dates and venue are read from the product here,
      // not taken from the browser. They go into an email that tells someone
      // where to be and when, so they have to be the real ones.
      const courseId = str(entry.courseId, 100);
      let course: CourseSnapshot | undefined;
      let courseName = str(entry.courseName, 200) || 'Training course';
      if (courseId) {
        try {
          const snap = await db.collection('products').doc(courseId).get();
          if (snap.exists) {
            const product = snap.data() as Product;
            course = courseSnapshotOf(product);
            if (course && product.name) courseName = product.name;
          }
        } catch (e) {
          // A failed lookup costs the dates in the email, never the lead.
          console.error('Inquiry: course lookup failed; sending without dates:', e);
        }
      }
      const message = str(entry.message, 4000);
      const paymentMethod = str(entry.paymentMethod, 120);

      // Clamp rather than reject: a silly number in a free-text field should
      // never cost the business a lead it could have phoned about.
      const seatsNumber = Math.floor(Number(entry.seats));
      const seats = Number.isFinite(seatsNumber) && seatsNumber > 0 ? Math.min(seatsNumber, 99) : 1;

      const service = `${isWaitingList ? 'Waiting list' : 'Course reservation'}: ${courseName}`;

      await db.collection('contactFormEntries').add({
        name,
        email,
        phone,
        serviceInterestedIn: service,
        courseName,
        ...(courseId ? { courseId } : {}),
        ...(course ? { courseDates: course.dates } : {}),
        seats,
        paymentMethod: isWaitingList ? '' : paymentMethod,
        waitingList: isWaitingList,
        message,
        submissionDate: FieldValue.serverTimestamp(),
      });

      await queueInquiryEmails({
        db,
        adminTo,
        emailMeta,
        replyTo: resolveReplyToEmail(settings),
        name,
        email,
        service,
        message,
        acknowledge: () =>
          sendCourseReservationAcknowledgmentEmail(
            {
              to: email,
              customerName: name,
              courseName,
              course,
              seats,
              paymentMethod: isWaitingList ? undefined : paymentMethod,
              isWaitingList,
              replyTo: resolveReplyToEmail(settings),
              ...emailMeta,
            },
            db
          ),
        details: [
          ['Course', courseName],
          ['Dates', course?.dates],
          ['Venue', courseWhere(course)],
          ['Seats wanted', String(seats)],
          ['Paying by', isWaitingList ? 'Waiting list — no payment yet' : paymentMethod],
          ['Phone', phone],
          ['Email', email],
        ],
      });
    } else {
      // contact + seed both write to contactFormEntries
      const email = str(entry.email, 300);
      const phone = str(entry.phone, 100);
      const location = str(entry.location, 300);
      const farmSize = str(entry.farmSize, 100);
      const primaryUse = str(entry.primaryUse, 100);
      const serviceInterestedIn = str(entry.serviceInterestedIn, 200) || 'General Inquiry';
      const message = str(entry.message, 4000);

      await db.collection('contactFormEntries').add({
        name,
        email,
        phone,
        location,
        serviceInterestedIn,
        farmSize,
        primaryUse,
        message,
        submissionDate: FieldValue.serverTimestamp(),
      });

      await queueInquiryEmails({
        db,
        adminTo,
        emailMeta,
        replyTo: resolveReplyToEmail(settings),
        name,
        email,
        service: serviceInterestedIn,
        message,
        details: [
          ['Phone', phone],
          ['Email', email],
          ['Region', location],
          ['Area to plant', farmSize && `${farmSize} ha`],
          ['Purpose', primaryUse],
        ],
      });
    }

    return NextResponse.json({ ok: true });
  } catch (error: unknown) {
    const messageText = error instanceof Error ? error.message : String(error);
    console.error('Inquiry API error:', messageText);
    return NextResponse.json({ error: 'Could not submit your enquiry.' }, { status: 500 });
  }
}
