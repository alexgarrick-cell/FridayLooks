/* Friday Looks back office.
   Waitlist and Brand leads show real signups from Supabase once an admin signs in
   (see supabase/migrations/20261224000000_admin_signups.sql). Everything else, and
   those two pages when signed out, is generated demo data plus anything this
   browser's own forms saved to localStorage ('fl-signups', see js/waitlist.js).
   Admin decisions (lead status, campaign pause, moderation) are kept in
   localStorage under 'fl-admin' so the demo remembers them.
   Sections: helpers · mock data · state · charts · views · actions · router */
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
const plural = (n, w) => `${fmtN(n)} ${w}${n === 1 ? '' : 's'}`;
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
  x:'<path d="M6 6l12 12M18 6 6 18"/>'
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

/* ---------- real signups (Supabase) ---------- */
const CFG = window.FL_CONFIG || {};
const sbc = CFG.supabaseUrl && CFG.supabaseAnonKey && window.supabase ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, {auth:{persistSession:true, autoRefreshToken:true, detectSessionInUrl:true, flowType:'pkce'}}) : null;
// auth: 'off' (no backend) · 'checking' · 'out' · 'notadmin' · 'in' · 'error'
const LIVE = {auth:sbc ? 'checking' : 'off', email:'', err:'', waitlist:[], leads:[], providers:[]};
// Apple and Google sign-in, shown once they're turned on in Supabase. Admin rights follow the account
// (its user id), so they work with any sign-in method connected to it in the app's Settings.
if (sbc) fetch(CFG.supabaseUrl + '/auth/v1/settings', {headers:{apikey:CFG.supabaseAnonKey}}).then(r => r.json())
  .then(j => { LIVE.providers = ['apple', 'google'].filter(p => j.external?.[p]); if (LIVE.auth === 'out') render(); }).catch(() => {});
const real = () => LIVE.auth === 'in';
function fromRows(rows) {
  LIVE.waitlist = rows.filter(r => r.form !== 'brand').map(r => ({email:r.email, source:(r.data && (r.data.source || r.data.page)) || 'Site', at:r.created_at, real:true}));
  LIVE.leads = rows.filter(r => r.form === 'brand').map(r => { const d = r.data || {}; return {id:'s' + r.id, sid:r.id, brand:d.brand || '(no name)', name:d.name || '', email:r.email, website:d.website || '', interest:[].concat(d.interest || []), message:d.message || '', at:new Date(r.created_at), status:r.status || 'new', real:true}; });
}
async function loadLive() {
  if (!sbc) return;
  const {data:{session}} = await sbc.auth.getSession();
  if (/[?&](code|error_description)=/.test(location.search)) {
    const err = new URLSearchParams(location.search).get('error_description');
    history.replaceState(null, '', location.pathname + location.hash);
    if (err) toast(err);
  }
  if (!session) { LIVE.auth = 'out'; render(); return; }
  LIVE.email = session.user.email || '';
  const {data, error} = await sbc.rpc('fl_admin_signups');
  if (error) { LIVE.auth = /not an admin/.test(error.message) ? 'notadmin' : 'error'; LIVE.err = error.message; }
  else { fromRows(data || []); LIVE.auth = 'in'; }
  render();
}
function authBar() {
  const s = LIVE.auth;
  if (s === 'off') return `<b>Demo back office.</b> No backend is set up in js/config.js, so everything here is made up.`;
  if (s === 'checking') return `Checking your sign-in…`;
  if (s === 'out') return `<span><b>Waitlist and Brand leads are demo data until you sign in.</b> Use your Friday Looks app account (it must be listed as an admin).</span>
    <form class="row" data-submit="admin-signin" style="margin-top:8px;flex-wrap:wrap;gap:8px"><input class="sr" type="email" name="email" placeholder="Email" autocomplete="email" required aria-label="Email"><input class="sr" type="password" name="password" placeholder="Password" autocomplete="current-password" required aria-label="Password"><button class="btn sm dark" type="submit">Sign in</button>${LIVE.providers.map(p => `<button class="btn sm" type="button" data-act="admin-oauth" data-v="${p}">Sign in with ${p === 'apple' ? 'Apple' : 'Google'}</button>`).join('')}</form>`;
  const out = `<button class="btn sm" data-act="admin-signout">Sign out</button>`;
  if (s === 'notadmin') return `<span>Signed in as <b>${esc(LIVE.email)}</b>, but this account isn't an admin, so you're seeing demo data. Add it to the <code>admins</code> table (see supabase/migrations/20261224000000_admin_signups.sql).</span> ${out}`;
  if (s === 'error') return `<span>Couldn't load real signups: ${esc(LIVE.err)}</span> ${out}`;
  return `<span><b>Live:</b> Waitlist and Brand leads are real signups (${plural(LIVE.waitlist.length, 'waitlist signup')}, ${plural(LIVE.leads.length, 'brand lead')}). Campaigns, affiliate, Premium and moderation are still demo data. Signed in as ${esc(LIVE.email)}.</span> ${out}`;
}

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
const allCamps = () => [...A.newCamps.map(c => ({...c, isNew:true, start:new Date(c.start), end:new Date(c.end)})), ...CAMPS0].map(campStats);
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
const head = (t, p, actions = '') => `<div class="head"><div><h1>${t}</h1>${p ? `<p>${p}</p>` : ''}</div>${actions ? `<div class="row">${actions}</div>` : ''}</div>`;

