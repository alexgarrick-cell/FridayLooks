// Friday Looks Pro: Stripe payments and morning push reminders. Runs on Supabase Edge Functions.
//
// POST /functions/v1/pro with the signed-in user's token and a JSON body:
//   {action: "status", session_id?}        the caller's plan, today's scans, camera roll imports used and the push key.
//                                            session_id (from Stripe's return link) syncs that checkout right away.
//                                            Also free Pro weeks from invites (reward, rewardUntil, rewardBankedDays, referrals).
//   {action: "checkout", plan, return_url}  a Stripe Checkout link for Pro ("month" or "year")
//   {action: "portal", return_url}          a Stripe customer portal link (change card, switch plan, cancel)
//   {action: "push_on", sub, tz}            saves this browser for the morning reminder
//   {action: "push_off", endpoint}          removes it
//   {action: "push_test"}                   sends a test reminder to the caller's browsers
// Without a user token:
//   POST /functions/v1/pro/webhook          Stripe events (checked with STRIPE_WEBHOOK_SECRET)
//   POST /functions/v1/pro {action: "remind"}  sends the morning reminders that are due (run by cron every 15 minutes,
//                                            with the x-remind-key header from app_keys 'remind')
//   POST /functions/v1/pro {action: "topfits", days?}  the week's most-liked fits for the Friday Top Fits slides
//                                            (run by .github/workflows/top-fits.yml with the x-topfits-key header from
//                                            app_keys 'topfits', see 20270101000000_top_fits.sql). Photo links last 1 hour.
//
// Secrets (Supabase > Edge Functions > Secrets): STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET.
// Until STRIPE_SECRET_KEY is set, payments are off and everyone gets Pro (early access).
// Optional: FREE_SCANS_PER_DAY (default 3). The Pro prices ($3.99 a month, $29.99 a year) are
// created in Stripe on first use, under the lookup keys fl_pro_month and fl_pro_year.
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.

import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2.120.1";
import webpush from "npm:web-push@3.6.7";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const fail = (message: string, status = 400, code?: string) => Object.assign(new Error(message), { status, code });

const env = (k: string) => Deno.env.get(k) || "";
const STRIPE_API = env("STRIPE_API_BASE") || "https://api.stripe.com";
const PRICES = { month: { key: "fl_pro_month", cents: 399, interval: "month" }, year: { key: "fl_pro_year", cents: 2999, interval: "year" } };
const TRIAL_DAYS = 7;
const LIVE = ["active", "trialing", "past_due"]; // past_due: Stripe is retrying the card, so Pro stays on meanwhile
const freeScans = () => Number(env("FREE_SCANS_PER_DAY")) || 3;
// Where Stripe may send people back to. Anything else falls back to the main site.
const ORIGINS = ["https://fridaylooks.com", "https://www.fridaylooks.com", "https://alexgarrick-cell.github.io"];

const admin = () => createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
type Row = {
  user_id: string; customer_id: string | null; subscription_id: string | null; status: string; plan: string | null;
  period_end: string | null; trial_end: string | null; cancel_at_period_end: boolean; trial_used: boolean; comped: boolean;
  reward_until?: string | null; reward_banked_days?: number; // free Pro weeks from invites (20261227000000_avatars_referrals.sql)
};
const paying = (r: Partial<Row> | null) => !!r && LIVE.includes(r.status || "");
const rewardOn = (r: Partial<Row> | null) => !!r?.reward_until && new Date(r.reward_until).getTime() > Date.now();
const isPro = (r: Partial<Row> | null) => !!r && (!!r.comped || paying(r) || rewardOn(r));
const DAY = 86400e3;
const REWARD_CAP = 4; // invite weeks one person can earn (the database has the same number)
const configured = () => !!env("STRIPE_SECRET_KEY");

