// What we keep about orders and tickets. Stripe stays the record for money; these are the record for attendees.

export type TicketStatus = "pending_review" | "approved" | "rejected" | "refunded" | "cancelled";
/** Statuses that hold a seat. */
export const ACTIVE: TicketStatus[] = ["pending_review", "approved"];

export interface Attendee {
  name: string;
  email: string;
  organization: string;
  role: string;
  phone?: string;
  linkedin?: string;
  days?: string[];
  evening?: string;
  notes?: string;
  /** How the name appears in large type on the badge (e.g. "Liz"); the first word of `name` if empty. */
  badgeName?: string;
}

/** The band printed on a badge. Attendees buy passes; the others are tickets staff create in admin.html. */
export const BADGE_KINDS = ["attendee", "speaker", "staff", "sponsor", "press", "volunteer"] as const;
export type BadgeKind = (typeof BADGE_KINDS)[number];

export interface EmailLog { type: string; at: string; ok: boolean; error?: string }

export interface Ticket {
  id: string;
  /** Printed on the ticket, e.g. MS27-TOR-000123. */
  number: string;
  tierId: string;
  city: string;
  status: TicketStatus;
  source: "checkout" | "register" | "backfill" | "staff";
  /** The language of this ticket's emails and calendar file, when it is not English: the buyer's or applicant's. */
  lang?: "fr";
  orderId: string | null;
  buyerEmail: string | null;
  attendee: Attendee;
  /** True once the attendee has given their days and other details. */
  detailsComplete: boolean;
  /** In the emailed "manage your ticket" link only. Lets the attendee see and edit the ticket. */
  manageToken: string;
  /** In the QR code only. Means something only to the staff check-in page. */
  checkinCode: string;
  /** Amount paid for this ticket, in cents (0 when free). */
  amountPaid: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
  approvedAt?: string | null;
  checkedInAt?: string | null;
  statusReason?: string | null;
  /** Badge band; "attendee" if not set. */
  badgeKind?: BadgeKind;
  /** When the badge was last printed; cleared when the attendee changes what is on it, so it shows up for reprinting. */
  badgePrintedAt?: string | null;
  /** What the applicant or buyer told us to show that they qualify (the tier's `proof`). */
  proof?: string | null;
  /** Staff member who created the ticket (source "staff"). */
  createdBy?: string | null;
  emails: EmailLog[];
}

export type OrderStatus = "pending" | "paid" | "expired" | "failed" | "refunded" | "partially_refunded";

/** Passes of one type in an order. `product`: the Stripe product, to find what was paid for them. */
export interface OrderItem { tierId: string; quantity: number; product: string }

export interface Order {
  id: string;
  tierId: string;
  /** Attendees; each gets one ticket per item. */
  quantity: number;
  /** One per tier. Orders from before the offers have none: see itemsOf. */
  items?: OrderItem[];
  /** The group discount applied, and what it took off before tax, in cents. */
  offer?: { name: string; saved: number } | null;
  proof?: string | null;
  status: OrderStatus;
  buyer: { name: string; email: string; organization: string; phone?: string };
  attendees: Attendee[];
  /** The language the buyer used on the site, when it is not English: the payment page, the way back and the emails follow it. */
  lang?: "fr";
  stripeSessionId?: string | null;
  paymentIntentId?: string | null;
  /** Stripe's receipt page for the payment. Stripe also emails the receipt itself. */
  receiptUrl?: string | null;
  currency: string;
  amountSubtotal?: number;
  amountDiscount?: number;
  amountTax?: number;
  amountTotal?: number;
  amountRefunded?: number;
  /** The promo code the buyer used. */
  promotionCode?: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt?: string | null;
}

export const itemsOf = (o: Order): OrderItem[] => o.items ?? [{ tierId: o.tierId, quantity: o.quantity, product: "" }];

export interface Inventory { sold: number; held: number }

/** The fields of a ticket the caller provides; the store fills in id, number, timestamps and email log. */
export type NewTicket = Omit<Ticket, "id" | "number" | "createdAt" | "updatedAt" | "emails">;

export interface PaidInfo {
  paymentIntentId: string | null;
  receiptUrl: string | null;
  amountSubtotal: number;
  amountDiscount: number;
  amountTax: number;
  amountTotal: number;
  promotionCode: string | null;
  /** Amount paid, tax included, for each Stripe product. */
  byProduct: Record<string, number>;
}