const liveDaily = () => Array.from({length:WL_DAYS}, (_, i) => { const date = ago(WL_DAYS - 1 - i), next = +date + DAY; return {date, v:LIVE.waitlist.filter(s => { const t = +new Date(s.at); return t >= +date && t < next; }).length}; });

/* ---------- views ---------- */
const V = {};
const ui = {wlPage:0, wlQ:'', leadF:'open', campF:'all', modF:'open'};

V.overview = () => {
  const wl = allWaitlist(), w7 = wl.filter(s => new Date(s.at) > ago(7)).length, wPrev = wl.filter(s => new Date(s.at) > ago(14) && new Date(s.at) <= ago(7)).length;
  const camps = allCamps(), ad30 = sum(camps, c => c.spend * Math.min(1, 30 / Math.max(1, daysBetween(c.start, TODAY)))), aff30 = sum(AFF, a => a.sales) * AFF_RATE;
  const leads = allLeads(), newLeads = leads.filter(l => l.status === 'new').length, openReports = REPORTS0.filter(r => !A.mod[r.id]).length;
  const ending = camps.filter(c => c.status === 'active' && daysBetween(TODAY, c.end) <= 7);
  const delta = (a, b) => { const p = b ? (a - b) / b * 100 : 0; return `<b class="${p < 0 ? 'neg' : ''}">${p >= 0 ? '+' : ''}${p.toFixed(0)}%</b> vs previous 7 days`; };
  const activity = [
    ...wl.slice(0, 3).map(s => ['mail', `<b>${esc(s.email)}</b> joined the waitlist`, s.at]),
    ...leads.slice(0, 2).map(l => ['brief', `<b>${esc(l.brand)}</b> sent a partner inquiry`, l.at]),
    ...REPORTS0.slice(0, 2).map(r => ['flag', `Post by <b>@${esc(r.handle)}</b> reported: ${esc(r.reason.toLowerCase())}`, r.at])
  ].sort((a, b) => new Date(b[2]) - new Date(a[2])).slice(0, 6);
  return `${head('Overview', `Last updated ${fmtDY(TODAY)}`)}
  <div class="grid k4">
   ${kpi('Waitlist signups', fmtN(wl.length), `+${fmtN(w7)} this week · ${delta(w7, wPrev)}`)}
   ${kpi('Premium MRR', fmt$(MRR), `${fmtN(PREM_SUBS.total)} subscribers`)}
   ${kpi('Ad revenue, 30 days', fmt$(ad30), `${camps.filter(c => c.status === 'active').length} active campaigns`)}
   ${kpi('Affiliate commission, 30 days', fmt$(aff30), `${(AFF_RATE * 100).toFixed(0)}% of ${fmt$(sum(AFF, a => a.sales))} at ${STORE}`)}
  </div>
  <div class="grid c21">
   <div class="card"><h2>Waitlist signups per day <small>last ${WL_DAYS} days</small></h2>${lineChart(real() ? liveDaily() : waitlistDaily, {label:'Signups'})}</div>
   <div class="card"><h2>Needs attention</h2><ul class="feed">
    <li><span class="ico">${ic('brief')}</span><span><a href="#leads">${plural(newLeads, 'new brand lead')}</a><small>Reply within 2 business days</small></span></li>
    <li><span class="ico">${ic('flag')}</span><span><a href="#moderation">${plural(openReports, 'report')} to review</a><small>Oldest from ${openReports ? fmtD(REPORTS0.filter(r => !A.mod[r.id]).at(-1).at) : '—'}</small></span></li>
    ${ending.map(c => `<li><span class="ico">${ic('mega')}</span><span><a href="#campaigns">${esc(c.brand)}: ${esc(c.name)}</a><small>Ends ${fmtD(c.end)}. Ask about renewing.</small></span></li>`).join('')}
   </ul></div>
  </div>
  <div class="grid c11">
   <div class="card"><h2>Revenue by source <small>last 30 days</small></h2>${hbars([['Sponsored fits and placements', ad30], ['Premium subscriptions', MRR], ['Affiliate commission', aff30]])}</div>
   <div class="card"><h2>Recent activity</h2><ul class="feed">${activity.map(([i, t, at]) => `<li><span class="ico">${ic(i)}</span><span>${t}<small>${fmtD(at)}</small></span></li>`).join('')}</ul></div>
  </div>`;
};

