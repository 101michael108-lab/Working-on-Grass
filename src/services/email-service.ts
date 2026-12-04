/**
 * @fileOverview A utility for triggering automated emails via the Firebase Trigger Email extension.
 */

import { initializeFirebase } from '@/firebase';
import { collection, addDoc, Firestore } from 'firebase/firestore';
import type { Firestore as AdminFirestore } from 'firebase-admin/firestore';
import { getSiteUrl } from '@/lib/site-url';
import { formatOrderRef } from '@/lib/order-number';
import { hasRecipient, isEmailish, primaryRecipient } from '@/lib/email-recipients';
import type { CourseSnapshot } from '@/lib/types';

/** Either the client Firestore or the Admin Firestore (server routes). */
type AnyFirestore = Firestore | AdminFirestore;

/**
 * Writes an email document to the `mail` collection (consumed by the Firebase
 * Trigger Email extension). Works with the client SDK (admin-authenticated UI,
 * permitted by the `mail` rule) or the Admin SDK (server routes, which bypass
 * rules). Untrusted/public flows must go through a server route with the Admin
 * SDK so clients can never write arbitrary `mail` documents.
 */
async function queueMail(db: AnyFirestore, emailData: Record<string, unknown>) {
  // `queuedAt` is ours, not the extension's. The extension only timestamps
  // documents it actually picks up, so without this there is no way to tell a
  // mail doc that is about to be sent from one that will never be sent — the
  // latter has no `delivery` field and no age. A plain Date (not a server
  // timestamp sentinel) keeps this working on both the client and Admin SDK.
  const data = { ...emailData, queuedAt: new Date() };

  // The document is always written first. It is the durable outbox record: if
  // the send below fails, the email still exists to be retried and to be seen
  // in the admin Email Log.
  if (typeof (db as { collection?: unknown }).collection === 'function') {
    const adminDb = db as AdminFirestore;

    // Server-side, so the provider can be called directly. Imported lazily
    // because this module is also imported by admin dashboard components.
    //
    // The bundler still emits the transport as a client chunk that nothing
    // loads: this branch needs an Admin SDK instance, which a browser cannot
    // produce. No credential is exposed either way — Next.js inlines only
    // NEXT_PUBLIC_* variables, so `process.env.RESEND_API_KEY` compiles to a
    // lookup against an empty object in the browser.
    const { claimedDelivery, dispatchQueuedMail, resolveTransport } = await import(
      '@/services/email-transport'
    );

    // When we are the sender, the document is created already claimed so the
    // Trigger Email extension cannot also send it during a switchover.
    const sendingOurselves = resolveTransport(process.env) === 'resend';
    const ref = await adminDb
      .collection('mail')
      .add(sendingOurselves ? { ...data, delivery: claimedDelivery() } : data);

    await dispatchQueuedMail(adminDb, ref.id, data);
    return ref;
  }

  const ref = await addDoc(collection(db as Firestore, 'mail'), data);
  // In the browser the provider key is unavailable by design, so ask the server
  // to send it. Best-effort: the outbox document is already written, so a failed
  // request leaves the email visible in the Email Log rather than losing it.
  await requestServerDispatch(ref.id);
  return ref;
}

/**
 * Ask the server to send an outbox document queued from the admin dashboard.
 * Quiet on failure by design — the email is already queued, and an undelivered
 * one shows up in the Email Log.
 */
async function requestServerDispatch(mailId: string): Promise<void> {
  if (typeof fetch !== 'function') return;
  try {
    await fetch('/api/admin/dispatch-mail', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mailId }),
    });
  } catch (e) {
    console.error('Could not ask the server to send the queued email:', e);
  }
}

interface OrderConfirmationPayload {
  /** One address, or several for an internal notification. */
  to: string | string[];
  orderId: string;
  /** Sequential customer-facing number; falls back to the short id when absent. */
  orderNumber?: number;
  orderDate?: Date | string;
  customerName: string;
  totalAmount: number;
  /** `course` is present on a seat for a training course; see CourseSnapshot. */
  items: Array<{ name: string; quantity: number; price: number; course?: CourseSnapshot }>;
  shippingInfo?: {
    email: string;
    firstName: string;
    lastName: string;
    phone?: string;
    address: string;
    city: string;
    postalCode: string;
    country: string;
  };
  /** Separate billing address — present only when it differs from shipping. */
  billingInfo?: {
    firstName: string;
    lastName: string;
    address: string;
    city: string;
    postalCode: string;
    country: string;
  };
  storeName?: string;
  fromEmail?: string;
  /**
   * Where a reply should go, which is not where the mail came from.
   *
   * `from` has to sit on the provider-verified sending domain
   * (orders@mail.workingongrass.co.za), and that is a sending identity, not a
   * mailbox someone reads — a reply to it bounces. So customer mail replies to
   * the business contact address, and the internal order alert replies to the
   * buyer, which makes answering them a single click.
   */
  replyTo?: string;
  /**
   * URL the invoice PDF is fetched from and attached. We attach by URL (not
   * inline bytes) so the Firestore `mail` doc stays tiny — Firestore rejects
   * large/complex nested payloads, and nodemailer fetches the URL at send time.
   */
  invoiceUrl?: string;
  /** Filename for the attached invoice (e.g. "Invoice-1001.pdf"). */
  invoiceFileName?: string;
  /**
   * Extra PDF attachments (e.g. product guides) alongside the invoice, each
   * fetched from its `path` URL at send time.
   */
  extraAttachments?: Array<{ filename: string; path: string }>;
  /**
   * Owner alert only: whether the customer's copy carried the course
   * information PDF, so the owners are not told to send what already went.
   */
  joiningPackAttached?: boolean;
  /**
   * Who is attending, when the order contains course seats. Internal only —
   * the buyer already knows who they booked for.
   */
  attendeeNames?: string;
}

