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
}

export interface EmailLog { type: string; at: string; ok: boolean; error?: string }

export interface Ticket {
  id: string;
  /** Printed on the ticket, e.g. MS27-TOR-000123. */
  number: string;
  tierId: string;
  city: string;
  status: TicketStatus;
  source: "checkout" | "register" | "invoice" | "backfill";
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
  emails: EmailLog[];
}

export type OrderStatus = "pending" | "paid" | "expired" | "failed" | "refunded" | "partially_refunded";

export interface Order {
  id: string;
  tierId: string;
  quantity: number;
  status: OrderStatus;
  buyer: { name: string; email: string; organization: string };
  attendees: Attendee[];
  stripeSessionId?: string | null;
  paymentIntentId?: string | null;
  invoiceId?: string | null;
  invoiceNumber?: string | null;
  invoiceUrl?: string | null;
  currency: string;
  amountSubtotal?: number;
  amountDiscount?: number;
  amountTax?: number;
  amountTotal?: number;
  amountRefunded?: number;
  promotionCode?: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt?: string | null;
}

export interface Inventory { sold: number; held: number }

/** The fields of a ticket the caller provides; the store fills in id, number, timestamps and email log. */
export type NewTicket = Omit<Ticket, "id" | "number" | "createdAt" | "updatedAt" | "emails">;

export interface PaidInfo {
  paymentIntentId: string | null;
  invoiceId: string | null;
  invoiceNumber: string | null;
  invoiceUrl: string | null;
  amountSubtotal: number;
  amountDiscount: number;
  amountTax: number;
  amountTotal: number;
  promotionCode: string | null;
}
