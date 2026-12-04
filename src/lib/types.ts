
import type { OrderEmailStatus } from '@/lib/mail-delivery';

export type Service = {
  title: string;
  description: string;
  cta: string;
  whoIsItFor: string;
};

export type Specification = {
  feature: string;
  description: string;
};

export type EnabledSections = {
  longDescription?: boolean;      // "About This Product" editorial body
  whatsInside?: boolean;          // Feature bullet list
  whoItsFor?: boolean;            // Target audience
  howItWorks?: boolean;           // Operational instructions
  fieldApplication?: boolean;     // Practical field use
  specifications?: boolean;       // Technical spec table
  expertRecommendation?: boolean; // Authority quote / blockquote
  valueProposition?: boolean;     // Callout banner
  calibrationNote?: boolean;      // Warning / calibration alert
};

/**
 * The extra facts a training course needs and a book does not.
 *
 * Courses are ordinary `products` in the `Training` category rather than a
 * collection of their own, which is what lets a booking reuse the whole
 * checkout: server-side re-pricing, PayFast, the numbered VAT invoice, the
 * confirmation email and the `[SALES]` alert all work unchanged. `stock` is
 * the seat count, so the existing atomic decrement in the ITN is also the
 * thing that stops a course being oversold.
 */
export type CourseDetails = {
  /** ISO `YYYY-MM-DD`. Drives sorting, the Event schema and "upcoming" vs past. */
  startDate: string;
  /** ISO `YYYY-MM-DD`. Omit for a single-day course. */
  endDate?: string;
  /** Overrides the derived range when the dates need words (e.g. "Two Saturdays in March"). */
  dateLabel?: string;
  /** Where it runs, e.g. "ALUT training farm". */
  venue?: string;
  /** Town, used for the Event schema's address and shown under the venue. */
  location?: string;
  presenter?: string;
  /**
   * What the fee covers, one per line. Worth filling in: "are meals included"
   * is the question a three-day course on a farm gets asked most.
   */
  included?: string[];
  /** What the fee does not cover, one per line. */
  excluded?: string[];
  /** e.g. "Certificate of attendance awarded to all participants". */
  certificate?: string;
  /**
   * What the course actually consists of, in order.
   *
   * The single thing that makes a course page read as a course rather than as
   * a product listing: a buyer deciding on three days away from the farm wants
   * to know what those three days hold. Free-form so it can be a day-by-day
   * timetable or a list of themes.
   */
  programme?: Array<CourseProgrammeItem>;
  /** What attendees should bring, one item per line. */
  whatToBring?: string[];
  /** A Google Maps (or similar) link to the venue. */
  mapUrl?: string;
};

/**
 * One block of the programme: usually a day.
 *
 * `sessions` is the timed timetable for that block. `detail` is a one-line
 * summary of it; older pages that predate the timetable show `detail` alone,
 * so it is worth keeping even when `sessions` is filled in.
 */
export type CourseProgrammeItem = {
  title: string;
  detail?: string;
  sessions?: Array<{ time: string; activity: string }>;
};

export type Product = {
  id: string;
  name: string;
  price: number;
  /** Discounted price. When set below `price`, customers pay this and `price` is shown struck through. */
  salePrice?: number;
  stock: number;
  /** When set, overrides the store-wide shipping fee from Settings for this product. */
  shippingFee?: number;
  /** Digital product (e.g. PDF, online course) — never charged shipping. */
  isDigital?: boolean;
  /**
   * Present on training courses. Its `startDate` is what makes a product a
   * bookable course rather than a thing in a box — see `src/lib/courses.ts`.
   */
  course?: CourseDetails;
  description: string;      // Short description / tagline (shown in header)
  longDescription?: string; // Full editorial body text
  category: string;
  images?: string[];
  sku?: string;
  brand?: string;

  /**
   * Optional PDF guide emailed to the customer when this product is purchased.
   * On a course it is the course information pack: attached to the booking
   * confirmation and also offered as a public download on the course page.
   * On anything else it is the thing being paid for, so it is never linked.
   */
  guideUrl?: string;
  /** Display filename for the attached guide (e.g. "Grazing-Guide.pdf"). */
  guideName?: string;

  /** Which optional page sections are active. Replaces the old layout enum. */
  enabledSections?: EnabledSections;

  /** @deprecated Use enabledSections instead. Kept for backwards compatibility. */
  layout?: 'standard' | 'in-depth' | 'book';

  // Content fields — rendered when corresponding section is enabled
  valueProposition?: string;
  specifications?: Specification[];
  features?: string[];
  howItWorks?: string;
  fieldUse?: string;
  authorityStatement?: string;
  calibrationNote?: string;
  targetAudience?: string;
};


export type CartItem = {
  product: Product;
  quantity: number;
};

export type SeedCategory = {
  name: string;
  subCategories: {
    name: string;
    types: string[];
  }[];
};

