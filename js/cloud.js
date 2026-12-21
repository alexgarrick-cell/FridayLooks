/* Friday Looks cloud adapter: sign-in, database sync, photo storage, AI and weather.
   Loaded before app.js. When js/config.js has no Supabase settings, window.FLCloud
   stays null and the app runs as a local demo.

   The app keeps one state object (S) and calls save() after every change. Here,
   save() becomes a diff against the last copy the server confirmed: new records are
   inserted, changed ones updated and removed ones deleted, one table per collection.
   The database privacy rules decide what each person may read and write. */
(() => {
'use strict';
const cfg = window.FL_CONFIG || {};
// app.html?demo opens the sample-data demo even when a backend is configured.
if (!cfg.supabaseUrl || !cfg.supabaseAnonKey || !window.supabase || /[?&]demo\b/.test(location.search)) { window.FLCloud = null; return; }

const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
  auth: {persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce'}
});
const BUCKET = 'photos';
let me = null;           // signed-in user id
let user = null;         // signed-in auth user
let snap = new Map();    // collection -> Map(id -> {json, del})
let privSnap = '';
let timer = null, flushing = null, dirtyAt = 0, onError = () => {};
const fails = new Map();

// What the browser may write. ins/upd/del get (row, S) and say whether this person may do it.
const own = k => r => r[k] === me;
const postMine = (S, id) => S.posts.some(p => p.id === id && p.authorId === me);
const C = {
  users:         {table: 'profiles',      ins: () => false, upd: r => r.id === me, del: () => false},
  friendships:   {table: 'friendships',   ins: own('a'), upd: r => r.a === me || r.b === me, del: r => r.a === me || r.b === me},
  // Followers (20270104000000_followers.sql): you add your own follows; either side can remove one.
  follows:       {table: 'follows',       ins: own('follower'), upd: () => false, del: r => r.follower === me || r.followee === me},
  items:         {table: 'items',         ins: own('ownerId'), upd: own('ownerId'), del: own('ownerId')},
  posts:         {table: 'posts',         ins: own('authorId'), upd: own('authorId'), del: own('authorId')},
  tags:          {table: 'tags',          ins: (r, S) => postMine(S, r.postId), upd: (r, S) => postMine(S, r.postId), del: (r, S) => postMine(S, r.postId)},
  reactions:     {table: 'reactions',     key: r => r.postId + ':' + r.userId, ins: own('userId'), upd: () => false, del: (r, S) => r.userId === me || postMine(S, r.postId)},
  comments:      {table: 'comments',      ins: own('userId'), upd: own('userId'), del: (r, S) => r.userId === me || postMine(S, r.postId)},
  // Comment likes (20270105000000_comment_likes_replies.sql). Deleting a comment clears its likes on the server.
  commentLikes:  {table: 'comment_likes', key: r => r.commentId + ':' + r.userId, ins: own('userId'), upd: () => false, del: (r, S) => r.userId === me || postMine(S, r.postId)},
  notifications: {table: 'notifications', ins: r => r.type === 'reminder', upd: () => true, del: () => true},
  suggestions:   {table: 'suggestions',   ins: () => true, upd: () => true, del: () => true}
};
const ORDER = ['users', 'friendships', 'follows', 'items', 'posts', 'tags', 'reactions', 'comments', 'commentLikes', 'notifications', 'suggestions'];
const PRIV = ['saved', 'inspo', 'remDismissed', 'hiddenAds', 'adLikes', 'premium', 'weatherLoc', 'aiIdeas', 'todayFit', 'planner', 'trips', 'styleDna', 'gsHidden'];
const keyOf = (c, r) => (C[c].key ? C[c].key(r) : r.id);
const privOf = S => JSON.stringify(Object.fromEntries(PRIV.map(k => [k, S[k] ?? null])));

function snapshot(S) {
  snap = new Map(ORDER.map(c => [c, new Map((S[c] || []).map(r => [keyOf(c, r), {json: JSON.stringify(r), del: C[c].del(r, S)}]))]));
  privSnap = privOf(S);
}

async function all(q) {
  const {data, error} = await q;
  if (error) throw error;
  return data || [];
}

/* ---------- load ---------- */
async function load() {
  const t = name => sb.from(name).select('id,data');
  const [friendships, items, posts, tags, reactions, comments, notifications, suggestions, priv, follows, commentLikes] = await Promise.all([
    all(t('friendships')), all(t('items')),
    all(t('posts').order('created_at', {ascending: false}).limit(2000)),
    all(t('tags')), all(t('reactions')),
    all(t('comments').order('created_at', {ascending: true}).limit(5000)),
    all(t('notifications').order('created_at', {ascending: false}).limit(200)),
    all(t('suggestions')),
    all(sb.from('private_state').select('data').eq('id', me)),
    // Empty until the followers migration runs.
    sb.from('follows').select('id,data').limit(5000).then(r => r.data || [], () => []),
    // Empty until the comment likes migration runs.
    sb.from('comment_likes').select('id,data').limit(10000).then(r => r.data || [], () => [])
  ]);
  const d = rows => rows.map(r => r.data);
  const S = {v: 1, friendships: d(friendships), items: d(items), posts: d(posts), tags: d(tags), reactions: d(reactions),
    comments: d(comments), notifications: d(notifications), suggestions: d(suggestions), follows: d(follows), commentLikes: d(commentLikes)};
  // Profiles for everyone this person can see something from.
  const ids = new Set([me]);
  S.friendships.forEach(f => { ids.add(f.a); ids.add(f.b); });
  S.follows.forEach(f => { ids.add(f.follower); ids.add(f.followee); });
  S.posts.forEach(p => ids.add(p.authorId));
  S.comments.forEach(c => ids.add(c.userId));
  S.reactions.forEach(r => ids.add(r.userId));
  S.commentLikes.forEach(r => ids.add(r.userId));
  S.notifications.forEach(n => n.userId && ids.add(n.userId));
  const list = [...ids].filter(Boolean), users = [];
  for (let i = 0; i < list.length; i += 150) users.push(...d(await all(sb.from('profiles').select('id,data').in('id', list.slice(i, i + 150)))));
  if (!users.some(u => u.id === me)) {
    // The sign-up trigger normally creates this; make one if it is missing.
    const base = (user.email || 'me').split('@')[0].toLowerCase().replace(/[^a-z0-9._]/g, '').slice(0, 14).padEnd(3, 'x');
    const mine = {id: me, name: (user.user_metadata?.name || base).slice(0, 30), handle: base + Math.floor(1000 + Math.random() * 9000), bio: '', color: '#F2CC6B',
      defaultAudience: 'friends', shareWear: false, shareOwned: false, showFriends: true, allowRequests: true, reminderOn: false, reminderTime: '08:00',
      aiSuggest: true, productLookup: true, onboarded: false};
    const {error} = await sb.from('profiles').insert({id: me, data: mine});
    if (error) throw error;
    users.push(mine);
  }
  S.users = users;
  // Background checks and reports (20270102000000_moderation.sql). Read-only here: they never sync back.
  // Before that migration runs, both are just empty.
  const [mod, mine] = await Promise.all([
    sb.from('moderation').select('post_id,status,reason').neq('status', 'ok').limit(2000).then(r => r.data || [], () => []),
    sb.from('reports').select('post_id').limit(2000).then(r => r.data || [], () => [])
  ]);
  S.mod = Object.fromEntries(mod.map(m => [m.post_id, {status: m.status, reason: m.reason || ''}]));
  S.reported = mine.map(r => r.post_id);
  Object.assign(S, {saved: [], inspo: [], remDismissed: '', hiddenAds: [], adLikes: [], premium: false, weatherLoc: null, aiIdeas: null, todayFit: null, planner: null, trips: [], styleDna: null, gsHidden: false}, priv[0]?.data || {});
  return S; // call adopt(S) once this copy becomes the app's state
}
async function handleTaken(h) {
  const rows = await all(sb.from('profiles').select('id').eq('handle', h.toLowerCase()).neq('id', me).limit(1));
  return rows.length > 0;
}

/* ---------- sync ---------- */
function queue(S) {
  dirtyAt = Date.now();
  clearTimeout(timer);
  timer = setTimeout(() => flush(S), 350);
}
async function flush(S) {
  clearTimeout(timer);
  if (flushing) { await flushing; }
  flushing = doFlush(S).finally(() => { flushing = null; });
  return flushing;
}
const failed = (id, e) => {
  const n = (fails.get(id) || 0) + 1; fails.set(id, n);
  console.warn('Friday Looks sync', id, e);
  return n >= 3; // give up on this change after three tries
};
async function doFlush(S) {
  let problem = null;
  const ops = [];
  for (const c of ORDER) {
    const before = snap.get(c) || new Map(), cur = new Map((S[c] || []).map(r => [keyOf(c, r), r]));
    const ins = [], upd = [];
    for (const [id, r] of cur) {
      const json = JSON.stringify(r), old = before.get(id);
      if (!old) { if (C[c].ins(r, S)) ins.push([id, r, json]); else before.set(id, {json, del: false}); }
      else if (old.json !== json) { if (C[c].upd(r, S)) upd.push([id, r, json]); else old.json = json; }
    }
    const dels = [...before].filter(([id]) => !cur.has(id));
    ops.push({c, ins, upd, dels, before});
  }
  const table = c => sb.from(C[c].table);
  // Inserts and updates in dependency order (fits before their tags), deletes in reverse.
  for (const {c, ins, upd, before} of ops) {
    if (ins.length) {
      const {error} = await table(c).insert(ins.map(([id, r]) => ({id, data: r})));
      if (!error) ins.forEach(([id, r, json]) => before.set(id, {json, del: C[c].del(r, S)}));
      else for (const [id, r, json] of ins) {
        const {error: e} = await table(c).insert({id, data: r});
        if (!e || e.code === '23505' || failed(c + id, e)) { before.set(id, {json, del: C[c].del(r, S)}); if (e && e.code !== '23505') problem = e; }
        else problem = e;
      }
    }
    for (const [id, r, json] of upd) {
      const {error: e} = await table(c).update({data: r}).eq('id', id);
      if (!e || failed(c + id, e)) { before.get(id).json = json; if (e) problem = e; }
      else problem = e;
    }
  }
  for (const {c, dels, before} of [...ops].reverse()) {
    const ids = dels.filter(([, s]) => s.del).map(([id]) => id);
    dels.filter(([, s]) => !s.del).forEach(([id]) => before.delete(id));
    if (!ids.length) continue;
    const {error} = await table(c).delete().in('id', ids);
    if (!error || failed(c + ids.join(), error)) ids.forEach(id => before.delete(id));
    if (error) problem = error;
  }
  const p = privOf(S);
  if (p !== privSnap) {
    const {error} = await sb.from('private_state').upsert({id: me, data: JSON.parse(p)});
    if (!error || failed('private', error)) privSnap = p;
    if (error) problem = error;
  }
  if (problem) { onError(problem); clearTimeout(timer); timer = setTimeout(() => flush(S), 4000); }
  return !problem;
}
const pending = () => !!flushing || !!timer;

/* ---------- photos ---------- */
async function upload(blob, name) {
  const path = `${me}/${name}.jpg`;
  const {error} = await sb.storage.from(BUCKET).upload(path, blob, {contentType: 'image/jpeg', upsert: true, cacheControl: '31536000'});
  if (error) throw error;
  return 'sb:' + path;
}
async function sign(refs) {
  const out = new Map(), paths = refs.map(r => r.slice(3));
  for (let i = 0; i < paths.length; i += 100) {
    const {data, error} = await sb.storage.from(BUCKET).createSignedUrls(paths.slice(i, i + 100), 6 * 3600);
    if (error) { console.warn('Friday Looks photos', error); continue; }
    (data || []).forEach(d => { if (d.signedUrl) out.set('sb:' + d.path, d.signedUrl); });
  }
  return out;
}
async function remove(refs) {
  const paths = refs.filter(r => r && r.startsWith('sb:' + me + '/')).map(r => r.slice(3));
  if (paths.length) await sb.storage.from(BUCKET).remove(paths);
}

/* ---------- people ---------- */
async function searchPeople(q) {
  const s = q.trim().replace(/^@/, '').replace(/[%*,()":\\]/g, '');
  if (s.length < 2) return [];
  const rows = await all(sb.from('profiles').select('id,data').or(`handle.ilike.*${s}*,data->>name.ilike.*${s}*`).limit(25));
  return rows.map(r => r.data);
}

/* ---------- invite links and people you may know (see 20261226000000_import_invites.sql) ---------- */
async function rpc(name, args = {}) {
  const {data, error} = await sb.rpc(name, args);
  if (error) throw error;
  return data;
}
const invites = {
  mine: reset => rpc('fl_my_invite', {reset: !!reset}),   // your invite code (reset: a new one, old links stop working)
  preview: code => rpc('fl_invite_preview', {c: code}),     // {name, handle, color} of who sent it, or null. Works signed out.
  use: code => rpc('fl_use_invite', {c: code}),             // {ok, why, friend, already}
  // The code saved at sign-up (so a confirmation link opened in another browser still connects you).
  get saved() { return user?.user_metadata?.invite || ''; },
  clearSaved: () => sb.auth.updateUser({data: {invite: null}}).catch(() => {})
};
// Invite-only (20261231000000_invite_only.sql): new accounts wait until an admin lets them in.
// mine() is {status: 'pending' | 'approved' | 'declined', note, since, invitedBy}, or null before that
// migration runs (then everyone is in).
const access = {
  mine: () => rpc('fl_my_access').catch(e => { if (e.code === 'PGRST202') return null; throw e; }), // PGRST202: function not made yet
  apply: note => rpc('fl_apply', {note})
};
async function suggestedPeople() {
  return (await rpc('fl_suggested_friends')).map(r => ({user: r.data, mutual: r.mutual}));
}

/* ---------- AI and Pro (Edge Functions `ai` and `pro`) ---------- */
// Errors carry the server's message, plus code ('pro', 'scans', 'daily'...) and HTTP status.
async function invoke(fn, action, body) {
  const {data, error} = await sb.functions.invoke(fn, {body: {action, ...body}});
  if (error) {
    let msg = fn === 'ai' ? 'The AI couldn\u2019t be reached. Try again in a minute.' : 'Friday Looks couldn\u2019t be reached. Try again in a minute.', code = '', status = error.context?.status || 0;
    try { const j = await error.context.json(); if (j?.error) msg = j.error; code = j?.code || ''; } catch (e) { /* not JSON */ }
    throw Object.assign(new Error(msg), {code, status});
  }
  return data;
}
const ai = (action, body) => invoke('ai', action, body);
const pro = (action, body = {}) => invoke('pro', action, body);

/* ---------- weather (Open-Meteo, free, no key) ---------- */
const SKY = c => c === 0 ? 'Sunny' : c <= 2 ? 'Partly cloudy' : c === 3 ? 'Cloudy' : c <= 48 ? 'Fog' : c <= 57 ? 'Drizzle' : c <= 67 ? 'Rain' : c <= 77 ? 'Snow' : c <= 82 ? 'Showers' : c <= 86 ? 'Snow showers' : 'Storms';
// Seven days from today, or the days from start to end (each YYYY-MM-DD, at most 16 days ahead).
async function forecast(lat, lon, start, end) {
  const span = start && end ? `&start_date=${start}&end_date=${end}` : '&forecast_days=7';
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&daily=temperature_2m_max,temperature_2m_min,weather_code&temperature_unit=fahrenheit&timezone=auto${span}`;
  const r = await fetch(u);
  if (!r.ok) throw new Error('Weather is unavailable right now.');
  const j = await r.json(), d = j.daily;
  return d.time.map((date, i) => ({date, hi: Math.round(d.temperature_2m_max[i]), lo: Math.round(d.temperature_2m_min[i]), sky: SKY(d.weather_code[i])}))
    .filter(x => Number.isFinite(x.hi));
}
// Usual weather for dates beyond the forecast: the same dates in each of the last 3 years
// (Open-Meteo historical archive, free, no key), averaged. Sky is the most common one.
async function typical(lat, lon, start, end) {
  const shift = (ymd, y) => { const [Y, M, D] = ymd.split('-').map(Number); const d = new Date(Date.UTC(Y - y, M - 1, Math.min(D, M === 2 ? 28 : D))); return d.toISOString().slice(0, 10); };
  const n = Math.round((Date.parse(end) - Date.parse(start)) / 864e5) + 1;
  const recent = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10); // the archive runs a few days behind
  let base = 1; while (shift(end, base) > recent) base++;
  const years = await Promise.all([base, base + 1, base + 2].map(async y => {
    const u = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&start_date=${shift(start, y)}&end_date=${shift(end, y)}&daily=temperature_2m_max,temperature_2m_min,weather_code&temperature_unit=fahrenheit&timezone=auto`;
    const r = await fetch(u).catch(() => null);
    return r?.ok ? (await r.json()).daily : null;
  }));
  const got = years.filter(d => d?.time?.length);
  if (!got.length) return [];
  return [...Array(n)].map((_, i) => {
    const date = new Date(Date.parse(start) + i * 864e5).toISOString().slice(0, 10);
    const hi = got.map(d => d.temperature_2m_max[i]).filter(Number.isFinite), lo = got.map(d => d.temperature_2m_min[i]).filter(Number.isFinite);
    const skies = got.map(d => d.weather_code[i]).filter(Number.isFinite).map(SKY);
    const sky = skies.sort((a, b) => skies.filter(x => x === b).length - skies.filter(x => x === a).length)[0] || '';
    const avg = a => Math.round(a.reduce((x, y) => x + y, 0) / a.length);
    return hi.length ? {date, hi: avg(hi), lo: lo.length ? avg(lo) : avg(hi) - 10, sky, typical: true} : null;
  }).filter(Boolean);
}
// Place search for trips (Open-Meteo geocoding, free, no key).
async function places(q) {
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q.trim().slice(0, 80))}&count=6&language=en&format=json`);
  if (!r.ok) throw new Error('Place search is unavailable right now.');
  const j = await r.json();
  return (j.results || []).map(p => ({name: p.name, area: [p.admin1, p.country].filter(Boolean).join(', '), lat: +p.latitude.toFixed(2), lon: +p.longitude.toFixed(2)}));
}

/* ---------- auth ---------- */
const here = () => location.origin + location.pathname;
const auth = {
  session: async () => (await sb.auth.getSession()).data.session,
  signUp: (email, password, meta) => sb.auth.signUp({email, password, options: {data: meta, emailRedirectTo: here()}}),
  signIn: (email, password) => sb.auth.signInWithPassword({email, password}),
  forgot: email => sb.auth.resetPasswordForEmail(email, {redirectTo: here()}),
  setPassword: password => sb.auth.updateUser({password}),
  signOut: () => sb.auth.signOut(),
  // Apple and Google. Which ones are on is read from Supabase (Authentication > Providers), so the buttons
  // appear by themselves once a provider is turned on there.
  providers: async () => {
    try {
      const r = await fetch(cfg.supabaseUrl + '/auth/v1/settings', {headers: {apikey: cfg.supabaseAnonKey}});
      const ext = (await r.json()).external || {};
      return ['apple', 'google'].filter(p => ext[p]);
    } catch { return []; }
  },
  oauth: provider => sb.auth.signInWithOAuth({provider, options: {redirectTo: here()}}),
  // Adds Apple or Google to the account you're signed in to (same user id, so admin rights and data stay).
  // Needs Authentication > Sign In / Providers > "Allow manual linking" on in Supabase.
  link: provider => sb.auth.linkIdentity({provider, options: {redirectTo: here() + '#settings'}}),
  unlink: async identity => { const r = await sb.auth.unlinkIdentity(identity); await refreshUser(); return r; },
  // Checks the current password before a change. Signing in again also counts as a recent sign-in,
  // which Supabase's "Secure password change" setting asks for.
  checkPassword: password => sb.auth.signInWithPassword({email: user?.email || '', password}),
  changePassword: async password => { const r = await sb.auth.updateUser({password}); if (r.data?.user) user = r.data.user; return r; },
  refreshUser: () => refreshUser(),
  // Two-step sign-in with an authenticator app (TOTP). Admins who turn it on must use it for the back office.
  mfa: {
    // true when this account has an authenticator app but this session hasn't passed the code yet
    needsCode: async () => {
      const {data, error} = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
      return !error && data?.nextLevel === 'aal2' && data?.currentLevel !== 'aal2';
    },
    factor: async () => ((await sb.auth.mfa.listFactors()).data?.totp || []).find(f => f.status === 'verified') || null,
    // Starts setup: {id, qr (an SVG image), secret}. Half-finished setups from before are cleared first.
    enroll: async () => {
      const all = (await sb.auth.mfa.listFactors()).data?.all || [];
      for (const f of all) if (f.status !== 'verified') await sb.auth.mfa.unenroll({factorId: f.id});
      const {data, error} = await sb.auth.mfa.enroll({factorType: 'totp', friendlyName: 'Authenticator app ' + Date.now().toString(36)});
      if (error) throw error;
      return {id: data.id, qr: data.totp.qr_code, secret: data.totp.secret};
    },
    verify: async (factorId, code) => {
      if (!factorId) factorId = (((await sb.auth.mfa.listFactors()).data?.totp || []).find(f => f.status === 'verified') || {}).id;
      const {error} = await sb.auth.mfa.challengeAndVerify({factorId, code});
      if (error) throw error;
    },
    unenroll: async factorId => { const {error} = await sb.auth.mfa.unenroll({factorId}); if (error) throw error; }
  },
  onChange: fn => sb.auth.onAuthStateChange((ev, s) => fn(ev, s))
};
async function refreshUser() { const {data} = await sb.auth.getUser(); if (data?.user && data.user.id === me) user = data.user; return user; }
function setUser(u) { user = u; me = u?.id || null; snap = new Map(); privSnap = ''; fails.clear(); }

window.FLCloud = {
  auth, setUser, get me() { return me; }, get email() { return user?.email || ''; },
  get identities() { return user?.identities || []; },
  get name() { return user?.user_metadata?.name || ''; },
  access,
  load, adopt: snapshot, handleTaken, queue, flush, pending, get dirtyAt() { return dirtyAt; },
  upload, sign, remove, searchPeople, suggestedPeople, invites, ai, pro, forecast, typical, places,
  deleteAccount: () => ai('delete_account', {}),
  // {followers, following} for a profile, or null when they hide their counts (or before the migration runs).
  followCounts: id => rpc('fl_follow_counts', {uid: id}).catch(() => null),
  report: (postId, reason, note) => rpc('fl_report', {pid: postId, why: reason, extra: note || null}),
  askReview: postId => rpc('fl_ask_review', {pid: postId}),
  isAdmin: () => rpc('fl_is_admin').then(v => v === true, () => false), // shows the Back office link in Settings
  // {admin, mfa, aal}: is this person in admins, and is two-step sign-in on. null before the security migration.
  adminCheck: () => rpc('fl_admin_check').catch(() => null),
  onError: fn => { onError = fn; }
};
})();
