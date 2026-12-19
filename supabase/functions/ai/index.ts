// Friday Looks AI: runs on Supabase Edge Functions and calls Claude.
//
// POST /functions/v1/ai with the signed-in user's token and a JSON body:
//   {action: "detect", image, width, height, closet}  finds clothing in a fit photo
//   {action: "outfits", closet, days, count, week?, avoid?}  builds outfits from the closet
//        week: false skips the week plan (Today's fit); avoid: outfits (lists of item ids) not to repeat
//   {action: "delete_account"}                        deletes the caller's account, data and photos
//
// Secrets (Supabase > Edge Functions > Secrets): ANTHROPIC_API_KEY.
// Optional: AI_DAILY_LIMIT (calls per person per day, default 40).
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.

import Anthropic from "npm:@anthropic-ai/sdk@1.22.0";
import { createClient } from "npm:@supabase/supabase-js@2.120.1";

const MODEL = "claude-opus-5-5";
const CATS = ["Tops", "T-shirts", "Shirts", "Hoodies", "Sweaters", "Jackets", "Pants", "Jeans", "Shorts", "Skirts", "Dresses", "Shoes", "Hats", "Bags", "Accessories", "Other"];
const STYLES = ["Casual", "Streetwear", "Athleisure", "Smart casual", "Seasonal"];

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

type ClosetItem = { id: string; category: string; brand?: string; name?: string; color?: string; wears30?: number; lastWorn?: string | null };
type Day = { date: string; label: string; hi: number; lo: number; sky: string };

const clean = (v: unknown, n = 60) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
function closetFrom(raw: unknown): ClosetItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 400).map((i: any) => ({
    id: clean(i?.id, 40), category: clean(i?.category, 20), brand: clean(i?.brand, 40), name: clean(i?.name, 60), color: clean(i?.color, 30),
    wears30: Number.isFinite(i?.wears30) ? Number(i.wears30) : undefined, lastWorn: i?.lastWorn ? clean(i.lastWorn, 10) : null,
  })).filter((i) => i.id);
}
const closetText = (c: ClosetItem[]) =>
  c.map((i) => `- id=${i.id} | ${i.category} | ${[i.color, i.brand, i.name].filter(Boolean).join(" | ")}` +
    (i.wears30 !== undefined ? ` | worn ${i.wears30}x in 30 days${i.lastWorn ? `, last ${i.lastWorn}` : ""}` : "")).join("\n");

const DETECT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["alt", "styles", "items"],
  properties: {
    alt: { type: "string", description: "One plain sentence describing the outfit for screen reader users. No guesses about the person." },
    styles: { type: "array", items: { type: "string", enum: STYLES } },
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["category", "color", "brand", "brand_guess", "brand_why", "name", "box", "match_id", "confidence"],
        properties: {
          category: { type: "string", enum: CATS },
          color: { type: "string" },
          brand: { type: "string", description: "Only if a logo or label is clearly visible, else empty." },
          brand_guess: { type: "string", description: "When brand is empty: the brand this most likely is, from distinctive design details. Empty if nothing distinctive." },
          brand_why: { type: "string", description: "The design detail behind brand_guess, in a few plain words. Empty when brand_guess is empty." },
          name: { type: "string", description: "Short item name, like 'Gray pullover hoodie'." },
          box: {
            type: "object",
            additionalProperties: false,
            required: ["x0", "y0", "x1", "y1"],
            properties: { x0: { type: "integer" }, y0: { type: "integer" }, x1: { type: "integer" }, y1: { type: "integer" } },
          },
          match_id: { type: "string", description: "id of the closet item this is, or empty if none clearly matches." },
          confidence: { type: "string", enum: ["likely", "possible"] },
        },
      },
    },
  },
};

const OUTFIT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["ideas", "week"],
  properties: {
    ideas: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["item_ids", "why"],
        properties: { item_ids: { type: "array", items: { type: "string" } }, why: { type: "string" } },
      },
    },
    week: {
      type: "array",
      items: {
        type: "object", additionalProperties: false, required: ["date", "item_ids", "why"],
        properties: { date: { type: "string" }, item_ids: { type: "array", items: { type: "string" } }, why: { type: "string" } },
      },
    },
  },
};

async function ask(client: Anthropic, system: string, content: Anthropic.Beta.BetaContentBlockParam[], schema: Record<string, unknown>) {
  const res = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: { type: "json_schema", schema } },
    system,
    messages: [{ role: "user", content }],
  });
  if (res.stop_reason === "refusal") throw Object.assign(new Error("The AI declined to look at this photo."), { status: 422 });
  if (res.stop_reason === "max_tokens") throw Object.assign(new Error("The AI answer was cut off. Try again."), { status: 502 });
  const text = [...res.content].reverse().find((b) => b.type === "text") as { text: string } | undefined;
  if (!text) throw Object.assign(new Error("The AI gave no answer. Try again."), { status: 502 });
  return JSON.parse(text.text);
}