/* ---------- Stripe (plain HTTPS, no SDK) ---------- */
function encode(v: unknown, key: string, out: URLSearchParams) {
  if (v === undefined || v === null) return;
  if (Array.isArray(v)) v.forEach((x, i) => encode(x, `${key}[${i}]`, out));
  else if (typeof v === "object") for (const [k, x] of Object.entries(v as Record<string, unknown>)) encode(x, key ? `${key}[${k}]` : k, out);
  else out.append(key, String(v));
  return out;
}
async function stripe(method: "GET" | "POST" | "DELETE", path: string, params: Record<string, unknown> = {}) {
  const q = encode(params, "", new URLSearchParams())!.toString();
  const res = await fetch(`${STRIPE_API}/v1/${path}${method === "POST" || !q ? "" : "?" + q}`, {
    method,
    headers: { Authorization: `Bearer ${env("STRIPE_SECRET_KEY")}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: method === "POST" ? q : undefined,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error("Stripe", path, res.status, j?.error);
    throw Object.assign(fail(j?.error?.message || "Payments had a problem. Try again in a minute.", res.status >= 500 ? 502 : 400), { stripe: j?.error });
  }
  return j;
}

// Stripe product tax code: Software as a service, personal use. Override with the STRIPE_TAX_CODE secret.
const TAX_CODE = Deno.env.get("STRIPE_TAX_CODE") || "txcd_10103000";

// The two Pro prices, found by lookup key, or made on first use.
let priceCache: Record<string, string> | null = null;
async function prices() {
  if (priceCache) return priceCache;
  const find = async () => {
    const j = await stripe("GET", "prices", { lookup_keys: [PRICES.month.key, PRICES.year.key], active: true, limit: 10, expand: ["data.product"] });
    // Stripe's Managed Payments (on by default for new accounts) refuses products without a tax code.
    for (const p of j.data || []) {
      if (p.product?.id && !p.product.tax_code) {
        await stripe("POST", `products/${p.product.id}`, { tax_code: TAX_CODE }).catch((e) => console.warn("tax code", e));
        p.product.tax_code = TAX_CODE;
      }
    }
    return Object.fromEntries((j.data || []).map((p: any) => [p.lookup_key, p.id])) as Record<string, string>;
  };
  let found = await find();
  if (!found[PRICES.month.key] || !found[PRICES.year.key]) {
    const product = (await stripe("GET", "products/search", { query: "metadata['app']:'fridaylooks-pro'" })).data?.[0]
      || await stripe("POST", "products", { name: "Friday Looks Pro", tax_code: TAX_CODE, metadata: { app: "fridaylooks-pro" } });
    for (const p of Object.values(PRICES)) {
      if (found[p.key]) continue;
      try {
        await stripe("POST", "prices", { product: product.id, currency: "usd", unit_amount: p.cents, recurring: { interval: p.interval }, lookup_key: p.key, nickname: `Pro, per ${p.interval}` });
      } catch (e) { console.warn("price create", e); } // another request may have made it first
    }
    found = await find();
  }
  if (!found[PRICES.month.key] || !found[PRICES.year.key]) throw fail("Pro prices couldn't be set up in Stripe.", 502);
  return (priceCache = found);
}

// Stripe-Signature: t=timestamp,v1=hex(HMAC-SHA256(secret, `${t}.${body}`))
async function verified(body: string, header: string, secret: string) {
  const parts = Object.fromEntries(header.split(",").map((p) => p.split("=", 2) as [string, string]).filter((p) => p.length === 2));
  const sigs = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  const t = Number(parts.t);
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - t) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${body}`)));
  const hex = [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
  return sigs.some((s) => s.length === hex.length && [...s].reduce((d, c, i) => d | (c.charCodeAt(0) ^ hex.charCodeAt(i)), 0) === 0);
}

const iso = (sec: unknown) => (typeof sec === "number" && sec > 0 ? new Date(sec * 1000).toISOString() : null);

// Copies a Stripe subscription into our table.
async function syncSub(db: SupabaseClient, sub: any, uidHint?: string | null) {
  const customer = typeof sub.customer === "string" ? sub.customer : sub.customer?.id;
  let uid: string | null = sub.metadata?.user_id || uidHint || null;
  const { data: byCustomer } = await db.from("subscriptions").select("*").eq("customer_id", customer).maybeSingle();
  uid ||= byCustomer?.user_id || null;
  if (!uid) { console.warn("Stripe subscription with no Friday Looks user", sub.id); return null; }
  const { data: cur } = await db.from("subscriptions").select("*").eq("user_id", uid).maybeSingle();
  // An old subscription ending must not switch off a newer one that is still running.
  if (cur?.subscription_id && cur.subscription_id !== sub.id && LIVE.includes(cur.status) && !LIVE.includes(sub.status)) return cur;
  const item = sub.items?.data?.[0];
  const price = item?.price;
  const row = {
    user_id: uid, customer_id: customer, subscription_id: sub.id, status: sub.status,
    plan: price?.lookup_key === PRICES.year.key || price?.recurring?.interval === "year" ? "year" : "month",
    // newer Stripe API versions keep the billing period on the subscription item
    period_end: iso(sub.current_period_end ?? item?.current_period_end),
    trial_end: iso(sub.trial_end),
    cancel_at_period_end: !!sub.cancel_at_period_end || !!sub.cancel_at,
    trial_used: true, updated_at: new Date().toISOString(),
  };
  const { data, error } = await db.from("subscriptions").upsert(row, { onConflict: "user_id" }).select("*").single();
  if (error) throw error;
  return await wakeBanked(db, data as Row);
}

// Invite weeks earned while paying wait in reward_banked_days. Once the paid plan has ended, they start.
async function wakeBanked(db: SupabaseClient, row: Row | null) {
  if (!row || paying(row) || !(Number(row.reward_banked_days) > 0)) return row;
  const from = Math.max(Date.now(), row.reward_until ? new Date(row.reward_until).getTime() : 0);
  const until = new Date(from + Number(row.reward_banked_days) * DAY).toISOString();
  const { data, error } = await db.from("subscriptions").update({ reward_until: until, reward_banked_days: 0, updated_at: new Date().toISOString() })
    .eq("user_id", row.user_id).eq("reward_banked_days", row.reward_banked_days).select("*").maybeSingle();
  if (error) { console.warn("reward weeks", error.message); return row; }
  return (data as Row) || row;
}

async function webhook(req: Request) {
  const secret = env("STRIPE_WEBHOOK_SECRET");
  if (!configured() || !secret) return reply({ error: "Payments aren't set up." }, 503);
  const body = await req.text();
  if (!(await verified(body, req.headers.get("Stripe-Signature") || "", secret))) return reply({ error: "Bad signature." }, 400);
  const ev = JSON.parse(body), o = ev.data?.object || {}, db = admin();
  if (ev.type === "checkout.session.completed" && o.mode === "subscription" && o.subscription) {
    await syncSub(db, await stripe("GET", `subscriptions/${o.subscription}`), o.client_reference_id);
  } else if (/^customer\.subscription\./.test(ev.type)) {
    // Fetch it fresh, so events that arrive out of order still leave the latest state.
    const sub = await stripe("GET", `subscriptions/${o.id}`).catch(() => o);
    await syncSub(db, sub);
  } else if (ev.type === "invoice.payment_failed" || ev.type === "invoice.paid") {
    const id = o.subscription || o.parent?.subscription_details?.subscription;
    if (id) await syncSub(db, await stripe("GET", `subscriptions/${id}`));
  }
  return reply({ received: true });
}

/* ---------- Web Push ---------- */
let vapid: { publicKey: string; privateKey: string } | null = null;
async function vapidKeys(db: SupabaseClient) {
  if (vapid) return vapid;
  const get = async () => (await db.from("app_keys").select("value").eq("name", "vapid").maybeSingle()).data?.value;
  let v = await get();
  if (!v) { await db.from("app_keys").upsert({ name: "vapid", value: webpush.generateVAPIDKeys() }, { onConflict: "name", ignoreDuplicates: true }); v = await get(); }
  if (!v?.publicKey) throw fail("Reminders aren't set up yet: run the Pro database update first.", 503);
  return (vapid = v);
}
async function push(db: SupabaseClient, sub: { endpoint: string; keys: any }, payload: Record<string, unknown>) {
  if (!pushHostOk(sub.endpoint)) return false;
  const k = await vapidKeys(db);
  const d = webpush.generateRequestDetails({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(payload), {
    vapidDetails: { subject: env("VAPID_SUBJECT") || "https://fridaylooks.com", publicKey: k.publicKey, privateKey: k.privateKey },
    TTL: 4 * 3600, urgency: "normal",
  });
  const res = await fetch(d.endpoint, { method: d.method, headers: d.headers as Record<string, string>, body: d.body as unknown as BodyInit });
  await res.body?.cancel();
  if (res.status === 404 || res.status === 410) await db.from("push_subs").delete().eq("endpoint", sub.endpoint); // the browser unsubscribed
  return res.ok;
}

function localNow(tz: string) {
  let parts: Record<string, string>;
  try {
    parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date()).map((p) => [p.type, p.value]));
  } catch { return localNow("UTC"); }
  return { date: `${parts.year}-${parts.month}-${parts.day}`, mins: Number(parts.hour) * 60 + Number(parts.minute) };
}
const title = (i: any) => i?.name || [i?.color, i?.brand, String(i?.category || "").toLowerCase()].filter(Boolean).join(" ");