interface StatusUpdatePayload {
  to: string;
  orderId: string;
  orderNumber?: number;
  customerName: string;
  newStatus: string;
  storeName?: string;
  fromEmail?: string;
  replyTo?: string;
}

interface InquiryPayload {
  to: string | string[];
  /**
   * Where a reply to the acknowledgment goes. The `from` address is a sending
   * identity, not a mailbox anyone reads, so without this a reply bounces.
   */
  replyTo?: string;
  customerName: string;
  customerEmail?: string;
  service: string;
  message?: string;
  /** Extra submitted fields (phone, region, hectares…) shown as a table in the admin email. */
  details?: Array<[label: string, value: string | undefined]>;
  storeName?: string;
  fromEmail?: string;
}

/** Escape user-submitted text before it goes into an email's HTML. */
function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string)
  );
}

type CourseLine = { name: string; quantity: number; course?: CourseSnapshot };
type BookedCourse = CourseLine & { course: CourseSnapshot };

/** The course seats in an order. Empty for an order of goods. */
function courseLinesOf(items: CourseLine[]): BookedCourse[] {
  return items.filter((i): i is BookedCourse => !!i.course);
}

/**
 * A boxed summary of each course booked: what, when, where, who and how many.
 *
 * This is the part of a course confirmation people come back to — it is where
 * they check the date and the venue the week before — so it sits at the top of
 * the email rather than below the invoice table.
 */
function courseSummaryHtml(lines: BookedCourse[]): string {
  const row = (label: string, value?: string) =>
    value
      ? `<tr><td style="padding: 4px 16px 4px 0; font-size: 13px; color: #6b7280; width: 96px; vertical-align: top;">${escapeHtml(label)}</td>` +
        `<td style="padding: 4px 0; font-weight: bold; color: #111;">${escapeHtml(value)}</td></tr>`
      : '';
  return lines
    .map((l) => {
      const where = [l.course.venue, l.course.location].filter((v) => v && v.trim()).join(', ');
      return `
            <div style="background-color: #f4f8f4; border: 1px solid #cfe0cf; border-left: 4px solid #1a3a1a; border-radius: 6px; padding: 16px 20px; margin: 20px 0;">
              <p style="margin: 0 0 10px 0; font-size: 17px; font-weight: bold; color: #1a3a1a;">${escapeHtml(l.name)}</p>
              <table style="border-collapse: collapse;">
                ${row('Dates', l.course.dates)}
                ${row('Venue', where)}
                ${row('Presenter', l.course.presenter)}
                ${row('Seats', String(l.quantity))}
              </table>
            </div>`;
    })
    .join('');
}

/**
 * Formats the "From" field to include a display name.
 * e.g., "Working on Grass <admin@workingongrass.co.za>"
 *
 * Returns undefined for anything that is not an address, which omits the header
 * and lets the Trigger Email extension's DEFAULT_FROM apply. A malformed `from`
 * is refused by most SMTP providers, and because every template shares this
 * helper, one bad value in Settings would otherwise stop all mail.
 */
function formatFrom(name: string, email?: string): string | undefined {
  if (!isEmailish(email)) return undefined;
  return `${name} <${email!.trim()}>`;
}

/**
 * Queues a customer order confirmation email in Firestore.
 */
