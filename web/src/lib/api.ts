// Calls to the tickets API. PUBLIC_API_BASE is set at build time: "/api" when Firebase Hosting serves the site and
// forwards /api/** to Cloud Run; a full URL if the API is on another host; empty while the API is not deployed,
// in which case the pages fall back to the Phase 0 form and Stripe Payment Links.
export const API_BASE: string = (import.meta.env.PUBLIC_API_BASE ?? "").replace(/\/$/, "");
export const apiEnabled = API_BASE !== "";

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown; token?: string } = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (init.json !== undefined) headers["Content-Type"] = "application/json";
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  let res: Response;
  try {
    res = await fetch(API_BASE + path, { ...init, headers: { ...headers, ...(init.headers as Record<string, string>) },
      body: init.json !== undefined ? JSON.stringify(init.json) : init.body });
  } catch {
    throw new ApiError(0, "We could not reach the server. Check your connection and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? `Error ${res.status}`);
  return data as T;
}

export interface Day { id: string; label: string }
export interface TierView {
  id: string; name: string; summary: string; city: string; cityName: string; dates: string; kind: "paid" | "free";
  mode: "free" | "paid" | "soon" | "closed"; displayPrice: string; priceNote: string; price: { amount: number; currency: string } | null;
  freeUntil: string | null; salesEnd: string | null; emailDomains: string[]; review: boolean; online: boolean; maxPerOrder: number; days: Day[]; remaining: number | null;
}

export const money = (cents: number, currency = "cad") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase(), trailingZeroDisplay: "stripIfInteger" }) // "CA$695"
   .format(cents / 100);