V.waitlist = () => {
  const all = allWaitlist(), q = ui.wlQ.trim().toLowerCase(), rows = q ? all.filter(s => s.email.toLowerCase().includes(q) || s.source.toLowerCase().includes(q)) : all;
  const per = 25, pages = Math.max(1, Math.ceil(rows.length / per)); ui.wlPage = Math.min(ui.wlPage, pages - 1);
  const bySrc = {}; all.forEach(s => { const k = s.local ? 'This browser' : s.source; bySrc[k] = (bySrc[k] || 0) + 1; });
  const loc = all.filter(s => s.local).length;
  return `${head('Waitlist', `${fmtN(all.length)} people are waiting for the app${loc ? `, ${loc} of them from this browser` : ''}.`, `<button class="btn" data-act="wl-csv">${ic('dl')}Export CSV</button>`)}
  <div class="grid c21">
   <div class="card"><h2>Signups</h2>
    <div class="row" style="margin-bottom:12px"><input class="sr" type="search" placeholder="Search email or source" value="${esc(ui.wlQ)}" data-input="wlQ" aria-label="Search waitlist" style="flex:1;max-width:340px"><span class="mut xs">${plural(rows.length, 'result')}</span></div>
    <div class="tw"><table><thead><tr><th>Email</th><th>Source</th><th class="n">Joined</th></tr></thead><tbody>
    ${rows.slice(ui.wlPage * per, ui.wlPage * per + per).map(s => `<tr><td>${esc(s.email)}</td><td>${s.local ? '<span class="pill local">This browser</span>' : esc(s.source)}</td><td class="n">${fmtD(s.at)}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">No matches</td></tr>'}
    </tbody></table></div>
    <div class="pg"><span>Page ${ui.wlPage + 1} of ${pages}</span><span class="row"><button class="btn sm" data-act="wl-page" data-v="-1" ${ui.wlPage === 0 ? 'disabled' : ''}>Previous</button><button class="btn sm" data-act="wl-page" data-v="1" ${ui.wlPage >= pages - 1 ? 'disabled' : ''}>Next</button></span></div>
   </div>
   <div class="card"><h2>Where they came from</h2>${hbars(Object.entries(bySrc).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v, fmtN]))}
    <p class="mut xs" style="margin-top:16px">${real() ? 'Source is the form they used on the site.' : 'Demo data: these people and sources are made up. Sign in as an admin to see real signups.'}</p></div>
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
  return `${head('Campaigns', 'Sponsored fits in the feed and Complete the look placements.', `<button class="btn dark" data-act="camp-new">${ic('plus')}New campaign</button>`)}
  <div class="grid k4">${kpi('Impressions', fmtN(imp))}${kpi('Clicks', fmtN(clk))}${kpi('Click-through rate', pct(clk, imp).toFixed(2) + '%')}${kpi('Booked spend', fmt$(sum(all, c => c.spend)), `of ${fmt$(sum(all, c => c.budget))} total budgets`)}</div>
  <div class="card"><h2>All campaigns <span class="seg" role="group" aria-label="Filter">${['all', 'active', 'paused', 'scheduled', 'ended'].map(f => `<button data-act="camp-f" data-v="${f}" aria-pressed="${ui.campF === f}">${f[0].toUpperCase() + f.slice(1)}</button>`).join('')}</span></h2>
  <div class="tw"><table><thead><tr><th>Campaign</th><th>Format</th><th>Status</th><th>Dates</th><th class="n">Impressions</th><th class="n">Clicks</th><th class="n">CTR</th><th class="n">Spend / budget</th><th></th></tr></thead><tbody>
  ${rows.map(c => `<tr><td><b>${esc(c.name)}</b><span class="s">${esc(c.brand)}</span></td><td>${esc(c.format)}</td><td>${pill(CAMP_STATUS[c.status])}</td><td class="xs">${fmtD(c.start)} – ${fmtD(c.end)}</td>
   <td class="n">${fmtN(c.impressions)}</td><td class="n">${fmtN(c.clicks)}</td><td class="n">${c.impressions ? pct(c.clicks, c.impressions).toFixed(2) + '%' : '—'}</td><td class="n">${fmt$(c.spend)} <span class="mut">/ ${fmt$(c.budget)}</span></td>
   <td class="n">${c.status === 'active' ? `<button class="btn sm" data-act="camp-pause" data-id="${c.id}">Pause</button>` : c.status === 'paused' ? `<button class="btn sm" data-act="camp-resume" data-id="${c.id}">Resume</button>` : c.isNew ? `<button class="btn sm bad" data-act="camp-del" data-id="${c.id}">Delete</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="9" class="empty">No campaigns here</td></tr>'}
  </tbody></table></div></div>`;
};