// The reminder for one person: their planned outfit for today if they have one (Pro), otherwise the fit check nudge.
async function reminderFor(db: SupabaseClient, uid: string, date: string, pro: boolean) {
  const base = { title: "Friday Looks", body: "Morning! Snap today's fit check whenever you're ready.", url: "app.html#post", tag: "fl-morning" };
  if (!pro) return base;
  const { data: st } = await db.from("private_state").select("data").eq("id", uid).maybeSingle();
  const day = st?.data?.planner?.days?.[date];
  const ids: string[] = Array.isArray(day?.itemIds) ? day.itemIds.slice(0, 5) : [];
  if (ids.length < 2) return base;
  const { data: rows } = await db.from("items").select("id,data").eq("owner", uid).in("id", ids);
  const names = ids.map((id) => title(rows?.find((r: any) => r.id === id)?.data)).filter(Boolean);
  if (names.length < 2) return base;
  const wx = day.wx && Number.isFinite(day.wx.hi) ? ` ${day.wx.hi}° and ${String(day.wx.sky || "").toLowerCase()}.` : "";
  return { ...base, title: "Today's planned fit", body: `${names.join(", ")}.${wx}${day.event ? ` For ${day.event}.` : ""}`.slice(0, 220), url: "app.html#planner" };
}

