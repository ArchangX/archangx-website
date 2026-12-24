// Firestore Store. Collections: orders, tickets, inventory/{tierId}, counters/{cityCode}, stripe_events.
// Seat counts and ticket numbers change only inside transactions, so two buyers can never take the last seat.
import { randomUUID } from "node:crypto";
import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import { now, ticketNumber, type Reserve, type Store } from "./store.js";
import { cities, event } from "./tiers.js";
import { ACTIVE, itemsOf, type EmailLog, type Inventory, type NewTicket, type Order, type OrderStatus, type PaidInfo, type Ticket, type TicketStatus } from "./types.js";

export class FirestoreStore implements Store {
  constructor(private db: Firestore) {}

  private orders() { return this.db.collection("orders"); }
  private tickets() { return this.db.collection("tickets"); }
  private invRef(tierId: string) { return this.db.collection("inventory").doc(tierId); }

  private async readInv(tx: Transaction, tierId: string): Promise<Inventory> {
    const snap = await tx.get(this.invRef(tierId));
    const d = snap.data() as Partial<Inventory> | undefined;
    return { sold: d?.sold ?? 0, held: d?.held ?? 0 };
  }

  /** The seat counts of every tier in an order (reads come before writes in a transaction). */
  private readItems(tx: Transaction, order: Order) {
    return Promise.all(itemsOf(order).map(async item => ({ ...item, ...(await this.readInv(tx, item.tierId)) })));
  }

  /** Reads the city counters a batch of tickets needs (all reads must come before writes in a transaction). */
  private async readCounters(tx: Transaction, list: NewTicket[]) {
    const codes = [...new Set(list.map(t => cities[t.city as keyof typeof cities]?.code ?? "XXX"))];
    const next = new Map<string, number>();
    for (const code of codes) {
      const snap = await tx.get(this.db.collection("counters").doc(code));
      next.set(code, (snap.data()?.next as number | undefined) ?? 1);
    }
    return next;
  }

  private writeTickets(tx: Transaction, list: NewTicket[], next: Map<string, number>): Ticket[] {
    const ts = now();
    const out = list.map(t => {
      const code = cities[t.city as keyof typeof cities]?.code ?? "XXX";
      const n = next.get(code)!;
      next.set(code, n + 1);
      return { ...t, id: randomUUID(), number: ticketNumber(event.code, code, n), createdAt: ts, updatedAt: ts, emails: [] } as Ticket;
    });
    for (const t of out) tx.set(this.tickets().doc(t.id), t);
    for (const [code, n] of next) tx.set(this.db.collection("counters").doc(code), { next: n }, { merge: true });
    return out;
  }

  async createPendingOrder(order: Order, capacity: (tierId: string) => number): Promise<Reserve> {
    return this.db.runTransaction(async tx => {
      const items = await this.readItems(tx, order);
      if (items.some(i => i.sold + i.held + i.quantity > capacity(i.tierId))) return "sold_out";
      for (const i of items) tx.set(this.invRef(i.tierId), { sold: i.sold, held: i.held + i.quantity }, { merge: true });
      tx.set(this.orders().doc(order.id), order);
      return "ok";
    });
  }

  async saveOrder(order: Order) { await this.orders().doc(order.id).set(order); }

  async getOrder(id: string) {
    const s = await this.orders().doc(id).get();
    return s.exists ? (s.data() as Order) : null;
  }

  async updateOrder(id: string, patch: Partial<Order>) {
    await this.orders().doc(id).set({ ...patch, updatedAt: now() }, { merge: true });
  }

  async ordersWithCode(code: string) {
    return (await this.orders().where("promotionCode", "==", code).get()).docs.map(d => d.data() as Order);
  }

  async findOrderByPaymentIntent(pi: string) {
    const q = await this.orders().where("paymentIntentId", "==", pi).limit(1).get();
    return q.empty ? null : (q.docs[0].data() as Order);
  }

  async completeOrder(id: string, paid: Omit<PaidInfo, "byProduct">, makeTickets: (order: Order) => NewTicket[]) {
    const res = await this.db.runTransaction(async tx => {
      const ref = this.orders().doc(id);
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const o = snap.data() as Order;
      if (o.status === "paid" || o.status === "refunded" || o.status === "partially_refunded") {
        return { order: o, tickets: [] as Ticket[], already: true };
      }
      const items = await this.readItems(tx, o);
      const updated: Order = { ...o, ...paid, status: "paid", updatedAt: now() };
      const list = makeTickets(updated);
      const next = await this.readCounters(tx, list);
      for (const i of items) {
        const held = o.status === "pending" ? Math.max(0, i.held - i.quantity) : i.held;
        tx.set(this.invRef(i.tierId), { sold: i.sold + i.quantity, held }, { merge: true });
      }
      tx.set(ref, updated);
      return { order: updated, tickets: this.writeTickets(tx, list, next), already: false };
    });
    if (res?.already) res.tickets = await this.ticketsForOrder(id);
    return res;
  }