V.affiliate = () => {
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
  const me = appState()?.premium;
  const subs = me ? [{email:'You (this browser’s app)', plan:me.plan, started:new Date(me.since), status:daysBetween(me.since, TODAY) < 7 ? 'trial' : 'active', local:true}, ...PREM_SUBS.sample] : PREM_SUBS.sample;
  const ST = {trial:['Trial','warn'], active:['Active','good'], canceled:['Canceled','mut']};
  return `${head('Premium', '$3.99 a month or $29.99 a year, with a 7-day free trial.')}
  <div class="grid k4">${kpi('Subscribers', fmtN(PREM_SUBS.total), `${fmtN(premSplit.trial)} in free trial`)}${kpi('MRR', fmt$(MRR), `ARR ${fmt$(MRR * 12)}`)}${kpi('Yearly / monthly', `${fmtN(premSplit.year)} / ${fmtN(premSplit.month)}`, `${pct(premSplit.year, PREM_SUBS.total).toFixed(0)}% chose yearly`)}${kpi('Canceled, 30 days', fmtN(premSplit.churn30), `${pct(premSplit.churn30, PREM_SUBS.total).toFixed(1)}% churn`)}</div>
  <div class="grid c11">
   <div class="card"><h2>Paying subscribers by week</h2>${barChart(premWeekly, {label:'Subscribers'})}</div>
   <div class="card"><h2>Recent subscribers</h2><div class="tw"><table><thead><tr><th>Account</th><th>Plan</th><th>Status</th></tr></thead><tbody>
   ${subs.slice(0, 10).map(s => `<tr><td>${esc(s.email)}${s.local ? ' <span class="pill local">This browser</span>' : ''}<span class="s">Since ${fmtD(s.started)}</span></td><td>${s.plan === 'year' ? 'Yearly' : 'Monthly'}</td><td>${pill(ST[s.status])}</td></tr>`).join('')}
   </tbody></table></div></div>
  </div>`;
};