async function remind() {
  const db = admin();
  const { data: subs, error } = await db.from("push_subs").select("endpoint,user_id,keys,tz,last_sent").limit(5000);
  if (error) throw error;
  if (!subs?.length) return { sent: 0 };
  const uids = [...new Set(subs.map((s) => s.user_id))];
  const { data: profs } = await db.from("profiles").select("id,data").in("id", uids);
  const { data: plans } = configured() ? await db.from("subscriptions").select("*").in("user_id", uids) : { data: [] };
  let sent = 0;
  for (const s of subs) {
    const p = profs?.find((x: any) => x.id === s.user_id)?.data;
    if (!p?.reminderOn) continue;
    const [h, m] = String(p.reminderTime || "08:00").split(":").map(Number);
    const at = (h || 0) * 60 + (m || 0), now = localNow(s.tz || "UTC");
    // due from the set time until three hours later, once per local day
    if (s.last_sent === now.date || now.mins < at || now.mins > at + 180) continue;
    await db.from("push_subs").update({ last_sent: now.date }).eq("endpoint", s.endpoint);
    const pro = !configured() || isPro(plans?.find((x: any) => x.user_id === s.user_id) || null);
    try { if (await push(db, s, await reminderFor(db, s.user_id, now.date, pro))) sent++; } catch (e) { console.warn("push", e); }
  }
  return { sent };
}

/* ---------- signed-in actions ---------- */
function backTo(u: unknown) {
  try {
    const url = new URL(String(u || ""));
    const ok = ORIGINS.includes(url.origin) || (/^(localhost|127\.0\.0\.1)$/.test(url.hostname));
    if (ok) return url.origin + url.pathname;
  } catch { /* not a URL */ }
  return "https://fridaylooks.com/app.html";
}

