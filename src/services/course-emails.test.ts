import { describe, it, expect } from 'vitest';

/**
 * What the person booking and the owners actually receive for a course.
 *
 * These read the queued email documents, so they check the words people see,
 * not just that something was sent. The defect they guard: every notification
 * fired, but a seat on an in-person course was confirmed as "being prepared for
 * dispatch" with a shipping address, and a reservation was acknowledged with a
 * line about "technical assessments and seed quotes".
 */

const COURSE = {
  dates: '16–18 February 2027',
  venue: 'ALUT training farm',
  location: 'Modimolle',
  presenter: 'Frits van Oudtshoorn',
};

function fakeDb() {
  const queued: Array<Record<string, any>> = [];
  let order: Record<string, any> = {};
  const db: any = {
    collection: (name: string) => {
      if (name !== 'mail') throw new Error(`unexpected collection ${name}`);
      return {
        add: async (data: Record<string, any>) => {
          queued.push(data);
          return { id: `mail_${queued.length}` };
        },
      };
    },
    runTransaction: async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        get: async () => ({ exists: true, data: () => order }),
        set: (_ref: unknown, data: Record<string, any>) => {
          order = { ...order, ...data };
        },
      }),
  };
  const orderRef: any = { firestore: db, set: async () => {} };
  const bySubject = (prefix: string) => queued.find((m) => String(m.message.subject).startsWith(prefix));
  return { db, orderRef, queued, bySubject, setOrder: (o: Record<string, any>) => (order = o) };
}

async function bookCourse(opts: { seats?: number; attendeeNames?: string; withBook?: boolean; guide?: boolean } = {}) {
  const { ensureOrderNotifications } = await import('./order-notifications');
  const fake = fakeDb();
  const items: any[] = [
    { productId: 'c1', name: 'Advanced Grass Identification Course', quantity: opts.seats ?? 1, price: 4250, course: COURSE },
  ];
  if (opts.withBook) items.push({ productId: 'b1', name: 'Guide to Grasses', quantity: 1, price: 450 });
  const order = {
    orderNumber: 1042,
    totalAmount: 4250 * (opts.seats ?? 1) + (opts.withBook ? 600 : 0),
    items,
    shippingInfo: {
      email: 'thandi@example.com', firstName: 'Thandi', lastName: 'Mokoena',
      address: '1 Kerk St', city: 'Modimolle', postalCode: '0510', country: 'South Africa',
    },
    ...(opts.attendeeNames ? { attendeeNames: opts.attendeeNames } : {}),
  };
  fake.setOrder(order);
  await ensureOrderNotifications({
    orderRef: fake.orderRef,
    order,
    orderId: 'o1',
    settings: { storeName: 'Working on Grass' } as any,
    invoiceUrl: 'https://example.com/invoice.pdf',
    extraAttachments: opts.guide ? [{ filename: 'Joining-instructions.pdf', path: 'https://example.com/j.pdf' }] : [],
  });
  return fake;
}

describe('booking confirmation to the person booking', () => {
  it('reads as a booked seat, not a parcel', async () => {
    const fake = await bookCourse();
    const mail = fake.bySubject('Booking confirmed')!;
    expect(mail.message.subject).toBe('Booking confirmed #1042: Advanced Grass Identification Course | Working on Grass');
    expect(mail.message.html).toContain('your seat is booked');
    expect(mail.message.html).not.toContain('prepared for dispatch');
    expect(mail.message.html).not.toContain('Shipping Address');
    expect(mail.message.html).toContain('Invoice Address');
  });

  it('tells them when and where', async () => {
    const html = (await bookCourse()).bySubject('Booking confirmed')!.message.html;
    expect(html).toContain('16–18 February 2027');
    expect(html).toContain('ALUT training farm, Modimolle');
    expect(html).toContain('Frits van Oudtshoorn');
  });

  it('counts the seats and shows back who they booked for', async () => {
    const html = (await bookCourse({ seats: 2, attendeeNames: 'Thandi Mokoena\nJan van Wyk' })).bySubject('Booking confirmed')!.message.html;
    expect(html).toContain('2 seats are booked');
    expect(html).toContain('Booked for');
    expect(html).toContain('Jan van Wyk');
  });

  it('promises joining instructions from Frits when none are attached', async () => {
    const html = (await bookCourse()).bySubject('Booking confirmed')!.message.html;
    expect(html).toContain('Frits will send joining instructions');
    expect(html).not.toContain('joining instructions are attached');
  });

  it('says they are attached only when a guide really is', async () => {
    const html = (await bookCourse({ guide: true })).bySubject('Booking confirmed')!.message.html;
    expect(html).toContain('Your joining instructions are attached');
    expect(html).not.toContain('Frits will send joining instructions');
  });

  it('keeps the shipping address when a book is in the same order', async () => {
    const html = (await bookCourse({ withBook: true })).bySubject('Booking confirmed')!.message.html;
    expect(html).toContain('The rest of your order is being prepared for dispatch');
    expect(html).toContain('Shipping Address');
  });
});

