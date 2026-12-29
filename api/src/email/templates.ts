// The emails we send about attendance. Stripe sends the money ones itself (receipt, refund receipt).
// In French when the order or ticket says so (`lang`); the one to the team is always in English.
import { datesFr, DAYS_FR, EVENT_FR, passNameFr, spaced, venueFr, type Lang } from "../french.js";
import { cities, dayLabels, event, getTier, passName, type CityId, type DayId } from "../tiers.js";
import type { Order, Ticket } from "../types.js";

export interface Rendered { subject: string; text: string; html: string }

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const money = (cents: number, currency = "cad", lang: Lang = "en") => // "CA$695.00" or "695,00 $"
  new Intl.NumberFormat(lang === "fr" ? "fr-CA" : "en-US", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);

/** A text in the reader's language. */
type Say = (en: string, fr: string) => string;
const inLang = (lang: Lang = "en"): Say => (en, fr) => (lang === "fr" ? spaced(fr) : en);

export const manageUrl = (siteUrl: string, t: Ticket) => `${siteUrl}/${t.lang === "fr" ? "fr/" : ""}ticket.html#${t.manageToken}`;

export const eventName = (lang: Lang = "en") => (lang === "fr" ? EVENT_FR : event.name);
export const cityOf = (t: Ticket) => cities[t.city as CityId];
const datesOf = (t: Ticket) => (t.lang === "fr" ? datesFr(t.city as CityId) : cityOf(t).dates);
/** The name of a pass, with its city: "Explorer pass, Toronto" or "Laissez-passer Explorateur, Toronto". */
export function passOf(tierId: string, lang: Lang = "en"): string {
  const tier = getTier(tierId);
  return tier && lang === "fr" ? `${passNameFr(tier.pass)}, ${cities[tier.city].name}` : passName(tierId);
}

function layout(title: string, bodyHtml: string, lang: Lang = "en"): string {
  const say = inLang(lang);
  return `<!doctype html><html lang="${lang}-CA"><body style="margin:0;background:#f7f8f6;font:16px/1.6 system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#0f1412">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border-radius:16px;border:1px solid #e2e6e1">
<tr><td style="background:#0b110e;color:#fff;padding:20px 28px;border-radius:16px 16px 0 0;font-weight:700;letter-spacing:.08em">ArchAngX · ${esc(eventName(lang).toUpperCase())}</td></tr>
<tr><td style="padding:28px">
<h1 style="font-size:22px;line-height:1.3;margin:0 0 16px">${esc(title)}</h1>
${bodyHtml}
<p style="color:#536059;font-size:14px;margin-top:28px">${say("Questions? Reply to this email or write to", "Des questions? Répondez à ce courriel ou écrivez à")} <a href="mailto:${event.contactEmail}" style="color:#0f5a32">${event.contactEmail}</a>.</p>
</td></tr></table>
<p style="color:#536059;font-size:12px">ArchAngX Corp. · <a href="https://www.archangx.com/${lang === "fr" ? "fr/" : ""}privacy.html" style="color:#536059">${say("Privacy", "Confidentialité")}</a></p>
</td></tr></table></body></html>`;
}

const button = (href: string, label: string) =>
  `<p style="margin:24px 0"><a href="${esc(href)}" style="display:inline-block;background:#0f5a32;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:99px">${esc(label)}</a></p>`;

/** Where the attendee goes: the city's venue, or online. */
export function venueOf(t: Ticket, lang: Lang = "en"): string {
  if (getTier(t.tierId)?.online) return lang === "fr" ? "En ligne (lien envoyé avant l’événement)" : "Online (link sent before the event)";
  return lang === "fr" ? venueFr(t.city as CityId) : cityOf(t).venue;
}