export async function sendOrderConfirmationEmail(payload: OrderConfirmationPayload, db?: AnyFirestore) {
  if (!hasRecipient(payload.to)) return;

  const firestore = db || initializeFirebase().firestore;
  const itemsList = payload.items.map(i => `
    <tr>
      <td style="padding: 10px; border-bottom: 1px solid #eee;">${i.name} (x${i.quantity})</td>
      <td style="padding: 10px; border-bottom: 1px solid #eee; text-align: right;">R${(i.price * i.quantity).toFixed(2)}</td>
    </tr>
  `).join('');

  const storeName = payload.storeName || 'Working on Grass';
  const from = formatFrom(storeName, payload.fromEmail);
  const orderRef = formatOrderRef({ orderNumber: payload.orderNumber, id: payload.orderId });
  const orderDate = payload.orderDate
    ? new Date(payload.orderDate as any).toLocaleDateString('en-ZA', { year: 'numeric', month: 'long', day: 'numeric' })
    : new Date().toLocaleDateString('en-ZA', { year: 'numeric', month: 'long', day: 'numeric' });

  const courseLines = courseLinesOf(payload.items);
  const isCourseBooking = courseLines.length > 0;
  // Only "nothing to post" when every line is a seat; a book in the same order
  // still needs the address it is being sent to.
  const allCourse = isCourseBooking && courseLines.length === payload.items.length;
  const seatCount = courseLines.reduce((n, l) => n + l.quantity, 0);
  const hasJoiningPack = (payload.extraAttachments?.length ?? 0) > 0;

  const intro = isCourseBooking
    ? `We've received your payment and your ${seatCount > 1 ? `${seatCount} seats are` : 'seat is'} booked.` +
      (allCourse ? '' : ' The rest of your order is being prepared for dispatch.')
    : "We've received your payment. Your order is being prepared for dispatch.";

  // Only claims what this email actually does. The joining instructions are
  // attached when a guide PDF is set on the course, and otherwise promised by
  // Frits — never both, and never an attachment that is not there.
  const nextSteps = isCourseBooking
    ? `
            <h3 style="margin: 26px 0 8px 0; font-size: 15px; color: #1a3a1a;">What happens next</h3>
            <ul style="margin: 0; padding-left: 20px; color: #333;">
              ${payload.invoiceUrl ? '<li style="margin: 4px 0;">Your VAT invoice is attached to this email.</li>' : ''}
              <li style="margin: 4px 0;">${
                hasJoiningPack
                  ? 'Your joining instructions are attached to this email.'
                  : 'Frits will send joining instructions &mdash; directions to the venue and what to bring &mdash; before the course.'
              }</li>
              <li style="margin: 4px 0;">Questions, or someone else needs to take your seat? Just reply to this email.</li>
            </ul>`
    : '';

  const attending = isCourseBooking && payload.attendeeNames
    ? `
            <div style="background-color: #f9fafb; border-radius: 6px; padding: 14px 18px; margin: 0 0 20px 0;">
              <p style="margin: 0 0 6px 0; font-size: 12px; font-weight: bold; text-transform: uppercase; letter-spacing: 1px; color: #6b7280;">Booked for</p>
              <div style="white-space: pre-wrap; font-weight: bold;">${escapeHtml(payload.attendeeNames)}</div>
            </div>`
    : '';

  const addressBlock = payload.shippingInfo ? `
    <p style="margin: 2px 0; font-weight: bold;">${payload.shippingInfo.firstName} ${payload.shippingInfo.lastName}</p>
    ${payload.shippingInfo.phone ? `<p style="margin: 2px 0;">${payload.shippingInfo.phone}</p>` : ''}
    <p style="margin: 2px 0;">${payload.shippingInfo.address}</p>
    <p style="margin: 2px 0;">${payload.shippingInfo.city}, ${payload.shippingInfo.postalCode}</p>
    <p style="margin: 2px 0;">${payload.shippingInfo.country}</p>
  ` : '<p style="margin:0;">Not provided</p>';

  // Billing block — a distinct address when the buyer entered one, else "same".
  const billingBlock = payload.billingInfo ? `
    <p style="margin: 2px 0; font-weight: bold;">${payload.billingInfo.firstName} ${payload.billingInfo.lastName}</p>
    <p style="margin: 2px 0;">${payload.billingInfo.address}</p>
    <p style="margin: 2px 0;">${payload.billingInfo.city}, ${payload.billingInfo.postalCode}</p>
    <p style="margin: 2px 0;">${payload.billingInfo.country}</p>
  ` : `<p style="margin:0; color:#94a3b8;">Same as ${allCourse ? 'invoice' : 'shipping'} address</p>`;

  const emailData: any = {
    to: payload.to,
    ...(from && { from }),
    ...(payload.replyTo && { replyTo: payload.replyTo }),
    message: {
      // A seat on a course is a booking, not a parcel. Orders of goods keep
      // their existing subject, which tests and inbox filters depend on.
      subject: isCourseBooking
        ? `Booking confirmed ${orderRef}: ${courseLines[0].name} | ${storeName}`
        : `Order Confirmation ${orderRef} | ${storeName}`,
      html: `
        <div style="font-family: sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: auto; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
          <div style="background-color: #1a3a1a; padding: 30px; text-align: center;">
            <h1 style="color: #ffffff; margin: 0; font-size: 24px;">${storeName}</h1>
          </div>
          <div style="padding: 30px;">
            <p>Hello ${payload.customerName},</p>
            <p>${intro}</p>
            ${isCourseBooking ? courseSummaryHtml(courseLines) : ''}
            ${attending}

            <div style="background-color: #f8fafc; border-radius: 6px; padding: 16px 20px; margin: 20px 0; border-left: 4px solid #1a3a1a;">
              <table style="width: 100%; border-collapse: collapse;">
                <tr>
                  <td style="padding: 4px 0; font-size: 13px; color: #6b7280; width: 140px;">Order Number</td>
                  <td style="padding: 4px 0; font-weight: bold;">${orderRef}</td>
                </tr>
                <tr>
                  <td style="padding: 4px 0; font-size: 13px; color: #6b7280;">Order Date</td>
                  <td style="padding: 4px 0;">${orderDate}</td>
                </tr>
                <tr>
                  <td style="padding: 4px 0; font-size: 13px; color: #6b7280;">Email</td>
                  <td style="padding: 4px 0;">${payload.shippingInfo?.email || primaryRecipient(payload.to)}</td>
                </tr>
              </table>
            </div>

            <table style="width: 100%; border-collapse: collapse; margin: 20px 0; border: 1px solid #eee; border-radius: 4px;">
              <thead>
                <tr style="background-color: #f8fafc;">
                  <th style="padding: 10px; text-align: left; font-size: 13px;">Item</th>
                  <th style="padding: 10px; text-align: right; font-size: 13px;">Amount</th>
                </tr>
              </thead>
              <tbody>${itemsList}</tbody>
              <tfoot>
                <tr>
                  <td style="padding: 12px 10px; font-weight: bold; border-top: 2px solid #eee;">Total Paid</td>
                  <td style="padding: 12px 10px; text-align: right; font-weight: bold; color: #c2410c; border-top: 2px solid #eee;">R${payload.totalAmount.toFixed(2)}</td>
                </tr>
              </tfoot>
            </table>

            <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
              <tr>
                <td style="vertical-align: top; width: 50%; padding-right: 10px;">
                  <div style="background-color: #f9fafb; border-radius: 6px; padding: 14px;">
                    <p style="margin: 0 0 8px 0; font-size: 12px; font-weight: bold; text-transform: uppercase; letter-spacing: 1px; color: #6b7280;">${allCourse ? 'Invoice Address' : 'Shipping Address'}</p>
                    ${addressBlock}
                  </div>
                </td>
                <td style="vertical-align: top; width: 50%; padding-left: 10px;">
                  <div style="background-color: #f9fafb; border-radius: 6px; padding: 14px;">
                    <p style="margin: 0 0 8px 0; font-size: 12px; font-weight: bold; text-transform: uppercase; letter-spacing: 1px; color: #6b7280;">Billing Address</p>
                    ${billingBlock}
                  </div>
                </td>
              </tr>
            </table>

            ${nextSteps}

            <p style="margin-top: 24px; font-size: 14px; color: #64748b;">Regards,<br/><strong>The ${storeName} Team</strong></p>
          </div>
          <div style="background-color: #f8fafc; padding: 16px; text-align: center; font-size: 12px; color: #94a3b8; border-top: 1px solid #eee;">
            ${storeName} &bull; Modimolle, Limpopo, South Africa
          </div>
        </div>
      `,
      text: isCourseBooking
        ? `Thank you, ${payload.customerName}. Booking ${orderRef} is confirmed: ` +
          courseLines
            .map((l) => `${l.name}, ${l.course.dates}${l.course.venue ? `, ${l.course.venue}` : ''} (${l.quantity} seat${l.quantity > 1 ? 's' : ''})`)
            .join('; ') +
          `. Total paid: R${payload.totalAmount.toFixed(2)}.`
        : `Thank you, ${payload.customerName}. Order ${orderRef} confirmed on ${orderDate}. Total: R${payload.totalAmount.toFixed(2)}.`
    }
  };

  // Attach the invoice and any product guides by URL. The Trigger Email
  // extension passes `message.attachments` to nodemailer, which fetches each
  // `path` URL at send time — keeping the Firestore `mail` doc small (embedding
  // the PDF bytes inline made Firestore reject the write).
  const attachments: Array<Record<string, unknown>> = [];
  if (payload.invoiceUrl) {
    attachments.push({
      filename: payload.invoiceFileName || `Invoice-${orderRef.replace('#', '')}.pdf`,
      path: payload.invoiceUrl,
      contentType: 'application/pdf',
    });
  }
  for (const guide of payload.extraAttachments ?? []) {
    attachments.push({
      filename: guide.filename,
      path: guide.path,
      contentType: 'application/pdf',
    });
  }
  if (attachments.length > 0) {
    emailData.message.attachments = attachments;
  }

  return queueMail(firestore, emailData);
}

