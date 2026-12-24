// The emails we send about attendance. Stripe sends the money ones itself (receipt, refund receipt).
import { cities, dayLabels, event, getTier, passName } from "../tiers.js";
import type { Order, Ticket } from "../types.js";

export interface Rendered { subject: string; text: string; html: string }

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const money = (cents: number, currency = "cad") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100); // "CA$695.00"

export const manageUrl = (siteUrl: string, t: Ticket) => `${siteUrl}/ticket.html#${t.manageToken}`;

function layout(title: string, bodyHtml: string): string {
  return `<!doctype html><html><body style="margin:0;background:#f7f8f6;font:16px/1.6 system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#0f1412">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border-radius:16px;border:1px solid #e2e6e1">
<tr><td style="background:#0b110e;color:#fff;padding:20px 28px;border-radius:16px 16px 0 0;font-weight:700;letter-spacing:.08em">ARCHANGX · ${esc(event.name.toUpperCase())}</td></tr>
<tr><td style="padding:28px">
<h1 style="font-size:22px;line-height:1.3;margin:0 0 16px">${esc(title)}</h1>
${bodyHtml}
<p style="color:#536059;font-size:14px;margin-top:28px">Questions? Reply to this email or write to <a href="mailto:${event.contactEmail}" style="color:#0f5a32">${event.contactEmail}</a>.</p>
</td></tr></table>
<p style="color:#536059;font-size:12px">ArchAngX Corp. · <a href="https://www.archangx.com/privacy.html" style="color:#536059">Privacy</a></p>
</td></tr></table></body></html>`;
}

const button = (href: string, label: string) =>
  `<p style="margin:24px 0"><a href="${esc(href)}" style="display:inline-block;background:#0f5a32;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:99px">${esc(label)}</a></p>`;

/** Where the attendee goes: the city's venue, or online. */
export const venueOf = (t: Ticket) => (getTier(t.tierId)?.online ? "Online (link sent before the event)" : cities[t.city as keyof typeof cities].venue);

function ticketRows(t: Ticket): [string, string][] {
  const tier = getTier(t.tierId);
  const city = cities[t.city as keyof typeof cities];
  const rows: [string, string][] = [
    ["Ticket", t.number], ["Name", t.attendee.name || "To be completed"], ["Pass", tier?.name ?? t.tierId],
    ["Where and when", `${venueOf(t)} · ${city.dates}`],
  ];
  if (t.attendee.days?.length) rows.push(["Days", dayLabels(t.attendee.days).join(", ")]);
  return rows;
}

const table = (rows: [string, string][]) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;margin:8px 0 16px">${rows.map(([k, v]) =>
    `<tr><td style="padding:6px 12px 6px 0;color:#536059;white-space:nowrap;vertical-align:top">${esc(k)}</td><td style="padding:6px 0;font-weight:600">${esc(v)}</td></tr>`).join("")}</table>`;
const textTable = (rows: [string, string][]) => rows.map(([k, v]) => `${k}: ${v}`).join("\n");

/** To the buyer after payment. Stripe sends the receipt separately. */
export function orderConfirmation(siteUrl: string, order: Order, tickets: Ticket[]): Rendered {
  const rows: [string, string][] = [
    ["Order", order.id], ["Passes", `${order.quantity} × ${passName(order.tierId)}`],
    ...(order.offer ? [["Offer", `${order.offer.name}: you save ${money(order.offer.saved, order.currency)}`] as [string, string]] : []),
    ...(order.amountDiscount ? [["Discount", `${money(order.amountDiscount, order.currency)}${order.promotionCode ? ` (code ${order.promotionCode})` : ""}`] as [string, string]] : []),
    ...(order.amountTax ? [["Tax", money(order.amountTax, order.currency)] as [string, string]] : []),
    ["Total paid", money(order.amountTotal ?? 0, order.currency)],
  ];
  const list = tickets.map(t => `${t.number}: ${t.attendee.name || "(attendee to be named)"} <${t.attendee.email}>`);
  const pending = tickets.some(t => t.status === "pending_review");
  const next = pending
    ? "We check that each attendee qualifies for this price, then send them their ticket by email. If someone does not qualify, we refund their pass in full."
    : "Each attendee receives their own ticket by email, with a QR code for the door.";
  return {
    subject: `Order confirmed: ${event.name} (${order.quantity} ${order.quantity === 1 ? "pass" : "passes"})`,
    text: `Thank you, ${order.buyer.name}.\n\n${textTable(rows)}\n\nTickets:\n${list.join("\n")}\n\n${next}\n` +
      (order.receiptUrl ? `\nYour receipt: ${order.receiptUrl}\n` : order.amountTotal ? "\nStripe emails your receipt separately.\n" : ""),
    html: layout("Your order is confirmed", `<p>Thank you, ${esc(order.buyer.name)}.</p>${table(rows)}