function ticketRows(t: Ticket): [string, string][] {
  const say = inLang(t.lang), days = t.attendee.days ?? [];
  const rows: [string, string][] = [
    [say("Ticket", "Billet"), t.number], [say("Name", "Nom"), t.attendee.name || say("To be completed", "À compléter")],
    [say("Pass", "Laissez-passer"), passCell(t.tierId, t.lang)],
    [say("Where and when", "Lieu et dates"), `${venueOf(t, t.lang)} · ${datesOf(t)}`],
  ];
  if (days.length) rows.push([say("Days", "Jours"), (t.lang === "fr" ? days.filter(d => d in DAYS_FR).map(d => spaced(DAYS_FR[d as DayId])) : dayLabels(days)).join(", ")]);
  return rows;
}

const table = (rows: [string, string][]) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;margin:8px 0 16px">${rows.map(([k, v]) =>
    `<tr><td style="padding:6px 12px 6px 0;color:#536059;white-space:nowrap;vertical-align:top">${esc(k)}</td><td style="padding:6px 0;font-weight:600">${esc(v)}</td></tr>`).join("")}</table>`;
const textTable = (rows: [string, string][], lang: Lang = "en") => rows.map(([k, v]) => `${k}${lang === "fr" ? "\u00a0" : ""}: ${v}`).join("\n");
const hello = (t: Ticket) => `${t.lang === "fr" ? "Bonjour" : "Hello"} ${t.attendee.name},`;

/** In a row already labelled "Laissez-passer", the French name goes without that word. */
const passCell = (tierId: string, lang?: Lang) => passOf(tierId, lang).replace(/^Laissez-passer /, "");

/** To the buyer after payment. Stripe sends the receipt separately. */
export function orderConfirmation(siteUrl: string, order: Order, tickets: Ticket[]): Rendered {
  const { lang } = order, say = inLang(lang), sum = (cents: number) => money(cents, order.currency, lang);
  // the offer's name is stored in English, for staff: "Group discount, 15% off"
  const percent = order.offer?.name.match(/(\d+)%/)?.[1];
  const rows: [string, string][] = [
    [say("Order", "Commande"), order.id], [say("Passes", "Laissez-passer"), `${order.quantity} × ${passCell(order.tierId, lang)}`],
    ...(order.offer ? [[say("Offer", "Offre"), say(`${order.offer.name}: you save ${sum(order.offer.saved)}`,
      `Rabais de groupe${percent ? ` de ${percent} %` : ""} (vous économisez ${sum(order.offer.saved)})`)] as [string, string]] : []),
    ...(order.amountDiscount ? [[say("Discount", "Rabais"), `${sum(order.amountDiscount)}${order.promotionCode ? ` (code ${order.promotionCode})` : ""}`] as [string, string]] : []),
    ...(order.amountTax ? [[say("Tax", "Taxes"), sum(order.amountTax)] as [string, string]] : []),
    [say("Total paid", "Total payé"), sum(order.amountTotal ?? 0)],
  ];
  const list = tickets.map(t => `${t.number}${say(": ", " : ")}${t.attendee.name || say("(attendee to be named)", "(participant à nommer)")} <${t.attendee.email}>`);
  const pending = tickets.some(t => t.status === "pending_review");
  const next = pending
    ? say("We check that each attendee qualifies for this price, then send them their ticket by email. If someone does not qualify, we refund their pass in full.",
      "Nous vérifions que chaque participant a droit à ce tarif, puis lui envoyons son billet par courriel. Si une personne n’y a pas droit, nous remboursons son laissez-passer en entier.")
    : say("Each attendee receives their own ticket by email, with a QR code for the door.",
      "Chaque participant reçoit son propre billet par courriel, avec un code QR pour l’entrée.");
  const thanks = say(`Thank you, ${order.buyer.name}.`, `Merci, ${order.buyer.name}.`);
  const separate = say("Stripe emails your receipt separately.", "Stripe vous envoie votre reçu dans un autre courriel.");
  return {
    subject: say(`Order confirmed: ${event.name} (${order.quantity} ${order.quantity === 1 ? "pass" : "passes"})`, `Commande confirmée : ${EVENT_FR} (${order.quantity} laissez-passer)`),
    text: `${thanks}\n\n${textTable(rows, lang)}\n\n${say("Tickets:", "Billets :")}\n${list.join("\n")}\n\n${next}\n` +
      (order.receiptUrl ? `\n${say("Your receipt:", "Votre reçu :")} ${order.receiptUrl}\n` : order.amountTotal ? `\n${separate}\n` : ""),
    html: layout(say("Your order is confirmed", "Votre commande est confirmée"), `<p>${esc(thanks)}</p>${table(rows)}