/**
 * Queues an automated status update email.
 */
export async function sendOrderStatusUpdateEmail(payload: StatusUpdatePayload, db?: AnyFirestore) {
  const firestore = db || initializeFirebase().firestore;
  const storeName = payload.storeName || 'Working on Grass';
  const from = formatFrom(storeName, payload.fromEmail);
  
  const emailData: any = {
    to: payload.to,
    ...(from && { from }),
    ...(payload.replyTo && { replyTo: payload.replyTo }),
    message: {
      subject: `Order Update: ${formatOrderRef({ orderNumber: payload.orderNumber, id: payload.orderId })} is ${payload.newStatus} | ${storeName}`,
      html: `
        <div style="font-family: sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: auto; border: 1px solid #e2e8f0; border-radius: 8px; padding: 30px;">
          <h2 style="color: #1a3a1a;">Your order status has changed</h2>
          <p>Hello ${payload.customerName},</p>
          <p>The status of your order <strong>${formatOrderRef({ orderNumber: payload.orderNumber, id: payload.orderId })}</strong> has been updated to: <strong>${payload.newStatus}</strong></p>
          <hr style="margin: 30px 0; border: 0; border-top: 1px solid #eee;" />
          <p style="font-size: 12px; color: #94a3b8; text-align: center;">${storeName} | Modimolle, Limpopo</p>
        </div>
      `
    }
  };

  return queueMail(firestore, emailData);
}

