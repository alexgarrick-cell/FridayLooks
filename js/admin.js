/* Friday Looks back office (admin.html, served at /admin).
   Locked: nothing is drawn until the person is signed in to the app on this site AND listed
   in the `admins` table (fl_is_admin). Anyone else gets the site's 404 page. The data itself is
   only readable through admin-only database functions, so the page's code holds no secrets.
   Real data: fl_admin_signups (waitlist, brand leads) and fl_admin_stats (accounts, app activity,
   Pro), see supabase/migrations/20261224000000_admin_signups.sql and 20261229000000_admin_stats.sql.
   Demo stats: a switch on every page ('fl-admin-demo' in localStorage) swaps in seeded made-up
   data. Demo-mode edits (lead status, campaign pause, moderation) live in localStorage 'fl-admin'.
   Sections: helpers · mock data · live data · state · charts · views · actions · router */
(() => {
'use strict';

/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const DAY = 864e5;
const TODAY = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; })();
const ago = n => new Date(TODAY - n * DAY);
const fmtN = n => Math.round(n).toLocaleString('en-US');
const fmt$ = (n, dp = 0) => '$' + n.toLocaleString('en-US', {minimumFractionDigits:dp, maximumFractionDigits:dp});
const fmtD = d => new Date(d).toLocaleDateString('en-US', {month:'short', day:'numeric'});
const fmtDY = d => new Date(d).toLocaleDateString('en-US', {month:'short', day:'numeric', year:'numeric'});
const pct = (a, b) => b ? (a / b * 100) : 0;
const sum = (a, f = x => x) => a.reduce((t, x) => t + f(x), 0);
const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / DAY);
const plural = (n, w, ws) => `${fmtN(n)} ${n === 1 ? w : ws || w + 's'}`;
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const ICONS = {
  home:'<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  brief:'<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  mega:'<path d="M3 11v2a1 1 0 0 0 1 1h3l6 4V6L7 10H4a1 1 0 0 0-1 1zM17 8a5 5 0 0 1 0 8"/>',
  bag:'<path d="M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2"/>',
  spark:'<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
  flag:'<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  dl:'<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  x:'<path d="M6 6l12 12M18 6 6 18"/>',
  warn:'<path d="M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  users:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>',
  chart:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'
};
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2200); }
function csv(name, rows) {
  const out = rows.map(r => r.map(c => { const s = String(c ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([out], {type:'text/csv'})); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------- local (real) form entries from this browser ---------- */
const localSignups = () => { try { return JSON.parse(localStorage.getItem('fl-signups') || '[]'); } catch { return []; } };
const appState = () => { try { return JSON.parse(localStorage.getItem('fitcheck.v1')); } catch { return null; } };

/* ---------- mock data (seeded, so it is the same on every visit) ---------- */
const R = rng(20261219);
const pick = a => a[Math.floor(R() * a.length)];
const FIRST = ['Ava','Noah','Mia','Liam','Zoe','Ethan','Isla','Leo','Nora','Owen','Ruby','Kai','Lena','Milo','Ivy','Jude','Esme','Finn','Aria','Nico','Hana','Omar','Tess','Ravi','Lucy','Dev','Elle','Max','June','Ari'];
const LAST = ['Park','Shah','Ortiz','Bennett','Kim','Novak','Reyes','Hale','Chen','Moreau','Ali','Brooks','Ito','Vance','Rossi','Gray','Lund','Okafor','Silva','Webb'];
const mkEmail = (f, l) => `${f}.${l}${R() < .3 ? Math.floor(R() * 90 + 10) : ''}`.toLowerCase() + '@example.com';
const SOURCES = [['Homepage hero', .38], ['Homepage bottom', .17], ['Instagram', .2], ['TikTok', .15], ['Friend referral', .1]];
const pickSource = () => { let r = R(), a = 0; for (const [s, w] of SOURCES) { a += w; if (r < a) return s; } return SOURCES[0][0]; };

// Waitlist: 60 days of growth with a bump when the launch video went out (day 12 ago).
const WL_DAYS = 60;
const waitlistDaily = Array.from({length:WL_DAYS}, (_, i) => {
  const d = WL_DAYS - 1 - i; // days ago
  const base = 2 + i * .22, bump = Math.max(0, 22 - Math.abs(d - 12) * 6);
  return {date:ago(d), v:Math.max(0, Math.round(base + bump + (R() - .5) * 5))};
});
const waitlist = [];
waitlistDaily.forEach(({date, v}) => { for (let k = 0; k < v; k++) { const f = pick(FIRST), l = pick(LAST); waitlist.push({email:mkEmail(f, l), source:pickSource(), at:new Date(+date + R() * DAY * .95).toISOString(), local:false}); } });

const LEADS0 = [
  {id:'l1', brand:'Fernhill Knitwear', name:'Dana Ruiz', email:'dana@example.com', website:'https://fernhill.example', interest:['sponsored-fits','complete-the-look'], message:'Fall knit launch in October. Interested in a 4-week flight.', at:ago(1), status:'new'},
  {id:'l2', brand:'Pale Moon Optical', name:'Sid Arora', email:'sid@example.com', website:'https://palemoon.example', interest:['affiliate'], message:'We run affiliate through two networks already. What commission do you pay out?', at:ago(2), status:'new'},
  {id:'l3', brand:'Northpaw Outdoor', name:'Greta Lind', email:'greta@example.com', website:'https://northpaw.example', interest:['sponsored-fits'], message:'', at:ago(4), status:'contacted'},
  {id:'l4', brand:'Copper Loom', name:'Theo Banks', email:'theo@example.com', website:'https://copperloom.example', interest:['complete-the-look'], message:'Small brand, budget around $1,500 for the first test.', at:ago(7), status:'talks'},
  {id:'l5', brand:'Kestrel Denim', name:'Jo Carver', email:'jo@example.com', website:'https://kestrel.example', interest:['sponsored-fits','affiliate'], message:'Following up on the straight jeans campaign.', at:ago(19), status:'won'},
  {id:'l6', brand:'Lune & Linen', name:'Amara Cole', email:'amara@example.com', website:'https://lune.example', interest:['sponsored-fits','complete-the-look'], message:'', at:ago(26), status:'won'},
  {id:'l7', brand:'Quickthread Fast Fashion', name:'Ray Hu', email:'ray@example.com', website:'https://quickthread.example', interest:['sponsored-fits'], message:'', at:ago(15), status:'lost'}
];
const LEAD_STATUS = {new:['New','warn'], contacted:['Contacted','mut'], talks:['In talks',''], won:['Won','good'], lost:['Not a fit','bad']};
const INTEREST = {'sponsored-fits':'Sponsored fits', affiliate:'Affiliate', 'complete-the-look':'Complete the look'};

const CAMPS0 = [
  {id:'c1', brand:'Lune & Linen', name:'Market to dinner linen', format:'Sponsored fit', img:'priya2', start:ago(24), end:ago(-6), budget:4000, cpm:14, ctr:.021},
  {id:'c2', brand:'Kestrel Denim', name:'Worn-in straight jeans', format:'Sponsored fit', img:'riley2', start:ago(18), end:ago(-12), budget:3000, cpm:12, ctr:.026},
  {id:'c3', brand:'Harbor & Hide', name:'Winter overshirt', format:'Sponsored fit', img:'theo1', start:ago(9), end:ago(-21), budget:2500, cpm:13, ctr:.017},
  {id:'c4', brand:'Lune & Linen', name:'Bags in Complete the look', format:'Complete the look', img:'s-lune-bag', start:ago(14), end:ago(-16), budget:1200, cpm:9, ctr:.034},
  {id:'c5', brand:'Kestrel Denim', name:'Caps pilot', format:'Complete the look', img:'s-kes-cap', start:ago(45), end:ago(15), budget:800, cpm:9, ctr:.029}
];

const AFF = [
  ['White crew tee', 'Tops', 24], ['Gray slim jeans', 'Jeans', 69], ['Black leather jacket', 'Jackets', 189], ['Canvas high-tops', 'Shoes', 65],
  ['Burgundy hoodie', 'Hoodies', 58], ['Tan baseball cap', 'Hats', 28], ['Pleated trousers', 'Pants', 79], ['Wool flat cap', 'Hats', 34], ['Retro low sneakers', 'Shoes', 110]
].map(([name, category, price], i) => { const clicks = Math.round(900 / (i + 1.4) + R() * 120); const orders = Math.round(clicks * (.025 + R() * .03)); return {name, category, price, clicks, orders, sales:orders * price}; });
const AFF_RATE = .08, STORE = 'Rackhouse';
const affDaily = Array.from({length:30}, (_, i) => ({date:ago(29 - i), v:Math.round(70 + i * 3.2 + (R() - .5) * 40)}));
{ const t = sum(affDaily, d => d.v), c = sum(AFF, a => a.clicks); affDaily.forEach(d => d.v = Math.round(d.v * c / t)); }

// Premium: launched 12 weeks ago with the app beta.
const premWeekly = Array.from({length:12}, (_, i) => ({date:ago((11 - i) * 7), v:Math.round(18 + i * i * 2.6 + i * 9 + R() * 8)}));
const PREM_SUBS = (() => {
  const n = premWeekly.at(-1).v, out = [];
  for (let k = 0; k < 40; k++) {
    const f = pick(FIRST), l = pick(LAST), started = ago(Math.floor(R() * 80)), plan = R() < .62 ? 'year' : 'month';
    const age = daysBetween(started, TODAY), status = age < 7 ? 'trial' : R() < .09 ? 'canceled' : 'active';
    out.push({email:mkEmail(f, l), plan, started, status});
  }
  out.sort((a, b) => b.started - a.started);
  return {total:n, sample:out};
})();
const premSplit = {year:Math.round(PREM_SUBS.total * .62), month:0, trial:Math.round(PREM_SUBS.total * .11), churn30:Math.round(PREM_SUBS.total * .034)};
premSplit.month = PREM_SUBS.total - premSplit.year;
const MRR = premSplit.month * 3.99 + premSplit.year * 29.99 / 12;

const APP_USERS = [
  ['alex.fits','Alex',94,41,0], ['jordan.k','Jordan',88,63,1], ['samwears','Sam',80,37,0], ['maya.m','Maya',72,52,0],
  ['cam.gray','Cameron',60,28,0], ['riley.denim','Riley',55,44,2], ['priya.s','Priya',33,21,0], ['theo.film','Theo',29,19,1],
  ['quickdeals.4u','Quick Deals',2,9,6]
].map(([handle, name, joined, posts, reports]) => ({handle, name, joined:ago(joined), posts, reports}));
const REPORTS0 = [
  {id:'r1', img:'jordan1', handle:'jordan.k', caption:'Friday linen, as promised', reason:'Not their photo', note:'Reporter says this was reposted from a brand lookbook.', by:'maya.m', at:ago(0)},
  {id:'r2', img:'riley1', handle:'riley.denim', caption:'Use code RILEY40 at checkout 👖', reason:'Undisclosed ad', note:'Promo code with no Sponsored label.', by:'samwears', at:ago(1)},
  {id:'r3', img:'sam2', handle:'samwears', caption:'Vest season. Fight me.', reason:'Harassment in comments', note:'Flagged comment thread under the post, not the photo itself.', by:'cam.gray', at:ago(1)},
  {id:'r4', img:'cam1', handle:'quickdeals.4u', caption:'90% OFF designer fits, link in bio!!!', reason:'Spam or scam link', note:'Six reports on this account this week.', by:'priya.s', at:ago(2)},
  {id:'r5', img:'theo1', handle:'theo.film', caption:'Black on black on film', reason:'Other', note:'"Too dark." Probably not a rule break.', by:'jordan.k', at:ago(3)}
];

/* ---------- mock app accounts and activity (for Demo stats) ---------- */
// Same shape as fl_admin_stats() returns, so the Users and App stats pages draw both the same way.
const MOCK_STATS = (() => {
  const N_DAYS = 90, users = [], PROV = [[['email'], .55], [['google'], .25], [['apple'], .14], [['email', 'google'], .06]];
  const pickW = list => { let r = R(), a = 0; for (const [v, w] of list) { a += w; if (r < a) return v; } return list[0][0]; };
  const daily = Array.from({length:N_DAYS}, (_, i) => ({d:ago(N_DAYS - 1 - i).toISOString().slice(0, 10), users:0, posts:0, items:0, reactions:0, comments:0, ai:0, active:0}));
  for (let i = 0; i < N_DAYS; i++) {
    const d = N_DAYS - 1 - i, n = Math.max(0, Math.round(3 + i * .32 + Math.max(0, 30 - Math.abs(d - 12) * 7) + (R() - .5) * 6));
    daily[i].users = n;
    for (let k = 0; k < n; k++) {
      const f = pick(FIRST), l = pick(LAST), created = new Date(+ago(d) + R() * DAY * .95), age = Math.max(1, d);
      const engaged = R(), items = engaged < .18 ? 0 : Math.round(4 + engaged * 46 + R() * 10), posts = items === 0 || engaged < .32 ? 0 : Math.round(engaged * Math.min(age, 40) * .45);
      const lastActive = engaged < .2 ? created : new Date(+TODAY - Math.floor(R() * Math.min(age, engaged > .6 ? 4 : 25)) * DAY + R() * DAY);
      const r = R(), sub = r < .055 ? ['active', R() < .62 ? 'year' : 'month'] : r < .07 ? ['trialing', 'month'] : r < .078 ? ['canceled', 'month'] : [null, null];
      users.push({id:'m' + users.length, email:mkEmail(f, l), name:`${f} ${l}`, handle:`${f}.${l}`.toLowerCase().slice(0, 18) + (R() < .4 ? Math.floor(R() * 90 + 10) : ''),
        created_at:created.toISOString(), last_sign_in_at:lastActive.toISOString(), last_active:lastActive.toISOString(), confirmed:R() < .91, providers:pickW(PROV),
        items, posts, friends:posts ? Math.round(R() * 14) : Math.round(R() * 3), ai_calls_30d:items ? Math.round(R() * 60) : 0, scans_30d:posts ? Math.round(R() * 20) : 0,
        sub_status:sub[0], sub_plan:sub[1], comped:R() < .006, reward:R() < .04, invited_by:R() < .14 ? pick(FIRST).toLowerCase() + '.' + pick(LAST).toLowerCase() : null, is_admin:false});
    }
  }
  users.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  let alive = 0;
  daily.forEach((x, i) => {
    alive += x.users; const act = Math.round(alive * (.22 + R() * .05));
    Object.assign(x, {active:act, posts:Math.round(act * (.3 + R() * .1)), items:Math.round(act * (.5 + R() * .3) + x.users * 6), reactions:Math.round(act * (1.6 + R() * .6)), comments:Math.round(act * (.3 + R() * .15)), ai:Math.round(act * (1.4 + R() * .5))});
  });
  const t = (k, f = x => x[k]) => sum(users, f), live = u => ['active', 'trialing', 'past_due'].includes(u.sub_status), posts = t('posts');
  const subs = {}; users.forEach(u => { if (u.sub_status) subs[u.sub_status] = (subs[u.sub_status] || 0) + 1; });
  return {demo:true, generated_at:new Date().toISOString(), users, daily, totals:{
    users:users.length, items:t('items'), posts, posts_public:Math.round(posts * .21), posts_friends:Math.round(posts * .66), posts_private:posts - Math.round(posts * .21) - Math.round(posts * .66),
    tags:Math.round(posts * 2.7), reactions:sum(daily, d => d.reactions), comments:sum(daily, d => d.comments), friendships:Math.round(t('friends') / 2), friend_requests:Math.round(users.length * .08),
    invites_used:Math.round(users.length * .14), referrals:Math.round(users.length * .14), referrals_rewarded:Math.round(users.length * .09), push_devices:Math.round(users.length * .36),
    ai_calls_today:daily.at(-1).ai, ai_calls_30d:sum(daily.slice(-30), d => d.ai), scans_30d:t('scans_30d'), subs,
    subs_year:users.filter(u => live(u) && u.sub_plan === 'year').length, subs_month:users.filter(u => live(u) && u.sub_plan === 'month').length, comped:users.filter(u => u.comped).length}};
})();

/* ---------- live data (Supabase) ---------- */
const CFG = window.FL_CONFIG || {};
const sbc = CFG.supabaseUrl && CFG.supabaseAnonKey && window.supabase ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {auth:{persistSession:true, autoRefreshToken:true, detectSessionInUrl:false, flowType:'pkce'}}) : null;
// Sign in happens in the app (same site, same saved session). Anyone who isn't a signed-in admin gets the site's 404 page.
const LIVE = {email:'', waitlist:[], leads:[], stats:null, statsErr:'', signupsErr:'', access:null, accessErr:'', mod:null, modErr:'', modPics:{}, discord:null, discordErr:''};
// Demo stats: one switch for every page, remembered in this browser. Off = real data only.
const DKEY = 'fl-admin-demo';
let DEMO = (() => { try { return localStorage.getItem(DKEY) === '1'; } catch { return false; } })();
const real = () => !DEMO;
const stats = () => DEMO ? MOCK_STATS : LIVE.stats;
function fromRows(rows) {
  LIVE.waitlist = rows.filter(r => r.form !== 'brand').map(r => ({email:r.email, source:(r.data && (r.data.source || r.data.page)) || 'Site', at:r.created_at, real:true}));
  LIVE.leads = rows.filter(r => r.form === 'brand').map(r => { const d = r.data || {}; return {id:'s' + r.id, sid:r.id, brand:d.brand || '(no name)', name:d.name || '', email:r.email, website:d.website || '', interest:[].concat(d.interest || []), message:d.message || '', at:new Date(r.created_at), status:r.status || 'new', real:true}; });
}
async function notFound() {
  let html = '<!DOCTYPE html><title>Page not found</title><h1>404</h1><p>This page doesn\u2019t exist.</p>';
  try { const r = await fetch('404.html', {cache:'no-store'}); if (r.ok) html = await r.text(); } catch {}
  document.open(); document.write(html); document.close();
}
async function gate() {
  if (!sbc) return false;
  try {
    const {data:{session}} = await sbc.auth.getSession();
    if (!session) return false;
    const {data, error} = await sbc.rpc('fl_is_admin');
    if (error || data !== true) return false;
    LIVE.email = session.user.email || '';
    return true;
  } catch { return false; }
}
/* ---------- emails sent for you (supabase/functions/mail) ---------- */
// MAIL.on: true once the mail function answers with RESEND_API_KEY set. Until then Invite opens your own email app.
const MAIL = {on:false};
const INVITED_KEY = 'fl-invited';
const invited = () => { try { return JSON.parse(localStorage.getItem(INVITED_KEY) || '{}'); } catch { return {}; } };
async function mailApi(body) {
  try {
    const {data, error} = await sbc.functions.invoke('mail', {body});
    if (!error) return {ok:true, data};
    let msg = error.message; try { msg = (await error.context.json()).error || msg; } catch {}
    return {ok:false, msg};
  } catch (e) { return {ok:false, msg:e.message}; }
}
async function loadMail() { const r = await mailApi({action:'status'}); MAIL.on = !!(r.ok && r.data?.configured); render(); }
// After an approval: tell them by email. Returns true if it went out.
const mailApproved = async id => !DEMO && MAIL.on && (await mailApi({action:'approved', user_id:id})).ok;

async function loadLive() {
  loadMail();
  const [sg, st, ac] = await Promise.all([sbc.rpc('fl_admin_signups'), sbc.rpc('fl_admin_stats'), sbc.rpc('fl_admin_access')]);
  if (ac.error) LIVE.accessErr = ac.error.code === 'PGRST202' ? 'missing' : ac.error.message;
  else LIVE.access = {skip:!!ac.data?.invites_skip, rows:new Map((ac.data?.rows || []).map(r => [r.id, r]))};
  if (sg.error) LIVE.signupsErr = sg.error.message; else fromRows(sg.data || []);
  if (st.error) LIVE.statsErr = /fl_admin_stats|schema cache|does not exist/i.test(st.error.message) ? 'missing' : st.error.message;
  else LIVE.stats = st.data;
  render();
  loadMod();
  loadDiscord();
}
// Which Discord channels have a webhook (20270103000000_discord.sql). The addresses never come back.
async function loadDiscord() {
  const {data, error} = await sbc.rpc('fl_admin_discord');
  if (error) LIVE.discordErr = error.code === 'PGRST202' ? 'missing' : error.message; else { LIVE.discord = data || {}; LIVE.discordErr = ''; }
  render();
}
// Moderation queue (20270102000000_moderation.sql) and signed links to its photos (admins may see these).
async function loadMod() {
  const {data, error} = await sbc.rpc('fl_admin_moderation');
  if (error) { LIVE.modErr = error.code === 'PGRST202' ? 'missing' : error.message; render(); return; }
  LIVE.mod = data || [];
  const paths = [...new Set(LIVE.mod.map(m => m.img).filter(i => i && i.startsWith('sb:')).map(i => i.slice(3)))];
  if (paths.length) {
    const {data: urls} = await sbc.storage.from('photos').createSignedUrls(paths, 3600);
    (urls || []).forEach(u => { if (u.signedUrl) LIVE.modPics['sb:' + u.path] = u.signedUrl; });
  }
  render();
}
function authBar() {
  const who = `<div class="who"><span>Signed in as <b>${esc(LIVE.email)}</b></span><button class="btn sm" data-act="admin-signout">Sign out</button></div>`;
  return who + (DEMO ? `<div class="demo">${ic('warn')}<span><b>Demo stats are on.</b> Every number on every page is made up, to show what the back office looks like when it fills in. Turn the switch off to see real data.</span></div>` : '');
}
const demoSwitch = () => `<button class="sw" role="switch" aria-checked="${DEMO}" data-act="demo-toggle"><span class="tk" aria-hidden="true"></span>Demo stats</button>`;
// For pages whose real data needs the stats migration.
const needStats = () => !DEMO && !LIVE.stats ? `<div class="card"><p class="note">${LIVE.statsErr === 'missing'
  ? 'Account and app stats need one more database step: run <code>supabase/migrations/20261229000000_admin_stats.sql</code> in the Supabase SQL editor. Until then, turn on Demo stats to preview this page.'
  : LIVE.statsErr ? `Couldn\u2019t load stats: ${esc(LIVE.statsErr)}` : 'Loading\u2026'}</p></div>` : '';

/* ---------- invite-only: who's let in (20261231000000_invite_only.sql) ---------- */
// Demo: the newest few made-up accounts are waiting, a couple were turned away.
const NOTES = ['@jules.fits on Instagram. Saw it on a friend\u2019s story.', 'I never know what to wear to work', '', 'Friend of Sam\u2019s', '', 'I run a small thrift page and would love to test it'];
const MOCK_ACCESS = (() => {
  let m = null;
  return () => m || (m = {skip:false, rows:new Map(MOCK_STATS.users.map((u, i) => [u.id, {id:u.id, status:i < 6 ? 'pending' : i === 9 || i === 15 ? 'declined' : 'approved',
    note:i < 6 ? NOTES[i] : null, requested_at:u.created_at, invited_by:i < 6 ? u.invited_by : null}]))});
})();
const access = () => DEMO ? MOCK_ACCESS() : LIVE.access;
// An account's access row, or approved when the invite-only migration hasn't run.
const accOf = u => access()?.rows.get(u.id) || {status:'approved'};
const waiting = () => (stats()?.users || []).filter(u => accOf(u).status === 'pending');
const ACC = {pending:['Waiting', 'warn'], approved:['Approved', 'good'], declined:['Turned away', 'bad']};

/* ---------- admin state ---------- */
const AKEY = 'fl-admin';
const blank = () => ({leads:{}, camps:{}, newCamps:[], mod:{}, users:{}});
let A = (() => { try { return {...blank(), ...JSON.parse(localStorage.getItem(AKEY))}; } catch { return blank(); } })();
const saveA = () => { try { localStorage.setItem(AKEY, JSON.stringify(A)); } catch {} };

function allWaitlist() {
  if (real()) return [...LIVE.waitlist].sort((a, b) => new Date(b.at) - new Date(a.at));
  const loc = localSignups().filter(s => s.form === 'waitlist').map(s => ({email:s.email, source:s.page && s.page.includes('index') || s.page === '/' ? 'Homepage (this browser)' : `${s.page || 'Site'} (this browser)`, at:s.at, local:true}));
  return [...loc, ...waitlist].sort((a, b) => new Date(b.at) - new Date(a.at));
}
function allLeads() {
  if (real()) return [...LIVE.leads].sort((a, b) => b.at - a.at);
  const loc = localSignups().filter(s => s.form === 'brand-inquiry').map((s, i) => ({id:'local' + i, brand:s.brand || '(no name)', name:s.name || '', email:s.email, website:s.website || '', interest:[].concat(s.interest || []), message:s.message || '', at:new Date(s.at), status:'new', local:true}));
  return [...loc, ...LEADS0].map(l => ({...l, status:A.leads[l.id] || l.status})).sort((a, b) => b.at - a.at);
}
function campStats(c) {
  const st = A.camps[c.id]?.status;
  const total = Math.max(1, daysBetween(c.start, c.end)), ran = Math.max(0, Math.min(total, daysBetween(c.start, TODAY)));
  const spend = c.isNew ? 0 : Math.min(c.budget, c.budget / total * ran * (st === 'paused' ? .85 : 1));
  const impressions = spend / c.cpm * 1000, clicks = impressions * c.ctr;
  const status = st || (new Date(c.start) > TODAY ? 'scheduled' : new Date(c.end) < TODAY ? 'ended' : 'active');
  return {...c, spend, impressions, clicks, status};
}
const allCamps = () => [...A.newCamps.map(c => ({...c, isNew:true, start:new Date(c.start), end:new Date(c.end)})), ...(DEMO ? CAMPS0 : [])].map(campStats);
const CAMP_STATUS = {active:['Active','good'], paused:['Paused','warn'], scheduled:['Scheduled','mut'], ended:['Ended','mut']};
const pill = ([label, kind]) => `<span class="pill ${kind}">${label}</span>`;

/* ---------- charts (inline SVG, single series, hover tooltip) ---------- */
const SERIES = new Map(); let sid = 0;
function niceMax(v) { const p = 10 ** Math.floor(Math.log10(v || 1)); for (const m of [1, 2, 2.5, 5, 10]) if (v <= m * p) return m * p; return v; }
function lineChart(data, {fmt = fmtN, label = ''} = {}) {
  const W = 640, H = 210, L = 40, Rr = 10, T = 10, B = 26, id = 'ch' + ++sid;
  const max = niceMax(Math.max(...data.map(d => d.v)) * 1.08), x = i => L + i * (W - L - Rr) / (data.length - 1), y = v => T + (H - T - B) * (1 - v / max);
  const pts = data.map((d, i) => `${x(i).toFixed(1)},${y(d.v).toFixed(1)}`).join(' ');
  const grid = [0, .5, 1].map(f => `<line class="gl" x1="${L}" x2="${W - Rr}" y1="${y(max * f)}" y2="${y(max * f)}"/><text class="ax" x="${L - 8}" y="${y(max * f) + 4}" text-anchor="end">${fmt(max * f)}</text>`).join('');
  const ticks = [0, Math.floor(data.length / 2), data.length - 1].map(i => `<text class="ax" x="${x(i)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'}">${fmtD(data[i].date)}</text>`).join('');
  SERIES.set(id, {data, x, y, W, fmt, label, kind:'line'});
  return `<div class="chart" data-chart="${id}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}, ${fmtD(data[0].date)} to ${fmtD(data.at(-1).date)}">
   <defs><linearGradient id="fade" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
   ${grid}${ticks}<polygon class="ar" points="${x(0)},${y(0)} ${pts} ${x(data.length - 1)},${y(0)}"/><polyline class="ln" points="${pts}"/>
   <line class="xh" y1="${T}" y2="${H - B}" style="display:none"/><circle class="dot" r="5" style="display:none"/>
   <rect x="${L}" y="0" width="${W - L - Rr}" height="${H}" fill="transparent" data-hit/></svg><div class="tip"></div></div>${tableView(data, fmt, label)}`;
}
function barChart(data, {fmt = fmtN, label = '', dateFmt = d => 'Week of ' + fmtD(d)} = {}) {
  const W = 640, H = 210, L = 40, Rr = 4, T = 10, B = 26, id = 'ch' + ++sid, gap = 6;
  const max = niceMax(Math.max(...data.map(d => d.v)) * 1.08), bw = (W - L - Rr) / data.length, y = v => T + (H - T - B) * (1 - v / max);
  const grid = [0, .5, 1].map(f => `<line class="gl" x1="${L}" x2="${W - Rr}" y1="${y(max * f)}" y2="${y(max * f)}"/><text class="ax" x="${L - 8}" y="${y(max * f) + 4}" text-anchor="end">${fmt(max * f)}</text>`).join('');
  const bars = data.map((d, i) => { const bx = L + i * bw + gap / 2, by = y(d.v), h = y(0) - by, r = Math.min(4, h); return `<path class="br" data-i="${i}" d="M${bx},${y(0)}V${by + r}q0,-${r} ${r},-${r}h${bw - gap - 2 * r}q${r},0 ${r},${r}V${y(0)}z"/><rect x="${L + i * bw}" y="${T}" width="${bw}" height="${H - T - B}" fill="transparent" data-i="${i}" data-hit/>`; }).join('');
  const ticks = [0, data.length - 1].map(i => `<text class="ax" x="${L + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${fmtD(data[i].date)}</text>`).join('');
  SERIES.set(id, {data, W, fmt, label, kind:'bar', bw, L, y, dateFmt});
  return `<div class="chart" data-chart="${id}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${grid}${bars}${ticks}</svg><div class="tip"></div></div>${tableView(data, fmt, label, dateFmt)}`;
}
const tableView = (data, fmt, label, dateFmt = fmtDY) => `<details class="tv"><summary>Show as table</summary><div class="tw"><table><thead><tr><th>Date</th><th class="n">${esc(label)}</th></tr></thead><tbody>${data.map(d => `<tr><td>${dateFmt(d.date)}</td><td class="n">${fmt(d.v)}</td></tr>`).join('')}</tbody></table></div></details>`;
function onChartMove(e) {
  const box = e.target.closest('.chart'); if (!box) return;
  const s = SERIES.get(box.dataset.chart); if (!s) return;
  const svg = box.querySelector('svg'), rect = svg.getBoundingClientRect(), scale = rect.width / s.W, tip = box.querySelector('.tip');
  const mx = (e.clientX - rect.left) / scale;
  let i, px, py;
  if (s.kind === 'line') {
    const step = s.x(1) - s.x(0); i = Math.max(0, Math.min(s.data.length - 1, Math.round((mx - s.x(0)) / step)));
    px = s.x(i); py = s.y(s.data[i].v);
    const xh = svg.querySelector('.xh'), dot = svg.querySelector('.dot');
    xh.setAttribute('x1', px); xh.setAttribute('x2', px); xh.style.display = ''; dot.setAttribute('cx', px); dot.setAttribute('cy', py); dot.style.display = '';
  } else {
    i = Math.max(0, Math.min(s.data.length - 1, Math.floor((mx - s.L) / s.bw)));
    px = s.L + i * s.bw + s.bw / 2; py = s.y(s.data[i].v);
    svg.querySelectorAll('.br').forEach(b => b.classList.toggle('hov', +b.dataset.i === i));
  }
  const d = s.data[i];
  tip.innerHTML = `<b>${s.fmt(d.v)}</b>${s.kind === 'line' ? fmtDY(d.date) : s.dateFmt(d.date)}`;
  tip.style.left = px * scale + 'px'; tip.style.top = py * scale + 'px'; tip.style.opacity = 1;
}
function onChartLeave(e) {
  const box = e.target.closest?.('.chart'); if (!box) return;
  box.querySelector('.tip').style.opacity = 0;
  box.querySelectorAll('.xh,.dot').forEach(n => n.style.display = 'none');
  box.querySelectorAll('.br.hov').forEach(b => b.classList.remove('hov'));
}
const hbars = rows => { const m = Math.max(...rows.map(r => r[1])) || 1; return `<div class="hbars">${rows.map(([l, v, f = fmt$]) => `<div class="hbar"><div class="t"><span>${esc(l)}</span><span>${f(v)}</span></div><div class="tr"><i style="width:${(v / m * 100).toFixed(1)}%"></i></div></div>`).join('')}</div>`; };
const kpi = (lb, v, d) => `<div class="card kpi"><div class="lb">${lb}</div><div class="v">${v}</div>${d ? `<div class="d">${d}</div>` : ''}</div>`;
const head = (t, p, actions = '') => `<div class="head"><div><h1>${t}</h1>${p ? `<p>${p}</p>` : ''}</div><div class="row">${actions}${demoSwitch()}</div></div>`;

const liveDaily = () => Array.from({length:WL_DAYS}, (_, i) => { const date = ago(WL_DAYS - 1 - i), next = +date + DAY; return {date, v:LIVE.waitlist.filter(s => { const t = +new Date(s.at); return t >= +date && t < next; }).length}; });
// Daily counts from the stats (real or demo): key is users, posts, items, reactions, comments, ai or active.
const series = (k, n = 30) => (stats()?.daily || []).slice(-n).map(x => ({date:new Date(x.d + 'T00:00'), v:+x[k] || 0}));
const cumulative = n => { const st = stats(); if (!st) return []; const all = st.daily, before = st.totals.users - sum(all, x => +x.users); let run = before; return all.map(x => ({date:new Date(x.d + 'T00:00'), v:run += +x.users})).slice(-n); };
const SUB_LIVE = ['active', 'trialing', 'past_due'];
const isPro = u => SUB_LIVE.includes(u.sub_status) || u.comped || u.reward;
const paying = u => (u.sub_status === 'active' || u.sub_status === 'past_due') && !u.comped;
const within = (d, n) => d && new Date(d) > ago(n);
const deltaTxt = (a, b) => { if (!b) return a ? 'new this week' : 'none in the previous 7 days'; const p = (a - b) / b * 100; return `<b class="${p < 0 ? 'neg' : ''}">${p >= 0 ? '+' : ''}${p.toFixed(0)}%</b> vs previous 7 days`; };
const mrrOf = users => sum(users.filter(paying), u => u.sub_plan === 'year' ? 29.99 / 12 : 3.99);
const PROVIDER = {email:'Email and password', google:'Google', apple:'Apple'};
const SUB_LABEL = {active:['Pro','good'], trialing:['Trial','warn'], past_due:['Card failing','bad'], canceled:['Canceled','mut'], unpaid:['Unpaid','bad'], incomplete:['Checkout not finished','mut'], incomplete_expired:['Checkout expired','mut'], paused:['Paused','mut'], none:['Free','mut']};
const proPill = u => u.comped ? pill(['Pro (free)', 'good']) : u.sub_status && u.sub_status !== 'none' ? pill(SUB_LABEL[u.sub_status] || [u.sub_status, 'mut']) : u.reward ? pill(['Pro (invites)', 'good']) : '<span class="mut">Free</span>';
const ago2 = d => { if (!d) return '—'; const n = daysBetween(new Date(new Date(d).setHours(0, 0, 0, 0)), TODAY); return n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : n < 30 ? `${n} days ago` : fmtDY(d); };
function funnel(steps) {
  const top = steps[0][1] || 1;
  return `<div class="fun">${steps.map(([l, v], i) => `<div class="st"><span>${esc(l)}</span><span class="tr"><i style="width:${(v / top * 100).toFixed(1)}%"></i></span><b>${fmtN(v)}<small>${i ? pct(v, top).toFixed(0) + '%' : ''}</small></b></div>`).join('')}</div>`;
}

/* ---------- views ---------- */
const V = {};
const ui = {wlPage:0, wlQ:'', leadF:'open', campF:'all', modF:'open', usersQ:'', usersPage:0, usersF:'all'};

V.overview = () => {
  const wl = allWaitlist(), w7 = wl.filter(s => within(s.at, 7)).length;
  const leads = allLeads(), newLeads = leads.filter(l => l.status === 'new').length;
  const st = stats(), users = st?.users || [];
  const u7 = users.filter(u => within(u.created_at, 7)).length, uPrev = users.filter(u => within(u.created_at, 14) && !within(u.created_at, 7)).length;
  const act7 = users.filter(u => within(u.last_active, 7)).length;
  const camps = allCamps(), ad30 = sum(camps, c => c.spend * Math.min(1, 30 / Math.max(1, daysBetween(c.start, TODAY)))), aff30 = DEMO ? sum(AFF, a => a.sales) * AFF_RATE : 0;
  const mrr = DEMO ? MRR : mrrOf(users), openReports = DEMO ? REPORTS0.filter(r => !A.mod[r.id]).length : (LIVE.mod || []).filter(m => m.open).length;
  const ending = camps.filter(c => c.status === 'active' && daysBetween(TODAY, c.end) <= 7);
  const activity = [
    ...users.slice(0, 4).map(u => ['user', `<b>${esc(u.name || u.email)}</b> made an account`, u.created_at]),
    ...wl.slice(0, 3).map(s => ['mail', `<b>${esc(s.email)}</b> asked for the launch email`, s.at]),
    ...leads.slice(0, 2).map(l => ['brief', `<b>${esc(l.brand)}</b> sent a partner inquiry`, l.at]),
    ...(DEMO ? REPORTS0.slice(0, 2).map(r => ['flag', `Post by <b>@${esc(r.handle)}</b> reported: ${esc(r.reason.toLowerCase())}`, r.at]) : [])
  ].sort((a, b) => new Date(b[2]) - new Date(a[2])).slice(0, 7);
  return `${head('Overview', `Updated ${fmtDY(new Date())}`)}
  ${needStats()}
  <div class="grid k4">
   ${st ? kpi('App accounts', fmtN(st.totals.users), `+${fmtN(u7)} this week · ${deltaTxt(u7, uPrev)}`) : ''}
   ${st ? kpi('Active in the last 7 days', fmtN(act7), `${pct(act7, users.length).toFixed(0)}% of accounts`) : ''}
   ${kpi('Launch emails', fmtN(wl.length), `+${fmtN(w7)} this week`)}
   ${kpi('Pro MRR', fmt$(mrr), DEMO ? `${fmtN(PREM_SUBS.total)} subscribers` : `${plural(users.filter(paying).length, 'paying member')}`)}
  </div>
  <div class="grid c21">
   <div class="card"><h2>${st ? 'New accounts per day' : 'Launch emails per day'} <small>last 30 days</small></h2>${st ? lineChart(series('users'), {label:'New accounts'}) : lineChart((DEMO ? waitlistDaily : liveDaily()).slice(-30), {label:'Signups'})}</div>
   <div class="card"><h2>Needs attention</h2><ul class="feed">
    ${waiting().length ? `<li><span class="ico">${ic('users')}</span><span><a href="#users">${plural(waiting().length, 'person', 'people')} waiting to get in</a><small>Approve or decline on Users</small></span></li>` : ''}
    <li><span class="ico">${ic('brief')}</span><span><a href="#leads">${plural(newLeads, 'new brand lead')}</a><small>Reply within 2 business days</small></span></li>
    ${DEMO ? `<li><span class="ico">${ic('flag')}</span><span><a href="#moderation">${plural(openReports, 'report')} to review</a><small>Oldest from ${openReports ? fmtD(REPORTS0.filter(r => !A.mod[r.id]).at(-1).at) : '—'}</small></span></li>` : openReports ? `<li><span class="ico">${ic('flag')}</span><span><a href="#moderation">${plural(openReports, 'fit')} to review</a><small>Hidden by the automatic check or reported</small></span></li>` : ''}
    ${users.filter(u => u.sub_status === 'past_due').length ? `<li><span class="ico">${ic('spark')}</span><span><a href="#premium">${plural(users.filter(u => u.sub_status === 'past_due').length, 'Pro card')} failing</a><small>Stripe is retrying</small></span></li>` : ''}
    ${ending.map(c => `<li><span class="ico">${ic('mega')}</span><span><a href="#campaigns">${esc(c.brand)}: ${esc(c.name)}</a><small>Ends ${fmtD(c.end)}. Ask about renewing.</small></span></li>`).join('')}
   </ul></div>
  </div>
  <div class="grid c11">
   <div class="card"><h2>Revenue by source <small>${DEMO ? 'last 30 days' : 'per month'}</small></h2>${hbars([['Pro subscriptions', mrr], ['Sponsored fits and placements', ad30], ['Affiliate commission', aff30]])}${DEMO ? '' : '<p class="note" style="margin-top:14px">Sponsored fits and shop links are off in the real app, so only Pro can earn money today.</p>'}</div>
   <div class="card"><h2>Recent activity</h2>${activity.length ? `<ul class="feed">${activity.map(([i, t, at]) => `<li><span class="ico">${ic(i)}</span><span>${t}<small>${ago2(at)}</small></span></li>`).join('')}</ul>` : '<p class="empty">Nothing yet.</p>'}</div>
  </div>`;
};

// The waiting list, at the top of Users: approve or turn away, plus the invite-link switch.
function requests(all) {
  if (!DEMO && !LIVE.access) return LIVE.accessErr ? `<div class="card"><p class="note">${LIVE.accessErr === 'missing'
    ? 'The app isn\u2019t invite-only yet: run <code>supabase/migrations/20261231000000_invite_only.sql</code> in the Supabase SQL editor to turn on the waiting list.'
    : `Couldn\u2019t load the waiting list: ${esc(LIVE.accessErr)}`}</p></div>` : '';
  const list = all.filter(u => accOf(u).status === 'pending').sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const sk = access().skip;
  return `<div class="card"><h2>Waiting to get in <small>${list.length ? plural(list.length, 'person', 'people') + ', oldest first' : 'nobody right now'}</small>
    <button class="sw" role="switch" aria-checked="${sk}" data-act="acc-skip" style="margin-left:auto">${'<span class="tk" aria-hidden="true"></span>'}Friends\u2019 invite links skip the list</button></h2>
   <p class="note" style="margin-bottom:12px">${sk ? 'Someone who signs up from an approved person\u2019s invite link gets in right away. Everyone else waits here.' : 'Everyone waits here, including people with a friend\u2019s invite link. Approving them makes them friends with whoever invited them.'}</p>
   ${list.length ? `<div class="tw"><table><thead><tr><th>Who</th><th>Asked</th><th>Invited by</th><th>Their note</th><th></th></tr></thead><tbody>
   ${list.map(u => { const a = accOf(u); return `<tr><td><b>${esc(u.name || '(no name)')}</b><span class="s">${u.handle ? '@' + esc(u.handle) + ' · ' : ''}${esc(u.email)}${u.confirmed ? '' : ' · <span style="color:var(--warn)">email not confirmed</span>'}</span></td>
    <td class="xs">${ago2(a.requested_at || u.created_at)}</td><td class="xs">${a.invited_by ? '@' + esc(a.invited_by) : '<span class="mut">—</span>'}</td>
    <td class="xs" style="max-width:320px;white-space:pre-wrap">${a.note ? esc(a.note) : '<span class="mut">—</span>'}</td>
    <td><span class="row" style="gap:6px;flex-wrap:nowrap"><button class="btn sm dark" data-act="acc-set" data-id="${esc(u.id)}" data-v="approved">Approve</button><button class="btn sm bad" data-act="acc-set" data-id="${esc(u.id)}" data-v="declined">Decline</button></span></td></tr>`; }).join('')}
   </tbody></table></div>${list.length > 1 ? `<div class="row" style="margin-top:12px"><button class="btn sm" data-act="acc-all">Approve all ${list.length}</button></div>` : ''}` : ''}
  </div>`;
}
const accessCell = u => {
  const a = accOf(u), [l, k] = ACC[a.status] || ACC.approved;
  if (u.is_admin) return pill(['Admin', 'local']);
  const btn = a.status === 'approved' ? `<button class="btn sm" data-act="acc-set" data-id="${esc(u.id)}" data-v="declined" title="They can't open the app until you approve them again">Remove</button>`
    : `<button class="btn sm dark" data-act="acc-set" data-id="${esc(u.id)}" data-v="approved">Approve</button>`;
  return `<span class="row" style="gap:6px;flex-wrap:nowrap">${pill([l, k])}${access() ? btn : ''}</span>`;
};

V.users = () => {
  const st = stats(); if (!st) return head('Users', 'Every Friday Looks app account.') + needStats();
  const all = st.users, n = all.length;
  const u7 = all.filter(u => within(u.created_at, 7)).length, uPrev = all.filter(u => within(u.created_at, 14) && !within(u.created_at, 7)).length;
  const act7 = all.filter(u => within(u.last_active, 7)).length, act30 = all.filter(u => within(u.last_active, 30)).length, act1 = all.filter(u => within(u.last_active, 1)).length;
  const conf = all.filter(u => u.confirmed).length, pro = all.filter(isPro).length;
  const old = all.filter(u => !within(u.created_at, 7)), back = old.filter(u => within(u.last_active, 7)).length;
  const closets = all.map(u => u.items).sort((a, b) => a - b), median = closets.length ? closets[Math.floor(closets.length / 2)] : 0;
  const prov = {}; all.forEach(u => (u.providers?.length ? u.providers : ['email']).forEach(p => prov[p] = (prov[p] || 0) + 1));
  const nWait = all.filter(u => accOf(u).status === 'pending').length, nNo = all.filter(u => accOf(u).status === 'declined').length;
  const F = {all:[`All (${fmtN(n)})`, () => true], waiting:[`Waiting (${fmtN(nWait)})`, u => accOf(u).status === 'pending'], new:['New this week', u => within(u.created_at, 7)], pro:['Pro', isPro], quiet:['Quiet 30+ days', u => !within(u.last_active, 30)],
    ...(nNo ? {declined:[`Turned away (${fmtN(nNo)})`, u => accOf(u).status === 'declined']} : {})};
  if (!F[ui.usersF]) ui.usersF = 'all';
  const q = ui.usersQ.trim().toLowerCase();
  const rows = all.filter(F[ui.usersF][1]).filter(u => !q || [u.email, u.name, u.handle].some(v => String(v || '').toLowerCase().includes(q)));
  const per = 25, pages = Math.max(1, Math.ceil(rows.length / per)); ui.usersPage = Math.min(ui.usersPage, pages - 1);
  return `${head('Users', `${plural(n, 'account')} in the app.${st.totals.users > n ? ` Showing the newest ${fmtN(n)}.` : ''}`, `<button class="btn" data-act="users-csv">${ic('dl')}Export CSV</button>`)}
  ${requests(all)}
  <div class="grid k4">
   ${kpi('Accounts', fmtN(st.totals.users), `+${fmtN(u7)} this week · ${deltaTxt(u7, uPrev)}`)}
   ${kpi('Active today', fmtN(act1), `${fmtN(act7)} in 7 days · ${fmtN(act30)} in 30 days`)}
   ${kpi('Came back this week', old.length ? pct(back, old.length).toFixed(0) + '%' : '—', `of ${plural(old.length, 'account')} older than a week`)}
   ${kpi('Pro', fmtN(pro), `${pct(pro, n).toFixed(1)}% of accounts`)}
  </div>
  <div class="grid k4">
   ${kpi('Email confirmed', pct(conf, n).toFixed(0) + '%', `${fmtN(n - conf)} still unconfirmed`)}
   ${kpi('Median closet', plural(median, 'item'), `${fmtN(st.totals.items)} items in all`)}
   ${kpi('Posted a fit', pct(all.filter(u => u.posts).length, n).toFixed(0) + '%', `${fmtN(st.totals.posts)} fits in all`)}
   ${kpi('Joined from an invite', pct(all.filter(u => u.invited_by).length, n).toFixed(0) + '%', `${fmtN(st.totals.invites_used)} invite links used`)}
  </div>
  <div class="grid c11">
   <div class="card"><h2>New accounts per day <small>last 30 days</small></h2>${lineChart(series('users'), {label:'New accounts'})}</div>
   <div class="card"><h2>Total accounts <small>last 90 days</small></h2>${lineChart(cumulative(90), {label:'Accounts'})}</div>
  </div>
  <div class="grid c11">
   <div class="card"><h2>How far people get</h2>${funnel([['Made an account', n], ['Confirmed their email', conf], ['Added a closet item', all.filter(u => u.items).length], ['Posted a fit', all.filter(u => u.posts).length], ['Has a friend', all.filter(u => u.friends).length], ['Pro', pro]])}</div>
   <div class="card"><h2>How they sign in</h2>${hbars(Object.entries(prov).sort((a, b) => b[1] - a[1]).map(([k, v]) => [PROVIDER[k] || k, v, fmtN]))}</div>
  </div>
  <div class="card"><h2>Accounts <span class="seg" role="group" aria-label="Filter">${Object.entries(F).map(([k, [l]]) => `<button data-act="users-f" data-v="${k}" aria-pressed="${ui.usersF === k}">${l}</button>`).join('')}</span></h2>
   <div class="row" style="margin-bottom:12px"><input class="sr" type="search" placeholder="Search name, @handle or email" value="${esc(ui.usersQ)}" data-input="usersQ" aria-label="Search accounts" style="flex:1;max-width:340px"><span class="mut xs">${plural(rows.length, 'account')}</span></div>
   <div class="tw"><table><thead><tr><th>Account</th><th>Joined</th><th>Last active</th><th>Signs in with</th><th class="n">Closet</th><th class="n">Fits</th><th class="n">Friends</th><th class="n">AI, 30 days</th><th>Plan</th><th>Access</th></tr></thead><tbody>
   ${rows.slice(ui.usersPage * per, ui.usersPage * per + per).map(u => `<tr><td><b>${esc(u.name || '(no profile yet)')}</b>${u.is_admin ? ' <span class="pill local">Admin</span>' : ''}<span class="s">${u.handle ? '@' + esc(u.handle) + ' · ' : ''}${esc(u.email)}${u.confirmed ? '' : ' · <span style="color:var(--warn)">unconfirmed</span>'}</span>${u.invited_by ? `<span class="s">Invited by @${esc(u.invited_by)}</span>` : ''}</td>
    <td class="xs">${fmtDY(u.created_at)}</td><td class="xs">${ago2(u.last_active)}</td><td class="xs">${(u.providers?.length ? u.providers : ['email']).map(p => esc(PROVIDER[p] || p)).join(', ')}</td>
    <td class="n">${fmtN(u.items)}</td><td class="n">${fmtN(u.posts)}</td><td class="n">${fmtN(u.friends)}</td><td class="n">${fmtN(u.ai_calls_30d)}</td><td>${proPill(u)}</td><td>${accessCell(u)}</td></tr>`).join('') || '<tr><td colspan="10" class="empty">No accounts here</td></tr>'}
   </tbody></table></div>
   <div class="pg"><span>Page ${ui.usersPage + 1} of ${pages}</span><span class="row"><button class="btn sm" data-act="users-page" data-v="-1" ${ui.usersPage === 0 ? 'disabled' : ''}>Previous</button><button class="btn sm" data-act="users-page" data-v="1" ${ui.usersPage >= pages - 1 ? 'disabled' : ''}>Next</button></span></div>
   <p class="note" style="margin-top:10px">Last active is the latest of their last sign-in, closet or fit change, saved settings and AI use.</p>
  </div>`;
};

V.activity = () => {
  const st = stats(); if (!st) return head('App stats', 'What people do in the app.') + needStats();
  const T = st.totals, users = st.users, n = users.length || 1;
  const d7 = k => sum(series(k, 7), x => x.v), dPrev = k => sum(series(k, 14).slice(0, 7), x => x.v);
  const avgAct = sum(series('active', 7), x => x.v) / 7;
  return `${head('App stats', 'What people do in the app.')}
  <div class="grid k4">
   ${kpi('Active people, 7-day average', avgAct.toFixed(avgAct < 10 ? 1 : 0), `people who posted, changed their closet or used AI each day`)}
   ${kpi('Fits posted', fmtN(T.posts), `+${fmtN(d7('posts'))} this week · ${deltaTxt(d7('posts'), dPrev('posts'))}`)}
   ${kpi('Closet items', fmtN(T.items), `+${fmtN(d7('items'))} this week · ${(T.items / n).toFixed(1)} per account`)}
   ${kpi('Likes and comments', fmtN(T.reactions + T.comments), `${fmtN(T.reactions)} likes · ${fmtN(T.comments)} comments`)}
  </div>
  <div class="grid k4">
   ${kpi('AI calls, 30 days', fmtN(T.ai_calls_30d), `${fmtN(T.ai_calls_today)} today · ${fmtN(T.scans_30d)} fit scans`)}
   ${kpi('Friendships', fmtN(T.friendships), `${T.follows != null ? fmtN(T.follows) + ' follows in all' : fmtN(T.friend_requests) + ' requests waiting'}`)}
   ${kpi('Invites', fmtN(T.invites_used), `links used · ${fmtN(T.referrals_rewarded)} earned a free week`)}
   ${kpi('Reminders on', fmtN(T.push_devices), `devices with push notifications`)}
  </div>
  <div class="grid c11">
   <div class="card"><h2>Active people per day <small>last 30 days</small></h2>${lineChart(series('active'), {label:'Active people'})}</div>
   <div class="card"><h2>Fits posted per day <small>last 30 days</small></h2>${lineChart(series('posts'), {label:'Fits'})}</div>
  </div>
  <div class="grid c11">
   <div class="card"><h2>Closet items added per day <small>last 30 days</small></h2>${lineChart(series('items'), {label:'Items'})}</div>
   <div class="card"><h2>AI calls per day <small>last 30 days</small></h2>${lineChart(series('ai'), {label:'AI calls'})}</div>
  </div>
  <div class="grid c11">
   <div class="card"><h2>Who sees new fits</h2>${hbars([['Friends only', T.posts_friends, fmtN], ['Everyone', T.posts_public, fmtN], ['Just me', T.posts_private, fmtN]])}${T.posts && T.tags ? `<p class="note" style="margin-top:14px">${(T.tags / T.posts).toFixed(1)} closet pieces tagged per fit on average.</p>` : ''}</div>
   <div class="card"><h2>Most active accounts <small>by fits posted</small></h2><div class="tw"><table><thead><tr><th>Account</th><th class="n">Fits</th><th class="n">Closet</th><th class="n">Friends</th></tr></thead><tbody>
   ${[...users].sort((a, b) => b.posts - a.posts || b.items - a.items).slice(0, 8).map(u => `<tr><td><b>${esc(u.name || u.email)}</b>${u.handle ? `<span class="s">@${esc(u.handle)}</span>` : ''}</td><td class="n">${fmtN(u.posts)}</td><td class="n">${fmtN(u.items)}</td><td class="n">${fmtN(u.friends)}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">No accounts yet</td></tr>'}
   </tbody></table></div></div>
  </div>`;
};

// A launch-email row: their app account's access, or an Invite email with the sign-up link.
const INVITE_MAIL = 'Hi! Friday Looks is open to a few early testers and I\u2019d love for you to try it. Make an account here and I\u2019ll let you in: https://fridaylooks.com/app.html?join';
function wlAccount(email) {
  const u = (stats()?.users || []).find(x => String(x.email || '').toLowerCase() === String(email || '').toLowerCase());
  if (!u) {
    const sent = invited()[String(email).toLowerCase()];
    const btn = MAIL.on && !DEMO
      ? `<button class="btn sm" data-act="invite" data-email="${esc(email)}">${ic('mail')}${sent ? 'Invite again' : 'Invite'}</button>`
      : `<a class="btn sm" href="mailto:${esc(email)}?subject=${encodeURIComponent('You\u2019re invited to Friday Looks')}&body=${encodeURIComponent(INVITE_MAIL)}">${ic('mail')}Invite</a>`;
    return `<span class="row" style="gap:6px;flex-wrap:nowrap"><span class="mut xs">${sent ? `Invited ${fmtD(sent)}` : 'No account yet'}</span>${btn}</span>`;
  }
  return accessCell(u);
}
V.waitlist = () => {
  const all = allWaitlist(), q = ui.wlQ.trim().toLowerCase(), rows = q ? all.filter(s => s.email.toLowerCase().includes(q) || s.source.toLowerCase().includes(q)) : all;
  const per = 25, pages = Math.max(1, Math.ceil(rows.length / per)); ui.wlPage = Math.min(ui.wlPage, pages - 1);
  const bySrc = {}; all.forEach(s => { const k = s.local ? 'This browser' : s.source; bySrc[k] = (bySrc[k] || 0) + 1; });
  const loc = all.filter(s => s.local).length;
  return `${head('Launch emails', `${plural(all.length, 'person', 'people')} asked for an email when the phone apps launch${loc ? `, ${loc} of them from this browser` : ''}.`, `<button class="btn" data-act="wl-csv">${ic('dl')}Export CSV</button>`)}
  <div class="card"><p class="note">This is the homepage’s “Email me at launch” list, not the app’s waiting list. These are emails only, so there’s nothing to approve here. People get into the app by making an account (homepage “Request access”); you approve them on <a href="#users">Users</a>. If one of these emails already has an account, it shows its access and an Approve button. To invite someone who doesn’t, use Invite to email them the sign-up link.</p></div>
  <div class="grid c21">
   <div class="card"><h2>Signups</h2>
    <div class="row" style="margin-bottom:12px"><input class="sr" type="search" placeholder="Search email or source" value="${esc(ui.wlQ)}" data-input="wlQ" aria-label="Search waitlist" style="flex:1;max-width:340px"><span class="mut xs">${plural(rows.length, 'result')}</span></div>
    <div class="tw"><table><thead><tr><th>Email</th><th>Source</th><th>App account</th><th class="n">Joined</th></tr></thead><tbody>
    ${rows.slice(ui.wlPage * per, ui.wlPage * per + per).map(s => `<tr><td>${esc(s.email)}</td><td>${s.local ? '<span class="pill local">This browser</span>' : esc(s.source)}</td><td>${wlAccount(s.email)}</td><td class="n">${fmtD(s.at)}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">No matches</td></tr>'}
    </tbody></table></div>
    <div class="pg"><span>Page ${ui.wlPage + 1} of ${pages}</span><span class="row"><button class="btn sm" data-act="wl-page" data-v="-1" ${ui.wlPage === 0 ? 'disabled' : ''}>Previous</button><button class="btn sm" data-act="wl-page" data-v="1" ${ui.wlPage >= pages - 1 ? 'disabled' : ''}>Next</button></span></div>
   </div>
   <div class="card"><h2>Where they came from</h2>${hbars(Object.entries(bySrc).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v, fmtN]))}
    <p class="mut xs" style="margin-top:16px">${real() ? 'Source is the form they used on the site.' : 'Demo stats: these people and sources are made up. Turn the switch off to see real signups.'}</p></div>
  </div>`;
};

V.leads = () => {
  const all = allLeads(), open = l => !['won', 'lost'].includes(l.status);
  const rows = ui.leadF === 'open' ? all.filter(open) : all;
  const won = all.filter(l => l.status === 'won').length;
  return `${head('Brand leads', 'Inquiries from the For brands page.', `<div class="seg" role="group" aria-label="Filter"><button data-act="lead-f" data-v="open" aria-pressed="${ui.leadF === 'open'}">Open (${all.filter(open).length})</button><button data-act="lead-f" data-v="all" aria-pressed="${ui.leadF === 'all'}">All (${all.length})</button></div><button class="btn" data-act="lead-csv">${ic('dl')}Export CSV</button>`)}
  <div class="grid k4">${kpi('New', all.filter(l => l.status === 'new').length)}${kpi('In talks', all.filter(l => l.status === 'talks' || l.status === 'contacted').length)}${kpi('Won', won, `${pct(won, all.length).toFixed(0)}% of all leads`)}</div>
  <div class="card"><div class="tw"><table><thead><tr><th>Brand</th><th>Interested in</th><th>Received</th><th>Status</th><th></th></tr></thead><tbody>
  ${rows.map(l => `<tr><td><b>${esc(l.brand)}</b>${l.local ? ' <span class="pill local">This browser</span>' : ''}<span class="s">${esc(l.name)}${l.name ? ' · ' : ''}${esc(l.email)}</span></td>
   <td>${l.interest.map(i => esc(INTEREST[i] || i)).join(', ') || '<span class="mut">—</span>'}</td><td>${fmtD(l.at)}</td>
   <td><select class="inl" data-change="lead-status" data-id="${esc(l.id)}" aria-label="Status for ${esc(l.brand)}">${Object.entries(LEAD_STATUS).map(([k, [lab]]) => `<option value="${k}" ${k === l.status ? 'selected' : ''}>${lab}</option>`).join('')}</select></td>
   <td class="n"><button class="btn sm" data-act="lead-open" data-id="${esc(l.id)}">Details</button></td></tr>`).join('') || '<tr><td colspan="5" class="empty">No open leads</td></tr>'}
  </tbody></table></div></div>`;
};

V.campaigns = () => {
  const all = allCamps(), rows = ui.campF === 'all' ? all : all.filter(c => c.status === ui.campF);
  const imp = sum(all, c => c.impressions), clk = sum(all, c => c.clicks);
  return `${head('Campaigns', DEMO ? 'Sponsored fits in the feed and Complete the look placements.' : 'Sponsored fits and Complete the look placements. They are off in the real app for now; campaigns you add here are saved in this browser only.', `<button class="btn dark" data-act="camp-new">${ic('plus')}New campaign</button>`)}
  <div class="grid k4">${kpi('Impressions', fmtN(imp))}${kpi('Clicks', fmtN(clk))}${kpi('Click-through rate', pct(clk, imp).toFixed(2) + '%')}${kpi('Booked spend', fmt$(sum(all, c => c.spend)), `of ${fmt$(sum(all, c => c.budget))} total budgets`)}</div>
  <div class="card"><h2>All campaigns <span class="seg" role="group" aria-label="Filter">${['all', 'active', 'paused', 'scheduled', 'ended'].map(f => `<button data-act="camp-f" data-v="${f}" aria-pressed="${ui.campF === f}">${f[0].toUpperCase() + f.slice(1)}</button>`).join('')}</span></h2>
  <div class="tw"><table><thead><tr><th>Campaign</th><th>Format</th><th>Status</th><th>Dates</th><th class="n">Impressions</th><th class="n">Clicks</th><th class="n">CTR</th><th class="n">Spend / budget</th><th></th></tr></thead><tbody>
  ${rows.map(c => `<tr><td><b>${esc(c.name)}</b><span class="s">${esc(c.brand)}</span></td><td>${esc(c.format)}</td><td>${pill(CAMP_STATUS[c.status])}</td><td class="xs">${fmtD(c.start)} – ${fmtD(c.end)}</td>
   <td class="n">${fmtN(c.impressions)}</td><td class="n">${fmtN(c.clicks)}</td><td class="n">${c.impressions ? pct(c.clicks, c.impressions).toFixed(2) + '%' : '—'}</td><td class="n">${fmt$(c.spend)} <span class="mut">/ ${fmt$(c.budget)}</span></td>
   <td class="n">${c.status === 'active' ? `<button class="btn sm" data-act="camp-pause" data-id="${c.id}">Pause</button>` : c.status === 'paused' ? `<button class="btn sm" data-act="camp-resume" data-id="${c.id}">Resume</button>` : c.isNew ? `<button class="btn sm bad" data-act="camp-del" data-id="${c.id}">Delete</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="9" class="empty">No campaigns here</td></tr>'}
  </tbody></table></div></div>`;
};

V.affiliate = () => {
  if (real()) return `${head('Affiliate', `"Shop it" links on tagged items would go to partner stores for a commission.`)}
  <div class="grid k4">${kpi('Clicks, 30 days', '0')}${kpi('Orders', '0')}${kpi('Sales driven', fmt$(0))}${kpi('Commission earned', fmt$(0))}</div>
  <div class="card empty">Shop links are off in the real app (the brands in it are made up), so there's nothing to count yet. Turn on Demo stats to preview this page.</div>`;
  const sales = sum(AFF, a => a.sales), clicks = sum(AFF, a => a.clicks), orders = sum(AFF, a => a.orders);
  return `${head('Affiliate', `"Shop it" links on tagged items go to ${STORE} at a ${(AFF_RATE * 100).toFixed(0)}% commission.`)}
  <div class="grid k4">${kpi('Clicks, 30 days', fmtN(clicks))}${kpi('Orders', fmtN(orders), `${pct(orders, clicks).toFixed(1)}% conversion`)}${kpi('Sales driven', fmt$(sales))}${kpi('Commission earned', fmt$(sales * AFF_RATE))}</div>
  <div class="grid c21">
   <div class="card"><h2>Shop it clicks per day <small>last 30 days</small></h2>${lineChart(affDaily, {label:'Clicks'})}</div>
   <div class="card"><h2>Commission by category</h2>${hbars(Object.entries(AFF.reduce((m, a) => (m[a.category] = (m[a.category] || 0) + a.sales * AFF_RATE, m), {})).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v]))}</div>
  </div>
  <div class="card"><h2>Top products</h2><div class="tw"><table><thead><tr><th>Product</th><th class="n">Price</th><th class="n">Clicks</th><th class="n">Orders</th><th class="n">Conv.</th><th class="n">Commission</th></tr></thead><tbody>
  ${AFF.map(a => `<tr><td><b>${esc(a.name)}</b><span class="s">${esc(a.category)}</span></td><td class="n">${fmt$(a.price)}</td><td class="n">${fmtN(a.clicks)}</td><td class="n">${fmtN(a.orders)}</td><td class="n">${pct(a.orders, a.clicks).toFixed(1)}%</td><td class="n">${fmt$(a.sales * AFF_RATE, 2)}</td></tr>`).join('')}
  </tbody></table></div></div>`;
};

V.premium = () => {
  if (real()) {
    const st = stats(); if (!st) return head('Pro', '$3.99 a month or $29.99 a year, with a 7-day free trial.') + needStats();
    const users = st.users, pros = users.filter(isPro), pay = users.filter(paying), mrr = mrrOf(users), trial = users.filter(u => u.sub_status === 'trialing').length;
    const yr = pay.filter(u => u.sub_plan === 'year').length, subs = st.totals.subs || {};
    return `${head('Pro', '$3.99 a month or $29.99 a year, with a 7-day free trial.')}
    <div class="grid k4">${kpi('Pro members', fmtN(pros.length), `${pct(pros.length, users.length).toFixed(1)}% of accounts`)}${kpi('Paying', fmtN(pay.length), `${fmtN(trial)} in free trial`)}${kpi('MRR', fmt$(mrr, 2), `ARR ${fmt$(mrr * 12)}`)}${kpi('Yearly / monthly', `${fmtN(yr)} / ${fmtN(pay.length - yr)}`, pay.length ? `${pct(yr, pay.length).toFixed(0)}% chose yearly` : 'No one paying yet')}</div>
    <div class="grid c11">
     <div class="card"><h2>Where Pro comes from</h2>${hbars([['Paying', pay.length, fmtN], ['Free trial', trial, fmtN], ['Free week from invites', users.filter(u => u.reward && !SUB_LIVE.includes(u.sub_status)).length, fmtN], ['Given free (comped)', users.filter(u => u.comped).length, fmtN]])}</div>
     <div class="card"><h2>Stripe status <small>everyone who started a checkout</small></h2>${Object.keys(subs).length ? hbars(Object.entries(subs).sort((a, b) => b[1] - a[1]).map(([k, v]) => [(SUB_LABEL[k] || [k])[0], v, fmtN])) : '<p class="empty">No checkouts yet.</p>'}</div>
    </div>
    <div class="card"><h2>Pro members</h2><div class="tw"><table><thead><tr><th>Account</th><th>Plan</th><th>Status</th><th>Joined the app</th></tr></thead><tbody>
    ${pros.slice(0, 100).map(u => `<tr><td><b>${esc(u.name || u.email)}</b><span class="s">${esc(u.email)}</span></td><td>${u.sub_plan === 'year' ? 'Yearly' : u.sub_plan === 'month' ? 'Monthly' : '—'}</td><td>${proPill(u)}</td><td class="xs">${fmtDY(u.created_at)}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">No Pro members yet</td></tr>'}
    </tbody></table></div></div>`;
  }
  const me = appState()?.premium;
  const subs = me ? [{email:'You (this browser’s app)', plan:me.plan, started:new Date(me.since), status:daysBetween(me.since, TODAY) < 7 ? 'trial' : 'active', local:true}, ...PREM_SUBS.sample] : PREM_SUBS.sample;
  const ST = {trial:['Trial','warn'], active:['Active','good'], canceled:['Canceled','mut']};
  return `${head('Pro', '$3.99 a month or $29.99 a year, with a 7-day free trial.')}
  <div class="grid k4">${kpi('Subscribers', fmtN(PREM_SUBS.total), `${fmtN(premSplit.trial)} in free trial`)}${kpi('MRR', fmt$(MRR), `ARR ${fmt$(MRR * 12)}`)}${kpi('Yearly / monthly', `${fmtN(premSplit.year)} / ${fmtN(premSplit.month)}`, `${pct(premSplit.year, PREM_SUBS.total).toFixed(0)}% chose yearly`)}${kpi('Canceled, 30 days', fmtN(premSplit.churn30), `${pct(premSplit.churn30, PREM_SUBS.total).toFixed(1)}% churn`)}</div>
  <div class="grid c11">
   <div class="card"><h2>Paying subscribers by week</h2>${barChart(premWeekly, {label:'Subscribers'})}</div>
   <div class="card"><h2>Recent subscribers</h2><div class="tw"><table><thead><tr><th>Account</th><th>Plan</th><th>Status</th></tr></thead><tbody>
   ${subs.slice(0, 10).map(s => `<tr><td>${esc(s.email)}${s.local ? ' <span class="pill local">This browser</span>' : ''}<span class="s">Since ${fmtD(s.started)}</span></td><td>${s.plan === 'year' ? 'Yearly' : 'Monthly'}</td><td>${pill(ST[s.status])}</td></tr>`).join('')}
   </tbody></table></div></div>
  </div>`;
};

const MOD_ST = {flagged:['Hidden', 'warn'], removed:['Removed', 'bad'], error:['Check failed', 'warn'], ok:['Visible', 'good'], pending:['Checking', 'warn']};
const MOD_SRC = {ai:'automatic check', reports:'3+ reports', limit:'daily check limit', admin:'you'};
const REP_WHY = {nudity:'Nudity or sexual', minor:'Under 18', harassment:'Bullying', hate:'Hate', violence:'Violence', self_harm:'Self-harm', spam:'Spam', ip:'Their photo', other:'Something else'};
function liveModeration() {
  if (!LIVE.mod) return `${head('Moderation', 'Fits the automatic check hid, and fits people reported.')}<div class="card empty">${LIVE.modErr === 'missing'
    ? 'Run <code>supabase/migrations/20270102000000_moderation.sql</code> in the Supabase SQL editor to turn on checks and reports.'
    : LIVE.modErr ? `Couldn\u2019t load the queue: ${esc(LIVE.modErr)}` : 'Loading\u2026'}</div>`;
  const open = LIVE.mod.filter(m => m.open), rows = ui.modF === 'all' ? LIVE.mod : open;
  return `${head('Moderation', 'Fits the automatic check hid, and fits people reported. Allow puts a fit back; Remove hides it from everyone but its owner.', `<div class="seg" role="group" aria-label="Filter"><button data-act="mod-f" data-v="open" aria-pressed="${ui.modF !== 'all'}">Open (${open.length})</button><button data-act="mod-f" data-v="all" aria-pressed="${ui.modF === 'all'}">All (${LIVE.mod.length})</button></div>`)}
  ${rows.length ? `<div class="mq">${rows.map(m => { const st = MOD_ST[m.status] || MOD_ST.ok, pic = LIVE.modPics[m.img]; return `<article class="mi${m.open ? '' : ' done'}"><div class="ph">${pic ? `<img src="${esc(pic)}" alt="Fit by @${esc(m.handle)}" loading="lazy">` : ''}<span class="pill ${st[1]}">${st[0]}</span></div>
    <div class="bd"><b>@${esc(m.handle)}</b>${m.caption ? `<span>\u201c${esc(m.caption)}\u201d</span>` : ''}
      ${m.reason ? `<span>${esc(m.reason)}${m.source ? `<span class="mut"> \u00b7 by ${esc(MOD_SRC[m.source] || m.source)}</span>` : ''}</span>` : ''}
      ${m.note ? `<span class="mut">${esc(m.note)}</span>` : ''}
      ${m.appeal_at ? `<span>${pill(['Owner asked for a review', 'warn'])}</span>` : ''}
      ${m.reports.map(r => `<span class="mut">Reported: ${esc(REP_WHY[r.reason] || r.reason)} \u00b7 @${esc(r.by || '?')} \u00b7 ${fmtD(r.at)}${r.note ? `<br>\u201c${esc(r.note)}\u201d` : ''}</span>`).join('')}
      <span class="mut">Posted ${fmtD(m.posted_at)} \u00b7 ${esc(m.audience === 'public' ? 'Everyone' : 'Friends')}</span></div>
    <div class="act">${m.status !== 'ok' || m.reports.length ? `<button class="btn sm" data-act="mod-live" data-v="allow" data-id="${esc(m.post_id)}">Allow</button>` : ''}${m.status !== 'removed' ? `<button class="btn sm bad" data-act="mod-live" data-v="remove" data-id="${esc(m.post_id)}">Remove</button>` : ''}</div></article>`; }).join('')}</div>` : '<div class="card empty">All caught up. Nothing to review.</div>'}`;
}
V.moderation = () => {
  if (real()) return liveModeration();
  const open = REPORTS0.filter(r => !A.mod[r.id]), rows = ui.modF === 'open' ? open : REPORTS0;
  const DEC = {keep:['Kept up','good'], remove:['Removed','bad'], warn:['Removed, user warned','bad']};
  const users = APP_USERS.map(u => ({...u, suspended:!!A.users[u.handle]}));
  return `${head('Moderation', 'Reported posts and accounts.', `<div class="seg" role="group" aria-label="Filter"><button data-act="mod-f" data-v="open" aria-pressed="${ui.modF === 'open'}">Open (${open.length})</button><button data-act="mod-f" data-v="all" aria-pressed="${ui.modF === 'all'}">All (${REPORTS0.length})</button></div>`)}
  ${rows.length ? `<div class="mq">${rows.map(r => { const d = A.mod[r.id]; return `<article class="mi${d ? ' done' : ''}"><div class="ph"><img src="img/${r.img}.jpg" alt="Reported fit by @${esc(r.handle)}" loading="lazy"><span class="pill ${d ? DEC[d][1] : 'warn'}">${d ? DEC[d][0] : esc(r.reason)}</span></div>
    <div class="bd"><b>@${esc(r.handle)}</b><span>“${esc(r.caption)}”</span><span class="mut">${esc(r.reason)} · reported by @${esc(r.by)} · ${fmtD(r.at)}</span><span class="mut">${esc(r.note)}</span></div>
    <div class="act">${d ? `<button class="btn sm" data-act="mod-undo" data-id="${r.id}">Undo</button>` : `<button class="btn sm" data-act="mod" data-v="keep" data-id="${r.id}">Keep up</button><button class="btn sm bad" data-act="mod" data-v="remove" data-id="${r.id}">Remove</button><button class="btn sm bad" data-act="mod" data-v="warn" data-id="${r.id}">Remove and warn</button>`}</div></article>`; }).join('')}</div>` : '<div class="card empty">All caught up. No open reports.</div>'}
  <div class="card"><h2>Accounts</h2><div class="tw"><table><thead><tr><th>Account</th><th>Joined</th><th class="n">Posts</th><th class="n">Reports</th><th>Status</th><th></th></tr></thead><tbody>
  ${users.sort((a, b) => b.reports - a.reports).map(u => `<tr><td><b>@${esc(u.handle)}</b><span class="s">${esc(u.name)}</span></td><td>${fmtDY(u.joined)}</td><td class="n">${u.posts}</td><td class="n">${u.reports}</td><td>${u.suspended ? pill(['Suspended', 'bad']) : pill(['Active', 'good'])}</td>
   <td class="n"><button class="btn sm${u.suspended ? '' : ' bad'}" data-act="user-toggle" data-id="${esc(u.handle)}">${u.suspended ? 'Restore' : 'Suspend'}</button></td></tr>`).join('')}
  </tbody></table></div></div>`;
};

const DISCORD = [
  ['signups', '#new-signups', 'Launch email sign-ups and For brands leads'],
  ['access', '#access-requests', 'New accounts waiting to get in, their notes, and friends who got in with an invite link'],
  ['moderation', '#moderation', 'Fits the check or 3 reports hid, every report, review requests, failed checks'],
  ['fits', '#new-fits', 'Fits shared with Everyone, once they pass the check (caption only, no photo)'],
  ['stats', '#daily-stats', 'The last 24 hours in numbers, every morning at 9 AM Pacific'],
];
function discordCard() {
  const d = DEMO ? {} : LIVE.discord, err = LIVE.discordErr;
  const body = err === 'missing' ? '<p class="note">Run <code>supabase/migrations/20270103000000_discord.sql</code> in the Supabase SQL editor to turn this on.</p>'
    : err ? `<p class="note">Couldn\u2019t load this: ${esc(err)}</p>`
    : !d ? '<p class="note">Loading\u2026</p>'
    : `<ul class="feed">${DISCORD.map(([id, name, what]) => `<li style="display:block">
      <div class="row" style="justify-content:space-between"><span><b>${name}</b><small style="display:block">${what}</small></span>${pill(d[id] ? ['Connected', 'good'] : ['Not set', 'mut'])}</div>
      <form class="row" data-submit="discord-save" data-id="${id}" style="margin-top:8px">
       <input class="sr" name="url" type="password" autocomplete="off" spellcheck="false" placeholder="${d[id] ? 'Paste a new webhook URL to replace it' : 'Paste the channel\u2019s webhook URL'}" aria-label="Webhook URL for ${name}" style="flex:1;min-width:200px">
       <button class="btn sm dark">Save</button>
       ${d[id] ? `<button type="button" class="btn sm" data-act="discord-test" data-id="${id}">Send test</button><button type="button" class="btn sm bad" data-act="discord-clear" data-id="${id}">Disconnect</button>` : ''}
      </form></li>`).join('')}</ul>
     <p class="note" style="margin-top:12px">In Discord: make the channel, then <b>Edit channel \u203a Integrations \u203a Webhooks \u203a New Webhook \u203a Copy Webhook URL</b>, and paste it here. The address is saved in the database and never shown again. Emails in messages are shortened (al\u2022\u2022\u2022@gmail.com). Each channel gets at most 30 messages an hour. <b>#top-fits</b> is set separately, as the GitHub secret <code>DISCORD_WEBHOOK_URL</code>.</p>`;
  return `<div class="card"><h2>Discord</h2><p class="note" style="margin-bottom:12px">Friday Looks posts news to your Discord server as it happens, one channel for each kind.</p>${body}</div>`;
}
V.settings = () => {
  const st = stats(), admins = (LIVE.stats?.users || []).filter(u => u.is_admin);
  return `${head('Settings', 'Who can open the back office, Discord notifications, where its numbers come from, and the demo switch.')}
  <div class="grid c11">
   <div class="card"><h2>Who can get in</h2><p class="note">Only people in the <code>admins</code> table, signed in to the app on this site. Everyone else, signed in or not, gets the site's normal "page not found" page at <code>/admin</code>.</p>
    ${admins.length ? `<ul class="feed" style="margin-top:14px">${admins.map(u => `<li><span class="ico">${ic('user')}</span><span><b>${esc(u.name || u.email)}</b><small>${esc(u.email)}</small></span></li>`).join('')}</ul>` : `<p class="note" style="margin-top:10px">Signed in as ${esc(LIVE.email)}.</p>`}
    <p class="note" style="margin-top:14px">To add someone, run in the Supabase SQL editor: <code>insert into admins (user_id) select id from auth.users where email = 'them@example.com';</code></p></div>
   <div class="card"><h2>Accounts</h2>${st ? `<div class="grid k4" style="grid-template-columns:1fr 1fr">${kpi('Accounts created', fmtN(st.totals.users), `+${fmtN(st.users.filter(u => within(u.created_at, 7)).length)} this week`)}${kpi('Active, 7 days', fmtN(st.users.filter(u => within(u.last_active, 7)).length))}</div><p style="margin-top:14px"><a class="btn" href="#users">${ic('user')}See every account</a></p>` : needStats()}</div>
  </div>
  <div class="grid c11">
   <div class="card"><h2>Demo stats</h2><p class="note">The <b>Demo stats</b> switch at the top right of every page fills the back office with made-up numbers, so you can see how it looks with thousands of people. It changes nothing in the database and stays on in this browser until you turn it off.</p><div class="row" style="margin-top:14px">${demoSwitch()}</div></div>
   <div class="card"><h2>Where the numbers come from</h2><ul class="feed">
    <li><span class="ico">${ic('user')}</span><span><b>Users, App stats, Pro, Overview</b><small>Live from the database through <code>fl_admin_stats</code>, which only admins can call.</small></span></li>
    <li><span class="ico">${ic('mail')}</span><span><b>Launch emails, Brand leads</b><small>The homepage and For brands forms (<code>signups</code> table).</small></span></li>
    <li><span class="ico">${ic('flag')}</span><span><b>Moderation</b><small>Live: fits the automatic check hid and fits people reported (<code>fl_admin_moderation</code>).</small></span></li>
    <li><span class="ico">${ic('mega')}</span><span><b>Campaigns, Affiliate</b><small>Not in the real app yet, so these stay empty unless Demo stats is on.</small></span></li>
   </ul></div>
  </div>
  ${discordCard()}
  <div class="card"><h2>This browser</h2><p class="note">${plural(localSignups().length, 'form entry')} saved in this browser. Demo-mode changes (lead status, paused campaigns, moderation) are saved here too.</p>
   <div class="row" style="margin-top:14px"><button class="btn" data-act="reset-admin">Reset demo changes</button><button class="btn bad" data-act="clear-local">Clear this browser's form entries</button></div></div>`;
};

/* ---------- actions ---------- */
const ACT = {};
ACT['wl-page'] = b => { ui.wlPage += +b.dataset.v; render(); };
ACT['wl-csv'] = () => { csv('fridaylooks-waitlist.csv', [['email', 'source', 'joined', 'mock'], ...allWaitlist().map(s => [s.email, s.source, s.at, s.local || s.real ? 'no' : 'yes'])]); toast('Launch emails exported'); };
ACT['lead-f'] = b => { ui.leadF = b.dataset.v; render(); };
ACT['lead-csv'] = () => { csv('fridaylooks-brand-leads.csv', [['brand', 'name', 'email', 'website', 'interest', 'message', 'received', 'status'], ...allLeads().map(l => [l.brand, l.name, l.email, l.website, l.interest.join(' '), l.message, new Date(l.at).toISOString(), LEAD_STATUS[l.status][0]])]); toast('Leads exported'); };
ACT['lead-open'] = b => {
  const l = allLeads().find(x => x.id === b.dataset.id); if (!l) return;
  openDlg(`<h2>${esc(l.brand)}</h2><div class="fm">
   <p>${esc(l.name) || '<span class="mut">No name given</span>'} · <a href="mailto:${esc(l.email)}">${esc(l.email)}</a></p>
   ${l.website ? `<p class="mut">${esc(l.website)}</p>` : ''}
   <p><span class="mut">Interested in:</span> ${l.interest.map(i => esc(INTEREST[i] || i)).join(', ') || '—'}</p>
   <p style="white-space:pre-wrap">${esc(l.message) || '<span class="mut">No message</span>'}</p>
   <p class="mut xs">Received ${fmtDY(l.at)} · ${LEAD_STATUS[l.status][0]}</p>
   <div class="row"><a class="btn dark" href="mailto:${esc(l.email)}?subject=${encodeURIComponent('Friday Looks partnership')}">${ic('mail')}Reply by email</a><button class="btn" data-act="close">Close</button></div></div>`);
};
ACT['camp-f'] = b => { ui.campF = b.dataset.v; render(); };
const setCamp = (id, status) => { A.camps[id] = status ? {status} : undefined; if (!status) delete A.camps[id]; saveA(); render(); };
ACT['camp-pause'] = b => { setCamp(b.dataset.id, 'paused'); toast('Campaign paused'); };
ACT['camp-resume'] = b => { setCamp(b.dataset.id, null); toast('Campaign resumed'); };
ACT['camp-del'] = b => { A.newCamps = A.newCamps.filter(c => c.id !== b.dataset.id); saveA(); render(); toast('Campaign deleted'); };
ACT['camp-new'] = () => {
  const iso = d => d.toISOString().slice(0, 10);
  openDlg(`<h2>New campaign</h2><form class="fm" data-submit="camp-save">
   <div class="two"><label>Brand<input name="brand" required list="brandlist"><datalist id="brandlist">${[...new Set([...CAMPS0.map(c => c.brand), ...allLeads().filter(l => l.status !== 'lost').map(l => l.brand)])].map(b => `<option value="${esc(b)}">`).join('')}</datalist></label>
   <label>Format<select name="format"><option>Sponsored fit</option><option>Complete the look</option></select></label></div>
   <label>Campaign name<input name="name" required></label>
   <div class="two"><label>Start<input type="date" name="start" value="${iso(TODAY)}" required></label><label>End<input type="date" name="end" value="${iso(ago(-28))}" required></label></div>
   <div class="two"><label>Budget (USD)<input type="number" name="budget" min="100" step="50" value="1500" required></label><label>CPM (USD)<input type="number" name="cpm" min="1" step="0.5" value="12" required></label></div>
   <p class="fstatus mut xs" aria-live="polite"></p>
   <div class="row"><button class="btn dark" type="submit">Create campaign</button><button class="btn" type="button" data-act="close">Cancel</button></div></form>`);
};
const SUBMIT = {};
SUBMIT['camp-save'] = f => {
  const d = Object.fromEntries(new FormData(f));
  if (new Date(d.end) <= new Date(d.start)) { f.querySelector('.fstatus').textContent = 'End date has to be after the start date.'; return; }
  A.newCamps.unshift({id:'n' + Date.now(), brand:d.brand.trim(), name:d.name.trim(), format:d.format, start:new Date(d.start + 'T00:00').toISOString(), end:new Date(d.end + 'T00:00').toISOString(), budget:+d.budget, cpm:+d.cpm, ctr:.02});
  saveA(); closeDlg(); ui.campF = 'all'; render(); toast('Campaign created');
};
ACT['mod-f'] = b => { ui.modF = b.dataset.v; render(); };
ACT.mod = b => { A.mod[b.dataset.id] = b.dataset.v; saveA(); render(); toast(b.dataset.v === 'keep' ? 'Post kept up' : 'Post removed'); };
ACT['mod-live'] = async b => {
  const allow = b.dataset.v === 'allow';
  if (!allow && !(await ask('Remove this fit?', 'It disappears for everyone but its owner, who sees that it was removed.', 'Remove', true))) return;
  const {error} = await sbc.rpc('fl_admin_moderate', {pid:b.dataset.id, decision:b.dataset.v});
  if (error) { toast(`Couldn\u2019t save that: ${error.message}`); return; }
  toast(allow ? 'Fit allowed' : 'Fit removed');
  loadMod();
};
ACT['mod-undo'] = b => { delete A.mod[b.dataset.id]; saveA(); render(); };
ACT['user-toggle'] = b => { const h = b.dataset.id; A.users[h] = !A.users[h]; if (!A.users[h]) delete A.users[h]; saveA(); render(); toast(A.users[h] ? `@${h} suspended` : `@${h} restored`); };
ACT['reset-admin'] = () => { A = blank(); saveA(); render(); toast('Admin changes reset'); };
ACT['clear-local'] = () => { localStorage.removeItem('fl-signups'); render(); toast('Form entries cleared'); };
ACT.close = () => closeDlg();
SUBMIT['discord-save'] = async f => {
  const url = f.url.value.trim(), ch = f.dataset.id;
  if (!url) { f.url.focus(); return; }
  if (DEMO) { toast('Turn Demo stats off to connect Discord'); return; }
  const b = f.querySelector('button'); b.disabled = true;
  const {data, error} = await sbc.rpc('fl_admin_discord_set', {channel:ch, url});
  b.disabled = false;
  if (error) { toast(error.message); return; }
  LIVE.discord = data; render(); toast('Connected. Check Discord for a hello message.');
};
ACT['discord-test'] = async b => {
  b.disabled = true;
  const {data, error} = await sbc.rpc('fl_admin_discord_test', {channel:b.dataset.id});
  b.disabled = false;
  toast(error ? `Couldn\u2019t send: ${error.message}` : data?.ok ? 'Test sent. It shows up in Discord within a few seconds.' : 'Nothing sent: this channel isn\u2019t connected');
};
ACT['discord-clear'] = async b => {
  const name = (DISCORD.find(c => c[0] === b.dataset.id) || [])[1];
  if (!await ask(`Disconnect ${name}?`, 'Friday Looks stops posting there. You can paste the webhook again any time.', 'Disconnect', true)) return;
  const {data, error} = await sbc.rpc('fl_admin_discord_set', {channel:b.dataset.id, url:null});
  if (error) { toast(`Couldn\u2019t save that: ${error.message}`); return; }
  LIVE.discord = data; render(); toast(`${name} disconnected`);
};
const CHANGE = {};
CHANGE['lead-status'] = async s => {
  const live = real() && LIVE.leads.find(l => l.id === s.dataset.id);
  if (live) {
    const {error} = await sbc.rpc('fl_admin_set_status', {signup_id:live.sid, new_status:s.value});
    if (error) { toast('Couldn’t save that. Try again.'); render(); return; }
    live.status = s.value;
  } else { A.leads[s.dataset.id] = s.value; saveA(); }
  render(); toast(`Marked ${LEAD_STATUS[s.value][0].toLowerCase()}`);
};
ACT['admin-signout'] = async () => { await sbc.auth.signOut(); location.replace('app.html'); };
ACT['demo-toggle'] = () => { DEMO = !DEMO; try { localStorage.setItem(DKEY, DEMO ? '1' : '0'); } catch {} ui.wlPage = ui.usersPage = 0; render(); toast(DEMO ? 'Demo stats on' : 'Showing real data'); };
ACT['users-f'] = b => { ui.usersF = b.dataset.v; ui.usersPage = 0; render(); };
ACT['users-page'] = b => { ui.usersPage += +b.dataset.v; render(); };
// Yes/no in the back office's own dialog.
function ask(title, text, ok, danger) {
  return new Promise(res => {
    openDlg(`<h2>${esc(title)}</h2><div class="fm"><p>${esc(text)}</p><div class="row"><button class="btn ${danger ? 'bad' : 'dark'}" data-act="ask-yes">${esc(ok)}</button><button class="btn" data-act="close">Cancel</button></div></div>`);
    const done = v => { dlg.removeEventListener('close', no); res(v); };
    const no = () => done(false);
    dlg.addEventListener('close', no);
    ACT['ask-yes'] = () => { dlg.removeEventListener('close', no); closeDlg(); res(true); };
  });
}
const nameOf = id => { const u = (stats()?.users || []).find(x => x.id === id); return u ? u.name || u.email : 'them'; };
async function setAccess(id, status) {
  const row = access()?.rows.get(id);
  if (DEMO) { if (row) row.status = status; return true; }
  const {data, error} = await sbc.rpc('fl_admin_set_access', {uid:id, new_status:status});
  if (error) { toast(`Couldn\u2019t save that: ${error.message}`); return false; }
  LIVE.access.rows.set(id, {...(row || {id}), status:data?.status || status, decided_at:new Date().toISOString()});
  return true;
}
ACT['acc-set'] = async b => {
  const id = b.dataset.id, v = b.dataset.v, prev = accOf({id}).status;
  if (v === 'declined' && prev === 'approved' && !await ask(`Remove ${nameOf(id)}\u2019s access?`, 'They won\u2019t be able to open the app until you approve them again. Their fits and closet are kept.', 'Remove access', true)) return;
  b.disabled = true;
  if (await setAccess(id, v)) {
    render();
    if (v === 'approved' && prev !== 'approved') toast(await mailApproved(id) ? `${nameOf(id)} is in. We emailed them.` : `${nameOf(id)} is in`);
    else toast(v === 'approved' ? `${nameOf(id)} is in` : prev === 'approved' ? `${nameOf(id)}\u2019s access removed` : `${nameOf(id)} declined`);
  }
  render();
};
ACT.invite = async b => {
  const email = b.dataset.email; b.disabled = true;
  const r = await mailApi({action:'invite', email});
  if (!r.ok) { b.disabled = false; toast(`Couldn\u2019t send: ${r.msg}`); return; }
  const m = invited(); m[email.toLowerCase()] = new Date().toISOString(); try { localStorage.setItem(INVITED_KEY, JSON.stringify(m)); } catch {}
  render(); toast(`Invite sent to ${email}`);
};
ACT['acc-all'] = async b => {
  const list = waiting();
  if (!await ask(`Let all ${list.length} people in?`, 'Each of them can open the app right away. People who came from a friend\u2019s invite link become friends with them.', 'Approve all')) return;
  b.disabled = true;
  let ok = 0, mailed = 0; for (const u of list) if (await setAccess(u.id, 'approved')) { ok++; if (await mailApproved(u.id)) mailed++; }
  toast(`${plural(ok, 'person', 'people')} let in${mailed ? `, ${mailed} emailed` : ''}`); render();
};
ACT['acc-skip'] = async () => {
  const a = access(); if (!a) return;
  const next = !a.skip;
  if (!DEMO) {
    const {data, error} = await sbc.rpc('fl_admin_access_settings', {invites_skip:next});
    if (error) { toast(`Couldn\u2019t save that: ${error.message}`); return; }
    a.skip = !!data?.invites_skip;
  } else a.skip = next;
  render(); toast(a.skip ? 'Invite links now skip the list' : 'Everyone waits for approval now');
};
ACT['users-csv'] = () => {
  const us = stats()?.users || [];
  csv(DEMO ? 'fridaylooks-accounts-DEMO.csv' : 'fridaylooks-accounts.csv', [['name', 'handle', 'email', 'email_confirmed', 'joined', 'last_active', 'sign_in', 'closet_items', 'fits', 'friends', 'ai_calls_30d', 'plan', 'invited_by', 'access', 'note'],
    ...us.map(u => [u.name, u.handle, u.email, u.confirmed ? 'yes' : 'no', u.created_at, u.last_active, (u.providers || []).join(' '), u.items, u.posts, u.friends, u.ai_calls_30d, u.comped ? 'comped' : u.sub_status || 'free', u.invited_by || accOf(u).invited_by, accOf(u).status, accOf(u).note || ''])]);
  toast('Accounts exported');
};

const dlg = $('#dlg');
function openDlg(html) { dlg.innerHTML = html; dlg.showModal(); dlg.querySelector('input,select,textarea,a,button')?.focus(); }
function closeDlg() { dlg.close(); }

document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && ACT[b.dataset.act]) { e.preventDefault(); ACT[b.dataset.act](b); } });
document.addEventListener('change', e => { const s = e.target.closest('[data-change]'); if (s && CHANGE[s.dataset.change]) CHANGE[s.dataset.change](s); });
document.addEventListener('submit', e => { const f = e.target.closest('[data-submit]'); if (f) { e.preventDefault(); SUBMIT[f.dataset.submit](f); } });
document.addEventListener('input', e => {
  const i = e.target.closest('[data-input]'); if (!i) return;
  ui[i.dataset.input] = i.value; ui.wlPage = ui.usersPage = 0;
  const pos = i.selectionStart; render(); const n = document.querySelector(`[data-input="${i.dataset.input}"]`); n.focus(); n.setSelectionRange(pos, pos);
});
document.addEventListener('pointermove', e => { if (e.target.closest?.('.chart')) onChartMove(e); });
document.addEventListener('pointerout', e => { const c = e.target.closest?.('.chart'); if (c && !c.contains(e.relatedTarget)) onChartLeave(e); });
window.addEventListener('storage', e => { if (e.key === 'fl-signups' || e.key === AKEY) { if (e.key === AKEY) A = {...blank(), ...JSON.parse(e.newValue || '{}')}; render(); } });

/* ---------- router ---------- */
const NAV = [['overview', 'Overview', 'home'], ['users', 'Users', 'users'], ['activity', 'App stats', 'chart'], ['waitlist', 'Launch emails', 'mail'], ['leads', 'Brand leads', 'brief'], ['campaigns', 'Campaigns', 'mega'], ['affiliate', 'Affiliate', 'bag'], ['premium', 'Pro', 'spark'], ['moderation', 'Moderation', 'flag'], ['settings', 'Settings', 'gear']];
const route = () => { const r = location.hash.slice(1); return V[r] ? r : 'overview'; };
let last = '';
function render() {
  const r = route();
  const counts = {users:waiting().length, leads:allLeads().filter(l => l.status === 'new').length, moderation:DEMO ? REPORTS0.filter(x => !A.mod[x.id]).length : (LIVE.mod || []).filter(m => m.open).length};
  $('#nav').innerHTML = NAV.map(([id, label, i]) => `<a class="nv" href="#${id}" ${id === r ? 'aria-current="page"' : ''}>${ic(i)}${label}${counts[id] ? `<span class="ct" aria-label="${counts[id]} open">${counts[id]}</span>` : ''}</a>`).join('');
  SERIES.clear(); sid = 0;
  $('#view').innerHTML = V[r]();
  document.title = `${NAV.find(n => n[0] === r)[1]} · Friday Looks back office`;
  const bar = document.getElementById('authBar'); if (bar) bar.innerHTML = authBar();
  if (r !== last) { last = r; window.scrollTo(0, 0); }
}
// Nothing is drawn until the gate says this is a signed-in admin.
gate().then(ok => {
  if (!ok) return notFound();
  document.documentElement.classList.add('fl-ok');
  window.addEventListener('hashchange', render);
  render();
  loadLive();
});
})();
