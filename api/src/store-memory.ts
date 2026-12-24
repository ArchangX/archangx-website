// In-memory Store, for tests and for running the API locally without Google Cloud (STORE=memory).
// Each method runs without awaiting in the middle, so it is atomic in Node's single thread.
import { randomUUID } from "node:crypto";
import { now, ticketNumber, type Reserve, type Store } from "./store.js";
import { cities, event, getTier } from "./tiers.js";
import { ACTIVE, itemsOf, type EmailLog, type Inventory, type NewTicket, type Order, type OrderStatus, type PaidInfo, type Ticket, type TicketStatus } from "./types.js";

export class MemoryStore implements Store {
  orders = new Map<string, Order>();
  tickets = new Map<string, Ticket>();
  inv = new Map<string, Inventory>();
  counters = new Map<string, number>();
  events = new Set<string>();

  private invFor(tierId: string): Inventory {
    let i = this.inv.get(tierId);
    if (!i) this.inv.set(tierId, (i = { sold: 0, held: 0 }));
    return i;
  }

  private build(t: NewTicket): Ticket {
    const code = cities[t.city as keyof typeof cities]?.code ?? "XXX";
    const n = (this.counters.get(code) ?? 0) + 1;
    this.counters.set(code, n);
    const ts = now();
    return { ...t, id: randomUUID(), number: ticketNumber(event.code, code, n), createdAt: ts, updatedAt: ts, emails: [] };
  }

  async createPendingOrder(order: Order, capacity: (tierId: string) => number): Promise<Reserve> {
    const full = itemsOf(order).some(({ tierId, quantity }) => {
      const i = this.invFor(tierId);
      return i.sold + i.held + quantity > capacity(tierId);
    });
    if (full) return "sold_out";
    for (const { tierId, quantity } of itemsOf(order)) this.invFor(tierId).held += quantity;
    this.orders.set(order.id, structuredClone(order));
    return "ok";
  }

  async saveOrder(order: Order) { this.orders.set(order.id, structuredClone(order)); }

  async getOrder(id: string) { return structuredClone(this.orders.get(id) ?? null); }

  async updateOrder(id: string, patch: Partial<Order>) {
    const o = this.orders.get(id);
    if (o) Object.assign(o, patch, { updatedAt: now() });
  }

  async ordersWithCode(code: string) { return structuredClone([...this.orders.values()].filter(o => o.promotionCode === code)); }

  async findOrderByPaymentIntent(pi: string) {
    return structuredClone([...this.orders.values()].find(o => o.paymentIntentId === pi) ?? null);
  }

  async completeOrder(id: string, paid: Omit<PaidInfo, "byProduct">, makeTickets: (order: Order) => NewTicket[]) {
    const o = this.orders.get(id);
    if (!o) return null;
    if (o.status === "paid" || o.status === "refunded" || o.status === "partially_refunded") {
      return { order: structuredClone(o), tickets: await this.ticketsForOrder(id), already: true };
    }
    for (const { tierId, quantity } of itemsOf(o)) {
      const i = this.invFor(tierId);
      // an order that expired before payment arrived (rare) still gets its seats: the buyer has paid
      if (o.status === "pending") i.held = Math.max(0, i.held - quantity);
      i.sold += quantity;
    }
    Object.assign(o, paid, { status: "paid" as OrderStatus, updatedAt: now() });
    const tickets = makeTickets(structuredClone(o)).map(t => this.build(t));
    for (const t of tickets) this.tickets.set(t.id, t);
    return { order: structuredClone(o), tickets: structuredClone(tickets), already: false };
  }

  async closeOrder(id: string, status: Extract<OrderStatus, "expired" | "failed">) {
    const o = this.orders.get(id);
    if (!o || o.status !== "pending") return false;
    for (const { tierId, quantity } of itemsOf(o)) {
      const i = this.invFor(tierId);
      i.held = Math.max(0, i.held - quantity);
    }
    o.status = status;
    o.updatedAt = now();
    return true;
  }

  async createTickets(list: NewTicket[], capacity: number) {
    if (!list.length) return [];
    const i = this.invFor(list[0].tierId);
    const seats = list.filter(t => ACTIVE.includes(t.status)).length;
    if (i.sold + i.held + seats > capacity) return "sold_out" as const;
    i.sold += seats;
    const out = list.map(t => this.build(t));
    for (const t of out) this.tickets.set(t.id, t);
    return structuredClone(out);
  }

  async getTicket(id: string) { return structuredClone(this.tickets.get(id) ?? null); }
  async getTicketByManageToken(token: string) {
    return structuredClone([...this.tickets.values()].find(t => t.manageToken === token) ?? null);
  }
  async getTicketByCheckinCode(code: string) {
    return structuredClone([...this.tickets.values()].find(t => t.checkinCode === code) ?? null);
  }
  async findActiveTicket(tierId: string, email: string) {
    const e = email.toLowerCase();
    return structuredClone([...this.tickets.values()].find(t =>
      t.tierId === tierId && t.attendee.email.toLowerCase() === e && ACTIVE.includes(t.status)) ?? null);
  }
  async ticketsForOrder(orderId: string) {
    return structuredClone([...this.tickets.values()].filter(t => t.orderId === orderId).sort((a, b) => a.number.localeCompare(b.number)));
  }

  async updateTicket(id: string, patch: Partial<Ticket>) {
    const t = this.tickets.get(id);
    if (!t) return null;
    Object.assign(t, patch, { updatedAt: now() });
    return structuredClone(t);
  }

  async setTicketStatus(id: string, from: TicketStatus[], to: TicketStatus, patch: Partial<Ticket> = {}) {
    const t = this.tickets.get(id);
    if (!t || !from.includes(t.status)) return null;
    const wasActive = ACTIVE.includes(t.status), isActive = ACTIVE.includes(to);
    const i = this.invFor(t.tierId);
    if (wasActive && !isActive) i.sold = Math.max(0, i.sold - 1);
    if (!wasActive && isActive) i.sold += 1;
    Object.assign(t, patch, { status: to, updatedAt: now() });
    return structuredClone(t);
  }

  async checkIn(code: string, at: string) {
    const t = [...this.tickets.values()].find(x => x.checkinCode === code);
    if (!t) return { ticket: null, result: "unknown" as const };
    if (t.status !== "approved") return { ticket: structuredClone(t), result: "not_valid" as const };
    if (t.checkedInAt) return { ticket: structuredClone(t), result: "already" as const };
    t.checkedInAt = at;
    t.updatedAt = now();
    return { ticket: structuredClone(t), result: "ok" as const };
  }

  async addEmailLog(ticketId: string, entry: EmailLog) {
    this.tickets.get(ticketId)?.emails.push(entry);
  }

  async listTickets() {
    return structuredClone([...this.tickets.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }
  async listOrders() {
    return structuredClone([...this.orders.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }
  async inventory(tierId: string) { return { ...this.invFor(tierId) }; }

  async seenEvent(eventId: string) { return this.events.has(eventId); }
  async markEvent(eventId: string) { this.events.add(eventId); }
}

/** For tests: the capacity of a tier, or 0 if unknown. */
export const capacityOf = (tierId: string) => getTier(tierId)?.capacity ?? 0;