/**
 * Queues an internal admin notification for new orders.
 */
export async function sendAdminOrderNotification(payload: OrderConfirmationPayload, db?: AnyFirestore) {
  // Queueing a mail doc with no recipient is a guaranteed extension error.
  if (!hasRecipient(payload.to)) return;
  const firestore = db || initializeFirebase().firestore;
  const storeName = payload.storeName || 'Working on Grass';
  const from = formatFrom(storeName, payload.fromEmail);
  const orderRef = formatOrderRef({ orderNumber: payload.orderNumber, id: payload.orderId });
  const orderDate = payload.orderDate
    ? new Date(payload.orderDate as any).toLocaleDateString('en-ZA', { year: 'numeric', month: 'long', day: 'numeric' })
    : new Date().toLocaleDateString('en-ZA', { year: 'numeric', month: 'long', day: 'numeric' });

  const courseLines = courseLinesOf(payload.items);
  const isCourseBooking = courseLines.length > 0;
  const allCourse = isCourseBooking && courseLines.length === payload.items.length;
  const seatCount = courseLines.reduce((n, l) => n + l.quantity, 0);

  const itemsList = payload.items.map(i => `
    <tr>
      <td style="padding: 8px; border-bottom: 1px solid #eee;">${i.name} (x${i.quantity})</td>
      <td style="padding: 8px; border-bottom: 1px solid #eee; text-align: right;">R${(i.price * i.quantity).toFixed(2)}</td>
    </tr>
  `).join('');

  const emailData: any = {
    to: payload.to,
    ...(from && { from }),
    ...(payload.replyTo && { replyTo: payload.replyTo }),
    message: {
      // "[SALES]" stays the prefix either way, so any inbox rule the owners
      // filter on still catches course bookings.
      subject: isCourseBooking
        ? `[SALES] Course booking ${orderRef} - ${payload.customerName}`
        : `[SALES] New Order ${orderRef} - ${payload.customerName}`,
      html: `
        <div style="font-family: sans-serif; line-height: 1.5; color: #111; max-width: 700px; margin: auto; border: 2px solid #1a3a1a; padding: 40px;">
          <div style="border-bottom: 2px solid #eee; padding-bottom: 20px; margin-bottom: 30px;">
            <h1 style="color: #1a3a1a; margin: 0; font-size: 24px;">${isCourseBooking ? 'New Course Booking' : 'New Paid Order Received'}</h1>
            <p style="color: #666; margin: 5px 0 0 0;">Order ${orderRef} &bull; ${orderDate}</p>
          </div>
          ${isCourseBooking ? courseSummaryHtml(courseLines) : ''}

          <table style="width: 100%; border-collapse: collapse; margin-bottom: 30px;">
            <tr>
              <td style="vertical-align: top; width: 50%; padding-right: 20px;">
                <h3 style="font-size: 12px; text-transform: uppercase; color: #999; margin: 0 0 10px 0; letter-spacing: 1px;">Customer Details</h3>
                <p style="margin: 2px 0; font-weight: bold;">${payload.customerName}</p>
                <p style="margin: 2px 0; color: #007bff;">${payload.shippingInfo?.email || 'No email'}</p>
                ${payload.shippingInfo?.phone ? `<p style="margin: 2px 0;">${payload.shippingInfo.phone}</p>` : ''}
              </td>
              <td style="vertical-align: top; width: 50%;">
                <h3 style="font-size: 12px; text-transform: uppercase; color: #999; margin: 0 0 10px 0; letter-spacing: 1px;">${allCourse ? 'Invoice Address' : 'Shipping Address'}</h3>
                ${payload.shippingInfo ? `
                    <p style="margin: 2px 0;">${payload.shippingInfo.address}</p>
                    <p style="margin: 2px 0;">${payload.shippingInfo.city}, ${payload.shippingInfo.postalCode}</p>
                    <p style="margin: 2px 0;">${payload.shippingInfo.country}</p>
                ` : '<p>No shipping info provided.</p>'}
              </td>
            </tr>
          </table>

          ${payload.attendeeNames ? `
          <div style="border: 1px solid #1a3a1a; background-color: #f4f8f4; padding: 16px 20px; margin-bottom: 30px;">
            <h3 style="font-size: 12px; text-transform: uppercase; color: #1a3a1a; margin: 0 0 8px 0; letter-spacing: 1px;">Attending</h3>
            <div style="white-space: pre-wrap; font-weight: bold;">${escapeHtml(payload.attendeeNames)}</div>
          </div>` : ''}

          <h3 style="font-size: 12px; text-transform: uppercase; color: #999; margin-bottom: 10px; letter-spacing: 1px;">Ordered Items</h3>
          <table style="width: 100%; border-collapse: collapse; margin-bottom: 30px;">
            <thead>
                <tr style="background-color: #f4f4f4;">
                    <th style="padding: 10px; text-align: left; font-size: 13px;">Item</th>
                    <th style="padding: 10px; text-align: right; font-size: 13px;">Amount</th>
                </tr>
            </thead>
            <tbody>${itemsList}</tbody>
            <tfoot>
                <tr>
                    <td style="padding: 20px 10px 10px 10px; text-align: right; font-weight: bold; font-size: 18px;">Total Paid:</td>
                    <td style="padding: 20px 10px 10px 10px; text-align: right; font-weight: bold; font-size: 18px; color: #c2410c;">R${payload.totalAmount.toFixed(2)}</td>
                </tr>
            </tfoot>
          </table>

          <div style="border-top: 1px dashed #ccc; padding-top: 20px; font-size: 12px; color: #888;">
            <p>This email serves as an official order notification for <strong>${storeName}</strong>.
            Payment has been successfully processed via PayFast. ${
              isCourseBooking
                ? payload.joiningPackAttached
                  ? `Add the attendee${seatCount > 1 ? 's' : ''} to the course list. The customer has been sent the course information PDF (programme, what to bring, directions) with their confirmation.`
                  : `Add the attendee${seatCount > 1 ? 's' : ''} to the course list, and send joining instructions before the course &mdash; the customer has been told to expect them from Frits.`
                : 'Please fulfill this order as soon as possible.'
            }</p>
          </div>
        </div>
      `
    }
  };

  return queueMail(firestore, emailData);
}

