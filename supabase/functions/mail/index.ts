// Friday Looks mail: emails the back office sends for you, through Resend, from hello@fridaylooks.com.
//
// POST /functions/v1/mail with a signed-in admin's token and a JSON body:
//   {action: "invite", email}      "You're invited" with the sign-up link, to someone without an account
//   {action: "approved", user_id}  "You're in" to someone you just approved on Users
//   {action: "status"}             {configured, from}: whether RESEND_API_KEY is set
//
// Only admins (fl_is_admin(), the same check the back office uses) can send. Replies go to
// REPLY_TO, so they land in your own inbox.
//
// Secrets (Supabase > Edge Functions > Secrets): RESEND_API_KEY (a Resend key with sending access).
// Optional: MAIL_FROM (default "Friday Looks <hello@fridaylooks.com>"), REPLY_TO (default hello@fridaylooks.com).
// Deploy with Verify JWT off: the function checks the caller itself.

import { createClient } from "npm:@supabase/supabase-js@2.120.1";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const env = (k: string) => Deno.env.get(k) || "";
const FROM = () => env("MAIL_FROM") || "Friday Looks <hello@fridaylooks.com>";
const REPLY_TO = () => env("REPLY_TO") || "hello@fridaylooks.com";
const APP = "https://fridaylooks.com/app.html";
const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 200;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

// One simple layout: black wordmark, a short note and one button.
function page(title: string, lines: string[], button: string, link: string) {
  const html = `<!doctype html><html><body style="margin:0;background:#f4f4f4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#111">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#fff;border-radius:16px">
<tr><td style="padding:28px 28px 8px;font-size:20px;font-weight:800;letter-spacing:-.02em">fridaylooks</td></tr>
<tr><td style="padding:8px 28px 0"><h1 style="margin:0 0 12px;font-size:22px;line-height:1.25">${esc(title)}</h1>
${lines.map((l) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.5;color:#333">${esc(l)}</p>`).join("")}</td></tr>
<tr><td style="padding:8px 28px 28px"><a href="${link}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:12px 22px;border-radius:999px">${esc(button)}</a></td></tr>
</table><p style="font-size:12px;color:#888;margin:16px 0 0">Friday Looks · fridaylooks.com · Just reply to this email if you have a question.</p></td></tr></table></body></html>`;
  const text = `${title}\n\n${lines.join("\n\n")}\n\n${button}: ${link}\n\nJust reply to this email if you have a question.`;
  return { html, text };
}

const MAILS = {
  invite: () => ({
    subject: "You’re invited to Friday Looks",
    ...page("You’re invited to Friday Looks", [
      "Friday Looks is open to a few early testers, and you’re one of them.",
      "Post what you wear, keep your closet in your pocket, and get outfit ideas from what you already own.",
    ], "Make your account", `${APP}?join`),
  }),
  approved: (name: string) => ({
    subject: "You’re in: Friday Looks is ready for you",
    ...page(`You’re in${name ? `, ${name}` : ""}!`, [
      "Your Friday Looks account is approved. Open the app and sign in with the email and password you chose.",
      "Tip: on your phone, add it to your Home Screen so it opens like an app.",
    ], "Open Friday Looks", APP),
  }),
};

async function send(to: string, m: { subject: string; html: string; text: string }) {
  const r = await fetch(`${env("RESEND_API_BASE") || "https://api.resend.com"}/emails`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM(), to: [to], reply_to: REPLY_TO(), subject: m.subject, html: m.html, text: m.text }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.error("Resend", r.status, j);
    throw Object.assign(new Error(j?.message || "The email didn’t send. Try again in a minute."), { status: 502 });
  }
  return j?.id as string;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return reply({ error: "POST only" }, 405);
  try {
    const auth = req.headers.get("Authorization") || "";
    const supa = createClient(env("SUPABASE_URL"), env("SUPABASE_ANON_KEY"), { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: { user } } = await supa.auth.getUser(auth.replace(/^Bearer\s+/i, ""));
    if (!user) return reply({ error: "Sign in first." }, 401);
    const { data: isAdmin, error: adminErr } = await supa.rpc("fl_is_admin");
    if (adminErr || !isAdmin) return reply({ error: "Only admins can send these emails." }, 403);

    const body = await req.json().catch(() => ({}));
    const configured = !!env("RESEND_API_KEY");
    if (body.action === "status") return reply({ configured, from: FROM() });
    if (!configured) return reply({ error: "Email sending isn’t set up yet (RESEND_API_KEY).", code: "not_configured" }, 503);

    if (body.action === "invite") {
      const email = String(body.email || "").trim();
      if (!emailOk(email)) return reply({ error: "That email doesn’t look right." }, 400);
      return reply({ sent: true, id: await send(email, MAILS.invite()) });
    }

    if (body.action === "approved") {
      const svc = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
      const uid = String(body.user_id || "");
      const { data: acc } = await svc.from("access").select("status").eq("user_id", uid).maybeSingle();
      if (acc && acc.status !== "approved") return reply({ error: "They aren’t approved." }, 409);
      const { data: u, error } = await svc.auth.admin.getUserById(uid);
      if (error || !u?.user?.email) return reply({ error: "No such account." }, 404);
      const { data: prof } = await svc.from("profiles").select("data").eq("id", uid).maybeSingle();
      const first = String(prof?.data?.name || u.user.user_metadata?.name || "").trim().split(/\s+/)[0] || "";
      return reply({ sent: true, id: await send(u.user.email, MAILS.approved(first)) });
    }

    return reply({ error: "Unknown action." }, 400);
  } catch (e) {
    const err = e as { message?: string; status?: number };
    return reply({ error: err.message || "Something went wrong." }, err.status || 500);
  }
});