<p><b>Tickets</b></p><ul>${list.map(l => `<li>${esc(l)}</li>`).join("")}</ul><p>${esc(next)}</p>
${order.receiptUrl ? button(order.receiptUrl, "View your receipt") : order.amountTotal ? "<p>Stripe emails your receipt separately.</p>" : ""}`),
  };
}

/** Free registration received, or paid ticket waiting for review. */
export function registrationReceived(siteUrl: string, t: Ticket): Rendered {
  const url = manageUrl(siteUrl, t);
  const line = t.orderId
    ? "Thank you for your order. We check that you qualify for this price and will confirm by email; your ticket with its QR code follows. If you do not qualify, we refund your pass in full."
    : `Thank you for applying. We review each application and will confirm by email; your ticket${getTier(t.tierId)?.online ? "" : " with its QR code"} follows once it is approved.`;
  return {
    subject: `${t.orderId ? "Order" : "Application"} received: ${event.name}, ${cities[t.city as keyof typeof cities].name}`,
    text: `Hello ${t.attendee.name},\n\n${line}\n\n${textTable(ticketRows(t))}\n\nSee or update your ${t.orderId ? "details" : "application"}: ${url}\n`,
    html: layout(t.orderId ? "Order received" : "Application received", `<p>Hello ${esc(t.attendee.name)},</p><p>${esc(line)}</p>${table(ticketRows(t))}${button(url, t.orderId ? "See or update your details" : "See or update your application")}`),
  };
}

/** Asks an attendee named by the buyer to add their days and other details. */
export function completeDetails(siteUrl: string, t: Ticket, buyerName: string): Rendered {
  const url = manageUrl(siteUrl, t);
  const check = t.status === "pending_review" ? " We check that you qualify for this price; your ticket with its QR code follows once it is confirmed." : "";
  return {
    subject: `Your pass for ${event.name}: please add your details`,
    text: `Hello ${t.attendee.name},\n\n${buyerName} has bought you a pass to ${event.name}.${check}\nPlease check how your name appears on your badge, and tell us which days you will attend and any dietary or accessibility needs: ${url}\n\n${textTable(ticketRows(t))}\n`,
    html: layout("Please add your details", `<p>Hello ${esc(t.attendee.name)},</p><p>${esc(buyerName)} has bought you a pass to ${esc(event.name)}.${esc(check)} Please check how your name appears on your badge, and tell us which days you will attend and any dietary or accessibility needs.</p>${table(ticketRows(t))}${button(url, "Add your details")}`),
  };
}

/** Before the badge deadline, to attendees who have not completed their details. */
export function detailsReminder(siteUrl: string, t: Ticket, deadline: string): Rendered {
  const url = manageUrl(siteUrl, t);
  const city = cities[t.city as keyof typeof cities];
  const line = `We print badges for ${event.name} in ${city.name} soon. Please check your name, organization and job title, and tell us which days you will attend, by ${deadline}.`;
  return {
    subject: `Your badge for ${event.name}, ${city.name}: please check your details by ${deadline}`,
    text: `Hello ${t.attendee.name},\n\n${line}\n\n${url}\n\n${textTable(ticketRows(t))}\n`,
    html: layout("Please check your badge details", `<p>Hello ${esc(t.attendee.name)},</p><p>${esc(line)}</p>${table(ticketRows(t))}${button(url, "Check your details")}`),
  };
}

/** The ticket itself, with the QR code inline (cid:qr) and the .ics attached by the caller. */
export function ticketEmail(siteUrl: string, t: Ticket, kind: "ticket" | "reminder" = "ticket"): Rendered {
  const url = manageUrl(siteUrl, t);
  const city = cities[t.city as keyof typeof cities];
  const online = !!getTier(t.tierId)?.online;
  const title = kind === "reminder" ? `See you soon in ${city.name}` : "Your ticket";
  const intro = kind === "reminder"
    ? `${event.name} in ${city.name} is coming up (${city.dates}). ${online ? "We email you the link to join." : "Bring this QR code, on your phone or printed."}`
    : `Your registration is confirmed. ${online ? "We email you the link to join before the event." : "Show this QR code at the entrance, on your phone or printed."}`;
  const missing = !t.detailsComplete ? " Please also open your ticket to check the name on your badge and tell us which days you will attend." : "";
  return {
    subject: kind === "reminder" ? `Reminder: ${event.name}, ${city.name}, ${city.dates}` : `Your ticket: ${event.name}, ${city.name} (${t.number})`,
    text: `Hello ${t.attendee.name},\n\n${intro}${missing}\n\n${textTable(ticketRows(t))}${online ? "" : `\nCheck-in code: ${t.checkinCode}`}\n\nYour ticket${online ? "" : " and QR code"}: ${url}\nThe calendar file is attached.\n`,
    html: layout(title, `<p>Hello ${esc(t.attendee.name)},</p><p>${esc(intro + missing)}</p>${online ? "" : `
<p style="text-align:center;margin:20px 0"><img src="cid:qr" width="220" height="220" alt="QR code for ticket ${esc(t.number)}" style="display:inline-block"></p>
<p style="text-align:center;font:600 15px/1.4 ui-monospace,Consolas,monospace;letter-spacing:.06em">${esc(t.number)}<br><span style="font-weight:400;color:#536059">Check-in code ${esc(t.checkinCode)}</span></p>`}
${table(ticketRows(t))}${button(url, "Open your ticket")}<p style="color:#536059;font-size:14px">The calendar file is attached.</p>`),
  };
}

/** Rejected, cancelled or refunded. Stripe sends its own refund receipt. */
export function cancellation(siteUrl: string, t: Ticket, reason: string, refunded: number | null, currency: string): Rendered {
  const refundLine = refunded ? `A refund of ${money(refunded, currency)} has been issued to your card; Stripe emails the refund receipt, and it usually arrives in 5 to 10 business days.` : "";
  const body = t.status === "rejected"
    ? "We are sorry: we could not confirm your registration."
    : "Your ticket has been cancelled.";
  return {
    subject: `${t.status === "rejected" ? "Registration not confirmed" : "Ticket cancelled"}: ${event.name} (${t.number})`,
    text: `Hello ${t.attendee.name},\n\n${body}${reason ? `\nReason: ${reason}` : ""}\n${refundLine}\n\n${textTable(ticketRows(t))}\n`,
    html: layout(t.status === "rejected" ? "Registration not confirmed" : "Ticket cancelled",
      `<p>Hello ${esc(t.attendee.name)},</p><p>${esc(body)}</p>${reason ? `<p>Reason: ${esc(reason)}</p>` : ""}${refundLine ? `<p>${esc(refundLine)}</p>` : ""}${table(ticketRows(t))}`),
  };
}

/** To the team: an application, or an order at a reduced price, waits for a review. */
export function reviewRequest(siteUrl: string, tickets: Ticket[]): Rendered {
  const [t] = tickets, url = `${siteUrl}/admin.html#applications`, paid = !!t.orderId;
  const rows: [string, string][] = [
    ["Pass", `${tickets.length > 1 ? `${tickets.length} × ` : ""}${getTier(t.tierId)?.name ?? t.tierId}`],
    ...tickets.map(x => ["Name", `${x.attendee.name}, ${x.attendee.role}, ${x.attendee.organization} (${x.attendee.email})`] as [string, string]),
    ["Answer", t.proof || "None given"],
    ...(paid ? [["Paid", money(tickets.reduce((s, x) => s + x.amountPaid, 0), t.currency)] as [string, string]] : []),
  ];
  const line = paid ? "This order is at a reduced price. Please check that each person qualifies; rejecting someone refunds them in full." : "Please review this application.";
  return {
    subject: `${paid ? "Reduced price to check" : "New application"}: ${getTier(t.tierId)?.name ?? t.tierId}, ${t.attendee.name}`,
    text: `${line}\n\n${textTable(rows)}\n\nApprove or reject: ${url}\n`,
    html: layout(paid ? "Reduced price to check" : "New application", `<p>${esc(line)}</p>${table(rows)}${button(url, "Approve or reject")}`),
  };
}