/**
 * Queues a "Thank You" acknowledgment for an inquiry.
 */
export async function sendInquiryAcknowledgmentEmail(payload: InquiryPayload, db?: AnyFirestore) {
  if (!hasRecipient(payload.to)) return;
  const firestore = db || initializeFirebase().firestore;
  const storeName = payload.storeName || 'Working on Grass';
  const from = formatFrom(storeName, payload.fromEmail);

  const emailData: any = {
    to: payload.to,
    ...(from && { from }),
    ...(payload.replyTo && { replyTo: payload.replyTo }),
    message: {
      subject: `Inquiry Received: ${payload.service} | ${storeName}`,
      html: `
        <div style="font-family: sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: auto; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
          <div style="background-color: #1a3a1a; padding: 20px; text-align: center;">
            <h2 style="color: #ffffff; margin: 0;">${storeName}</h2>
          </div>
          <div style="padding: 30px;">
            <p>Hello ${escapeHtml(payload.customerName)},</p>
            <p>Thank you for reaching out to us regarding <strong>${escapeHtml(payload.service)}</strong>. We have received your inquiry and ecologist Frits van Oudtshoorn will review your request and get back to you shortly.</p>
            <div style="background-color: #f8fafc; padding: 15px; border-radius: 4px; border-left: 4px solid #1a3a1a; margin: 20px 0;">
                <p style="margin: 0; font-size: 14px; color: #64748b;"><em>Our typical response time for technical assessments and seed quotes is 1-2 business days.</em></p>
            </div>
            <p style="font-size: 14px; color: #64748b;">Regards,<br/>The Working on Grass Team</p>
          </div>
        </div>
      `
    }
  };

  return queueMail(firestore, emailData);
}

interface CourseReservationPayload {
  to: string;
  customerName: string;
  courseName: string;
  /** Looked up server-side from the product, never taken from the browser. */
  course?: CourseSnapshot;
  seats: number;
  paymentMethod?: string;
  isWaitingList: boolean;
  storeName?: string;
  fromEmail?: string;
  replyTo?: string;
}

/**
 * Confirms a seat reservation (or a waiting-list place) back to the person who
 * made it.
 *
 * Reservations used to get the generic enquiry acknowledgment, which talked
 * about "technical assessments and seed quotes" and never repeated back the
 * course, the dates or how many seats were asked for. Someone reserving three
 * days away from a farm needs exactly those, plus what happens next and
 * whether their seat is actually held yet — which it is not until paid, and
 * says so, matching the booking terms.
 */