<p><b>${say("Tickets", "Billets")}</b></p><ul>${list.map(l => `<li>${esc(l)}</li>`).join("")}</ul><p>${esc(next)}</p>
${order.receiptUrl ? button(order.receiptUrl, say("View your receipt", "Voir votre reçu")) : order.amountTotal ? `<p>${separate}</p>` : ""}`, lang),
  };
}

/** Free registration received, or paid ticket waiting for review. */
export function registrationReceived(siteUrl: string, t: Ticket): Rendered {
  const url = manageUrl(siteUrl, t), say = inLang(t.lang), online = !!getTier(t.tierId)?.online;
  const line = t.orderId
    ? say("Thank you for your order. We check that you qualify for this price and will confirm by email; your ticket with its QR code follows. If you do not qualify, we refund your pass in full.",
      "Merci de votre commande. Nous vérifions que vous avez droit à ce tarif et vous le confirmerons par courriel; votre billet, avec son code QR, suivra. Si vous n’y avez pas droit, nous remboursons votre laissez-passer en entier.")
    : say(`Thank you for applying. We review each application and will confirm by email; your ticket${online ? "" : " with its QR code"} follows once it is approved.`,
      `Merci de votre demande. Nous étudions chaque demande et vous répondrons par courriel; votre billet${online ? "" : ", avec son code QR,"} suivra une fois la demande approuvée.`);
  const title = t.orderId ? say("Order received", "Commande reçue") : say("Application received", "Demande reçue");
  const update = t.orderId ? say("See or update your details", "Voir ou modifier vos renseignements") : say("See or update your application", "Voir ou modifier votre demande");
  return {
    subject: `${title}${say(": ", " : ")}${eventName(t.lang)}, ${cityOf(t).name}`,
    text: `${hello(t)}\n\n${line}\n\n${textTable(ticketRows(t), t.lang)}\n\n${update}${say(": ", " : ")}${url}\n`,
    html: layout(title, `<p>${esc(hello(t))}</p><p>${esc(line)}</p>${table(ticketRows(t))}${button(url, update)}`, t.lang),
  };
}

/** Asks an attendee named by the buyer to add their days and other details. */
export function completeDetails(siteUrl: string, t: Ticket, buyerName: string): Rendered {
  const url = manageUrl(siteUrl, t), say = inLang(t.lang);
  const bought = say(`${buyerName} has bought you a pass to ${event.name}.`, `${buyerName} a acheté à votre nom un laissez-passer pour le ${EVENT_FR}.`) + (t.status === "pending_review"
    ? say(" We check that you qualify for this price; your ticket with its QR code follows once it is confirmed.", " Nous vérifions que vous avez droit à ce tarif; votre billet, avec son code QR, suivra une fois confirmé.") : "");
  const ask = say("Please check how your name appears on your badge, and tell us which days you will attend and any dietary or accessibility needs",
    "Veuillez vérifier votre nom tel qu’il figurera sur votre insigne, et nous indiquer vos jours de présence et vos besoins alimentaires ou d’accessibilité");
  return {
    subject: say(`Your pass for ${event.name}: please add your details`, `Votre laissez-passer pour le ${EVENT_FR} : veuillez ajouter vos renseignements`),
    text: `${hello(t)}\n\n${bought}\n${ask}${say(": ", " : ")}${url}\n\n${textTable(ticketRows(t), t.lang)}\n`,
    html: layout(say("Please add your details", "Veuillez ajouter vos renseignements"), `<p>${esc(hello(t))}</p><p>${esc(bought)} ${esc(ask)}.</p>${table(ticketRows(t))}${button(url, say("Add your details", "Ajouter vos renseignements"))}`, t.lang),
  };
}

/** Before the badge deadline, to attendees who have not completed their details. `deadline` is in the ticket's language. */
export function detailsReminder(siteUrl: string, t: Ticket, deadline: string): Rendered {
  const url = manageUrl(siteUrl, t), say = inLang(t.lang), city = cityOf(t).name;
  const line = say(`We print badges for ${event.name} in ${city} soon. Please check your name, organization and job title, and tell us which days you will attend, by ${deadline}.`,
    `Nous imprimerons bientôt les insignes du ${EVENT_FR} à ${city}. Veuillez vérifier votre nom, votre organisation et votre titre, et nous indiquer vos jours de présence, au plus tard le ${deadline}.`);
  return {
    subject: say(`Your badge for ${event.name}, ${city}: please check your details by ${deadline}`, `Votre insigne pour le ${EVENT_FR}, ${city} : veuillez vérifier vos renseignements au plus tard le ${deadline}`),
    text: `${hello(t)}\n\n${line}\n\n${url}\n\n${textTable(ticketRows(t), t.lang)}\n`,
    html: layout(say("Please check your badge details", "Veuillez vérifier les renseignements de votre insigne"), `<p>${esc(hello(t))}</p><p>${esc(line)}</p>${table(ticketRows(t))}${button(url, say("Check your details", "Vérifier vos renseignements"))}`, t.lang),
  };
}

/** The ticket itself, with the QR code inline (cid:qr) and the .ics attached by the caller. */
export function ticketEmail(siteUrl: string, t: Ticket, kind: "ticket" | "reminder" = "ticket"): Rendered {
  const url = manageUrl(siteUrl, t), say = inLang(t.lang), city = cityOf(t).name, dates = datesOf(t);
  const online = !!getTier(t.tierId)?.online;
  const title = kind === "reminder" ? say(`See you soon in ${city}`, `À bientôt à ${city}`) : say("Your ticket", "Votre billet");
  const intro = kind === "reminder"
    ? say(`${event.name} in ${city} is coming up (${dates}). ${online ? "We email you the link to join." : "Bring this QR code, on your phone or printed."}`,
      `Le ${EVENT_FR} à ${city} approche (${dates}). ${online ? "Nous vous enverrons le lien de connexion par courriel." : "Apportez ce code QR, sur votre téléphone ou imprimé."}`)
    : say(`Your registration is confirmed. ${online ? "We email you the link to join before the event." : "Show this QR code at the entrance, on your phone or printed."}`,
      `Votre inscription est confirmée. ${online ? "Nous vous enverrons le lien de connexion par courriel avant l’événement." : "Présentez ce code QR à l’entrée, sur votre téléphone ou imprimé."}`);
  const missing = !t.detailsComplete ? say(" Please also open your ticket to check the name on your badge and tell us which days you will attend.",
    " Veuillez aussi ouvrir votre billet pour vérifier le nom sur votre insigne et nous indiquer vos jours de présence.") : "";
  const attached = say("The calendar file is attached.", "Le fichier de calendrier est joint à ce courriel.");
  const code = say("Check-in code", "Code d’entrée");
  return {
    subject: kind === "reminder" ? say(`Reminder: ${event.name}, ${city}, ${dates}`, `Rappel : ${EVENT_FR}, ${city}, ${dates}`)
      : say(`Your ticket: ${event.name}, ${city} (${t.number})`, `Votre billet : ${EVENT_FR}, ${city} (${t.number})`),
    text: `${hello(t)}\n\n${intro}${missing}\n\n${textTable(ticketRows(t), t.lang)}${online ? "" : `\n${code}${say(": ", " : ")}${t.checkinCode}`}\n\n` +
      `${say(`Your ticket${online ? "" : " and QR code"}: `, `Votre billet${online ? "" : " et votre code QR"} : `)}${url}\n${attached}\n`,
    html: layout(title, `<p>${esc(hello(t))}</p><p>${esc(intro + missing)}</p>${online ? "" : `
<p style="text-align:center;margin:20px 0"><img src="cid:qr" width="220" height="220" alt="${esc(say(`QR code for ticket ${t.number}`, `Code QR du billet ${t.number}`))}" style="display:inline-block"></p>
<p style="text-align:center;font:600 15px/1.4 ui-monospace,Consolas,monospace;letter-spacing:.06em">${esc(t.number)}<br><span style="font-weight:400;color:#536059">${code} ${esc(t.checkinCode)}</span></p>`}
${table(ticketRows(t))}${button(url, say("Open your ticket", "Ouvrir votre billet"))}<p style="color:#536059;font-size:14px">${attached}</p>`, t.lang),
  };
}

/** Rejected, cancelled or refunded. Stripe sends its own refund receipt. `reason` is what staff typed, as it is. */
export function cancellation(siteUrl: string, t: Ticket, reason: string, refunded: number | null, currency: string): Rendered {
  const say = inLang(t.lang), rejected = t.status === "rejected";
  const amount = refunded ? money(refunded, currency, t.lang) : "";
  const refundLine = refunded ? say(`A refund of ${amount} has been issued to your card; Stripe emails the refund receipt, and it usually arrives in 5 to 10 business days.`,
    `Un remboursement de ${amount} a été porté à votre carte; Stripe vous envoie le reçu de remboursement par courriel, et le montant arrive habituellement en 5 à 10 jours ouvrables.`) : "";
  const body = rejected
    ? say("We are sorry: we could not confirm your registration.", "Nous sommes désolés : nous n’avons pas pu confirmer votre inscription.")
    : say("Your ticket has been cancelled.", "Votre billet a été annulé.");
  const title = rejected ? say("Registration not confirmed", "Inscription non confirmée") : say("Ticket cancelled", "Billet annulé");
  const why = reason ? `${say("Reason: ", "Motif : ")}${reason}` : "";
  return {
    subject: `${title}${say(": ", " : ")}${eventName(t.lang)} (${t.number})`,
    text: `${hello(t)}\n\n${body}${why ? `\n${why}` : ""}\n${refundLine}\n\n${textTable(ticketRows(t), t.lang)}\n`,
    html: layout(title, `<p>${esc(hello(t))}</p><p>${esc(body)}</p>${why ? `<p>${esc(why)}</p>` : ""}${refundLine ? `<p>${esc(refundLine)}</p>` : ""}${table(ticketRows(t))}`, t.lang),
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

export interface ContactMessage { topic: string; name: string; email: string; org: string; package: string; city: string; message: string; french: boolean }

/** To the team: a message from a form on the website. */
export function contactMessage(m: ContactMessage): Rendered {
  const rows = ([["Topic", m.topic], ["Name", m.name], ["Email", m.email], ["Organisation", m.org], ["Package", m.package], ["City", m.city],
    ["Page", m.french ? "French" : "English"]] as [string, string][]).filter(([, v]) => v);
  return {
    subject: `[${m.topic || "Message"}] ${[m.name, m.org].filter(Boolean).join(", ")}`,
    text: `${textTable(rows)}\n\n${m.message}\n`,
    html: `<!doctype html><html><body style="font:16px/1.6 system-ui,'Segoe UI',Arial,sans-serif;color:#0f1412">${table(rows)}` +
      `<p style="white-space:pre-wrap">${esc(m.message)}</p></body></html>`,
  };
}