/**
 * The course as it stood when the seat was bought: dates and venue are copied
 * onto the order rather than looked up later, so a confirmation email, an
 * invoice or a dispute months on shows what the customer actually booked even
 * if the course was moved afterwards.
 */
export type CourseSnapshot = {
  /** Human-readable, e.g. "16–18 February 2027". */
  dates: string;
  venue?: string;
  location?: string;
  presenter?: string;
};

export type OrderItem = {
  productId: string;
  name: string;
  quantity: number;
  price: number;
  /** Present only on a seat for a training course. */
  course?: CourseSnapshot;
};

export type Order = {
  id: string;
  /** Sequential, human-friendly number shown to customers (e.g. 1001). */
  orderNumber?: number;
  userId: string;
  orderDate: any; // Firestore Timestamp
  totalAmount: number;
  status: 'Pending' | 'Processing' | 'Shipped' | 'Fulfilled' | 'Delivered' | 'Cancelled';
  /** Shipping charged for this order (after product overrides). */
  shippingFee?: number;
  shippingInfo: any;
  /** Separate billing address, present only when it differs from shipping. */
  billingInfo?: {
    firstName: string;
    lastName: string;
    address: string;
    city: string;
    postalCode: string;
    country: string;
  };
  items: OrderItem[];
  /**
   * Who is actually attending, when the order contains a course seat.
   *
   * The buyer and the attendee are routinely different people — a farm books
   * three seats under one name — and the certificates are promised per person,
   * so the names have to be captured at the point of sale rather than chased
   * by email afterwards.
   */
  attendeeNames?: string;
  /**
   * A rehearsal, not a sale: placed while the store was in sandbox mode, or
   * marked as one by hand afterwards. Excluded from every figure the owner
   * reads as a business number.
   */
  isTest?: boolean;
  /**
   * What happened to this order's emails, written by /api/payfast-itn. Absent
   * on orders whose PayFast notification never arrived — which is exactly how
   * the admin dashboard tells "no ITN" apart from "the send was rejected".
   */
  emailStatus?: OrderEmailStatus;
};

export type User = {
    id: string;
    email: string;
    displayName: string;
    role: 'user' | 'admin';
    createdAt: any; // Firestore timestamp
    updatedAt: any; // Firestore timestamp
};

export type Inquiry = {
    id: string;
    name: string;
    email?: string;
    contactDetail?: string;
    phone?: string;
    location?: string;
    serviceInterestedIn?: string;
    service?: string;
    message?: string;
    needs?: string;
    /** Seed quotes: hectares to plant and purpose. */
    farmSize?: string;
    primaryUse?: string;
    /** Consultations: property size in hectares. */
    propertySize?: string;
    submissionDate: any; // Firestore Timestamp
    type: 'contact' | 'consultation';
};

export type SiteImage = {
  id: string;
  description: string;
  imageUrl: string;
  imageHint: string;
};

export type MediaLibraryItem = {
    id:string;
    name: string;
    imageUrl: string;
    description?: string;
    uploadedAt: any; // Firestore Timestamp
};

export type FieldNote = {
  id: string;
  /** URL slug, e.g. "how-to-calculate-grazing-capacity". */
  slug: string;
  title: string;
  /** Short summary / standfirst shown under the title and in cards + meta description. */
  deck: string;
  category: string;
  /** Optional feature image URL (media library or any https URL). */
  coverImageUrl?: string;
  /** Bulleted "Key takeaways" shown near the top of the article. */
  takeaways?: string[];
  /** Article body in markdown-lite: ## headings, paragraphs, - bullets, > quote, **bold**, [text](/url). */
  body: string;
  /** Optional pull quote. */
  pullQuote?: string;
  /** Optional product id to surface as "Referenced in this article". */
  relatedProductId?: string;
  /** Optional explicit reading time; computed from body when omitted. */
  readMinutes?: number;
  isPublished: boolean;
  publishedAt: any; // Firestore Timestamp
  updatedAt?: any;
};

export type Resource = {
  id: string;
  title: string;
  description: string;
  resourceType: 'PDF' | 'Video' | 'Article' | 'Template' | 'Guide' | 'Map' | 'Checklist';
  fileUrl: string;
  relatedHref?: string;
  relatedLabel?: string;
  isPublished: boolean;
  sortOrder: number;
  createdAt: any;
};

export type SiteSettings = {
  storeName: string;
  contactEmail: string;
  senderEmail?: string;
  /** Where customer replies go. Separate from `contactEmail`, which may list several owners. */
  replyToEmail?: string;
  /** VAT registration number — when set, invoices render as a compliant TAX INVOICE. */
  vatNumber?: string;
  shippingFee: number;
  payfastMerchantId: string;
  payfastMerchantKey: string;
  isLiveMode: boolean;
};