export async function sendCourseReservationAcknowledgmentEmail(
  payload: CourseReservationPayload,
  db?: AnyFirestore
) {
  if (!hasRecipient(payload.to)) return;
  const firestore = db || initializeFirebase().firestore;
  const storeName = payload.storeName || 'Working on Grass';
  const from = formatFrom(storeName, payload.fromEmail);
  const seats = payload.seats;
  const seatWord = `${seats} seat${seats === 1 ? '' : 's'}`;

  const summary = courseSummaryHtml([
    {
      name: payload.courseName,
      quantity: seats,
      course: payload.course ?? { dates: 'Dates to be confirmed' },
    },
  ]);

  const body = payload.isWaitingList
    ? `
            <p>This course is fully booked at the moment, so we've put you on the waiting list for ${escapeHtml(seatWord)}.</p>
            ${summary}
            <h3 style="margin: 26px 0 8px 0; font-size: 15px; color: #1a3a1a;">What happens next</h3>
            <ul style="margin: 0; padding-left: 20px; color: #333;">
              <li style="margin: 4px 0;">If a seat opens up, Frits will contact you straight away.</li>
              <li style="margin: 4px 0;">Either way, you'll be among the first to hear when the next course is scheduled.</li>
              <li style="margin: 4px 0;">Nothing to pay unless a seat is offered to you.</li>
            </ul>`
    : `
            <p>Thank you &mdash; we've received your request for ${escapeHtml(seatWord)}.</p>
            ${summary}
            ${payload.paymentMethod ? `<p style="margin: 0 0 4px 0;"><span style="color: #6b7280;">You'd like to pay by:</span> <strong>${escapeHtml(payload.paymentMethod)}</strong></p>` : ''}
            <h3 style="margin: 26px 0 8px 0; font-size: 15px; color: #1a3a1a;">What happens next</h3>
            <ul style="margin: 0; padding-left: 20px; color: #333;">
              <li style="margin: 4px 0;">Frits will email you an invoice, usually within 1&ndash;2 business days.</li>
              <li style="margin: 4px 0;"><strong>Your seat is confirmed once payment is received</strong> &mdash; seats are limited and go in the order payments arrive.</li>
              <li style="margin: 4px 0;">Need to change the number of seats or add billing details for the invoice? Just reply to this email.</li>
            </ul>`;

  const emailData: any = {
    to: payload.to,
    ...(from && { from }),
    ...(payload.replyTo && { replyTo: payload.replyTo }),
    message: {
      subject: payload.isWaitingList
        ? `You're on the waiting list: ${payload.courseName} | ${storeName}`
        : `Seat request received: ${payload.courseName} | ${storeName}`,
      html: `
        <div style="font-family: sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: auto; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
          <div style="background-color: #1a3a1a; padding: 24px; text-align: center;">
            <h2 style="color: #ffffff; margin: 0;">${storeName}</h2>
          </div>
          <div style="padding: 30px;">
            <p>Hello ${escapeHtml(payload.customerName)},</p>
            ${body}
            <p style="margin-top: 24px; font-size: 14px; color: #64748b;">Regards,<br/><strong>Frits van Oudtshoorn</strong><br/>${storeName}</p>
          </div>
          <div style="background-color: #f8fafc; padding: 16px; text-align: center; font-size: 12px; color: #94a3b8; border-top: 1px solid #eee;">
            ${storeName} &bull; Modimolle, Limpopo, South Africa
          </div>
        </div>
      `,
      text: payload.isWaitingList
        ? `Hello ${payload.customerName}. ${payload.courseName} is fully booked; you are on the waiting list for ${seatWord}. Frits will contact you if a seat opens up.`
        : `Hello ${payload.customerName}. We have received your request for ${seatWord} on ${payload.courseName}` +
          `${payload.course?.dates ? ` (${payload.course.dates})` : ''}. Frits will email you an invoice; your seat is confirmed once payment is received.`,
    },
  };

  return queueMail(firestore, emailData);
}

/**
 * Queues an internal notification for new inquiries.
 */
export async function sendAdminInquiryNotification(payload: InquiryPayload, db?: AnyFirestore) {
  if (!hasRecipient(payload.to)) return;
  const firestore = db || initializeFirebase().firestore;
  const storeName = payload.storeName || 'Working on Grass';
  const from = formatFrom(storeName, payload.fromEmail);

  const customerEmail = payload.customerEmail?.includes('@') ? payload.customerEmail : undefined;
  const detailRows = (payload.details ?? [])
    .filter(([, value]) => value && value.trim())
    .map(
      ([label, value]) =>
        `<tr><td style="padding: 4px 16px 4px 0; color: #64748b; vertical-align: top;">${escapeHtml(label)}</td>` +
        `<td style="padding: 4px 0;"><strong>${escapeHtml(value)}</strong></td></tr>`
    )
    .join('');

  const emailData: any = {
    to: payload.to,
    ...(from && { from }),
    // So hitting "Reply" answers the customer, not our own sender address.
    ...(customerEmail && { replyTo: customerEmail }),
    message: {
      subject: `[NEW LEAD] ${payload.service} - ${payload.customerName}`,
      html: `
        <div style="font-family: sans-serif;">
          <h2 style="color: #1a3a1a;">New Inquiry Received</h2>
          <p><strong>Service:</strong> ${escapeHtml(payload.service)}</p>
          <p><strong>From:</strong> ${escapeHtml(payload.customerName)} (${escapeHtml(payload.customerEmail || 'No email provided')})</p>
          ${detailRows ? `<table style="border-collapse: collapse; margin: 8px 0 4px;">${detailRows}</table>` : ''}
          <hr/>
          <p><strong>Message / Requirements:</strong></p>
          <div style="white-space: pre-wrap; background: #f1f5f9; padding: 15px; border-radius: 4px;">${escapeHtml(payload.message || 'No additional details provided.')}</div>
          <p style="margin-top: 20px;"><a href="${getSiteUrl()}/admin/inquiries">View in Admin Dashboard</a></p>
        </div>
      `
    }
  };

  return queueMail(firestore, emailData);
}

