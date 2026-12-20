// Weekly Top Fits: builds a ready-to-post slideshow of the week's 5 most-liked fits and sends it to Discord.
// Run every Friday by .github/workflows/top-fits.yml. Slides are 1080 x 1920 JPEGs (9:16, for TikTok photo mode,
// Instagram Stories and Reels): a cover, one slide per fit (photo, rank, @handle, like count) and a closing slide.
//
// Which fits count is decided by the database (fl_top_fits in supabase/migrations/20270101000000_top_fits.sql):
// set to Everyone, owner opted in with "Feature my fits", posted in the last 7 days, at least one like.
//
// Environment:
//   TOPFITS_KEY          the key in app_keys 'topfits' (the workflow reads it from the database)
//   DISCORD_WEBHOOK_URL  where to send the slides. Without it the slides are only saved to OUT_DIR.
//   OUT_DIR              where to save the slides (default ./out)
//   DAYS                 how many days back to count (default 7)
//   FIXTURE              a JSON file shaped like the `pro` function's answer, to test without the database
//   CHROME_PATH          a Chrome or Chromium binary (default: the installed Google Chrome)
import { chromium } from 'playwright-core';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const SUPABASE_URL = 'https://iurehfludtufjugnqptm.supabase.co';
const OUT = process.env.OUT_DIR || 'out';
const W = 1080, H = 1920;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plural = (n, w) => `${n.toLocaleString('en-US')} ${n === 1 ? w : w + 's'}`;

async function anonKey() {
  const cfg = await readFile(new URL('../../js/config.js', import.meta.url), 'utf8').catch(() => '');
  return (cfg.match(/supabaseAnonKey:\s*'([^']+)'/) || [])[1] || '';
}