async function status(db: SupabaseClient, user: { id: string }, body: any) {
  let { data: row } = await db.from("subscriptions").select("*").eq("user_id", user.id).maybeSingle();
  row = await wakeBanked(db, row);
  const sid = String(body.session_id || "");
  if (configured() && /^cs_[A-Za-z0-9_]+$/.test(sid)) {
    // Back from Checkout: don't wait for the webhook.
    const s = await stripe("GET", `checkout/sessions/${sid}`).catch(() => null);
    if (s?.client_reference_id === user.id && s.subscription) row = await syncSub(db, await stripe("GET", `subscriptions/${s.subscription}`), user.id);
  }
  const { data: use } = await db.from("ai_usage").select("scans").eq("user_id", user.id).eq("day", new Date().toISOString().slice(0, 10)).maybeSingle();
  const pro = !configured() || isPro(row);
  // Camera roll imports used so far (all time). Missing column (older database): 0.
  const { data: imps } = await db.from("ai_usage").select("imports").eq("user_id", user.id);
  const importsUsed = (imps || []).reduce((n: number, r: any) => n + (Number(r.imports) || 0), 0);
  let vapidKey = "";
  try { vapidKey = (await vapidKeys(db)).publicKey; } catch { /* reminders not set up yet */ }
  const { count } = await db.from("push_subs").select("endpoint", { count: "exact", head: true }).eq("user_id", user.id);
  // Invite rewards: progress toward the 4 weeks a person can earn. Null until that database update is in.
  const { data: refRows, error: refErr } = await db.from("referrals").select("status").eq("inviter", user.id);
  const n = (k: string) => (refRows || []).filter((r: any) => r.status === k).length;
  const refs = { earnedWeeks: n("rewarded"), cap: REWARD_CAP, pending: n("pending"), capped: n("capped") };
  return {
    configured: configured(), pro, early: !configured(),
    status: row?.status || "none", plan: row?.plan || null, periodEnd: row?.period_end || null, trialEnd: row?.trial_end || null,
    cancelAtPeriodEnd: !!row?.cancel_at_period_end, trialUsed: !!row?.trial_used, comped: !!row?.comped, hasBilling: !!row?.customer_id,
    scansToday: use?.scans || 0, scanLimit: pro ? null : freeScans(), importsUsed, importLimit: pro ? null : Number(Deno.env.get("FREE_IMPORTS")) || 60, vapidKey, pushCount: count || 0,
    prices: { month: PRICES.month.cents / 100, year: PRICES.year.cents / 100 }, trialDays: TRIAL_DAYS,
    // Pro only because of invite weeks (so Checkout is still offered), when those weeks end, and weeks saved for later.
    reward: !!row && !row.comped && !paying(row) && rewardOn(row), rewardUntil: rewardOn(row) ? row!.reward_until : null,
    rewardBankedDays: Number(row?.reward_banked_days) || 0, referrals: refErr ? null : refs,
  };
}