interface PaymentProblemPayload {
  to: string | string[];
  orderId: string;
  orderNumber?: number;
  customerName: string;
  customerEmail?: string;
  /** What PayFast reported in the ITN, e.g. "COMPLETE" or "FAILED". */
  paymentStatus?: string;
  /** What PayFast says was actually charged. */
  amountPaid?: number;
  /** What the server-priced order says it should have been. */
  expectedAmount: number;
  /** Plain-English description of what is wrong. */
  problem: string;
  /** What the system did about it, so the owner knows where things stand. */
  actionTaken: string;
  storeName?: string;
  fromEmail?: string;
}

/**
 * Queues an urgent admin alert for an order the system refused to fulfil.
 *
 * This exists because the dangerous cases used to be the quiet ones: a payment
 * whose amount does not match the server-priced total gets the order cancelled,
 * which means money may have moved while nobody was told anything. A refusal is
 * a decision a human has to review, so it has to leave the building.
 */
export async function sendAdminPaymentProblemNotification(payload: PaymentProblemPayload, db?: AnyFirestore) {
  if (!hasRecipient(payload.to)) return;
  const firestore = db || initializeFirebase().firestore;
  const storeName = payload.storeName || 'Working on Grass';
  const from = formatFrom(storeName, payload.fromEmail);
  const orderRef = formatOrderRef({ orderNumber: payload.orderNumber, id: payload.orderId });

  const row = (label: string, value: string) => `
    <tr>
      <td style="padding: 6px 16px 6px 0; color: #64748b; vertical-align: top; white-space: nowrap;">${escapeHtml(label)}</td>
      <td style="padding: 6px 0;"><strong>${escapeHtml(value)}</strong></td>
    </tr>
  `;

  const emailData: any = {
    to: payload.to,
    ...(from && { from }),
    message: {
      subject: `[ACTION REQUIRED] Order ${orderRef} payment problem`,
      html: `
        <div style="font-family: sans-serif; line-height: 1.5; color: #111; max-width: 700px; margin: auto; border: 2px solid #b91c1c; padding: 32px;">
          <div style="border-bottom: 2px solid #eee; padding-bottom: 16px; margin-bottom: 24px;">
            <h1 style="color: #b91c1c; margin: 0; font-size: 22px;">Order payment needs review</h1>
            <p style="color: #666; margin: 6px 0 0 0;">Order ${orderRef} &bull; ${escapeHtml(payload.customerName)}</p>
          </div>

          <p style="background-color: #fef2f2; border-left: 4px solid #b91c1c; padding: 14px 16px; margin: 0 0 24px 0;">
            ${escapeHtml(payload.problem)}
          </p>

          <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px; font-size: 14px;">
            ${row('Customer', payload.customerName)}
            ${payload.customerEmail ? row('Email', payload.customerEmail) : ''}
            ${payload.paymentStatus ? row('PayFast status', payload.paymentStatus) : ''}
            ${payload.amountPaid != null ? row('Amount paid', `R${payload.amountPaid.toFixed(2)}`) : ''}
            ${row('Order total', `R${payload.expectedAmount.toFixed(2)}`)}
          </table>

          <p style="margin: 0 0 24px 0;"><strong>What the system did:</strong> ${escapeHtml(payload.actionTaken)}</p>

          <div style="border-top: 1px dashed #ccc; padding-top: 16px; font-size: 12px; color: #888;">
            <p style="margin: 0;">Check this order against your PayFast dashboard before refunding or dispatching anything.
            <a href="${getSiteUrl()}/admin/orders">Open the orders dashboard</a>.</p>
          </div>
        </div>
      `,
      text:
        `Order ${orderRef} payment needs review. ${payload.problem} ` +
        `Paid: ${payload.amountPaid != null ? `R${payload.amountPaid.toFixed(2)}` : 'unknown'}, ` +
        `expected: R${payload.expectedAmount.toFixed(2)}. ${payload.actionTaken}`,
    },
  };

  return queueMail(firestore, emailData);
}