async function detect(client: Anthropic, body: any) {
  const image = String(body.image || "").replace(/^data:image\/\w+;base64,/, "");
  const w = Math.round(Number(body.width)), h = Math.round(Number(body.height));
  if (!image || image.length > 4_000_000) throw Object.assign(new Error("Send a JPEG photo under 3 MB."), { status: 400 });
  if (!(w > 0 && h > 0 && w <= 2576 && h <= 2576)) throw Object.assign(new Error("Photo size is missing or too large."), { status: 400 });
  const closet = closetFrom(body.closet);
  const system = `You help people log what they wear. You look at one outfit photo and list each clothing item or accessory the person is wearing, so it can be tagged in their digital closet.

Rules:
- Only list items you can actually see being worn. Skip background objects, phones and mirrors.
- For each item give a bounding box in pixels of the photo as you see it (it is ${w} x ${h}), origin top left: x0,y0 is the top-left corner, x1,y1 the bottom-right.
- Pick the closest category from the list. Hoodies go under Hoodies, sneakers and boots under Shoes, caps and beanies under Hats.
- brand: only when a logo or label is clearly readable. Otherwise an empty string.
- brand_guess: when brand is empty, your best guess of the brand from distinctive design details, like a logo shape (swoosh, three stripes, jumpman), signature stitching or panels (Dr. Martens yellow welt stitching, Converse Chuck Taylor toe cap, New Balance N), or an iconic silhouette (Nike Air Force 1, Adidas Samba, Carhartt WIP Detroit jacket, The North Face Nuptse). Use the brand's usual name. Leave it empty for plain or generic pieces; never guess from color or general style alone. brand_why says which detail you saw, in under 8 words.
- match_id: if an item is clearly the same piece as one in the person's closet below (same category, color and kind), give that closet id. If unsure, leave it empty and describe the item instead. Never use an id that is not in the list.
- confidence: "likely" when the item is clear and, for matches, the closet entry fits well; otherwise "possible".
- At most 8 items. Most outfits have 2 to 5.
- alt: one plain sentence about the clothes, for screen readers. Do not describe the person's body, face, age or gender.
- styles: zero to two of the allowed style words that fit the outfit.

The person's closet:
${closet.length ? closetText(closet) : "(empty: nothing to match yet)"}`;
  const out = await ask(client, system, [
    { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } },
    { type: "text", text: "List the clothing in this fit." },
  ], DETECT_SCHEMA);
  const ids = new Set(closet.map((c) => c.id));
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, Number(v) || 0));
  const items = (Array.isArray(out.items) ? out.items : []).slice(0, 8).map((it: any) => {
    const x0 = clamp(Math.min(it.box?.x0, it.box?.x1), w), x1 = clamp(Math.max(it.box?.x0, it.box?.x1), w);
    const y0 = clamp(Math.min(it.box?.y0, it.box?.y1), h), y1 = clamp(Math.max(it.box?.y0, it.box?.y1), h);
    return {
      category: CATS.includes(it.category) ? it.category : "Other",
      color: clean(it.color, 30), brand: clean(it.brand, 40), name: clean(it.name, 60),
      brandGuess: it.brand ? "" : clean(it.brand_guess, 40), brandWhy: it.brand ? "" : clean(it.brand_why, 60),
      // normalized 0..1 so the app can place tags and crops at any display size
      box: { x0: x0 / w, y0: y0 / h, x1: x1 / w, y1: y1 / h },
      matchId: ids.has(it.match_id) ? it.match_id : null,
      confidence: it.confidence === "likely" ? "likely" : "possible",
    };
  }).filter((it: any) => it.box.x1 - it.box.x0 > 0.01 && it.box.y1 - it.box.y0 > 0.01);
  return { alt: clean(out.alt, 200), styles: (out.styles || []).filter((s: string) => STYLES.includes(s)).slice(0, 2), items };
}