async function checkout(db: SupabaseClient, user: { id: string; email?: string }, body: any) {
  if (!configured()) throw fail("Payments aren't switched on yet, so Pro is free for now.", 409);
  const plan = body.plan === "month" ? "month" : "year";
  const { data: row } = await db.from("subscriptions").select("*").eq("user_id", user.id).maybeSingle();
  if (row?.comped || paying(row)) throw fail("You already have Pro. Use Manage billing to change your plan.", 409, "has_pro");
  let customer = row?.customer_id;
  if (customer) {
    // A customer made in test mode doesn't exist in live mode (or was deleted in Stripe): start fresh.
    const c = await stripe("GET", `customers/${customer}`).catch(() => null);
    if (!c || c.deleted) customer = null;
  }
  if (!customer) {
    customer = (await stripe("POST", "customers", { email: user.email || undefined, metadata: { user_id: user.id } })).id;
    const { error } = await db.from("subscriptions").upsert({ user_id: user.id, customer_id: customer, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) throw error;
  }
  const back = backTo(body.return_url), price = (await prices())[PRICES[plan].key];
  const session = await stripe("POST", "checkout/sessions", {
    mode: "subscription", customer, client_reference_id: user.id,
    line_items: [{ price, quantity: 1 }],
    subscription_data: { metadata: { user_id: user.id }, ...firstCharge(row) },
    allow_promotion_codes: true,
    success_url: `${back}?checkout=done&session_id={CHECKOUT_SESSION_ID}#premium`,
    cancel_url: `${back}#premium`,
  });
  return { url: session.url };
}

// When the first payment is due. Free invite weeks still running come first, then the free trial if it
// hasn't been used. Stripe wants a trial end at least 2 days away, so a shorter remainder is dropped.
function firstCharge(row: Row | null) {
  const left = rewardOn(row) ? new Date(row!.reward_until!).getTime() - Date.now() : 0;
  const trial = row?.trial_used ? 0 : TRIAL_DAYS * DAY;
  if (left < 2 * DAY) return trial ? { trial_period_days: TRIAL_DAYS } : {};
  return { trial_end: Math.floor((Date.now() + left + trial) / 1000) };
}

async function portal(db: SupabaseClient, user: { id: string }, body: any) {
  if (!configured()) throw fail("Payments aren't switched on yet.", 409);
  const { data: row } = await db.from("subscriptions").select("customer_id").eq("user_id", user.id).maybeSingle();
  if (!row?.customer_id) throw fail("There's no billing account yet. Start Pro first.", 404);
  const params = { customer: row.customer_id, return_url: `${backTo(body.return_url)}#premium` };
  try {
    return { url: (await stripe("POST", "billing_portal/sessions", params)).url };
  } catch (e) {
    // A new Stripe account has no portal settings yet: make them once, then try again.
    if (!/configuration/i.test((e as Error).message)) throw e;
    const cfg = (await stripe("GET", "billing_portal/configurations", { active: true, limit: 1 })).data?.[0] || await stripe("POST", "billing_portal/configurations", {
      business_profile: { headline: "Manage your Friday Looks Pro plan" },
      features: {
        invoice_history: { enabled: true },
        payment_method_update: { enabled: true },
        customer_update: { enabled: true, allowed_updates: ["email"] },
        subscription_cancel: { enabled: true, mode: "at_period_end", cancellation_reason: { enabled: true, options: ["too_expensive", "unused", "missing_features", "other"] } },
      },
      default_return_url: params.return_url,
    });
    return { url: (await stripe("POST", "billing_portal/sessions", { ...params, configuration: cfg.id })).url };
  }
}

// Only the browsers' own push services, so the function can't be used to send requests anywhere else.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/,
  /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/, /^android\.googleapis\.com$/];
function pushHostOk(endpoint: string) {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && !u.port && PUSH_HOSTS.some((h) => h.test(u.hostname));
  } catch { return false; }
}