V.moderation = () => {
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

V.settings = () => `${head('Settings', 'Where data comes from, and what it takes to go live.')}
  <div class="grid c11">
   <div class="card"><h2>Form collection</h2><p id="fsStatus" class="mut">${sbc ? `${pill(['Connected', 'good'])} The homepage waitlist and the For brands form save to the Supabase <code>signups</code> table. Visitors can add a row but can't read any.` : 'Checking js/waitlist.js…'}</p>
    <p class="mut" style="margin-top:10px">${sbc ? 'Admins (people in the <code>admins</code> table) see them on the Waitlist and Brand leads pages after signing in.' : 'With a Formspree id, real signups are emailed to you and listed in the Formspree dashboard. This page can\'t read them from there without a server, so it only shows what this browser saved.'}</p></div>
   <div class="card"><h2>Demo data</h2><p class="mut">${plural(localSignups().length, 'form entry')} saved in this browser. Admin changes (lead status, paused campaigns, moderation) are saved here too.</p>
    <div class="row" style="margin-top:14px"><button class="btn" data-act="reset-admin">Reset admin changes</button><button class="btn bad" data-act="clear-local">Clear this browser's form entries</button></div></div>
  </div>
  <div class="card"><h2>Before this holds real data</h2><ul class="feed">
   <li><span class="ico">1</span><span><b>Real login.</b> This is a public static page, so anyone with the URL can open it. Put admin behind a backend with auth (for example Supabase, Firebase or a small server) before it shows real emails.</span></li>
   <li><span class="ico">2</span><span><b>A database for signups and leads.</b> Point the forms at it (or sync from Formspree) so this page can list every signup, not just this browser's.</span></li>
   <li><span class="ico">3</span><span><b>Payments.</b> Premium needs Stripe Billing; MRR, trials and churn would come from its API.</span></li>
   <li><span class="ico">4</span><span><b>Ad and affiliate tracking.</b> Log impressions and Shop it clicks from the app, and import affiliate reports from the store's network.</span></li>
  </ul></div>`;

/* ---------- actions ---------- */
const ACT = {};
ACT['wl-page'] = b => { ui.wlPage += +b.dataset.v; render(); };
ACT['wl-csv'] = () => { csv('fridaylooks-waitlist.csv', [['email', 'source', 'joined', 'mock'], ...allWaitlist().map(s => [s.email, s.source, s.at, s.local || s.real ? 'no' : 'yes'])]); toast('Waitlist exported'); };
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
ACT['mod-undo'] = b => { delete A.mod[b.dataset.id]; saveA(); render(); };
ACT['user-toggle'] = b => { const h = b.dataset.id; A.users[h] = !A.users[h]; if (!A.users[h]) delete A.users[h]; saveA(); render(); toast(A.users[h] ? `@${h} suspended` : `@${h} restored`); };
ACT['reset-admin'] = () => { A = blank(); saveA(); render(); toast('Admin changes reset'); };
ACT['clear-local'] = () => { localStorage.removeItem('fl-signups'); render(); toast('Form entries cleared'); };
ACT.close = () => closeDlg();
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
ACT['admin-signout'] = async () => { await sbc.auth.signOut(); LIVE.auth = 'out'; LIVE.waitlist = []; LIVE.leads = []; render(); };
ACT['admin-oauth'] = async b => {
  const {error} = await sbc.auth.signInWithOAuth({provider:b.dataset.v, options:{redirectTo:location.origin + location.pathname}});
  if (error) toast(error.message);
};
SUBMIT['admin-signin'] = async f => {
  const b = f.querySelector('button'); b.disabled = true;
  const {error} = await sbc.auth.signInWithPassword({email:f.email.value.trim(), password:f.password.value});
  b.disabled = false;
  if (error) { toast(error.message); return; }
  LIVE.auth = 'checking'; render(); loadLive();
};

const dlg = $('#dlg');
function openDlg(html) { dlg.innerHTML = html; dlg.showModal(); dlg.querySelector('input,select,textarea,a,button')?.focus(); }
function closeDlg() { dlg.close(); }

document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && ACT[b.dataset.act]) { e.preventDefault(); ACT[b.dataset.act](b); } });
document.addEventListener('change', e => { const s = e.target.closest('[data-change]'); if (s && CHANGE[s.dataset.change]) CHANGE[s.dataset.change](s); });
document.addEventListener('submit', e => { const f = e.target.closest('[data-submit]'); if (f) { e.preventDefault(); SUBMIT[f.dataset.submit](f); } });
document.addEventListener('input', e => {
  const i = e.target.closest('[data-input]'); if (!i) return;
  ui[i.dataset.input] = i.value; ui.wlPage = 0;
  const pos = i.selectionStart; render(); const n = document.querySelector(`[data-input="${i.dataset.input}"]`); n.focus(); n.setSelectionRange(pos, pos);
});
document.addEventListener('pointermove', e => { if (e.target.closest?.('.chart')) onChartMove(e); });
document.addEventListener('pointerout', e => { const c = e.target.closest?.('.chart'); if (c && !c.contains(e.relatedTarget)) onChartLeave(e); });
window.addEventListener('storage', e => { if (e.key === 'fl-signups' || e.key === AKEY) { if (e.key === AKEY) A = {...blank(), ...JSON.parse(e.newValue || '{}')}; render(); } });

/* ---------- router ---------- */
const NAV = [['overview', 'Overview', 'home'], ['waitlist', 'Waitlist', 'mail'], ['leads', 'Brand leads', 'brief'], ['campaigns', 'Campaigns', 'mega'], ['affiliate', 'Affiliate', 'bag'], ['premium', 'Premium', 'spark'], ['moderation', 'Moderation', 'flag'], ['settings', 'Settings', 'gear']];
const route = () => { const r = location.hash.slice(1); return V[r] ? r : 'overview'; };
let last = '';
function render() {
  const r = route();
  const counts = {leads:allLeads().filter(l => l.status === 'new').length, moderation:REPORTS0.filter(x => !A.mod[x.id]).length};
  $('#nav').innerHTML = NAV.map(([id, label, i]) => `<a class="nv" href="#${id}" ${id === r ? 'aria-current="page"' : ''}>${ic(i)}${label}${counts[id] ? `<span class="ct" aria-label="${counts[id]} open">${counts[id]}</span>` : ''}</a>`).join('');
  SERIES.clear(); sid = 0;
  $('#view').innerHTML = V[r]();
  document.title = `${NAV.find(n => n[0] === r)[1]} · Friday Looks back office`;
  if (r === 'settings' && !sbc) checkFormspree();
  const bar = document.getElementById('authBar'); if (bar) bar.innerHTML = authBar();
  if (r !== last) { last = r; window.scrollTo(0, 0); }
}
async function checkFormspree() {
  const el = $('#fsStatus'); if (!el) return;
  try {
    const t = await (await fetch('js/waitlist.js', {cache:'no-store'})).text(), id = (t.match(/FORMSPREE_ID\s*=\s*'([^']*)'/) || [])[1];
    el.innerHTML = id ? `${pill(['Connected', 'good'])} Forms send to Formspree form <code>${esc(id)}</code>.` : `${pill(['Not connected', 'warn'])} <code>FORMSPREE_ID</code> in <code>js/waitlist.js</code> is empty, so signups only stay in each visitor's browser.`;
  } catch { el.textContent = 'Couldn’t read js/waitlist.js.'; }
}
window.addEventListener('hashchange', render);
render();
loadLive();
})();