async function fetchWeek() {
  if (process.env.FIXTURE) return JSON.parse(await readFile(process.env.FIXTURE, 'utf8'));
  const key = process.env.TOPFITS_KEY;
  if (!key) throw new Error('TOPFITS_KEY is not set.');
  const anon = await anonKey();
  const r = await fetch(`${SUPABASE_URL}/functions/v1/pro`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-topfits-key': key, ...(anon ? { apikey: anon, Authorization: `Bearer ${anon}` } : {}) },
    body: JSON.stringify({ action: 'topfits', days: Number(process.env.DAYS) || 7 }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`The pro function answered ${r.status}: ${j.error || 'no details'}`);
  return j;
}

// Photos are fetched here and put in the slides as data URLs, so nothing loads lazily while the slide is captured.
async function dataUrl(url) {
  if (url.startsWith('file:') || url.startsWith('/')) {
    const b = await readFile(url.replace(/^file:\/\//, ''));
    return 'data:image/jpeg;base64,' + b.toString('base64');
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Photo download failed (${r.status})`);
  const type = r.headers.get('content-type') || 'image/jpeg';
  return `data:${type};base64,` + Buffer.from(await r.arrayBuffer()).toString('base64');
}

function weekLabel(since, until) {
  const a = new Date(since), b = new Date(new Date(until).getTime() - 60e3);
  const tz = process.env.TOP_FITS_TZ || 'America/Los_Angeles';
  const m = d => d.toLocaleDateString('en-US', { month: 'short', timeZone: tz });
  const d = x => x.toLocaleDateString('en-US', { day: 'numeric', timeZone: tz });
  return m(a) === m(b) ? `${m(a)} ${d(a)}\u2013${d(b)}` : `${m(a)} ${d(a)} \u2013 ${m(b)} ${d(b)}`;
}

const MARK = (size, bg = '#000', fg = '#fff') => `<svg width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" rx="22" fill="${bg}"/><path d="M28 72V28h30M28 50h20" fill="none" stroke="${fg}" stroke-width="9" stroke-linecap="square"/><path d="M78 56v22H56" fill="none" stroke="${fg}" stroke-width="7" stroke-linecap="square"/><circle cx="64" cy="64" r="6" fill="${fg}"/></svg>`;
const HEART = size => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.8-4.7-9.4-9.9C1.5 6.9 4.2 3.6 7.6 3.6c2 0 3.5 1.1 4.4 2.6.9-1.5 2.4-2.6 4.4-2.6 3.4 0 6.1 3.3 5 7-1.6 5.2-9.4 9.9-9.4 9.9z" fill="#FF4D5E"/></svg>`;

const BASE = `
@import url('https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700;800;900&display=block');
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${W}px;height:${H}px;background:#000;color:#F5F5F5;font-family:Geist,Inter,system-ui,sans-serif;overflow:hidden;-webkit-font-smoothing:antialiased}
.slide{position:relative;width:${W}px;height:${H}px;overflow:hidden}
.brand{position:absolute;left:72px;top:120px;display:flex;align-items:center;gap:20px;font-weight:800;font-size:44px;letter-spacing:-.03em}
.url{position:absolute;left:72px;bottom:120px;font-weight:600;font-size:34px;color:rgba(255,255,255,.72);letter-spacing:-.01em}
.tag{display:inline-flex;align-items:center;gap:14px;padding:14px 26px;border-radius:999px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);font-size:32px;font-weight:600}
`;

function coverSlide(label, n) {
  return `<style>${BASE}
  .c{position:absolute;left:72px;right:72px;top:560px}
  .k{font-size:40px;font-weight:600;color:#8E8E93;letter-spacing:.14em;text-transform:uppercase}
  h1{font-size:250px;line-height:.86;font-weight:900;letter-spacing:-.06em;margin-top:34px}
  .w{font-size:64px;font-weight:700;letter-spacing:-.03em;margin-top:56px}
  .s{font-size:40px;color:#8E8E93;margin-top:22px;line-height:1.3;max-width:820px}
  .tag{margin-top:64px}
  </style><div class="slide">
  <div class="brand">${MARK(84)}fridaylooks</div>
  <div class="c"><p class="k">Fit Friday</p><h1>Top<br>Fits</h1><p class="w">${esc(label)}</p>
  <p class="s">The ${n === 1 ? 'most-liked fit' : `${n} most-liked fits`} on FridayLooks this week.</p>
  <span class="tag">${HEART(36)}Ranked by likes</span></div>
  <div class="url">fridaylooks.com</div></div>`;
}

function fitSlide(f, photo, total) {
  const cap = f.caption ? `<p class="cap">\u201c${esc(f.caption.length > 90 ? f.caption.slice(0, 88) + '\u2026' : f.caption)}\u201d</p>` : '';
  return `<style>${BASE}
  .ph{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.55) 0%,rgba(0,0,0,0) 22%,rgba(0,0,0,0) 46%,rgba(0,0,0,.82) 76%,rgba(0,0,0,.92) 100%)}
  .rank{position:absolute;left:64px;top:96px;font-size:210px;line-height:1;font-weight:900;letter-spacing:-.06em;text-shadow:0 6px 40px rgba(0,0,0,.35)}
  .rank small{font-size:.32em;font-weight:700;letter-spacing:-.02em;color:rgba(255,255,255,.75);margin-left:10px}
  .mark{position:absolute;right:72px;top:120px}
  .info{position:absolute;left:72px;right:200px;bottom:330px}
  .who{font-size:84px;font-weight:800;letter-spacing:-.035em;line-height:1.05}
  .soc{display:flex;flex-wrap:wrap;gap:14px;margin-top:22px}
  .soc span{display:inline-flex;align-items:center;padding:10px 22px;border-radius:999px;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.2);font-size:32px;font-weight:600}
  .soc span i{font-style:normal;color:rgba(255,255,255,.6);margin-right:10px;font-weight:500}
  .likes{display:flex;align-items:center;gap:18px;margin-top:34px;font-size:56px;font-weight:800;letter-spacing:-.02em}
  .cap{font-size:36px;line-height:1.3;color:rgba(255,255,255,.85);margin-top:26px}
  </style><div class="slide">
  <img class="ph" src="${photo}" alt="">
  <div class="shade"></div>
  <div class="rank">#${f.rank}<small>of ${total}</small></div>
  <div class="mark">${MARK(88, 'rgba(0,0,0,.35)')}</div>
  <div class="info"><p class="who">${esc(f.name || f.handle)}</p>
  <p class="soc">${f.tiktok ? `<span><i>TikTok</i>@${esc(f.tiktok)}</span>` : ''}${f.instagram ? `<span><i>Instagram</i>@${esc(f.instagram)}</span>` : ''}${!f.tiktok && !f.instagram ? `<span><i>FridayLooks</i>@${esc(f.handle)}</span>` : ''}</p>
  <p class="likes">${HEART(60)}${esc(plural(f.likes, 'like'))}</p>${cap}</div>
  <div class="url">fridaylooks.com</div></div>`;
}

function outroSlide() {
  return `<style>${BASE}
  .c{position:absolute;left:72px;right:72px;top:600px}
  h2{font-size:120px;line-height:.95;font-weight:900;letter-spacing:-.05em}
  ol{list-style:none;margin-top:70px;display:grid;gap:34px}
  li{display:flex;gap:28px;align-items:baseline;font-size:46px;font-weight:600;letter-spacing:-.02em;line-height:1.25}
  li b{flex:none;width:64px;height:64px;border-radius:50%;background:#fff;color:#000;display:grid;place-items:center;font-size:34px;font-weight:800;transform:translateY(8px)}
  </style><div class="slide">
  <div class="brand">${MARK(84)}fridaylooks</div>
  <div class="c"><h2>Want in next Friday?</h2>
  <ol><li><b>1</b><span>Post your fit on FridayLooks</span></li>
  <li><b>2</b><span>Set it to Everyone</span></li>
  <li><b>3</b><span>Turn on \u201cFeature my fits\u201d</span></li></ol></div>
  <div class="url">fridaylooks.com</div></div>`;
}

async function render(week) {
  const fits = (week.fits || []).slice(0, 5).map((f, i) => ({ ...f, rank: i + 1, tiktok: social(f.tiktok), instagram: social(f.instagram) }));
  const label = weekLabel(week.since, week.until);
  await mkdir(OUT, { recursive: true });
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const files = [];
  const shoot = async (html, name) => {
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"></head><body>${html}</body></html>`, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => Promise.all([...document.images].map(i => i.decode().catch(() => {}))));
    const path = join(OUT, name);
    await page.screenshot({ path, type: 'jpeg', quality: 88 });
    files.push({ path, name });
  };
  try {
    await shoot(coverSlide(label, fits.length), '0-cover.jpg');
    for (const f of fits) {
      let photo;
      try { photo = await dataUrl(f.photo); } catch (e) { console.warn(`Skipping #${f.rank}: ${e.message}`); continue; }
      await shoot(fitSlide(f, photo, fits.length), `${f.rank}-${f.handle}.jpg`);
    }
    await shoot(outroSlide(), '9-next-friday.jpg');
  } finally { await browser.close(); }
  return { files, label, fits };
}

// Captions tag each person by their handle on that app. Someone who didn't add one is named without an @,
// so the caption never tags a stranger who happens to have the same username there.
const SOCIAL = /^[a-z0-9._]{2,30}$/;
const social = v => (SOCIAL.test(String(v || '')) ? String(v) : '');
function credit(f, app) {
  const h = social(f[app]);
  return h ? `@${h}` : `${f.name || f.handle} (${f.handle} on FridayLooks)`;
}
function caption(fits, app) {
  const who = fits.map((f, i) => `#${i + 1} ${credit(f, app)}`).join('\n');
  return `This week\u2019s Top Fits on FridayLooks \ud83d\udd25\n${who}\nPost your fit, set it to Everyone and you could be next Friday.\n#FitFriday #OOTD #fridaylooks`;
}
function message(label, fits) {
  const medal = ['\ud83e\udd47', '\ud83e\udd48', '\ud83e\udd49', '4.', '5.'];
  const list = fits.map((f, i) => {
    const soc = [f.tiktok && `TikTok @${f.tiktok}`, f.instagram && `IG @${f.instagram}`].filter(Boolean).join(', ');
    return `${medal[i] || `${f.rank}.`} **${f.name || f.handle}** (@${f.handle}${soc ? `; ${soc}` : ''}): ${plural(f.likes, 'like')}`;
  }).join('\n');
  const block = s => '```\n' + s + '\n```';
  return `**Top Fits \u00b7 ${label}**\n${list}\n\nSlides in order: cover, #1 to #${fits.length}, closing slide. 9:16, ready for TikTok photo mode, Reels or Stories.\n\n**TikTok description**\n${block(caption(fits, 'tiktok'))}\n**Instagram caption**\n${block(caption(fits, 'instagram'))}`.slice(0, 1990);
}

async function discord(url, content, files) {
  const form = new FormData();
  form.append('payload_json', JSON.stringify({
    username: 'FridayLooks', content, allowed_mentions: { parse: [] },
    attachments: files.map((f, i) => ({ id: i, filename: f.name })),
  }));
  for (const [i, f] of files.entries()) form.append(`files[${i}]`, new Blob([await readFile(f.path)], { type: 'image/jpeg' }), f.name);
  const r = await fetch(url + (url.includes('?') ? '&' : '?') + 'wait=true', { method: 'POST', body: form });
  if (!r.ok) throw new Error(`Discord answered ${r.status}: ${(await r.text()).slice(0, 300)}`);
}

const week = await fetchWeek();
const hook = process.env.DISCORD_WEBHOOK_URL || '';
if (!week.fits?.length) {
  const label = weekLabel(week.since, week.until);
  const note = `**Top Fits \u00b7 ${label}**\nNo fits qualified this week. A fit counts when it\u2019s set to Everyone, its owner turned on \u201cFeature my fits\u201d in Settings, and it got at least one like.`;
  console.log(note);
  if (hook) await discord(hook, note, []);
} else {
  const { files, label, fits } = await render(week);
  const content = message(label, fits);
  await writeFile(join(OUT, 'caption.md'), content);
  console.log(content);
  console.log(`Saved ${files.length} slides to ${OUT}`);
  if (hook) { await discord(hook, content, files); console.log('Sent to Discord.'); }
  else console.log('DISCORD_WEBHOOK_URL is not set, so nothing was sent.');
}