  async closeOrder(id: string, status: Extract<OrderStatus, "expired" | "failed">) {
    return this.db.runTransaction(async tx => {
      const ref = this.orders().doc(id);
      const snap = await tx.get(ref);
      const o = snap.data() as Order | undefined;
      if (!o || o.status !== "pending") return false;
      for (const i of await this.readItems(tx, o)) tx.set(this.invRef(i.tierId), { held: Math.max(0, i.held - i.quantity) }, { merge: true });
      tx.update(ref, { status, updatedAt: now() });
      return true;
    });
  }

  async createTickets(list: NewTicket[], capacity: number) {
    if (!list.length) return [];
    return this.db.runTransaction(async tx => {
      const tierId = list[0].tierId;
      const i = await this.readInv(tx, tierId);
      const seats = list.filter(t => ACTIVE.includes(t.status)).length;
      if (i.sold + i.held + seats > capacity) return "sold_out" as const;
      const next = await this.readCounters(tx, list);
      tx.set(this.invRef(tierId), { sold: i.sold + seats, held: i.held }, { merge: true });
      return this.writeTickets(tx, list, next);
    });
  }

  async getTicket(id: string) {
    const s = await this.tickets().doc(id).get();
    return s.exists ? (s.data() as Ticket) : null;
  }

  private async one(field: string, value: string) {
    const q = await this.tickets().where(field, "==", value).limit(1).get();
    return q.empty ? null : (q.docs[0].data() as Ticket);
  }
  getTicketByManageToken(token: string) { return this.one("manageToken", token); }
  getTicketByCheckinCode(code: string) { return this.one("checkinCode", code); }

  async findActiveTicket(tierId: string, email: string) {
    // emails are stored as typed; compare case-insensitively over the (few) tickets of this tier and address
    const q = await this.tickets().where("tierId", "==", tierId).where("attendee.email", "in",
      [...new Set([email, email.toLowerCase()])]).get();
    return (q.docs.map(d => d.data() as Ticket).find(t => ACTIVE.includes(t.status))) ?? null;
  }

  async ticketsForOrder(orderId: string) {
    const q = await this.tickets().where("orderId", "==", orderId).get();
    return q.docs.map(d => d.data() as Ticket).sort((a, b) => a.number.localeCompare(b.number));
  }

  async updateTicket(id: string, patch: Partial<Ticket>) {
    const ref = this.tickets().doc(id);
    if (!(await ref.get()).exists) return null;
    await ref.set({ ...patch, updatedAt: now() }, { merge: true });
    return (await ref.get()).data() as Ticket;
  }

  async setTicketStatus(id: string, from: TicketStatus[], to: TicketStatus, patch: Partial<Ticket> = {}) {
    return this.db.runTransaction(async tx => {
      const ref = this.tickets().doc(id);
      const snap = await tx.get(ref);
      const t = snap.data() as Ticket | undefined;
      if (!t || !from.includes(t.status)) return null;
      const wasActive = ACTIVE.includes(t.status), isActive = ACTIVE.includes(to);
      if (wasActive !== isActive) {
        const i = await this.readInv(tx, t.tierId);
        tx.set(this.invRef(t.tierId), { sold: Math.max(0, i.sold + (isActive ? 1 : -1)) }, { merge: true });
      }
      const updated = { ...t, ...patch, status: to, updatedAt: now() };
      tx.set(ref, updated);
      return updated;
    });
  }

  async checkIn(code: string, at: string) {
    const found = await this.getTicketByCheckinCode(code);
    if (!found) return { ticket: null, result: "unknown" as const };
    return this.db.runTransaction(async tx => {
      const ref = this.tickets().doc(found.id);
      const t = (await tx.get(ref)).data() as Ticket;
      if (t.status !== "approved") return { ticket: t, result: "not_valid" as const };
      if (t.checkedInAt) return { ticket: t, result: "already" as const };
      tx.update(ref, { checkedInAt: at, updatedAt: now() });
      return { ticket: { ...t, checkedInAt: at }, result: "ok" as const };
    });
  }

  async addEmailLog(ticketId: string, entry: EmailLog) {
    await this.tickets().doc(ticketId).update({ emails: FieldValue.arrayUnion(entry) });
  }

  async listTickets() {
    const q = await this.tickets().orderBy("createdAt", "desc").limit(5000).get();
    return q.docs.map(d => d.data() as Ticket);
  }

  async listOrders() {
    const q = await this.orders().orderBy("createdAt", "desc").limit(5000).get();
    return q.docs.map(d => d.data() as Order);
  }

  async inventory(tierId: string) {
    const d = (await this.invRef(tierId).get()).data() as Partial<Inventory> | undefined;
    return { sold: d?.sold ?? 0, held: d?.held ?? 0 };
  }

  async seenEvent(eventId: string) {
    return (await this.db.collection("stripe_events").doc(eventId).get()).exists;
  }

  async markEvent(eventId: string, type: string) {
    await this.db.collection("stripe_events").doc(eventId).set({ type, at: now() });
  }
}