// The reminder job (pg_cron, see the security migration) sends the key kept in app_keys 'remind'.
// Before that migration runs there is no key, and the job is let through as before.
async function remindAllowed(req: Request) {
  return await keyAllowed(req, "remind", true);
}
// Compares the header x-<name>-key with app_keys <name>. A missing key lets the call through only when open is true.
async function keyAllowed(req: Request, name: string, open = false) {
  const { data } = await admin().from("app_keys").select("value").eq("name", name).maybeSingle();
  const key = data?.value?.key;
  if (!key) return open;
  const got = req.headers.get(`x-${name}-key`) || "";
  if (got.length !== key.length) return false;
  let diff = 0;
  for (let i = 0; i < key.length; i++) diff |= key.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

// Weekly Top Fits: fits set to Everyone, from people who opted in, posted in the last `days` days (default 7).
async function topFits(body: any) {
  const db = admin();
  const days = Math.min(Math.max(Number(body.days) || 7, 1), 31);
  const until = new Date(), since = new Date(until.getTime() - days * 864e5);
  const { data, error } = await db.rpc("fl_top_fits", { since: since.toISOString(), until: until.toISOString(), n: 5 });
  if (error) throw error;
  const rows = (data || []) as any[];
  const paths = rows.map((r) => String(r.img || "")).filter((s) => s.startsWith("sb:")).map((s) => s.slice(3));
  const urls = new Map<string, string>();
  if (paths.length) {
    const { data: signed } = await db.storage.from("photos").createSignedUrls(paths, 3600);
    (signed || []).forEach((s) => s.signedUrl && s.path && urls.set(s.path, s.signedUrl));
  }
  return {
    since: since.toISOString(), until: until.toISOString(),
    fits: rows.map((r) => ({
      rank: r.rank, postId: r.post_id, likes: r.likes, name: r.name || "", handle: r.handle || "", caption: r.caption || "",
      tiktok: r.tiktok || "", instagram: r.instagram || "",
      postedAt: r.posted_at, photo: urls.get(String(r.img || "").slice(3)) || "",
    })).filter((f) => f.photo),
  };
}

async function pushOn(db: SupabaseClient, user: { id: string }, body: any) {
  const sub = body.sub || {}, endpoint = String(sub.endpoint || "");
  if (!pushHostOk(endpoint) || endpoint.length > 1000 || !sub.keys?.p256dh || !sub.keys?.auth) throw fail("That browser subscription isn't valid.");
  let tz = String(body.tz || "UTC").slice(0, 60);
  try { new Intl.DateTimeFormat("en", { timeZone: tz }); } catch { tz = "UTC"; }
  const { error } = await db.from("push_subs").upsert({
    endpoint, user_id: user.id, keys: { p256dh: String(sub.keys.p256dh).slice(0, 200), auth: String(sub.keys.auth).slice(0, 100) }, tz,
  }, { onConflict: "endpoint" });
  if (error) throw error;
  return { on: true };
}

async function pushTest(db: SupabaseClient, user: { id: string }) {
  const { data: subs } = await db.from("push_subs").select("endpoint,keys,tz").eq("user_id", user.id);
  if (!subs?.length) throw fail("Turn on reminders in this browser first.", 404);
  const pro = !configured() || isPro((await db.from("subscriptions").select("*").eq("user_id", user.id).maybeSingle()).data);
  const msg = await reminderFor(db, user.id, localNow(subs[0].tz).date, pro);
  let ok = 0;
  for (const s of subs) if (await push(db, s, { ...msg, title: msg.title + " (test)" }).catch(() => false)) ok++;
  return { sent: ok };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return reply({ error: "Use POST." }, 405);
  try {
    if (new URL(req.url).pathname.endsWith("/webhook")) return await webhook(req);
    const body = await req.json().catch(() => ({}));
    if (body.action === "remind") {
      if (!(await remindAllowed(req))) return reply({ error: "Not allowed." }, 403);
      return reply(await remind());
    }
    if (body.action === "topfits") {
      if (!(await keyAllowed(req, "topfits"))) return reply({ error: "Not allowed." }, 403);
      return reply(await topFits(body));
    }
    const auth = req.headers.get("Authorization") || "";
    const supa = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), { global: { headers: { Authorization: auth } } });
    const { data: { user } } = await supa.auth.getUser(auth.replace(/^Bearer\s+/i, ""));
    if (!user) return reply({ error: "Sign in first." }, 401);
    const db = admin();
    // Invite-only (20261231000000_invite_only.sql): nothing here for people still on the waiting list.
    // Before that migration runs there's no access table, so everyone counts as approved.
    const acc = await db.from("access").select("status").eq("user_id", user.id).maybeSingle();
    const ok = acc.error ? acc.error.code === "PGRST205" || acc.error.code === "42P01" : acc.data?.status === "approved";
    if (!ok) return reply({ error: "Your account is still waiting to be approved.", code: "waiting" }, 403);
    switch (body.action) {
      case "status": return reply(await status(db, user, body));
      case "checkout": return reply(await checkout(db, user, body));
      case "portal": return reply(await portal(db, user, body));
      case "push_on": return reply(await pushOn(db, user, body));
      case "push_off": {
        await db.from("push_subs").delete().eq("user_id", user.id).eq("endpoint", String(body.endpoint || ""));
        return reply({ on: false });
      }
      case "push_test": return reply(await pushTest(db, user));
      default: return reply({ error: "Unknown action." }, 400);
    }
  } catch (e) {
    const err = e as { status?: number; message?: string; code?: string };
    console.error(e);
    const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
    return reply({ error: status === 500 ? "Something went wrong. Try again." : err.message, code: err.code }, status);
  }
});