describe('booking alert to the owners', () => {
  it('is a course booking with the dates, under the [SALES] prefix', async () => {
    const fake = await bookCourse({ seats: 2, attendeeNames: 'Thandi Mokoena\nJan van Wyk' });
    const mail = fake.bySubject('[SALES]')!;
    expect(mail.message.subject).toBe('[SALES] Course booking #1042 - Thandi Mokoena');
    expect(mail.message.html).toContain('New Course Booking');
    expect(mail.message.html).toContain('16–18 February 2027');
    expect(mail.message.html).toContain('Jan van Wyk');
    expect(mail.message.html).toContain('Add the attendees to the course list');
    expect(mail.message.html).not.toContain('fulfill this order');
  });

  it('asks the owners to send joining instructions only when none went out', async () => {
    const without = (await bookCourse()).bySubject('[SALES]')!.message.html;
    expect(without).toContain('send joining instructions before the course');

    const withPack = (await bookCourse({ guide: true })).bySubject('[SALES]')!.message.html;
    expect(withPack).toContain('has been sent the course information PDF');
    expect(withPack).not.toContain('send joining instructions');
  });
});

describe('reservation acknowledgment to the person reserving', () => {
  async function reserve(isWaitingList: boolean) {
    const { sendCourseReservationAcknowledgmentEmail } = await import('./email-service');
    const fake = fakeDb();
    await sendCourseReservationAcknowledgmentEmail(
      {
        to: 'thandi@example.com',
        customerName: 'Thandi',
        courseName: 'Advanced Grass Identification Course',
        course: COURSE,
        seats: 3,
        paymentMethod: isWaitingList ? undefined : 'EFT against an invoice',
        isWaitingList,
        storeName: 'Working on Grass',
        replyTo: 'frits@workingongrass.co.za',
      },
      fake.db
    );
    return fake.queued[0];
  }

  it('confirms the request back, with dates, venue, seats and how they will pay', async () => {
    const mail = await reserve(false);
    expect(mail.message.subject).toBe('Seat request received: Advanced Grass Identification Course | Working on Grass');
    expect(mail.message.html).toContain('3 seats');
    expect(mail.message.html).toContain('16–18 February 2027');
    expect(mail.message.html).toContain('ALUT training farm, Modimolle');
    expect(mail.message.html).toContain('EFT against an invoice');
  });

  it('is honest that the seat is held only once paid', async () => {
    const html = (await reserve(false)).message.html;
    expect(html).toContain('Your seat is confirmed once payment is received');
    expect(html).toContain('Frits will email you an invoice');
  });

  it('no longer talks about seed quotes', async () => {
    const html = (await reserve(false)).message.html;
    expect(html).not.toContain('seed quotes');
    expect(html).not.toContain('technical assessments');
  });

  it('can be replied to', async () => {
    expect((await reserve(false)).replyTo).toBe('frits@workingongrass.co.za');
  });

  it('says waiting list, and asks for no payment, when the course is full', async () => {
    const mail = await reserve(true);
    expect(mail.message.subject).toBe("You're on the waiting list: Advanced Grass Identification Course | Working on Grass");
    expect(mail.message.html).toContain('fully booked');
    expect(mail.message.html).toContain('Nothing to pay unless a seat is offered');
    expect(mail.message.html).not.toContain('email you an invoice');
  });
});