async function outfits(client: Anthropic, body: any) {
  const closet = closetFrom(body.closet);
  if (closet.length < 2) throw Object.assign(new Error("Add a few more items to your closet first."), { status: 400 });
  const days: Day[] = (Array.isArray(body.days) ? body.days : []).slice(0, 7).map((d: any) => ({
    date: clean(d?.date, 10), label: clean(d?.label, 12), hi: Math.round(Number(d?.hi) || 0), lo: Math.round(Number(d?.lo) || 0), sky: clean(d?.sky, 30),
  }));
  const count = Math.min(4, Math.max(1, Number(body.count) || 3));
  const plan = body.week !== false && days.length > 0;
  const ids0 = new Set(closet.map((c) => c.id));
  const avoid = (Array.isArray(body.avoid) ? body.avoid : []).slice(0, 6)
    .map((o: unknown) => (Array.isArray(o) ? o : []).map((i) => clean(i, 40)).filter((i) => ids0.has(i)))
    .filter((o: string[]) => o.length >= 2);
  const system = `You are a friendly stylist inside a closet app. You build outfits only from the clothes the person already owns.

Rules:
- Use only item ids from the closet list. Never invent items or suggest buying anything.
- An outfit is 2 to 5 pieces that make sense together: usually a top (or a dress), a bottom, shoes, and an optional layer or accessory. Never two pairs of shoes or two bottoms.
- Dress for the weather: layers or a jacket under about 55°F, no shorts under about 60°F, lighter pieces above about 75°F, and think about rain.
- Favor pieces worn less in the last 30 days, so forgotten clothes get worn, but keep outfits wearable.
- "why" is one short, warm sentence (under 20 words) in plain words, like a friend would say it. Mention a forgotten piece by name when you bring one back.
- Make every outfit in your answer different.

The closet:
${closetText(closet)}`;
  const text = `Give ${count} outfit ${count === 1 ? "idea" : "ideas"} for today${days[0] ? ` (${days[0].hi}°F high, ${days[0].lo}°F low, ${days[0].sky})` : ""} in "ideas".
${avoid.length ? `The person already saw these outfits today, so make yours clearly different:\n${avoid.map((o: string[]) => `- ${o.join(", ")}`).join("\n")}\n` : ""}${plan ? `Then plan one outfit for each of these days in "week", using each date exactly as written:\n${days.map((d) => `- ${d.date} (${d.label}): high ${d.hi}°F, low ${d.lo}°F, ${d.sky}`).join("\n")}` : `Leave "week" empty.`}`;
  const out = await ask(client, system, [{ type: "text", text }], OUTFIT_SCHEMA);
  const ids = new Set(closet.map((c) => c.id));
  const keep = (o: any) => ({ itemIds: [...new Set((o.item_ids || []).filter((i: string) => ids.has(i)))].slice(0, 5) as string[], why: clean(o.why, 160) });
  const dates = new Set(days.map((d) => d.date));
  return {
    ideas: (out.ideas || []).map(keep).filter((o: any) => o.itemIds.length >= 2).slice(0, count),
    week: (plan ? out.week || [] : []).filter((o: any) => dates.has(o.date)).map((o: any) => ({ date: o.date, ...keep(o) })).filter((o: any) => o.itemIds.length >= 2),
  };
}

// Removes the person's photos, then the account. Every table row goes with it (on delete cascade).
async function deleteAccount(id: string) {
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  for (;;) {
    const { data, error } = await admin.storage.from("photos").list(id, { limit: 1000 });
    if (error) throw error;
    if (!data?.length) break;
    const { error: e } = await admin.storage.from("photos").remove(data.map((f) => `${id}/${f.name}`));
    if (e) throw e;
    if (data.length < 1000) break;
  }
  const { error } = await admin.auth.admin.deleteUser(id);
  if (error) throw error;
  return { deleted: true };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return reply({ error: "Use POST." }, 405);
  try {
    const auth = req.headers.get("Authorization") || "";
    const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: { user } } = await supa.auth.getUser(auth.replace(/^Bearer\s+/i, ""));
    if (!user) return reply({ error: "Sign in to use AI features." }, 401);
    const body = await req.json().catch(() => ({}));
    if (body.action === "delete_account") return reply(await deleteAccount(user.id));
    if (!["detect", "outfits"].includes(body.action)) return reply({ error: "Unknown action." }, 400);
    const key = Deno.env.get("ANTHROPIC_API_KEY");
    if (!key) return reply({ error: "AI isn't set up yet: the ANTHROPIC_API_KEY secret is missing." }, 503);
    const { data: ok, error } = await supa.rpc("fl_ai_take", { daily_limit: Number(Deno.env.get("AI_DAILY_LIMIT")) || 40 });
    if (error) throw error;
    if (!ok) return reply({ error: "You've reached today's AI limit. It resets tomorrow." }, 429);
    const client = new Anthropic({ apiKey: key, baseURL: Deno.env.get("ANTHROPIC_BASE_URL") || undefined });
    return reply(body.action === "detect" ? await detect(client, body) : await outfits(client, body));
  } catch (e) {
    const err = e as { status?: number; message?: string };
    console.error(e);
    if (err instanceof Anthropic.RateLimitError) return reply({ error: "The AI is busy right now. Try again in a minute." }, 503);
    if (err instanceof Anthropic.APIError) return reply({ error: "The AI service had a problem. Try again in a minute." }, 502);
    const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
    return reply({ error: status === 500 ? "Something went wrong. Try again." : err.message }, status);
  }
});
