// Storage for orders, tickets and seat counts. Firestore in production (store-firestore.ts); an in-memory copy with
// the same behaviour for tests and local runs (store-memory.ts). Every method that changes seat counts is atomic.
import { randomBytes } from "node:crypto";
import type { EmailLog, Inventory, NewTicket, Order, OrderStatus, PaidInfo, Ticket, TicketStatus } from "./types.js";

export type Reserve = "ok" | "sold_out";

export interface Store {
  /** Saves a pending order and holds the seats of all its items, unless one would pass its tier's `capacity`. */
  createPendingOrder(order: Order, capacity: (tierId: string) => number): Promise<Reserve>;
  /** Saves an order as is, without touching seat counts (backfill). */
  saveOrder(order: Order): Promise<void>;
  getOrder(id: string): Promise<Order | null>;
  updateOrder(id: string, patch: Partial<Order>): Promise<void>;
  /** Orders placed with this promo code, whatever became of them. */
  ordersWithCode(code: string): Promise<Order[]>;
  findOrderByPaymentIntent(paymentIntentId: string): Promise<Order | null>;
  /**
   * pending -> paid: turns the held seats into sold seats and creates the tickets, numbered per city.
   * Does nothing if the order is already paid (`already: true`), so a repeated webhook is harmless.
   */
  completeOrder(id: string, paid: Omit<PaidInfo, "byProduct">, makeTickets: (order: Order) => NewTicket[]):
    Promise<{ order: Order; tickets: Ticket[]; already: boolean } | null>;
  /** pending -> expired or failed, releasing the held seats. False if the order was not pending. */
  closeOrder(id: string, status: Extract<OrderStatus, "expired" | "failed">): Promise<boolean>;
  /** Creates tickets that take seats directly (free registrations, staff tickets, backfill). */
  createTickets(tickets: NewTicket[], capacity: number): Promise<Ticket[] | "sold_out">;
  getTicket(id: string): Promise<Ticket | null>;
  getTicketByManageToken(token: string): Promise<Ticket | null>;
  getTicketByCheckinCode(code: string): Promise<Ticket | null>;
  findActiveTicket(tierId: string, email: string): Promise<Ticket | null>;
  ticketsForOrder(orderId: string): Promise<Ticket[]>;
  updateTicket(id: string, patch: Partial<Ticket>): Promise<Ticket | null>;
  /** Changes status if the ticket is in one of `from`; frees its seat when leaving an active status. */
  setTicketStatus(id: string, from: TicketStatus[], to: TicketStatus, patch?: Partial<Ticket>): Promise<Ticket | null>;
  /** Marks a ticket checked in, once. */
  checkIn(code: string, at: string): Promise<{ ticket: Ticket | null; result: "ok" | "unknown" | "not_valid" | "already" }>;
  addEmailLog(ticketId: string, entry: EmailLog): Promise<void>;
  listTickets(): Promise<Ticket[]>;
  listOrders(): Promise<Order[]>;
  inventory(tierId: string): Promise<Inventory>;
  /** True if this Stripe event was processed before. */
  seenEvent(eventId: string): Promise<boolean>;
  /** Records a Stripe event as processed (after its changes are saved, so a failure lets Stripe retry it). */
  markEvent(eventId: string, type: string): Promise<void>;
}

export function token(bytes = 16): string {
  return randomBytes(bytes).toString("base64url");
}

const B32 = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no I, O, 0, 1: easy to read out loud at the door
export function checkinCode(len = 12): string {
  const b = randomBytes(len);
  return Array.from(b, x => B32[x % B32.length]).join("");
}

export function ticketNumber(eventCode: string, cityCode: string, n: number): string {
  return `${eventCode}-${cityCode}-${String(n).padStart(6, "0")}`;
}

export const now = () => new Date().toISOString();
