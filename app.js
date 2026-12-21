/* Friday Looks web app. Plain JS, no build step.
   Two modes: with Supabase settings in js/config.js it is the real app (accounts, a shared
   database, private photo storage, Claude for AI, see js/cloud.js); without them it is the
   local demo with sample people kept in this browser.
   Sections: constants · dates · icons · storage (localStorage + IndexedDB, or the cloud) · seed data ·
   access rules · derived analytics · services · UI helpers · views · actions · boot. */
{
'use strict';
const CLOUD = window.FLCloud || null;
const LS = 'fitcheck.v1', ANON = 'anon', FRIEND_PREVIEW = CLOUD ? '__friend_preview' : 'u2';
let ME = CLOUD ? null : 'u1';
let PRO = null; // the live app's plan, from the server (see loadPro)
const SHOP_DEMO = !CLOUD; // sponsored fits and shop links use fictional brands, so they only appear in the demo
const CATS = ['Tops','T-shirts','Shirts','Hoodies','Sweaters','Jackets','Pants','Jeans','Shorts','Skirts','Dresses','Shoes','Hats','Bags','Accessories','Other'];
const GROUP = {Tops:'Tops','T-shirts':'Tops',Shirts:'Tops',Hoodies:'Tops',Sweaters:'Tops',Jackets:'Outerwear',Pants:'Bottoms',Jeans:'Bottoms',Shorts:'Bottoms',Skirts:'Bottoms',Dresses:'Dresses',Shoes:'Shoes',Hats:'Accessories',Bags:'Accessories',Accessories:'Accessories',Other:'Other'};
const BRANDS = ['Nike','adidas','Aritzia','Essentials',"Levi's",'Carhartt','Uniqlo','Lululemon','New Balance','Converse','Vintage / no brand'];
const STYLES = ['Casual','Streetwear','Athleisure','Smart casual','Seasonal'];
// Who sees a fit. New accounts post to Friends only until the person picks otherwise.
const AUD = {
  public:{label:'Everyone', icon:'globe', desc:'Your followers and friends see it in their feed, and anyone on Friday Looks can find it in Trending and on your profile.'},
  friends:{label:'Friends only', icon:'users', desc:'Only your friends see it: people you follow who follow you back.'},
  private:{label:'Just me', icon:'lock', desc:'Only you can see it. It still goes into your history and closet counts.'}
};

/* ---------- dates ---------- */
const pad = n => String(n).padStart(2,'0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const parseYmd = s => { const [y,m,d] = s.split('-').map(Number); return new Date(y, m-1, d); };
const ago = (n, h = 8, mi = 0) => { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(h, mi, 0, 0); return d; };
const minsAgo = m => new Date(Date.now() - m * 60000);
const dayDiff = (a, b) => Math.round((parseYmd(a) - parseYmd(b)) / 864e5);
const fmtDay = (s, o = {month:'short', day:'numeric'}) => parseYmd(s).toLocaleDateString('en-US', o);
function rel(iso) {
  const d = new Date(iso), s = (Date.now() - d) / 1000;
  if (s < 60) return 'just now';
  const dd = dayDiff(today(), ymd(d));
  if (dd === 0) return s < 3600 ? Math.floor(s / 60) + 'm ago' : Math.floor(s / 3600) + 'h ago';
  if (dd === 1) return 'Yesterday';
  if (dd < 7) return d.toLocaleDateString('en-US', {weekday:'long'});
  return d.toLocaleDateString('en-US', {month:'short', day:'numeric'});
}
function wornText(date) {
  if (!date) return 'Not worn yet';
  const n = dayDiff(today(), date);
  if (n <= 0) return 'Worn today';
  if (n === 1) return 'Last worn yesterday';
  if (n < 7) return `Last worn ${n} days ago`;
  return 'Last worn ' + fmtDay(date);
}

/* ---------- small helpers ---------- */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const plural = (n, w, pl) => `${n} ${n === 1 ? w : (pl || w + 's')}`;
const money = n => '$' + Number(n).toFixed(2).replace(/\.00$/, '');

/* ---------- icons (line, 24px) ---------- */
const P = {
  home:'M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z',
  compass:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.5 8.5l-2 5-5 2 2-5z',
  plus:'M12 5v14M5 12h14',
  hanger:'M12 7a2 2 0 1 1 2-2c0 1-2 1.5-2 3l-8.5 6.2A1.5 1.5 0 0 0 4.4 17h15.2a1.5 1.5 0 0 0 .9-2.8L12 8',
  user:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6',
  users:'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.8-3.5 3.3-5.5 6.5-5.5s5.7 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.6c2 .6 3.2 2.4 3.6 5.4',
  bell:'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4',
  heart:'M12 20s-7.5-4.5-9-9.5C2 7 4.5 4 7.6 4c2 0 3.4 1.1 4.4 2.6C13 5.1 14.4 4 16.4 4 19.5 4 22 7 21 10.5 19.5 15.5 12 20 12 20z',
  chat:'M4 5h16v11H9l-5 4z',
  flame:'M12 21c-3.9 0-7-2.6-7-6.4 0-3 1.9-5 3.6-6.6.2 1.9 1.2 3.1 2.4 3.5.2-3 1.4-5.6 3.6-7.5.4 3 4.4 5.4 4.4 10.6 0 3.8-3.1 6.4-7 6.4z',
  save:'M6 3h12v18l-6-4.5L6 21z',
  tag:'M3 12V4h8l10 10-8 8zM7.5 8.5h.01',
  lock:'M6 11h12v10H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  globe:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9z',
  x:'M6 6l12 12M18 6L6 18',
  flip:'M4 10a8 8 0 0 1 14.3-4.2L20 8M20 3.5V8h-4.5M20 14a8 8 0 0 1-14.3 4.2L4 16M4 20.5V16h4.5',
  back:'M15 5l-7 7 7 7',
  next:'M9 5l7 7-7 7',
  search:'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  camera:'M4 8h3l2-3h6l2 3h3v12H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  upload:'M12 16V4M7 9l5-5 5 5M4 20h16',
  image:'M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
  spark:'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z',
  check:'M5 12.5l4.5 4.5L19 7.5',
  trash:'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  edit:'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  more:'M5 12h.01M12 12h.01M19 12h.01',
  flag:'M5 21V4M5 4h12l-2.5 4L17 12H5',
  hide:'M3 3l18 18M10.6 5.1A9.7 9.7 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7c1.7 0 3.2-.4 4.5-1.1M9.9 9.9a3 3 0 0 0 4.2 4.2',
  grid:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  gear:'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7 7 0 0 1-2 1.2L14.8 21h-4l-.3-2.4a7 7 0 0 1-2-1.2l-1.9.7-2-3.4 1.6-1.2a7 7 0 0 1 0-2.4L4.6 9.9l2-3.4 1.9.7a7 7 0 0 1 2-1.2L10.8 3h4l.3 2.4a7 7 0 0 1 2 1.2l1.9-.7 2 3.4-1.6 1.2a7 7 0 0 1 0 2.4z',
  cal:'M4 6h16v15H4zM4 10h16M8 3v4M16 3v4',
  eye:'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  link:'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  out:'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  archive:'M3 4h18v4H3zM5 8v12h14V8M10 12h4',
  merge:'M6 3v6a6 6 0 0 0 6 6h6M18 15l-3-3M18 15l-3 3M6 21v-6',
  bag:'M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2',
  info:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5h.01',
  copy:'M8 8h12v12H8zM16 8V4H4v12h4',
  sun:'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  // category drawings
  c_tops:'M8 3L3 6.5l2.2 4L8 9.5V21h8V9.5l2.8 1L21 6.5 16 3c-.8 1.6-2.2 2.4-4 2.4S8.8 4.6 8 3z',
  c_bottoms:'M7 3h10l1.5 18h-4.5L12 10l-2 11H5.5z',
  c_shoes:'M2.5 17V9.5h4.5c.8 2 2.6 3 5.2 3.2 4.8.4 8.3 1.6 9.3 4.3v1H2.5zM2.5 15h19',
  c_outer:'M8 3L4 5.5 3 21h5v-9 9h8v-9 9h5L20 5.5 16 3l-4 5zM12 8v13',
  c_dress:'M9.5 3h5l-1 5 4.5 13H6L10.5 8z',
  c_acc:'M3.5 15.5C3.5 10 7 7 12 7s8.5 3 8.5 8.5zM1.5 15.5h21',
  c_other:'M12 7a2 2 0 1 1 2-2c0 1-2 1.5-2 3l-8.5 6.2A1.5 1.5 0 0 0 4.4 17h15.2a1.5 1.5 0 0 0 .9-2.8L12 8'
};
const ic = (n, c = '') => `<svg class="i ${c}" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n]}"/></svg>`;
const catIcon = cat => ic({Tops:'c_tops',Bottoms:'c_bottoms',Shoes:'c_shoes',Outerwear:'c_outer',Dresses:'c_dress',Accessories:'c_acc'}[GROUP[cat]] || 'c_other');

/* ---------- storage ---------- */
let S, ui = freshUi();
const imgCache = new Map();
function freshUi() {
  return {closetTab:'items', cq:'', ccat:'', cbrand:'', ccolor:'', csort:'recent', showArch:false, period:'all', brandMode:'wears',
    dfilter:'All', dq:'', ptab:'outfits', viewAs:'me', calMonth:null, calDay:null, showTags:true, fitAs:'me', replyTo:null, openReplies:new Set(),
    draft:null, haul:[], haulForm:{}, haulEdit:null, pq:'', feedTab:localStorage.getItem('fl-feed-tab') === 'all' ? 'all' : 'friends'};
}
function save() {
  if (CLOUD) { if (ME) CLOUD.queue(S); return; }
  try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) { /* storage unavailable: keep in memory */ }
}
function load() { try { const s = JSON.parse(localStorage.getItem(LS)); if (s && s.v === 1) return s; } catch (e) {} return null; }
let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    try { const r = indexedDB.open('fitcheck-images', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('img');
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    } catch (e) { rej(e); }
  });
  return dbp;
}
async function idb(mode, fn) { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('img', mode); const st = t.objectStore('img'); const r = fn(st); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); }
const idbPut = (k, v) => idb('readwrite', s => s.put(v, k)).catch(() => {});
const idbGet = k => idb('readonly', s => s.get(k)).catch(() => null);
const idbDel = k => idb('readwrite', s => s.delete(k)).catch(() => {});
const idbClear = () => idb('readwrite', s => s.clear()).catch(() => {});
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
const isUpload = ref => !!ref && (ref.startsWith('idb:') || ref.startsWith('sb:'));
const src = ref => !ref ? '' : isUpload(ref) ? (imgCache.get(ref) || BLANK) : 'img/' + ref + '.jpg';
const blobs = new Map(); // photo ref -> {blob, w, h}, kept for this visit so AI can read photos without downloading them again
function forget(ref) {
  if (!ref) return;
  if (ref.startsWith('idb:')) idbDel(ref.slice(4));
  else if (ref.startsWith('sb:') && CLOUD) CLOUD.remove([ref]).catch(() => {});
  imgCache.delete(ref); blobs.delete(ref);
}
const signedAt = new Map();
async function hydrateCloud() {
  const refs = new Set();
  S.posts.forEach(p => p.img?.startsWith('sb:') && refs.add(p.img));
  S.items.forEach(i => [i.photo, i.photoBefore].forEach(r => r?.startsWith('sb:') && refs.add(r)));
  S.suggestions.forEach(s => s.photo?.startsWith('sb:') && refs.add(s.photo));
  S.users.forEach(u => u.avatar?.startsWith('sb:') && refs.add(u.avatar));
  const old = Date.now() - 5 * 3600e3;
  const need = [...refs].filter(r => !imgCache.has(r) || (signedAt.get(r) || 0) < old && !imgCache.get(r).startsWith('blob:'));
  if (!need.length) return false;
  const urls = await CLOUD.sign(need);
  urls.forEach((u, r) => { imgCache.set(r, u); signedAt.set(r, Date.now()); });
  return urls.size > 0;
}
async function hydrateIdb() {
  const refs = new Set();
  S.posts.forEach(p => p.img?.startsWith('idb:') && refs.add(p.img));
  S.items.forEach(i => [i.photo, i.photoBefore].forEach(r => r?.startsWith('idb:') && refs.add(r)));
  S.users.forEach(u => u.avatar?.startsWith('idb:') && refs.add(u.avatar));
  for (const r of refs) if (!imgCache.has(r)) { const b = await idbGet(r.slice(4)); if (b) imgCache.set(r, URL.createObjectURL(b)); }
}

/* ---------- seed data (fictional people, Pexels sample photos) ---------- */
function seed() {
  const U = (id, name, handle, bio, color, x = {}) => ({id, name, handle, bio, color, defaultAudience:'friends', shareWear:false, shareOwned:false, showFriends:true, allowRequests:true, ...x});
  const users = [
    U('u1','Alex','alex.fits','Thrift runs, gray hoodies and the occasional blazer.','#F2CC6B',{defaultAudience:'private', reminderOn:true, reminderTime:'08:00', aiSuggest:true, productLookup:true, imageConsent:false}),
    U('u2','Jordan','jordan.k','Linen in every season.','#BFD7EA'),
    U('u3','Sam','samwears','Vests are back. You heard it here.','#E8C4B8'),
    U('u4','Maya','maya.m','Soft fabrics, loud playlists.','#D9CFF2'),
    U('u5','Cameron','cam.gray','Gray is a color.','#CFE3C8',{shareWear:true, shareOwned:true}),
    U('u6','Riley','riley.denim','Denim on denim on denim.','#F2DDB0'),
    U('u7','Priya','priya.s','Weekend markets and striped shirts.','#F5C8D5'),
    U('u8','Theo','theo.film','Shoots film, wears black.','#C9D4D9')
  ];
  const fr = (a, b, status, by, d) => ({id:uid('f'), a, b, status, by, at:ago(d).toISOString()});
  const friendships = []; // only blocks live here now; friends are people who follow each other
  const I = (id, ownerId, photo, category, brand, name, color, x = {}) => ({id, ownerId, photo, category, brand, name, color, notes:'', size:'', price:null, purchasedAt:'', createdAt:ago(x.added ?? 60).toISOString(), archivedAt:null, productId:null, share:'audience', ...x});
  const items = [
    I('c1','u1','c-ess-hoodie','Hoodies','Essentials','Gray Essentials hoodie','Heather gray',{price:100, size:'M', productId:'pr1', added:70}),
    I('c2','u1','c-ess-pants','Pants','Essentials','Essentials sweatpants','Heather gray',{price:90, size:'M', added:70}),
    I('c3','u1','c-burg-hoodie','Hoodies','Uniqlo','Wine pullover hoodie','Burgundy',{price:39.9, added:66}),
    I('c4','u1','c-levis','Jeans',"Levi's","Levi's 501 jeans",'Mid blue',{price:79.5, size:'32x32', productId:'pr3', added:80}),
    I('c5','u1','c-dunks','Shoes','Nike','Dunk Low sneakers','Cream / brown',{price:115, size:'10', productId:'pr5', added:75}),
    I('c6','u1','c-black-tee','T-shirts','Uniqlo','Black crew tee','Black',{price:14.9, added:64}),
    I('c7','u1','c-shorts','Shorts','Lululemon','Navy sweat shorts','Navy',{added:64}),
    I('c8','u1','c-blazer','Jackets','Vintage / no brand','Brown wool blazer','Brown',{price:32, notes:'Thrifted. Dry clean only.', added:62}),
    I('c9','u1','c-flatcap','Hats','Vintage / no brand','Brown flat cap','Brown',{added:62}),
    I('c10','u1','c-orange-tee','T-shirts','Carhartt','Orange pocket tee','Orange',{price:30, added:58}),
    I('c11','u1','c-trousers','Pants','Uniqlo','Stone pleated trousers','Stone',{price:49.9, added:58}),
    I('c12','u1','c-tan-cap','Hats','Carhartt','Tan canvas cap','Tan',{added:56}),
    I('c13','u1','c-graphic-hoodie','Hoodies','Vintage / no brand','Black varsity hoodie','Black',{added:56}),
    I('c14','u1','c-leather','Jackets','Vintage / no brand','Black leather jacket','Black',{price:65, notes:'Found at the Saturday market.', added:4}),
    I('c15','u1','c-converse','Shoes','Converse','Chuck 70 high tops','Black',{price:85, productId:'pr8', added:4}),
    I('c16','u1','c-gray-jeans','Jeans',"Levi's",'Gray slim jeans','Washed gray',{added:12}),
    I('c17','u1','c-white-tee','T-shirts','Uniqlo','White pocket tee','White',{added:12}),
    I('c18','u1',null,'Shoes','New Balance','550 sneakers','White / green',{added:9}),
    // friends' closets (only what they tagged)
    I('j1','u2',null,'Shirts','Uniqlo','Linen overshirt','Light blue'), I('j2','u2',null,'Tops','Aritzia','Fitted tank','White'), I('j3','u2',null,'Jeans',"Levi's",'Light wash jeans','Light blue'),
    I('s1','u3',null,'Jackets','Vintage / no brand','Pinstripe vest','Navy'), I('s2','u3',null,'Shirts','Uniqlo','Oxford shirt','Burgundy'), I('s3','u3',null,'Jeans',"Levi's",'Dark wash jeans','Indigo'), I('s4','u3',null,'Jackets','Carhartt','Green chore jacket','Green'),
    I('m1','u4',null,'Sweaters','Uniqlo','Navy crewneck','Navy'), I('m2','u4',null,'Tops','Aritzia','Mock neck tank','White'), I('m3','u4',null,'Pants','Essentials','Gray sweatpants','Gray'), I('m4','u4',null,'Tops','Aritzia','Cropped tee','Purple'),
    I('k1','u5',null,'Hoodies','Nike','Gray pullover hoodie','Heather gray',{productId:'pr7'}), I('k2','u5',null,'Pants','Nike','Gray joggers','Heather gray'), I('k3','u5',null,'Shoes','Vintage / no brand','White canvas sneakers','White'),
    I('r1','u6',null,'Jackets',"Levi's",'Denim trucker jacket','Mid blue'),
    I('p1','u7',null,'Shirts','Aritzia','Striped poplin shirt','Blue stripe')
  ];
  const posts = [], tags = [];
  const mk = (id, authorId, img, d, h, mi, audience, caption, styles, t = [], alt = '') => {
    const at = typeof d === 'number' ? ago(d, h, mi) : d;
    posts.push({id, authorId, img, at:at.toISOString(), date:ymd(at), caption, audience, styles, primary:true, alt, updatedAt:at.toISOString()});
    t.forEach(([itemId, x, y, vis]) => tags.push({id:uid('t'), postId:id, itemId, standalone:null, x, y, vis:vis || 'audience', createdAt:at.toISOString()}));
  };
  const HERO = [['c1',.51,.56],['c2',.52,.77]], BURG = [['c3',.48,.44],['c4',.51,.69],['c5',.52,.86]], BLK = [['c6',.51,.54],['c7',.5,.77]],
    HERO2 = [['c1',.51,.56]], ORG = [['c10',.53,.55],['c11',.52,.84]], CAP = [['c12',.49,.34],['c13',.43,.78],['c4',.46,.97]], BLZ = [['c8',.53,.55],['c9',.44,.09]];
  const alexAlt = {'alex-hero':'Gray hoodie, gray sweatpants and high-top sneakers', 'alex-burg':'Burgundy hoodie, blue jeans and sneakers', 'alex-black':'Black tee and navy shorts in a shop mirror', 'alex-orange':'Orange oversized tee and stone trousers in a mirror', 'alex-cap':'Tan cap and black varsity hoodie, camera selfie', 'alex-blazer':'Brown blazer, black turtleneck and flat cap'};
  [[1,'alex-burg','friends','Errands but make it burgundy',['Casual'],BURG],[2,'alex-black','private','',['Casual'],BLK],[3,'alex-hero','friends','Gray on gray on gray',['Streetwear','Athleisure'],HERO],
   [5,'alex-orange','public','Orange is a neutral, right?',['Casual'],ORG],[6,'alex-cap','friends','Camera day',['Streetwear'],CAP],[8,'alex-blazer','public','Thrifted blazer debut',['Smart casual'],BLZ],
   [9,'alex-hero','private','',['Athleisure'],HERO],[11,'alex-burg','friends','',['Casual'],BURG],[14,'alex-hero','friends','Library shift fit',['Athleisure'],HERO],
   [15,'alex-black','private','',['Casual'],BLK],[17,'alex-hero','public','Cozy mode',['Streetwear'],HERO],[19,'alex-burg','friends','',['Casual'],BURG],
   [22,'alex-hero','private','',['Athleisure'],HERO2],[24,'alex-orange','friends','',['Casual'],ORG],[27,'alex-cap','friends','',['Streetwear'],CAP],
   [29,'alex-hero','private','',['Athleisure'],HERO2],[31,'alex-blazer','public','Dinner with the roommates',['Smart casual','Seasonal'],BLZ],[33,'alex-burg','friends','',['Casual'],BURG]
  ].forEach(([d, img, aud, cap, st, t], i) => mk('a' + (i + 1), 'u1', img, d, 7 + (i % 3), 10 + i * 2, aud, cap, st, t, alexAlt[img]));
  mk('jo1','u2','jordan1', minsAgo(95), 0, 0, 'friends', 'Linen season never ends', ['Casual'], [['j1',.3,.5],['j2',.44,.53],['j3',.43,.84]], 'Light blue linen shirt over a white top and light jeans');
  mk('ma1','u4','maya1', minsAgo(140), 0, 0, 'friends', 'Sweater as a scarf, obviously', ['Casual','Seasonal'], [['m1',.5,.7],['m2',.56,.6],['m3',.53,.93]], 'White sleeveless top, navy sweater over shoulders, gray sweatpants');
  mk('sa1','u3','sam1', 1, 18, 30, 'friends', 'Vest era', ['Smart casual'], [['s1',.56,.61],['s2',.9,.5,'private'],['s3',.63,.93]], 'Navy pinstripe vest over a burgundy shirt with dark jeans');
  mk('ca1','u5','cam1', 2, 9, 5, 'friends', 'Full gray. No notes.', ['Athleisure'], [['k1',.51,.37],['k2',.5,.67],['k3',.68,.91]], 'Gray hoodie, gray joggers and white sneakers');
  mk('ma2','u4','maya2', 3, 20, 0, 'friends', 'Pleats and purple', ['Smart casual'], [['m4',.52,.6]], 'Purple cropped tee and gray pleated trousers');
  mk('sa2','u3','sam2', 4, 12, 15, 'public', 'New chore jacket', ['Streetwear','Seasonal'], [['s4',.69,.81]], 'Green chore jacket over a black shirt');
  mk('jo2','u2','jordan2', 6, 10, 0, 'public', 'Sunday uniform', ['Athleisure'], [], 'Soft white long-sleeve top and matching lounge pants');
  mk('ma3','u4','maya1', 12, 9, 0, 'private', 'Testing the Aritzia tank again', ['Casual'], [['m2',.56,.6]], 'Private test fit');
  mk('ri1','u6','riley1', 2, 16, 0, 'public', 'Double denim, single mirror', ['Streetwear'], [['r1',.61,.45]], 'Denim jacket and denim jeans in a lit mirror');
  mk('ri2','u6','riley2', 9, 13, 0, 'public', 'Film test roll', ['Casual','Seasonal'], [], 'Gray tank, navy cap and jeans in an oval mirror');
  mk('pr1','u7','priya1', 1, 11, 0, 'public', 'Market day stripes', ['Casual'], [['p1',.47,.53]], 'Blue striped shirt and white shorts in a boutique mirror');
  mk('pr2','u7','priya2', 5, 17, 0, 'public', 'Linen everything', ['Smart casual','Seasonal'], [], 'Cream linen shirt and matching skirt');
  mk('th1','u8','theo1', 3, 15, 0, 'public', 'Dark jacket, warm light', ['Streetwear','Seasonal'], [], 'Dark jacket and earphones, camera in hand');
  const reactions = [['a1','u2'],['a1','u4'],['a3','u3'],['a3','u5'],['a5','u6'],['a5','u2'],['a6','u4'],['ma1','u1'],['ca1','u1']].map(([postId, userId]) => ({postId, userId}));
  const cm = (postId, userId, text, m) => ({id:uid('k'), postId, userId, text, at:minsAgo(m).toISOString()});
  const comments = [cm('a1','u2','That burgundy is so good on you',1200), cm('a3','u3','Matching set energy',3900), cm('jo1','u4','Need that shirt',60), cm('ca1','u3','Gray gang',2600), cm('sa1','u5','The vest!!',900)];
  // A reply and a few comment likes, so the comments show how they work.
  comments.push({...cm('a1','u4','@jordan.k right?? the color is everything',1100), parentId:comments[0].id});
  const commentLikes = [[0,'u1'],[0,'u4'],[1,'u5'],[2,'u2']].map(([i, userId]) => ({commentId:comments[i].id, postId:comments[i].postId, userId, at:minsAgo(800).toISOString()}));
  const notifications = [
    {id:uid('n'), type:'follow', userId:'u7', text:'started following you', at:minsAgo(300).toISOString(), read:false},
    {id:uid('n'), type:'comment', userId:'u2', postId:'a1', text:'commented on your fit: "That burgundy is so good on you"', at:minsAgo(1200).toISOString(), read:false},
    {id:uid('n'), type:'like', userId:'u4', postId:'a1', text:'liked your fit', at:minsAgo(1300).toISOString(), read:true},
    {id:uid('n'), type:'reminder', text:'Morning reminder: take today\u2019s fit check whenever you\u2019re ready.', at:ago(0, 8).toISOString(), read:true},
    {id:uid('n'), type:'accepted', userId:'u5', text:'followed you back. You\u2019re friends now', at:ago(40).toISOString(), read:true}
  ];
  // Alex and Jordan, Sam, Maya and Cameron follow each other, so they're friends. Priya and Theo follow
  // Alex (Alex hasn't followed back), and Alex follows Riley.
  const fo = (follower, followee, d) => ({id:uid('fo'), follower, followee, at:ago(d).toISOString()});
  const follows = [['u2',60],['u3',58],['u4',50],['u5',40]].flatMap(([u, d]) => [fo('u1', u, d), fo(u, 'u1', d)])
    .concat([fo('u7','u1',1), fo('u8','u1',5), fo('u1','u6',20)]);
  return {v:1, users, friendships, follows, items, posts, tags, reactions, comments, commentLikes, notifications, saved:['ri1'], inspo:[], suggestions:[], remDismissed:'', hiddenAds:[], adLikes:[], premium:false};
}

/* ---------- lookups ---------- */
const user = id => S.users.find(u => u.id === id) || {id, name:'Someone', handle:'unknown', color:'#ddd'};
const me = () => user(ME);
const post = id => S.posts.find(p => p.id === id);
const item = id => S.items.find(i => i.id === id);
const tagsOf = pid => S.tags.filter(t => t.postId === pid);
const friendship = (a, b) => S.friendships.find(f => (f.a === a && f.b === b) || (f.a === b && f.b === a));
// Following someone shows you their fits set to Everyone. Two people who follow each other are friends,
// and see each other's Friends-only fits too. (friendships now only holds blocks.)
const follow = (a, b) => (S.follows || []).find(f => f.follower === a && f.followee === b);
const blocked = (a, b) => friendship(a, b)?.status === 'blocked';
const areFriends = (a, b) => (a === FRIEND_PREVIEW && b === ME) || (b === FRIEND_PREVIEW && a === ME) || (!!follow(a, b) && !!follow(b, a) && !blocked(a, b));
const friendIds = id => (S.follows || []).filter(f => f.follower === id && follow(f.followee, id) && !blocked(id, f.followee)).map(f => f.followee);
const followerIds = id => (S.follows || []).filter(f => f.followee === id).map(f => f.follower);
const followingIds = id => (S.follows || []).filter(f => f.follower === id).map(f => f.followee);
const canFollow = u => (u.allowFollow ?? u.allowRequests) !== false; // allowFollow took over from allowRequests

/* ---------- access rules (UI-level only; production must enforce these on the server) ---------- */
function canViewOutfit(viewer, p) {
  if (!p) return false;
  if (viewer === p.authorId) return true;
  if (friendship(viewer, p.authorId)?.status === 'blocked') return false;
  if (p.audience === 'public') return true;
  if (p.audience === 'friends') return areFriends(viewer, p.authorId);
  return false;
}
function canViewTag(viewer, t, p) {
  p = p || post(t.postId);
  if (viewer === p.authorId) return true;
  if (!canViewOutfit(viewer, p) || t.vis === 'private') return false;
  const it = t.itemId && item(t.itemId);
  return !(it && it.share === 'private');
}
const visibleTags = (viewer, p) => tagsOf(p.id).filter(t => canViewTag(viewer, t, p));

/* ---------- derived analytics (pure; nothing is stored as a counter) ---------- */
function sinceFor(period) { return period === 'all' ? null : ymd(ago(Number(period) - 1)); }
function wearIndex(owner = ME, period = 'all', viewer = owner) {
  const since = sinceFor(period), posts = new Map(), last = new Map(), first = new Map();
  for (const t of S.tags) {
    if (!t.itemId) continue;
    const it = item(t.itemId), p = post(t.postId);
    if (!it || !p || it.ownerId !== owner || p.authorId !== owner) continue;
    if (since && p.date < since) continue;
    if (viewer !== owner && !canViewTag(viewer, t, p)) continue;
    if (!posts.has(it.id)) posts.set(it.id, new Set());
    posts.get(it.id).add(p.id);
    if (!last.has(it.id) || p.date > last.get(it.id)) last.set(it.id, p.date);
    if (!first.has(it.id) || p.date < first.get(it.id)) first.set(it.id, p.date);
  }
  const count = new Map([...posts].map(([k, s]) => [k, s.size]));
  return {count, last, first, posts};
}
const activeItems = (owner = ME) => S.items.filter(i => i.ownerId === owner && !i.archivedAt);
const noBrand = b => !b || /^(vintage|no brand|none|unknown)/i.test(b.trim());
const normBrand = b => (b || '').trim().toLowerCase().replace(/[\u2019`]/g, "'");
function brandRank(owner, mode, period = 'all', viewer = owner) {
  const W = wearIndex(owner, period, viewer), names = new Map(), counts = new Map();
  let unknown = 0;
  let pool = activeItems(owner);
  if (viewer !== owner) pool = pool.filter(i => i.share === 'audience');
  const allOwned = S.items.filter(i => i.ownerId === owner && (viewer === owner || i.share === 'audience'));
  for (const it of (mode === 'owned' ? pool : allOwned)) {
    const n = mode === 'owned' ? 1 : (W.count.get(it.id) || 0);
    if (!n) continue;
    if (noBrand(it.brand)) { unknown += n; continue; }
    const k = normBrand(it.brand);
    if (!names.has(k)) names.set(k, it.brand.trim());
    counts.set(k, (counts.get(k) || 0) + n);
  }
  const rows = [...counts].map(([k, n]) => ({brand:names.get(k), n})).sort((a, b) => b.n - a.n || a.brand.localeCompare(b.brand));
  rows.forEach((r, i) => { r.rank = i && rows[i - 1].n === r.n ? rows[i - 1].rank : i + 1; });
  return {rows, unknown};
}
function outfitDays(owner = ME, period = 'all') { const s = sinceFor(period); return new Set(S.posts.filter(p => p.authorId === owner && (!s || p.date >= s)).map(p => p.date)); }

/* ---------- simulated services (swap these adapters for real ones later) ---------- */
const CATALOG = [
  ['pr1','Essentials','Essentials Pullover Hoodie','Hoodies','Heather gray','c-ess-hoodie'],
  ['pr2','Essentials','Essentials Relaxed Sweatpants','Pants','Heather gray','c-ess-pants'],
  ['pr3',"Levi's","Levi's 501 Original Fit Jeans",'Jeans','Medium indigo','c-levis'],
  ['pr4',"Levi's","Levi's 511 Slim Jeans",'Jeans','Gray','c-gray-jeans'],
  ['pr5','Nike','Nike Dunk Low Retro','Shoes','Cream / brown','c-dunks'],
  ['pr6','Nike','Nike Air Jordan 1 Mid','Shoes','Black / white / tan','c-hightops'],
  ['pr7','Nike','Nike Club Fleece Pullover Hoodie','Hoodies','Heather gray',null],
  ['pr8','Converse','Converse Chuck 70 Hi','Shoes','Black','c-converse'],
  ['pr9','New Balance','New Balance 550','Shoes','White / green',null],
  ['pr10','Uniqlo','Uniqlo U Crew Neck T-Shirt','T-shirts','Black','c-black-tee'],
  ['pr11','Uniqlo','Uniqlo Sweat Pullover Hoodie','Hoodies','Wine','c-burg-hoodie'],
  ['pr12','Carhartt','Carhartt Canvas Cap','Hats','Tan','c-tan-cap'],
  ['pr13','Carhartt','Carhartt Loose Fit Pocket Tee','T-shirts','Orange','c-orange-tee'],
  ['pr14','Lululemon','Lululemon Pace Breaker Short','Shorts','Navy','c-shorts'],
  ['pr15','adidas','adidas Samba OG','Shoes','White / black',null],
  ['pr16','Aritzia','Aritzia Effortless Pant','Pants','Stone',null],
  ['pr17','Uniqlo','Uniqlo Wide Pleated Trousers','Pants','Beige','c-trousers'],
  ['pr18','Carhartt','Carhartt Detroit Jacket','Jackets','Green',null],
  ['pr19','Uniqlo','Uniqlo Pro Linen Shirt','Shirts','Light blue',null],
  ['pr20',"Levi's","Levi's Trucker Jacket",'Jackets','Mid blue',null]
].map(([id, brand, name, category, color, photo]) => ({id, brand, name, category, color, photo, retailer:'Demo catalog', status:'demo'}));
const product = id => CATALOG.find(p => p.id === id);
const ProductSearch = {
  // Simulated: scores the demo catalog. A real adapter would call an authorized retailer/affiliate API server-side.
  search({text = '', category = '', brand = '', color = ''}) {
    const words = (text + ' ' + color).toLowerCase().split(/[^a-z0-9']+/).filter(w => w.length > 2);
    return CATALOG.map(p => {
      let s = 0;
      if (brand && normBrand(p.brand) === normBrand(brand)) s += 3;
      if (category && p.category === category) s += 2; else if (category && GROUP[p.category] === GROUP[category]) s += 1;
      const hay = (p.name + ' ' + p.color).toLowerCase();
      words.forEach(w => { if (hay.includes(w)) s += 1; });
      return {p, s};
    }).filter(r => r.s >= 3).sort((a, b) => b.s - a.s).slice(0, 4).map(r => ({...r.p, why: r.s >= 6 ? 'Close match' : 'Possible match'}));
  }
};
const Vision = {
  // With the cloud, findClothes() asks Claude about each new fit. In the demo, only the bundled
  // sample photo gets suggestions, and uploaded photos never receive invented recognition.
  connected: !!CLOUD,
  suggest(p) {
    if (CLOUD || p.img !== 'alex-hero' || !me().aiSuggest) return [];
    return [
      {id:uid('g'), postId:p.id, kind:'match', itemId:'c1', x:.51, y:.56, conf:'Likely', text:'Looks like your gray Essentials hoodie'},
      {id:uid('g'), postId:p.id, kind:'match', itemId:'c2', x:.52, y:.77, conf:'Likely', text:'These might be your Essentials sweatpants'},
      {id:uid('g'), postId:p.id, kind:'new', category:'Shoes', color:'Black / white', brandGuess:'Converse', brandWhy:'Chuck Taylor style high-top with a rubber toe cap', photo:'c-hightops', x:.52, y:.915, conf:'Possible', text:'Possibly new: black and white high-top sneakers'}
    ];
  }
};

// AI clothing detection for one fit: turns Claude's findings into suggestions the person confirms.
const aiState = new Map(); // post id -> 'working' | {error}
async function findClothes(p) {
  if (!CLOUD || aiState.get(p.id) === 'working') return;
  const imp = !!p.importId; // an old photo from the camera roll (see the import section)
  aiState.set(p.id, 'working'); aiStart.set('fit' + p.id, Date.now()); rerender();
  window.FLCutout?.warm(); // the cut-out model downloads while Claude reads the photo
  try {
    const ph = await photoData(p.img);
    const image = await blobB64(ph.blob);
    const closet = activeItems(ME).map(i => ({id:i.id, category:i.category, brand:noBrand(i.brand) ? '' : i.brand, name:i.name, color:i.color}));
    // Imports also list the new pieces other imported photos found, so the same hoodie in ten photos becomes one piece.
    if (imp) closet.push(...importNew().map(s => ({id:s.id, category:s.category, brand:s.brand || '', name:s.name || '', color:s.color || ''})));
    const r = await CLOUD.ai('detect', {image, width:ph.w, height:ph.h, closet, postId:p.id, ...(imp ? {import:true} : {})});
    await canonAi(...(r.items || []));
    const tagged = new Set(tagsOf(p.id).map(t => t.itemId).filter(Boolean)), seen = new Set();
    const out = [];
    for (const f of r.items || []) {
      const x = +((f.box.x0 + f.box.x1) / 2).toFixed(3), y = +((f.box.y0 + f.box.y1) / 2).toFixed(3);
      const conf = f.confidence === 'likely' ? 'Likely' : 'Possible';
      const it = f.matchId && item(f.matchId), twin = imp && f.matchId && sug(f.matchId);
      if (twin && twin.kind === 'new') {
        if (seen.has(twin.id)) continue;
        seen.add(twin.id);
        out.push({id:uid('g'), postId:p.id, kind:'new', same:twin.same || twin.id, category:twin.category, color:twin.color, brand:twin.brand, brandGuess:twin.brandGuess || '', brandWhy:twin.brandWhy || '', name:twin.name, photo:null, x, y, box:f.box, conf, text:`Possibly new: ${aiLabel(twin)}`});
      } else if (it && it.ownerId === ME) {
        if (tagged.has(it.id) || seen.has(it.id)) continue;
        seen.add(it.id);
        out.push({id:uid('g'), postId:p.id, kind:'match', itemId:it.id, x, y, conf, text:`${conf === 'Likely' ? 'Looks like' : 'Might be'} your ${itemTitle(it)}`});
      } else {
        let photo = null, cut = false;
        try { photo = await cutOut(ph, f.box, f.category); cut = !!photo; } catch (e) { console.warn('Friday Looks cut-out', e); }
        if (!photo) try { photo = await cropTo(ph, f.box); } catch (e) { /* the suggestion still works without a picture */ }
        const label = aiLabel(f);
        out.push({id:uid('g'), postId:p.id, kind:'new', category:f.category, color:f.color, brand:f.brand, brandGuess:f.brand ? '' : (f.brandGuess || ''), brandWhy:f.brandWhy || '', name:f.name, photo, cut, x, y, ...(imp ? {box:f.box} : {}), conf, text:`Possibly new: ${label}`});
      }
    }
    out.push(...plannedSugs(p, new Set([...tagged, ...seen])));
    if (!post(p.id)) { out.forEach(dropCrop); aiState.delete(p.id); return; }
    S.suggestions = S.suggestions.filter(s => s.postId !== p.id).concat(out);
    const cur = post(p.id);
    if (r.alt && (!cur.alt || cur.alt === 'Your outfit photo')) cur.alt = r.alt;
    if (!cur.styles.length && r.styles?.length) cur.styles = r.styles;
    delete cur.aiPending;
    if (imp && !out.length) cur.importEmpty = true; // no outfit in this photo: offered for removal on the import screen
    aiState.delete(p.id); save(); rerender();
    if (imp) { if (PRO && r.usage?.importsLeft != null && PRO.importLimit) PRO.importsUsed = PRO.importLimit - r.usage.importsLeft; return; }
    const left = r.usage?.scansLeft;
    if (PRO && left != null && PRO.scanLimit) PRO.scansToday = PRO.scanLimit - left;
    const note = left == null ? '' : left === 0 ? ' That was your last free scan today.' : ` ${plural(left, 'free scan')} left today.`;
    toast((out.length ? `AI found ${plural(out.length, 'piece')} to review.` : 'AI didn\u2019t spot anything new. Tag pieces by tapping the photo.') + note);
  } catch (e) {
    aiState.set(p.id, {error:e.message || 'The AI couldn\u2019t check this photo.', pro:e.code === 'scans' || e.code === 'imports'});
    if (imp && /^imports/.test(e.code || '')) importStop(e.message);
    // A refusal or a used-up limit won't change on a retry; a dropped connection will.
    const cur = post(p.id); if (cur?.aiPending && (e.code || (e.status >= 400 && e.status < 500))) { delete cur.aiPending; save(); }
    rerender();
  }
}
const blobB64 = blob => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(String(f.result).split(',')[1]); f.onerror = rej; f.readAsDataURL(blob); });
async function cropTo(ph, b) {
  const bmp = await createImageBitmap(ph.blob);
  const W = bmp.width, Hh = bmp.height, pad = .06;
  let x0 = Math.max(0, (b.x0 - pad) * W), y0 = Math.max(0, (b.y0 - pad) * Hh), x1 = Math.min(W, (b.x1 + pad) * W), y1 = Math.min(Hh, (b.y1 + pad) * Hh);
  // square it up around the center so closet thumbnails look even
  const side = Math.min(Math.max(x1 - x0, y1 - y0), W, Hh), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  x0 = Math.min(Math.max(0, cx - side / 2), W - side); y0 = Math.min(Math.max(0, cy - side / 2), Hh - side);
  const out = Math.min(600, Math.round(side)), c = document.createElement('canvas'); c.width = c.height = out;
  c.getContext('2d').drawImage(bmp, x0, y0, side, side, 0, 0, out, out);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .86));
  return (await storeBlob(blob, out, out)).ref;
}
// Pieces from Today's fit that the person said they'd wear, offered for one-tap confirming.
const planned = new Map(); // post id -> item ids
const PLAN_Y = {Outerwear:.34, Tops:.38, Dresses:.5, Bottoms:.68, Shoes:.92, Accessories:.14};
function plannedSugs(p, skip) {
  const ids = planned.get(p.id) || [];
  planned.delete(p.id);
  return ids.map(item).filter(it => it && it.ownerId === ME && !skip.has(it.id)).map(it => ({id:uid('g'), postId:p.id, kind:'match', itemId:it.id, x:.5, y:PLAN_Y[GROUP[it.category]] ?? .5, conf:'Possible', text:`From today\u2019s pick: your ${itemTitle(it)}`}));
}
// A clean product-style picture of one piece (see js/cutout.js), or null if none was found.
async function cutOut(ph, box, category) {
  if (!window.FLCutout) return null;
  const blob = await window.FLCutout.cut(ph.blob, box, category);
  return blob ? (await storeBlob(blob, 600, 600)).ref : null;
}
const FULL = {x0:0, y0:0, x1:1, y1:1};
// A clean picture of a piece photographed on its own (see FLCutout.piece), or null.
async function cutPiece(ph, box, category, worn) {
  if (!window.FLCutout) return null;
  const blob = await window.FLCutout.piece(ph.blob, box, category, worn);
  return blob ? (await storeBlob(blob, 600, 600)).ref : null;
}
// Photo picked for the add-item form ('if' sheet or 'hf' haul form). On a new item the AI
// fills in what's still empty, and the piece is cut out onto a clean tile.
async function snapPhoto(pre, camera) {
  const file = await pickFile(camera); // first, while the tap still counts
  const ctx = () => pre === 'if' ? IF : ui;
  const own = ctx(), form = () => pre === 'if' ? IF?.form : ui.haulForm, redraw = () => pre === 'if' ? IF && drawItemSheet() : render();
  const get = () => pre === 'if' ? IF?.snap : ui.haulSnap, set = v => { if (pre === 'if') IF.snap = v; else ui.haulSnap = v; };
  if (!file || !own) return;
  const r = await intakeImage(file, 1200);
  if (r.error) return toast(r.error, true);
  if (!r.ref || ctx() !== own || !form()) return forget(r.ref);
  dropSnap(get(), true);
  const isNew = pre === 'if' ? !IF.id : !ui.haulEdit;
  const x = {orig:r.ref, key:uid('item')};
  set(x); form().photo = r.ref;
  if (!isNew) return redraw();
  x.working = true; aiStart.set(x.key, Date.now()); redraw();
  window.FLCutout?.warm(true);
  const alive = () => get() === x && form();
  const ph = await photoData(r.ref);
  let found = null;
  if (CLOUD) {
    try {
      const closet = activeItems(ME).map(i => ({id:i.id, category:i.category, brand:noBrand(i.brand) ? '' : i.brand, name:i.name, color:i.color}));
      found = await CLOUD.ai('item', {image:await blobB64(ph.blob), width:ph.w, height:ph.h, closet});
      await canonAi(found);
      if (!alive()) return;
      if (found && !found.found) { x.note = 'The AI didn\u2019t spot a piece of clothing in this photo. Fill in the details below.'; found = null; }
    } catch (e) {
      if (!alive()) return;
      x.note = e.status === 400 && /unknown action/i.test(e.message) ? 'AI fill-in isn\u2019t switched on yet. Fill in the details below.' : `${e.message || 'The AI couldn\u2019t read this photo.'} Fill in the details below.`;
    }
  } else x.note = 'In the demo, AI fill-in is off. Sign in to have it fill in the details.';
  if (found) {
    const f = form();
    if (!f.category) f.category = found.category;
    if (!(f.name || '').trim()) f.name = found.name || '';
    if (!(f.color || '').trim()) f.color = found.color || '';
    if (!(f.brand || '').trim() && found.brand) f.brand = found.brand;
    x.brandGuess = found.brandGuess || ''; x.brandWhy = found.brandWhy || '';
    if (pre === 'if') { IF.brandGuess = x.brandGuess; IF.brandWhy = x.brandWhy; }
    x.matchId = found.matchId && item(found.matchId)?.ownerId === ME ? found.matchId : null;
  }
  try { x.cut = await cutPiece(ph, found?.box || FULL, found?.category || form().category, !!found?.worn); }
  catch (e) { console.warn('Friday Looks cut-out', e); }
  if (!alive()) { if (x.cut) forget(x.cut); return; }
  if (x.cut && form().photo === x.orig) form().photo = x.cut;
  else if (!x.cut && found) x.note = [x.note, 'Couldn\u2019t lift the piece off the background, so the original photo is used.'].filter(Boolean).join(' ');
  x.working = false; aiStart.delete(x.key); redraw();
  if (found) toast(`Filled in: ${aiLabel(found)}. Check it over.`);
}
// Photos from a snap that the saved item doesn't use. all: drop even the one in use (replaced or removed).
function dropSnap(x, all) {
  if (!x) return;
  [x.orig, x.cut].forEach(ref => {
    if (!isUpload(ref) || S.items.some(i => i.photo === ref || i.photoBefore === ref) || ui.haul.some(h => h.photo === ref || h.photoBefore === ref)) return;
    if (!all && (IF?.form.photo === ref || ui.haulForm.photo === ref)) return;
    forget(ref);
  });
}
function dropCrop(s) {
  const ref = s && s.photo;
  if (!isUpload(ref) || S.items.some(i => i.photo === ref) || S.suggestions.some(x => x !== s && x.photo === ref)) return;
  forget(ref);
}
// "Black" + "Black graphic tee" should read "Black graphic tee", not "black black graphic tee"
function aiLabel(f) {
  const name = (f.name || f.category || '').trim(), color = (f.color || '').trim();
  const words = color.toLowerCase().split(/[^a-z]+/).filter(w => w.length > 2);
  const has = words.some(w => new RegExp('\\b' + w + '\\b', 'i').test(name));
  const t = color && !has ? `${color} ${name.charAt(0).toLowerCase() + name.slice(1)}` : name;
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/* AI loading card: little notes that change every couple of seconds while Claude works */
const AI_NOTES = {
  fit: ['Checking the fit\u2026', 'Spotting each piece\u2026', 'Looking in your closet\u2026', 'Matching colors and brands\u2026', 'Reading the vibe\u2026', 'Cutting out each piece\u2026', 'Almost there\u2026'],
  item: ['Looking at your piece\u2026', 'Naming it\u2026', 'Checking the color\u2026', 'Spotting brand details\u2026', 'Lifting it off the background\u2026', 'Smoothing the edges\u2026', 'Almost there\u2026'],
  cut: ['Finding the outline\u2026', 'Lifting it off the background\u2026', 'Smoothing the edges\u2026', 'Adding a soft shadow\u2026', 'Almost there\u2026'],
  today: ['Checking the weather\u2026', 'Opening your closet\u2026', 'Digging out forgotten favorites\u2026', 'Mixing and matching\u2026', 'Almost there\u2026'],
  ideas: ['Opening your closet\u2026', 'Checking the weather\u2026', 'Digging out forgotten favorites\u2026', 'Mixing and matching\u2026', 'Skipping what you just wore\u2026', 'Planning your week\u2026', 'Almost there\u2026']
};
const aiStart = new Map();
function aiNote(key) {
  const notes = AI_NOTES[(key.match(/^(fit|cut|today|item)/) || ['ideas'])[0]], n = notes.length;
  const k = Math.floor((Date.now() - (aiStart.get(key) || Date.now())) / 2000);
  return notes[k < n ? k : 2 + (k - 2) % (n - 2)];
}
function aiLoader(key, title, pic, cls = '') {
  if (!aiStart.has(key)) aiStart.set(key, Date.now());
  return `<div class="aiload ${cls}" data-ai-key="${esc(key)}">
    <div class="aiload-pic">${pic || ''}<span class="aiload-scan"></span><span class="aiload-spark">${ic('spark')}</span></div>
    <div class="aiload-txt"><div class="xs mut" role="status">${esc(title)}</div><div class="aiload-note in" aria-hidden="true">${aiNote(key)}</div><div class="aiload-bar"><span></span></div></div></div>`;
}
setInterval(() => document.querySelectorAll('.aiload').forEach(el => {
  const note = el.querySelector('.aiload-note'), t = aiNote(el.dataset.aiKey);
  if (note.textContent === t) return;
  note.classList.remove('in'); void note.offsetWidth; note.textContent = t; note.classList.add('in');
}), 300);

function aiStatus(p, cls = '') {
  const st = aiState.get(p.id);
  if (st === 'working') return aiLoader('fit' + p.id, 'AI is finding the clothes in this fit', postImg(p), cls);
  if (st?.error) return `<div class="note ${cls}" role="alert">${ic('info', 'sm')}<span style="flex:1">${esc(st.error)}</span>${st.pro ? `<a class="btn sm lime" href="#premium">${ic('spark', 'sm')}See Pro</a>` : `<button class="btn sm" data-act="ai-retry" data-id="${p.id}">Try again</button>`}</div>`;
  return '';
}

/* ---------- UI helpers ---------- */
function toast(msg, bad) {
  const d = document.createElement('div'); d.innerHTML = ic(bad ? 'info' : 'check', 'sm') + `<span>${esc(msg)}</span>`;
  const box = $('#toast'); box.append(d); while (box.children.length > 2) box.firstElementChild.remove(); setTimeout(() => d.remove(), 2800);
}
// A profile photo if the person chose one, otherwise the first letter of their name on their color
// (people without a saved color get one worked out from their id, so it stays the same everywhere).
const AV_COLORS = ['#F2CC6B','#BFD7EA','#E8C4B8','#D9CFF2','#CFE3C8','#F2DDB0','#F5C8D5','#C9D4D9'];
const avColor = u => u.color || AV_COLORS[[...String(u.id || u.handle || u.name || '')].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % AV_COLORS.length];
const avLetter = u => esc([...(String(u.name || u.handle || '?').trim() || '?')][0].toUpperCase());
const av = (u, c = '') => u.avatar && src(u.avatar) && src(u.avatar) !== BLANK
  ? `<span class="av pic ${c}" aria-hidden="true"><img src="${esc(src(u.avatar))}" alt=""></span>`
  : `<span class="av ${c}" style="background:${esc(avColor(u))}" aria-hidden="true">${avLetter(u)}</span>`;
const audPill = (a, extra = '') => `<span class="pill ${extra}">${ic(AUD[a].icon)}${AUD[a].label}</span>`;
const itemTitle = it => it ? (it.name || [it.color, noBrand(it.brand) ? '' : it.brand, it.category.toLowerCase()].filter(Boolean).join(' ')) : '';
const tagInfo = t => t.itemId ? item(t.itemId) : t.standalone;
const thumb = (ref, alt = '') => ref ? `<img src="${esc(src(ref))}" alt="${esc(alt)}" loading="lazy">` : '';
const itemPic = it => it && it.photo ? thumb(it.photo, itemTitle(it)) : `<div class="ph">${catIcon(it ? it.category : 'Other')}</div>`;
// Background checks (20270102000000_moderation.sql): a flagged or removed fit is greyed out with a short,
// vague reason. Other people never get the photo (the server won't send it); the owner sees it blurred.
// A fit you reported is covered for you straight away.
const modOf = p => {
  const m = S.mod?.[p.id];
  if (m && (m.status === 'flagged' || m.status === 'removed')) return {status:m.status, why:m.status === 'removed' ? 'Removed for breaking the community rules' : m.reason || 'May break our community rules'};
  if (!isMine(p) && S.reported?.includes(p.id)) return {status:'reported', why:'You reported this fit'};
  return null;
};
const postImg = (p, cls = '') => {
  const m = modOf(p);
  if (!m) return `<img class="${cls}" src="${esc(src(p.img))}" alt="${esc(p.alt || 'Outfit photo by ' + user(p.authorId).name)}" loading="lazy">`;
  const own = isMine(p);
  return `<span class="modcov ${cls}" role="img" aria-label="${esc('Hidden: ' + m.why)}">${own ? `<img src="${esc(src(p.img))}" alt="" loading="lazy">` : ''}
    <span class="modmsg">${ic('hide')}<b>${esc(m.why)}</b>${own ? `<small>${m.status === 'removed' ? 'Only you can see this fit.' : 'Hidden from others while it\u2019s reviewed.'}</small>` : ''}</span></span>`;
};
const isMine = p => p.authorId === ME;
const lookupOn = () => !CLOUD && me().productLookup; // the product catalog is demo data, so lookups stay in the demo
const unread = () => S.notifications.filter(n => !n.read).length;

/* sheets & dialogs with focus trap and focus restore */
const stack = [];
function sheet({title, body, foot = '', small = false, onClose}) {
  const wrap = document.createElement('div');
  wrap.className = 'scrim';
  const hid = uid('h');
  wrap.innerHTML = `<div class="sheet ${small ? 'small' : ''}" role="dialog" aria-modal="true" aria-labelledby="${hid}">
    <header><h2 id="${hid}">${esc(title)}</h2><button class="ib" data-act="close" aria-label="Close">${ic('x')}</button></header>
    <div class="sb"></div><div class="sf"></div></div>`;
  const entry = {wrap, ret:document.activeElement, onClose, render:null};
  wrap.addEventListener('mousedown', e => { if (e.target === wrap) closeSheet(); });
  $('#layer').append(wrap);
  stack.push(entry);
  setSheet(body, foot);
  setTimeout(() => (wrap.querySelector('[autofocus]') || wrap.querySelector('.sb input,.sb select,.sb button,.sb textarea') || wrap.querySelector('[data-act=close]'))?.focus(), 30);
  return entry;
}
function setSheet(body, foot) {
  const e = stack[stack.length - 1]; if (!e) return;
  const sb = e.wrap.querySelector('.sb'), top = sb.scrollTop;
  setHtml(sb, body); window.FLFeel?.prep(sb);
  const sf = e.wrap.querySelector('.sf'); setHtml(sf, foot || ''); sf.hidden = !foot;
  sb.scrollTop = top;
}
function closeSheet(silent) {
  const e = stack.pop(); if (!e) return;
  window.FLFeel ? FLFeel.closing(e.wrap, silent) : e.wrap.remove();
  if (!silent && e.onClose) e.onClose();
  if (e.ret && document.contains(e.ret)) e.ret.focus();
}
function confirmBox({title, text, ok = 'Confirm', danger = false}) {
  return new Promise(res => {
    let done = false;
    const fin = v => { if (done) return; done = true; res(v); };
    sheet({title, small:true, body:`<p>${esc(text)}</p>`, foot:`<button class="btn" data-act="cf-no">Cancel</button><button class="btn ${danger ? 'dark bad' : 'dark'}" data-act="cf-yes" autofocus>${esc(ok)}</button>`, onClose:() => fin(false)});
    A['cf-yes'] = () => { closeSheet(true); fin(true); };
    A['cf-no'] = () => { closeSheet(true); fin(false); };
  });
}
document.addEventListener('keydown', e => {
  const top = stack[stack.length - 1]; if (!top) return;
  if (e.key === 'Escape') { e.preventDefault(); closeSheet(); return; }
  if (e.key === 'Tab') {
    const f = [...top.wrap.querySelectorAll('button,a[href],input,select,textarea,summary,[tabindex]:not([tabindex="-1"])')].filter(n => !n.disabled && n.offsetParent !== null);
    if (!f.length) return;
    const a = f[0], z = f[f.length - 1];
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  }
});

/* ---------- image intake (local only; re-encoding strips photo metadata) ---------- */
function pickFile(camera) {
  return new Promise(res => {
    const inp = camera ? $('#fileCam') : $('#fileUp');
    inp.value = '';
    const done = () => { window.removeEventListener('focus', onFocus); inp.onchange = null; inp.oncancel = null; };
    const onFocus = () => setTimeout(() => { if (!inp.files.length) { done(); res(null); } }, 600);
    inp.onchange = () => { done(); res(inp.files[0] || null); };
    inp.oncancel = () => { done(); res(null); };
    window.addEventListener('focus', onFocus);
    inp.click();
  });
}
async function intakeImage(file, max = 1200) {
  if (!file) return {cancel:true};
  if (!/^image\/(jpeg|png|webp|gif|heic|heif|avif)$/i.test(file.type) && !/\.(jpe?g|png|webp|gif|heic)$/i.test(file.name)) return {error:'That file isn\u2019t a photo. Choose a JPG, PNG or WebP image.'};
  if (file.size > 25 * 1024 * 1024) return {error:'That photo is over 25 MB. Choose a smaller one.'};
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .84));
    return await storeBlob(blob, c.width, c.height);
  } catch (e) { return {error:e.upload ? 'Your photo didn\u2019t upload. Check your connection and try again.' : 'This browser couldn\u2019t read that photo. Try a JPG or PNG.'}; }
}

// A profile photo: the middle square of the picture, 400 px, as a small JPEG.
async function squarePhoto(file) {
  if (!/^image\//i.test(file.type) && !/\.(jpe?g|png|webp|gif|heic)$/i.test(file.name)) return {error:'That file isn\u2019t a photo. Choose a JPG, PNG or WebP image.'};
  if (file.size > 25 * 1024 * 1024) return {error:'That photo is over 25 MB. Choose a smaller one.'};
  try {
    const bmp = await createImageBitmap(file), side = Math.min(bmp.width, bmp.height), out = Math.min(400, side);
    const c = document.createElement('canvas'); c.width = c.height = out;
    c.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, out, out);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .86));
    return await storeBlob(blob, out, out);
  } catch (e) { return {error:e.upload ? 'Your photo didn\u2019t upload. Check your connection and try again.' : 'This browser couldn\u2019t read that photo. Try a JPG or PNG.'}; }
}

async function storeBlob(blob, w, h) {
  // Photo file names can't be guessed (122 random bits), so a photo's address alone reveals nothing.
  const key = 'img' + (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : uid(''));
  let ref;
  if (CLOUD) {
    busy(true);
    try { ref = await CLOUD.upload(blob, key); } catch (e) { e.upload = true; throw e; } finally { busy(false); }
  } else { await idbPut(key, blob); ref = 'idb:' + key; }
  imgCache.set(ref, URL.createObjectURL(blob)); blobs.set(ref, {blob, w, h});
  return {ref, w, h};
}
// The photo as a JPEG blob with its size, for AI and crops.
async function photoData(ref) {
  if (blobs.has(ref)) return blobs.get(ref);
  const blob = await (await fetch(src(ref))).blob();
  const bmp = await createImageBitmap(blob), k = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const out = {blob:await new Promise(r => c.toBlob(r, 'image/jpeg', .84)), w:c.width, h:c.height};
  blobs.set(ref, out); return out;
}
let busyN = 0;
function busy(on) { busyN = Math.max(0, busyN + (on ? 1 : -1)); document.body.classList.toggle('busy', busyN > 0); }

/* ---------- routing ---------- */
const NAV = [['today','Feed','home'],['people','Friends','users'],['post','Fit check','plus'],['closet','Closet','hanger'],['profile','Profile','user']];
function route() {
  const h = (location.hash || '#today').slice(1);
  const m = h.match(/^(fit|tag|item|user|shop|trip)-(.+)$/);
  return m ? {v:m[1], id:m[2]} : {v:h || 'today'};
}
const tabFor = v => ({fit:'', tag:'post', item:'closet', haul:'closet', import:'closet', insights:'closet', user:'people', discover:'', activity:'', settings:'profile', premium:'premium', shop:'', trip:'trips'}[v] ?? v);
let lastHash = null;
/* Puts new HTML into root without taking away the field you are typing in. Swapping the
   whole screen on every keystroke (search, filters) used to replace the focused input
   with a copy, which closes the phone keyboard after each letter. When the focused
   field is still in the new HTML (same id), everything around it is swapped and the
   field itself stays, keeping focus, keyboard, cursor and typed text. Otherwise it
   falls back to a plain swap and puts focus back on the same id if it can. */
function setHtml(root, html) {
  const live = document.activeElement;
  const keep = live && live !== root && live.id && root.contains(live) && /^(INPUT|TEXTAREA)$/.test(live.tagName);
  if (!keep) { root.innerHTML = html; return; }
  const tpl = document.createElement('template'); tpl.innerHTML = html;
  const twin = tpl.content.getElementById(live.id);
  const path = (n, top) => { const p = []; for (; n && n !== top; n = n.parentNode) p.unshift(n); return p; };
  const po = path(live, root), pn = twin ? path(twin, tpl.content) : [];
  if (!twin || po.length !== pn.length || po.some((n, i) => n.tagName !== pn[i].tagName)) {
    const pos = live.selectionStart;
    root.innerHTML = html;
    const n = document.getElementById(live.id);
    if (n) { n.focus({preventScroll:true}); try { if (pos != null) n.setSelectionRange(pos, pos); } catch (x) {} }
    return;
  }
  po.forEach((o, d) => {
    const n = pn[d], parO = d ? po[d - 1] : root, parN = d ? pn[d - 1] : tpl.content;
    [...parO.childNodes].forEach(c => { if (c !== o) c.remove(); });
    const kids = [...parN.childNodes], at = kids.indexOf(n);
    o.before(...kids.slice(0, at)); o.after(...kids.slice(at + 1));
    [...o.attributes].forEach(a => { if (!n.hasAttribute(a.name)) o.removeAttribute(a.name); });
    [...n.attributes].forEach(a => { if (!(o === live && a.name === 'value') && o.getAttribute(a.name) !== a.value) o.setAttribute(a.name, a.value); });
  });
}
function render() {
  if (CLOUD && !ME) return renderAuth();
  if (CLOUD && WAIT) return renderWaiting();
  if (!S) return;
  const r = route(), view = V[r.v] || V.today;
  const changed = lastHash !== location.hash; lastHash = location.hash;
  const y = window.scrollY;
  const main = $('#main'), prevV = main.dataset.v;
  main.dataset.v = r.v;
  const old = loadedImgs(main);
  setHtml(main, view(r));
  window.FLSplash?.done();
  keepImgs(main, old);
  window.FLFeel?.screen(main, changed, prevV, r.v);
  const tab = tabFor(r.v), n = unread();
  $('#tabs').innerHTML = NAV.map(([k, l, i]) => `<a href="#${k}" class="${k === 'post' ? 'pp' : ''}" ${tab === k ? 'aria-current="page"' : ''}>${k === 'post' ? `<span class="c">${ic(i)}</span><span>${l}</span>` : ic(i) + `<span>${l}</span>`}</a>`).join('');
  $('#railLinks').innerHTML = [...NAV.filter(x => x[0] !== 'post'), null, ['people','People','users'], ['activity','Activity','bell'], ['settings','Settings','gear'], ['premium','Pro','spark'], ...(CLOUD ? PRO_TOOLS.map(([k, l, i]) => [k, l === 'Weekly planner' ? 'Planner' : l, i]) : [])].map(x => !x ? '<hr>' :
    `<a class="l" href="#${x[0]}" ${tab === x[0] ? 'aria-current="page"' : ''}>${ic(x[2])}${x[1]}${x[0] === 'activity' && n ? `<span class="badge">${n}</span>` : ''}</a>`).join('');
  $('#topIcons').innerHTML = `${isPremium() ? '' : `<a class="ib" href="#premium" aria-label="Pro">${ic('spark')}</a>`}<a class="ib" href="#discover" aria-label="Discover public fits">${ic('compass')}</a><a class="ib" href="#activity" aria-label="Activity${n ? `, ${n} unread` : ''}">${ic('bell')}${n ? '<span class="dot"></span>' : ''}</a>`;
  $('#side').innerHTML = sideHtml();
  if (changed) { window.scrollTo(0, 0); $('#main').focus({preventScroll:true}); } else window.scrollTo(0, y);
}
// A re-render (after a like, a save, a comment) rebuilds the screen's HTML. Photos that were
// already showing are moved into the new HTML as they are, so they don't blank and reload.
function loadedImgs(root) {
  const m = new Map();
  root.querySelectorAll('img').forEach(img => { if (img.complete && img.naturalWidth) { const k = img.getAttribute('src'); m.has(k) ? m.get(k).push(img) : m.set(k, [img]); } });
  return m;
}
function keepImgs(root, old) {
  if (!old.size) return;
  root.querySelectorAll('img').forEach(n => {
    const o = old.get(n.getAttribute('src'))?.shift(); if (!o) return;
    [...o.attributes].forEach(x => { if (!n.hasAttribute(x.name)) o.removeAttribute(x.name); });
    [...n.attributes].forEach(x => { if (x.name !== 'src') o.setAttribute(x.name, x.value); });
    o.classList.add('ld'); n.replaceWith(o);
  });
}
// New followers you haven't followed back yet (unread "started following you").
const newFollowers = () => S.notifications.filter(n => n.type === 'follow' && !n.read && n.userId && follow(n.userId, ME) && !follow(ME, n.userId)).map(n => n.userId).filter((id, i, a) => a.indexOf(id) === i);
// The one button for a person: Follow, Follow back, Following, or Friends. Tapping Following or Friends unfollows.
function followBtn(u, big) {
  if (u.id === ME || blocked(ME, u.id)) return '';
  const sm = 'btn sm';
  if (areFriends(ME, u.id)) return `<button class="${sm}" data-act="unfollow" data-id="${u.id}" aria-label="Friends with ${esc(u.name)}. Tap to unfollow">${ic('check', 'sm')}Friends</button>`;
  if (follow(ME, u.id)) return `<button class="${sm}" data-act="unfollow" data-id="${u.id}" aria-label="Following ${esc(u.name)}. Tap to unfollow">Following</button>`;
  if (follow(u.id, ME)) return `<button class="${sm} lime" data-act="follow" data-id="${u.id}">Follow back</button>`;
  if (!canFollow(u)) return big ? `<span class="small mut">Not taking new followers</span>` : '';
  return `<button class="${sm} lime" data-act="follow" data-id="${u.id}">${big ? ic('plus', 'sm') : ''}Follow</button>`;
}

/* ---------- views ---------- */
const V = {};
function greeting() { const h = new Date().getHours(); return h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; }
function sideHtml() {
  const days = outfitDays(ME, '7').size, W = wearIndex(ME, '30');
  const top = [...W.count].sort((a, b) => b[1] - a[1])[0];
  const req = newFollowers().slice(0, 3).map(user);
  return `<h3>This week</h3>
  <div class="card"><p class="small mut">Days logged</p><p style="font-size:34px;font-weight:750;letter-spacing:-.03em">${days}<span class="mut" style="font-size:18px"> / 7</span></p>
  ${top ? `<p class="small" style="margin-top:6px">Most worn this month: <b>${esc(itemTitle(item(top[0])))}</b></p>` : ''}</div>
  ${req.length ? `<h3>New followers</h3>${req.map(u => `<div class="card row">${av(u)}<div style="flex:1"><b>${esc(u.name)}</b><div class="xs mut">@${esc(u.handle)}</div></div>${followBtn(u)}</div>`).join('')}` : ''}
  ${isPremium() ? '' : `<h3>Pro</h3><a class="card prem-side" href="#premium">${ic('spark')}<span><b>${CLOUD ? 'Planner, packing lists, Style DNA' : 'Outfit ideas and no ads'}</b><small class="mut">${CLOUD && PRO?.trialUsed ? 'See what Pro adds' : 'Try Pro free for 7 days'}</small></span></a>`}
  ${CLOUD ? '' : '<p class="demo"><b>DEMO</b> Fictional people and brands. Sample photos from Pexels.</p>'}`;
}

V.today = () => {
  const u = me(), t = today(), mine = S.posts.filter(p => p.authorId === ME && p.date === t).sort((a, b) => b.at.localeCompare(a.at));
  const main = mine.find(p => p.primary) || mine[0];
  const last7 = [...Array(7)].map((_, i) => ymd(ago(6 - i)));
  const logged = outfitDays(ME, 'all');
  const remShow = u.reminderOn && S.remDismissed !== t;
  const req = newFollowers().map(user);
  const feed = S.posts.filter(p => p.authorId !== ME && follow(ME, p.authorId) && canViewOutfit(ME, p)).sort((a, b) => b.at.localeCompare(a.at));
  const status = main ? `
    <div class="done"><a href="#fit-${main.id}" aria-label="Open today\u2019s fit">${postImg(main)}</a><div class="stack" style="gap:8px">
      <h2>Today\u2019s fit is logged</h2>
      <div class="row">${audPill(main.audience)}<span class="xs mut">${new Date(main.at).toLocaleTimeString('en-US', {hour:'numeric', minute:'2-digit'})}</span></div>
      ${mine.map(aiNudge).join('')}
      ${mine.length > 1 ? `<p class="xs mut">${mine.length} fits today. The first one is your daily fit for history.</p>` : ''}
    </div></div>` : `
    <div class="hero">
      <h2>Today\u2019s fit check</h2>
      <p class="mut">Snap what you\u2019re wearing. It goes straight into your diary, even if nobody else sees it.</p>
      <div class="row"><a class="btn lime" href="#post">${ic('camera')}Post your fit</a>${audPill(u.defaultAudience)}</div>
      <div class="row" style="gap:12px"><div class="streak" aria-hidden="true">${last7.map(d => `<span class="${logged.has(d) ? 'on' : ''}">${parseYmd(d).toLocaleDateString('en-US', {weekday:'narrow'})}</span>`).join('')}</div>
      <span class="xs mut">${plural(last7.filter(d => logged.has(d)).length, 'day')} logged this week</span></div>
    </div>`;
  return `<section class="hello"><p class="mut">${new Date().toLocaleDateString('en-US', {weekday:'long', month:'long', day:'numeric'})}</p><h1>${greeting()}, ${esc(u.name)}</h1></section>
  ${installHint()}
  ${main ? '' : todayFitHtml()}
  ${CLOUD && isPremium() ? proToolsRow() : ''}
  <section class="card todaycard" aria-label="Today\u2019s fit check">${status}
    ${!main && remShow ? `<div class="rem">${ic('sun', 'sm')}<span>Morning reminder is set for ${fmtTime(u.reminderTime)}. Post whenever suits you.</span><button class="ib" data-act="dismiss-rem" aria-label="Dismiss reminder">${ic('x', 'sm')}</button></div>` : ''}
  </section>
  ${req.map(r => `<div class="card req">${av(r)}<div style="flex:1"><b>${esc(r.name)}</b> <span class="mut small">followed you. Follow back to be friends</span></div><button class="btn sm" data-act="dismiss-follower" data-id="${r.id}">Not now</button>${followBtn(r)}</div>`).join('')}
  ${getStarted()}
  <div class="seg feedtabs" role="group" aria-label="Which fits to show"><button data-act="feed-tab" data-v="friends" aria-pressed="${ui.feedTab !== 'all'}">Friends</button><button data-act="feed-tab" data-v="all" aria-pressed="${ui.feedTab === 'all'}">${ic('flame', 'sm')}Trending</button></div>
  ${ui.feedTab === 'all' ? everyoneFeed() : `<section class="sec">
  ${trendingStrip()}
  ${feed.length === 0 ? firstFeed(friendIds(ME).length > 0) : feedByDay(feed, feedAds()) + `<p class="demo" style="justify-content:center;margin-top:-4px">That\u2019s everything from your friends${followingIds(ME).length ? ' and people you follow' : ''}. No endless scroll.</p>`}
  </section>`}`;
};

/* --- Trending: fits set to Everyone, from anyone you can see, ranked by likes and how new they are.
   A fit with more likes climbs, so it reaches more people, and every fit slowly sinks as it ages.
   Invite-only: the database only shows these to approved accounts. --- */
const TREND_DAYS = 14;  // how far back the Trending tab looks
const TREND_MIN = 3;    // likes (not counting your own) before a fit gets the Trending badge
const TREND_TOP = 10;   // at most this many badges at once
function likeCounts() {
  const n = new Map(), byId = new Map(S.posts.map(p => [p.id, p]));
  S.reactions.forEach(r => { const p = byId.get(r.postId); if (p && r.userId !== p.authorId) n.set(r.postId, (n.get(r.postId) || 0) + 1); });
  return n;
}
function trending() {
  const n = likeCounts(), cut = Date.now() - TREND_DAYS * 864e5;
  const score = p => ((n.get(p.id) || 0) + 1) / Math.pow(Math.max(0, (Date.now() - Date.parse(p.at)) / 36e5) + 2, 1.3);
  const list = S.posts.filter(p => p.audience === 'public' && canViewOutfit(ME, p) && Date.parse(p.at) >= cut && !modOf(p))
    .map(p => ({p, likes: n.get(p.id) || 0, score: score(p)}))
    .sort((a, b) => b.score - a.score || b.p.at.localeCompare(a.p.at));
  const hot = new Set(list.filter(x => x.likes >= TREND_MIN).slice(0, TREND_TOP).map(x => x.p.id));
  return list.map(x => ({...x, hot: hot.has(x.p.id)}));
}
function everyoneFeed() {
  const list = trending(), u = me();
  const nudge = !u.featureOk && S.posts.some(p => p.authorId === ME && p.audience === 'public')
    ? `<div class="card featnudge">${ic('flame', 'sm')}<span><b>Top Fits drops every Friday</b><small class="mut">The week\u2019s 5 most-liked fits set to Everyone get reposted by FridayLooks. Want yours in it?</small></span><button class="btn sm lime" data-act="feature-on">Feature me</button></div>` : '';
  if (!list.length) return `<section class="sec">${nudge}<div class="empty"><h3>Nothing trending yet</h3><p>Fits set to Everyone show up here for everyone on FridayLooks. The ones with the most likes rise to the top.</p></div></section>`;
  return `<section class="sec">${nudge}<div class="feedgrid">${list.map(x => postCard(x.p, x)).join('')}</div>
  <p class="demo" style="justify-content:center;margin-top:-4px">That\u2019s every public fit from the last ${TREND_DAYS} days.</p></section>`;
}
// On the Friends tab: up to 3 trending fits from people you don't follow yet, so popular fits reach more people.
function trendingStrip() {
  const hot = trending().filter(x => x.hot && x.p.authorId !== ME && !follow(ME, x.p.authorId)).slice(0, 3);
  if (!hot.length) return '';
  return `<section class="trendstrip" aria-label="Trending on FridayLooks"><header class="row between"><h2>${ic('flame', 'sm')}Trending</h2><button class="small linkish" data-act="feed-tab" data-v="all">See all</button></header>
    <div class="grid g3">${hot.map(x => { const a = user(x.p.authorId); return `<a class="tile" href="#fit-${x.p.id}" aria-label="${esc(a.name)}\u2019s fit, ${plural(x.likes, 'like')}">${postImg(x.p)}<div class="cap"><span class="pill">${esc(a.name)}</span><span class="pill">${ic('heart')}${x.likes}</span></div></a>`; }).join('')}</div></section>`;
}
// On the Feed: what the AI is doing with one of today's fits, so you can come back to confirm it.
function aiNudge(p) {
  const st = aiState.get(p.id), n = S.suggestions.filter(s => s.postId === p.id).length;
  if (st === 'working' || (p.aiPending && !st)) return `<a class="ainudge" href="#fit-${p.id}"><span class="ainudge-dot" aria-hidden="true"></span>AI is finding the pieces in your fit</a>`;
  if (st?.error) return `<a class="ainudge bad" href="#fit-${p.id}">${ic('info', 'sm')}The AI scan didn\u2019t finish. Tap to try again</a>`;
  if (n) return `<a class="btn sm lime" href="#fit-${p.id}" style="justify-self:start">${ic('spark', 'sm')}Confirm ${plural(n, 'piece')}</a>`;
  return '';
}
const fmtTime = t => { const [h, m] = (t || '08:00').split(':').map(Number); const d = new Date(); d.setHours(h, m); return d.toLocaleTimeString('en-US', {hour:'numeric', minute:'2-digit'}); };

function dayLabel(d) { const n = dayDiff(today(), d); return n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : n < 7 ? parseYmd(d).toLocaleDateString('en-US', {weekday:'long'}) : fmtDay(d, {weekday:'short', month:'short', day:'numeric'}); }
// Sponsored fits slot in after every third friend post, never more often.
function feedByDay(list, ads = []) { let last = '', k = 0; return '<div class="feedgrid">' + list.map((p, i) => { const l = dayLabel(p.date), h = l !== last ? `<h2 class="day">${l}</h2>` : ''; last = l; const ad = i % 3 === 2 && ads[k] ? adCard(ads[k++]) : ''; return h + postCard(p) + ad; }).join('') + '</div>'; }
function postCard(p, tr = null) {
  const a = user(p.authorId), liked = S.reactions.some(r => r.postId === p.id && r.userId === ME), saved = S.saved.includes(p.id);
  const vt = visibleTags(ME, p), tg = vt.length, shopN = vt.filter(tagShop).length, cms = S.comments.filter(c => c.postId === p.id);
  return `<article class="card post" aria-label="${esc(a.name)}\u2019s fit">
    <header><a class="who" href="#user-${a.id}" style="text-decoration:none">${av(a)}<span><b>${esc(a.name)}</b><small>${rel(p.at)}</small></span></a>${tr?.hot ? `<span class="trendb">${ic('flame', 'sm')}Trending</span>` : ''}<a class="btn sm seefit" href="#fit-${p.id}">See fit</a>${isMine(p) ? '' : reportBtn(p)}</header>
    ${isMine(p) ? `<a class="photo" href="#fit-${p.id}">${postImg(p)}</a>` : `<div class="photo" data-like="${p.id}">${postImg(p)}</div>`}
    <div class="acts">
      <button class="ib heart" data-act="like" data-id="${p.id}" aria-pressed="${liked}" aria-label="${liked ? 'Unlike' : 'Like'}">${ic('heart')}</button>${tr ? `<span class="likes">${tr.likes ? plural(tr.likes, 'like') : ''}</span>` : ''}
      <a class="ib" href="#fit-${p.id}" aria-label="Comments (${cms.length})">${ic('chat')}</a>
      <button class="ib" data-act="save" data-id="${p.id}" aria-pressed="${saved}" aria-label="${saved ? 'Remove from saved' : 'Save fit'}">${ic('save')}</button>
      ${tg ? `<a class="tagc" href="#fit-${p.id}">${ic(shopN ? 'bag' : 'tag', 'sm')}${shopN ? `Shop ${plural(shopN, 'item')}` : plural(tg, 'item')}</a>` : ''}
    </div>
    <div class="body">
      ${p.caption ? `<p class="cm"><b>${esc(a.name)}</b>${esc(p.caption)}</p>` : ''}
      ${cms.length > 2 ? `<a class="small mut cm-all" href="#fit-${p.id}">View all ${cms.length} comments</a>` : ''}
      ${cms.filter(c => !c.parentId).slice(-2).map(c => `<p class="cm small"><a class="cm-who" href="${profHref(c.userId)}">${esc(user(c.userId).name)}</a>${mentions(c.text)}</p>`).join('')}
      <form class="cform" data-form="comment" data-id="${p.id}"><label class="sr" for="cm-${p.id}">Add a comment</label><input id="cm-${p.id}" type="text" maxlength="200" placeholder="Add a comment" autocomplete="off"><button class="btn sm">Post</button></form>
    </div></article>`;
}

/* --- Comments, laid out like other photo apps: photo on the left, name with the comment under it,
   a heart on the right, and Reply under the comment. Replies sit under the comment they answer
   (a reply to a reply joins the same thread, starting with @name). Tapping a photo or name opens
   that person's profile. --- */
const profHref = id => id === ME ? '#profile' : '#user-' + id;
const cLikes = id => (S.commentLikes || []).filter(l => l.commentId === id);
// Escapes the text and links @handles of people in the app to their profiles.
const mentions = t => esc(t).replace(/@([a-z0-9._]{3,20})/gi, (m, h) => { const u = S.users.find(x => x.handle?.toLowerCase() === h.toLowerCase()); return u ? `<a class="cm-at" href="${profHref(u.id)}">${m}</a>` : m; });
function commentRow(c, p) {
  const u = user(c.userId), lk = cLikes(c.id), liked = lk.some(l => l.userId === ME), canDel = c.userId === ME || isMine(p);
  return `<div class="cmt${c.parentId ? ' reply' : ''}" id="c-${c.id}">
    <a class="cmt-av" href="${profHref(u.id)}" aria-label="${esc(u.name)}’s profile">${av(u, 'sm')}</a>
    <div class="cmt-body">
      <div class="cmt-top"><a class="cmt-name" href="${profHref(u.id)}">${esc(u.name)}</a><span class="xs mut">${rel(c.at)}</span></div>
      <p class="cmt-text">${mentions(c.text)}</p>
      <div class="cmt-acts">${lk.length ? `<span>${plural(lk.length, 'like')}</span>` : ''}${p.audience !== 'private' ? `<button data-act="reply-comment" data-id="${c.id}">Reply</button>` : ''}${canDel ? `<button data-act="del-comment" data-id="${c.id}" aria-label="Delete ${c.userId === ME ? 'your' : esc(u.name) + '’s'} comment">Delete</button>` : ''}</div>
    </div>
    <button class="ib cmt-heart" data-act="like-comment" data-id="${c.id}" aria-pressed="${liked}" aria-label="${liked ? 'Unlike' : 'Like'} comment">${ic('heart', 'sm')}</button>
  </div>`;
}
function commentsHtml(p, cms) {
  const top = cms.filter(c => !c.parentId || !cms.some(x => x.id === c.parentId)), rt = ui.replyTo?.postId === p.id ? ui.replyTo : null;
  const thread = c => {
    const rs = cms.filter(x => x.parentId === c.id && x !== c), open = ui.openReplies.has(c.id);
    return commentRow(c, p) + (rs.length ? `<div class="cmt-replies">
      <button class="cmt-more" data-act="toggle-replies" data-id="${c.id}" aria-expanded="${open}">${open ? 'Hide replies' : `View ${plural(rs.length, 'reply', 'replies')}`}</button>
      ${open ? rs.map(r => commentRow(r, p)).join('') : ''}</div>` : '');
  };
  return `<section class="stack cmts" style="gap:4px"><h2>Comments</h2>
    ${top.length ? top.map(thread).join('') : '<p class="small mut">No comments yet. Start the conversation.</p>'}
    ${p.audience !== 'private' ? `${rt ? `<div class="cmt-replying small"><span>Replying to <b>${esc(user(rt.userId).name)}</b></span><button class="btn sm ghost" data-act="cancel-reply" aria-label="Cancel reply">${ic('x', 'sm')}</button></div>` : ''}
    <form class="cform" data-form="comment" data-id="${p.id}">${av(me(), 'sm')}<label class="sr" for="cmf-${p.id}">${rt ? 'Write a reply' : 'Add a comment'}</label><input id="cmf-${p.id}" type="text" maxlength="200" placeholder="${rt ? `Reply to ${esc(user(rt.userId).name)}` : 'Add a comment'}" autocomplete="off"><button class="btn sm">Post</button></form>` : ''}</section>`;
}

/* --- Post flow: open the camera, tap the shutter, it's posted --- */
// The camera lives in its own full-screen layer (#cam) so re-renders of the page never restart it.
// After the snap the photo shrinks into the "Posted" screen below and the AI starts on its own.
V.post = () => {
  const d = ui.draft;
  const p = d?.postId && post(d.postId);
  if (!p) { if (d?.postId) ui.draft = null; setTimeout(openCam); return '<div class="camspace" aria-hidden="true"></div>'; }
  closeCam();
  const sugs = S.suggestions.filter(s => s.postId === p.id), st = aiState.get(p.id);
  return `<div class="posted">
    <div class="posted-pic ${d.fresh ? 'in' : ''}">${postImg(p)}<span class="posted-ok">${ic('check', 'sm')}</span></div>
    <div class="stack" style="gap:10px;min-width:0">
      <h1>Posted</h1>
      <p class="small mut">Saved to ${fmtDay(p.date, {weekday:'long', month:'long', day:'numeric'})}.</p>
      <label class="audsel">${ic(AUD[p.audience].icon, 'sm')}<span class="sr">Who sees this fit</span><select data-on="fit-aud" data-id="${p.id}">${Object.entries(AUD).map(([k, v]) => `<option value="${k}" ${p.audience === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
      <label class="sr" for="pcap">Caption</label><input id="pcap" class="capin" type="text" data-on="post-cap" data-id="${p.id}" maxlength="200" value="${esc(p.caption)}" placeholder="Add a caption (optional)" autocomplete="off">
    </div></div>
    ${aiStatus(p, 'sec') || (sugs.length ? `<section class="sec card pad">${sugPanel(p)}</section>` : !Vision.connected && isUpload(p.img) ? `<div class="note sec">${ic('info', 'sm')}<span>AI matching is not connected in this demo, so your own photo gets no automatic suggestions. Tag pieces by tapping them on the photo.</span></div>` : '')}
    ${st === 'working' ? `<p class="xs mut sec" style="text-align:center">You don\u2019t have to wait. Leave any time and the pieces will be ready to confirm on your Feed.</p>` : ''}
    <div class="row sec" style="justify-content:center"><button class="btn dark" data-act="post-done" style="min-width:160px">Done</button></div>`;
};
function sugPanel(p) {
  const sugs = S.suggestions.filter(s => s.postId === p.id);
  if (!sugs.length) return '';
  const matches = sugs.filter(s => s.itemId && item(s.itemId)).length;
  return `<div class="row between"><h2>${Vision.connected ? 'Found in your fit' : 'Suggested from your closet'}</h2>${matches > 1 ? `<button class="btn sm dark" data-act="sug-all" data-id="${p.id}">${ic('check', 'sm')}Confirm all ${matches}</button>` : `<span class="pill">${ic('spark')}${Vision.connected ? 'AI' : 'Simulated'}</span>`}</div>
  <p class="small mut" style="margin-top:4px">${Vision.connected ? 'AI can get things wrong.' : 'Demo suggestions for the sample photo.'} Tap a name to change it. Nothing is added until you confirm.</p>
  <div style="margin-top:6px">${sugs.map(s => { const it = s.itemId && item(s.itemId); return `<div class="sug"><div class="th">${it ? itemPic(it) : thumb(s.photo, 'Possible new item')}</div><div class="stack" style="gap:8px">
    <div><button class="sugname" data-act="sug-other" data-id="${s.id}"><b>${esc(s.text)}</b></button><div class="xs mut">${s.conf} · ${esc(it ? it.category : s.category)}${it ? ' · already in closet' : ' · not in your closet yet'}${!it && !s.brand && s.brandGuess ? ` · might be ${esc(s.brandGuess)}` : ''}</div></div>
    <div class="row" style="gap:6px">${it ? `<button class="btn sm dark" data-act="sug-ok" data-id="${s.id}">${ic('check', 'sm')}Confirm</button>` : `<button class="btn sm dark" data-act="sug-new" data-id="${s.id}">${ic('plus', 'sm')}Add to closet</button>`}<button class="ib" data-act="sug-no" data-id="${s.id}" aria-label="Not in this fit">${ic('x', 'sm')}</button></div>
  </div></div>`; }).join('')}</div>`;
}

/* --- Tag screen --- */
V.tag = ({id}) => {
  const p = post(id);
  if (!p || !isMine(p)) return notFound();
  const tags = tagsOf(p.id);
  const sugs = S.suggestions.filter(s => s.postId === p.id);
  return `<a class="btn sm ghost" href="#fit-${p.id}" style="margin-left:-10px">${ic('back', 'sm')}Back to fit</a>
  <div class="fitlayout" style="margin-top:8px">
    <div><div class="stage tapping" data-act="stage-tap" data-id="${p.id}" role="img" aria-label="${esc(p.alt || 'Your outfit photo')}. Tap a piece of clothing to tag it.">${postImg(p)}
      ${tags.map(t => `<button class="hs on ${t.vis === 'private' ? 'priv' : ''}" style="left:${t.x * 100}%;top:${t.y * 100}%" data-act="edit-tag" data-id="${t.id}" aria-label="Edit tag: ${esc(itemTitle(tagInfo(t)) || 'item')}"><span></span></button>`).join('')}
      ${sugs.map(s => `<button class="hs sug" style="left:${s.x * 100}%;top:${s.y * 100}%" data-act="sug-focus" data-id="${s.id}" aria-label="Suggestion: ${esc(s.text)}"><span>?</span></button>`).join('')}
    </div></div>
    <div class="stack meta">
      <h1>Tag clothing</h1>
      <p class="mut">Tap the hoodie, shoes, jacket or anything else on the photo. Only the category is required.</p>
      <button class="btn" data-act="tag-list">${ic('plus', 'sm')}Add a tag without tapping the photo</button>
      ${aiStatus(p) || (sugs.length ? `<div class="card pad">${sugPanel(p)}</div>` : !Vision.connected && p.img.startsWith('idb:') ? `<div class="note">${ic('info', 'sm')}<span>AI matching is not connected in this demo. Tag pieces manually.</span></div>` : Vision.connected && !tags.length ? `<button class="btn" data-act="ai-retry" data-id="${p.id}">${ic('spark', 'sm')}Find my clothes with AI</button>` : '')}
      <section><h2 style="margin-bottom:6px">Tagged in this fit (${tags.length})</h2>
      ${tags.length ? `<div class="list">${tags.map(t => { const inf = tagInfo(t); return `<button class="li" data-act="edit-tag" data-id="${t.id}"><span class="th">${t.itemId ? itemPic(inf) : `<div class="ph">${catIcon(inf?.category)}</div>`}</span><span class="tx"><b>${esc(itemTitle(inf) || 'Untitled item')}</b><small>${esc(inf?.category || '')}${t.itemId ? ' · in closet' : ' · this fit only'}${t.vis === 'private' ? ' · private to you' : ''}</small></span>${ic('edit', 'sm')}</button>`; }).join('')}</div>` : `<p class="mut small">Nothing tagged yet. That\u2019s fine too.</p>`}
      </section>
      <a class="btn dark" href="#fit-${p.id}">Done</a>
    </div></div>`;
};

/* tag sheet */
let TD = null; // tag draft
function openTagSheet(init) {
  const p = post(init.postId);
  TD = {mode:'existing', q:'', cat:'', itemId:null, vis:'audience', addToCloset:true, form:{category:'', brand:'', name:'', color:'', link:'', notes:'', price:'', size:'', purchasedAt:'', photo:null}, results:null, productId:null, none:false, err:'', ...init};
  if (TD.tagId) {
    const t = S.tags.find(x => x.id === TD.tagId);
    TD.vis = t.vis; TD.x = t.x; TD.y = t.y;
    if (t.itemId) { TD.mode = 'existing'; TD.itemId = t.itemId; }
    else { TD.mode = 'new'; TD.addToCloset = false; Object.assign(TD.form, t.standalone || {}); TD.productId = t.standalone?.productId || null; }
  }
  const e = sheet({title:TD.tagId ? 'Edit tag' : 'Tag clothing', body:'', onClose:() => { TD = null; }});
  e.render = drawTagSheet; drawTagSheet();
}
function drawTagSheet() {
  const d = TD, p = post(d.postId);
  const mine = activeItems(ME).filter(i => (!d.cat || i.category === d.cat) && (!d.q || (i.name + ' ' + i.brand + ' ' + i.category + ' ' + i.color).toLowerCase().includes(d.q.toLowerCase())));
  const W = wearIndex();
  const audWord = p.audience === 'private' ? 'Only you can see this fit, so item details stay private either way.' : p.audience === 'friends' ? 'This fit is shared with friends. Choose whether they can see this item\u2019s brand and name.' : 'This fit is public. Choose whether viewers can see this item\u2019s brand and name.';
  const body = `
  <div class="seg" role="group" aria-label="Tag type"><button data-act="td-mode" data-v="existing" aria-pressed="${d.mode === 'existing'}">Existing closet item</button><button data-act="td-mode" data-v="new" aria-pressed="${d.mode === 'new'}">Add new item</button></div>
  ${d.mode === 'existing' ? `
    <div class="search">${ic('search', 'sm')}<label class="sr" for="td-q">Search your closet</label><input id="td-q" type="search" data-on="td-q" value="${esc(d.q)}" placeholder="Search brand, name or category"></div>
    <label class="f"><span class="sr">Filter by category</span><select id="td-cat" data-on="td-cat"><option value="">All categories</option>${CATS.map(c => `<option ${d.cat === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    <div class="list" role="listbox" aria-label="Your closet items">${mine.length ? mine.map(i => `<button class="li" role="option" data-act="td-pick" data-id="${i.id}" aria-pressed="${d.itemId === i.id}" aria-selected="${d.itemId === i.id}"><span class="th">${itemPic(i)}</span><span class="tx"><b>${esc(itemTitle(i))}</b><small>${esc(noBrand(i.brand) ? 'No brand' : i.brand)} · ${esc(i.category)} · ${plural(W.count.get(i.id) || 0, 'wear')}</small></span>${d.itemId === i.id ? ic('check') : ''}</button>`).join('') : `<p class="mut small" style="padding:12px 0">No closet items match. Try another search or add a new item.</p>`}</div>
  ` : itemFormHtml(d, 'td')}
  <fieldset style="border:0;padding:0;margin:0" class="stack"><legend class="small" style="font-weight:600;margin-bottom:6px">Who can see this item\u2019s details?</legend>
    <p class="xs mut" style="margin-top:-4px">${audWord}</p>
    <label class="opt"><input type="radio" name="tdv" value="audience" data-on="td-vis" ${d.vis === 'audience' ? 'checked' : ''}><span><b>${ic('eye', 'sm')}Anyone who can see this fit</b><span class="small mut">Shows the tag, brand and product to the fit\u2019s audience (${AUD[p.audience].label}).</span></span></label>
    <label class="opt"><input type="radio" name="tdv" value="private" data-on="td-vis" ${d.vis === 'private' ? 'checked' : ''}><span><b>${ic('lock', 'sm')}Private to me</b><span class="small mut">The tag is hidden from everyone else, including its count and links.</span></span></label>
  </fieldset>
  ${d.err ? `<p class="err" role="alert">${esc(d.err)}</p>` : ''}`;
  const foot = `${d.tagId ? `<button class="btn bad" data-act="td-remove">${ic('trash', 'sm')}Remove tag</button>` : ''}<button class="btn dark" data-act="td-save">${d.tagId ? 'Save changes' : 'Save tag'}</button>`;
  setSheet(body, foot);
}
function itemFormHtml(d, pre) {
  const f = d.form;
  return `${pre === 'td' ? '' : itemPhotoHtml(d, pre)}
  <label class="f">Category <small>Required</small><select id="${pre}-category" data-on="${pre}-f" data-k="category" required><option value="">Choose a category</option>${CATS.map(c => `<option ${f.category === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
  <label class="f">Brand <small>Optional. Pick one or type your own.</small><span class="bacwrap"><input id="${pre}-brand" type="text" data-on="${pre}-f" data-k="brand" data-brand-ac value="${esc(f.brand)}" placeholder="Start typing, e.g. Nike, Uniqlo" autocomplete="off" autocapitalize="words" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${pre}-brand-list"><span class="bac" id="${pre}-brand-list" role="listbox" hidden></span></span></label>
  ${d.brandGuess && !(f.brand || '').trim() ? `<div class="note bguess">${ic('spark', 'sm')}<span style="flex:1">AI thinks this might be <b>${esc(d.brandGuess)}</b>${d.brandWhy ? ` <span class="mut">(${esc(d.brandWhy)})</span>` : ''}. It\u2019s a guess from the design, so check the label.</span><button class="btn sm" data-act="${pre}-useguess">Use it</button></div>` : ''}
  <div class="two"><label class="f">Item name <small>Optional</small><input id="${pre}-name" type="text" data-on="${pre}-f" data-k="name" value="${esc(f.name)}" maxlength="60" placeholder="Gray hoodie"></label>
  <label class="f">Color <small>Optional</small><input id="${pre}-color" type="text" data-on="${pre}-f" data-k="color" value="${esc(f.color)}" maxlength="30" placeholder="Gray"></label></div>
  <label class="f">Product link <small>Optional. Paste the item\u2019s page from the brand\u2019s site so people can open the exact piece.</small><input id="${pre}-link" type="url" inputmode="url" data-on="${pre}-f" data-k="link" value="${esc(f.link)}" maxlength="500" placeholder="https://www.nike.com/t/..." autocomplete="off" autocapitalize="off" spellcheck="false"></label>
  <details class="more"><summary>More details</summary><div class="stack">
    <div class="two"><label class="f">Size<input id="${pre}-size" type="text" data-on="${pre}-f" data-k="size" value="${esc(f.size)}" maxlength="20"></label>
    <label class="f">Price paid<input id="${pre}-price" type="number" min="0" step="0.01" inputmode="decimal" data-on="${pre}-f" data-k="price" value="${esc(f.price)}"></label></div>
    <label class="f">Date purchased<input id="${pre}-purchasedAt" type="date" data-on="${pre}-f" data-k="purchasedAt" value="${esc(f.purchasedAt)}"></label>
    <label class="f">Notes <small>Only you see notes</small><textarea id="${pre}-notes" data-on="${pre}-f" data-k="notes" maxlength="200">${esc(f.notes)}</textarea></label>
    ${pre === 'td' ? `<div class="row">${f.photo ? `<span class="th" style="width:56px;height:56px;border-radius:10px;overflow:hidden">${thumb(f.photo, 'Item photo')}</span>` : ''}<button class="btn sm" data-act="td-photo">${ic('image', 'sm')}${f.photo ? 'Replace photo' : 'Add item photo'}</button>${f.photo ? `<button class="btn sm ghost" data-act="td-nophoto">Remove</button>` : ''}</div>` : ''}
  </div></details>
  ${d.cropOffer ? `<label class="opt"><input type="checkbox" data-on="${pre}-crop" ${f.photo === d.cropOffer ? 'checked' : ''}><span><b>${d.cropCut ? 'Use the clean cut-out from this fit as the item photo' : 'Use a crop from this fit as the item photo'}</b><span class="small mut">Only with your OK. You can replace it later.</span></span></label>` : ''}
  ${productBlock(d, pre)}
  ${pre === 'td' ? `<label class="sw"><input type="checkbox" data-on="td-closet" ${d.addToCloset ? 'checked' : ''}>Add to my closet<span class="xs mut" style="font-weight:400">${d.addToCloset ? 'Counts as a wear for this fit' : 'Tag this fit only'}</span></label>` : ''}`;
}
// The item photo at the top of the add/edit form: snap the piece (camera) or pick one.
// On a new item the AI reads the photo, fills in the details and makes a clean cut-out.
function itemPhotoHtml(d, pre) {
  const f = d.form, x = d.snap || {};
  if (x.working) return aiLoader(x.key, 'AI is reading your photo', thumb(x.orig, 'Your photo'), 'snapload');
  const both = f.photo && x.cut && x.orig && (f.photo === x.cut || f.photo === x.orig);
  const dup = x.matchId && item(x.matchId);
  return `<div class="snap">
    <div class="snap-pic">${f.photo ? thumb(f.photo, 'Item photo') : `<span class="snap-empty">${ic('camera')}</span>`}</div>
    <div class="snap-txt">
      <b>Photo</b> <small class="mut">Optional${!d.id ? '. Snap just the piece and AI fills in the details.' : ''}</small>
      <div class="row" style="gap:6px;margin-top:8px"><button class="btn sm ${f.photo ? '' : 'dark'}" data-act="${pre}-cam">${ic('camera', 'sm')}${f.photo ? 'Retake' : 'Take photo'}</button><button class="btn sm" data-act="${pre}-photo">${ic('image', 'sm')}${f.photo ? 'Library' : 'Choose photo'}</button>${f.photo ? `<button class="ib" data-act="${pre}-nophoto" aria-label="Remove photo">${ic('trash', 'sm')}</button>` : ''}</div>
      ${both ? `<div class="seg sm" role="group" aria-label="Which picture to use" style="margin-top:8px"><button data-act="${pre}-usecut" aria-pressed="${f.photo === x.cut}">${ic('spark', 'sm')}Clean cut-out</button><button data-act="${pre}-useorig" aria-pressed="${f.photo === x.orig}">Original</button></div>` : ''}
    </div></div>
  ${x.note ? `<p class="xs mut" role="status">${ic('info', 'sm')} ${esc(x.note)}</p>` : ''}
  ${dup ? `<div class="note">${ic('info', 'sm')}<span style="flex:1">This looks like your <b>${esc(itemTitle(dup))}</b>, which is already in your closet.</span><a class="btn sm" href="#item-${dup.id}" data-act="close-then">View it</a></div>` : ''}`;
}
function productBlock(d, pre) {
  if (!lookupOn()) return `<p class="xs mut">Product lookup is turned off in Settings. Brand-only tags work fine.</p>`;
  const sel = d.productId && product(d.productId);
  if (sel) return `<div class="prod"><div class="th">${sel.photo ? thumb(sel.photo, sel.name) : `<div class="ph">${catIcon(sel.category)}</div>`}</div><div><b>${esc(sel.name)}</b><div class="xs mut">Confirmed by you · demo catalog listing</div><button class="btn sm ghost" data-act="${pre}-unprod" style="margin-left:-12px">Change</button></div></div>`;
  return `<div class="stack" style="gap:8px"><button class="btn" data-act="${pre}-find">${ic('search', 'sm')}Find this product <span class="xs mut">optional</span></button>
  ${d.results ? (d.results.length ? `<p class="xs mut">${ic('spark', 'sm')} Simulated lookup in a demo catalog, not live store results. Pick one only if it\u2019s exactly yours.</p>
    ${d.results.map(r => `<div class="prod"><div class="th">${r.photo ? thumb(r.photo, r.name) : `<div class="ph">${catIcon(r.category)}</div>`}</div><div><b>${esc(r.name)}</b><div class="xs mut">${esc(r.why)} · ${esc(r.color)} · ${esc(r.retailer)} · no price shown</div><button class="btn sm" data-act="${pre}-prod" data-id="${r.id}" style="margin-top:6px">This is mine</button></div></div>`).join('')}
    <button class="btn sm ghost" data-act="${pre}-none">None of these</button>` : `<p class="small mut">No likely matches in the demo catalog. The tag will show the brand only.</p>`) : ''}
  ${d.none ? `<p class="xs mut">OK, no exact product. Viewers will see “Brand only”.</p>` : ''}</div>`;
}

/* --- Fit detail --- */
V.fit = ({id}) => {
  const p = post(id);
  const viewer = isMine(p || {}) ? ({me:ME, friend:FRIEND_PREVIEW, public:ANON}[ui.fitAs] || ME) : ME;
  if (!p || !canViewOutfit(ME, p)) return notFound('This fit isn\u2019t available. It may be private or deleted.');
  const a = user(p.authorId), mine = isMine(p), preview = mine && viewer !== ME;
  if (preview && !canViewOutfit(viewer, p)) return `${previewBanner('fit')}<div class="empty"><h3>Hidden from this viewer</h3><p>${ui.fitAs === 'friend' ? 'A friend' : 'Someone who isn\u2019t your friend'} can\u2019t see this fit because it\u2019s set to ${AUD[p.audience].label}.</p></div>`;
  const tags = visibleTags(viewer, p), liked = S.reactions.some(r => r.postId === p.id && r.userId === ME), saved = S.saved.includes(p.id);
  const cms = S.comments.filter(c => c.postId === p.id);
  const likes = S.reactions.filter(r => r.postId === p.id);
  return `${preview ? previewBanner('fit') : ''}<a class="btn sm ghost" href="${mine ? '#profile' : '#today'}" style="margin-left:-10px">${ic('back', 'sm')}Back</a>
  <div class="fitlayout" style="margin-top:8px">
    <div class="stage ${ui.showTags ? '' : 'hidehs'}"${mine ? '' : ` data-like="${p.id}"`}>${postImg(p)}
      ${modOf(p) ? '' : tags.map(t => `<button class="hs ${t.vis === 'private' ? 'priv' : ''}" style="left:${t.x * 100}%;top:${t.y * 100}%" data-act="open-tag" data-id="${t.id}" data-viewer="${viewer}" aria-label="${esc(itemTitle(tagInfo(t)) || 'Tagged item')}"><span></span></button>`).join('')}
    </div>
    <div class="stack meta mag">
      <a class="who" href="${mine ? '#profile' : '#user-' + a.id}" style="text-decoration:none">${av(a)}<span><b>${esc(a.name)}</b><small>@${esc(a.handle)} · ${fmtDay(p.date, {weekday:'long', month:'long', day:'numeric'})}</small></span></a>
      ${p.caption ? `<h1>${esc(p.caption)}</h1>` : ''}
      <div class="row">${mine && !preview ? audPill(p.audience) : ''}${p.styles.map(s => `<span class="pill">${esc(s)}</span>`).join('')}</div>
      ${mine && !preview ? modNote(p) : ''}
      ${!mine ? `<div class="row"><button class="btn sm" data-act="like" data-id="${p.id}" aria-pressed="${liked}">${ic('heart', 'sm')}${liked ? 'Liked' : 'Like'}</button><button class="btn sm" data-act="save" data-id="${p.id}" aria-pressed="${saved}">${ic('save', 'sm')}${saved ? 'Saved' : 'Save'}</button>${preview ? '' : reportBtn(p, true)}</div>` : !preview ? `<p class="small mut">${likes.length ? `Liked by ${likes.map(r => esc(user(r.userId).name)).join(', ')}` : 'No likes yet'} · only you see this</p>` : ''}
      ${mine && !preview ? aiStatus(p) || (S.suggestions.some(s => s.postId === p.id) ? `<section class="card pad">${sugPanel(p)}</section>` : '') : ''}
      <section class="card pad stack" style="gap:6px">
        <div class="row between"><h2>Items in this fit</h2>${tags.length ? `<label class="sw small"><input type="checkbox" data-on="show-tags" ${ui.showTags ? 'checked' : ''}>Show on photo</label>` : ''}</div>
        ${tags.length ? `<div class="list">${tags.map(t => { const inf = tagInfo(t), pr = inf?.productId && product(inf.productId); return `<button class="li" data-act="open-tag" data-id="${t.id}" data-viewer="${viewer}"><span class="th">${t.itemId ? itemPic(inf) : `<div class="ph">${catIcon(inf?.category)}</div>`}</span><span class="tx"><b>${esc(itemTitle(inf))}</b><small>${esc(noBrand(inf?.brand) ? 'No brand' : inf.brand)} · ${esc(inf?.category)} · ${pr ? (shopItem(pr.id) ? `${money(PRICE[pr.id])} at ${STORE}` : 'Product confirmed') : 'Brand only'}${t.vis === 'private' ? ' · private to you' : ''}</small></span>${ic('next', 'sm')}</button>`; }).join('')}</div>` : `<p class="small mut">${mine ? 'No clothing tagged yet.' : 'No items shared for this fit.'}</p>`}
        ${mine && !preview ? `<a class="btn sm" href="#tag-${p.id}" style="justify-self:start">${ic('tag', 'sm')}${tagsOf(p.id).length ? 'Edit tags' : 'Tag clothing'}</a>` : ''}
      </section>
      ${mine && !preview ? `<section class="card pad stack">
        <label class="f">Audience<select id="fit-aud" data-on="fit-aud" data-id="${p.id}">${Object.entries(AUD).map(([k, v]) => `<option value="${k}" ${p.audience === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select><small>${AUD[p.audience].desc}</small></label>
        <button class="btn bad" data-act="del-post" data-id="${p.id}" style="justify-self:start">${ic('trash', 'sm')}Delete fit</button>
      </section>` : ''}
      ${!preview && (p.audience !== 'private' || cms.length) ? commentsHtml(p, cms) : ''}
    </div></div>`;
};
function previewBanner(kind) {
  const who = kind === 'fit' ? ui.fitAs : ui.viewAs;
  const act = kind === 'fit' ? 'fit-as' : 'view-as';
  return `<div class="banner" role="status">${ic('eye', 'sm')}<span style="flex:1 1 220px">Previewing as ${who === 'friend' ? 'a friend (Jordan)' : 'someone who isn\u2019t your friend'}. Private items and counts are hidden.</span><span class="row" style="gap:6px"><button class="btn sm" data-act="${act}" data-v="${who === 'friend' ? 'public' : 'friend'}">View as ${who === 'friend' ? 'public' : 'a friend'}</button><button class="btn sm" data-act="${act}" data-v="me">Exit preview</button></span></div>`;
}
function notFound(msg = 'That page doesn\u2019t exist.') { return `<div class="empty" style="margin-top:30px"><h3>Not found</h3><p>${esc(msg)}</p><a class="btn" href="#today">Go to Today</a></div>`; }

function openTagView(t, viewer, waited) {
  const p = post(t.postId), inf = tagInfo(t), mine = isMine(p) && viewer === ME;
  if (!canViewTag(viewer, t, p)) return;
  // the brand websites list is small and usually loaded already; wait for it once if not
  if (!brandSites && !waited) { loadBrandSites().then(() => openTagView(t, viewer, true)); return; }
  const pr = inf?.productId && product(inf.productId);
  const q = encodeURIComponent([noBrand(inf.brand) ? '' : inf.brand, inf.color, inf.name || inf.category].filter(Boolean).join(' '));
  const W = t.itemId ? wearIndex(item(t.itemId)?.ownerId) : null;
  sheet({title:itemTitle(inf) || inf.category, body:`
    <div style="width:140px;aspect-ratio:1;border-radius:14px;overflow:hidden;background:var(--soft)">${t.itemId ? itemPic(inf) : `<div class="ph">${catIcon(inf.category)}</div>`}</div>
    <dl class="kv"><dt>Category</dt><dd>${esc(inf.category)}</dd><dt>Brand</dt><dd>${esc(noBrand(inf.brand) ? 'No brand / vintage' : inf.brand)}</dd>${inf.color ? `<dt>Color</dt><dd>${esc(inf.color)}</dd>` : ''}${inf.name ? `<dt>Name</dt><dd>${esc(inf.name)}</dd>` : ''}${mine && W ? `<dt>Your wears</dt><dd>${W.count.get(t.itemId) || 0}</dd>` : ''}</dl>
    ${pr ? `<div class="prod"><div class="th">${pr.photo ? thumb(pr.photo, pr.name) : `<div class="ph">${catIcon(pr.category)}</div>`}</div><div><b>${esc(pr.name)}</b><div class="xs mut">Confirmed by ${mine ? 'you' : esc(user(p.authorId).name)}${PRICE[pr.id] != null ? ` · ${money(PRICE[pr.id])} at ${STORE}` : ''}</div></div></div>
      ${shopItem(pr.id) ? `<a class="btn dark" href="#shop-${pr.id}" data-act="close-then">${ic('bag', 'sm')}${mine ? 'Buy again' : 'Shop it'} · ${money(PRICE[pr.id])}</a>` : ''}`
      : cleanLink(inf.link) ? '' : `<div class="note">${ic('info', 'sm')}<span><b>Brand only.</b> The exact product hasn\u2019t been identified.</span></div>`}
    ${findItHtml(inf, !(pr && shopItem(pr.id)))}
    <a class="btn" href="https://www.google.com/search?tbm=shop&q=${q}" target="_blank" rel="noopener noreferrer">${ic('out', 'sm')}Search for similar <span class="xs mut">opens Google Shopping</span></a>
    ${pr && shopItem(pr.id) ? `<p class="xs mut">Affiliate link: Friday Looks may earn a small commission if you buy. The price is the same for you.</p>` : ''}`,
    foot: mine ? `${t.itemId ? `<a class="btn" href="#item-${t.itemId}" data-act="close-then">Open in closet</a>` : ''}<a class="btn dark" href="#tag-${p.id}" data-act="close-then">Edit tags</a>`
      : !isMine(p) ? `<button class="btn" data-act="inspo" data-id="${t.id}">${ic('save', 'sm')}Save to inspiration</button><button class="btn dark" data-act="own-this" data-id="${t.id}">I own this</button>` : ''
  });
}

/* --- Closet --- */
V.insights = () => { ui.closetTab = 'insights'; return V.closet(); };
V.closet = () => {
  const all = S.items.filter(i => i.ownerId === ME), act = all.filter(i => !i.archivedAt), W = wearIndex();
  const head = `<div class="row between" style="align-items:flex-end"><div><h1>Closet</h1><p class="mut">${plural(act.length, 'item')} in your current wardrobe${isPremium() ? ' · Pro, unlimited' : ` · <a href="#premium">${act.length} of ${FREE_LIMIT} on the free plan</a>`}</p></div>
    <div class="row"><a class="btn sm" href="#import">${ic('image', 'sm')}Import old fits</a><a class="btn sm" href="#haul">${ic('bag', 'sm')}Add new finds</a><button class="btn sm" data-act="snap-item">${ic('camera', 'sm')}Snap an item</button><button class="btn sm dark" data-act="add-item">${ic('plus', 'sm')}Add item</button></div></div>
    <div class="seg" role="group" aria-label="Closet view" style="margin-top:16px"><button data-act="ctab" data-v="items" aria-pressed="${ui.closetTab === 'items'}">All items</button><button data-act="ctab" data-v="insights" aria-pressed="${ui.closetTab === 'insights'}">Insights</button></div>`;
  if (ui.closetTab === 'insights') return head + insightsHtml();
  const brands = [...new Set(act.map(i => noBrand(i.brand) ? 'No brand / vintage' : i.brand.trim()))].sort();
  const colors = [...new Set(act.map(i => i.color).filter(Boolean))].sort();
  let list = (ui.showArch ? all : act).filter(i => {
    if (ui.ccat && (ui.ccat.startsWith('g:') ? GROUP[i.category] !== ui.ccat.slice(2) : i.category !== ui.ccat)) return false;
    if (ui.cbrand && (noBrand(i.brand) ? 'No brand / vintage' : i.brand.trim()) !== ui.cbrand) return false;
    if (ui.ccolor && i.color !== ui.ccolor) return false;
    if (ui.cq && !fold(i.name + ' ' + i.brand + ' ' + i.category + ' ' + i.color).includes(fold(ui.cq))) return false;
    return true;
  });
  const sorters = {recent:(a, b) => b.createdAt.localeCompare(a.createdAt), last:(a, b) => (W.last.get(b.id) || '').localeCompare(W.last.get(a.id) || ''), most:(a, b) => (W.count.get(b.id) || 0) - (W.count.get(a.id) || 0), least:(a, b) => (W.count.get(a.id) || 0) - (W.count.get(b.id) || 0), az:(a, b) => itemTitle(a).localeCompare(itemTitle(b))};
  list.sort(sorters[ui.csort]);
  const fav = [...W.count].sort((a, b) => b[1] - a[1]).map(([id]) => item(id)).find(i => i && !i.archivedAt);
  const filtered = ui.cq || ui.ccat || ui.cbrand || ui.ccolor;
  return head + (fav && !filtered ? `<div style="margin-top:16px">${completeLookHtml(fav, `Goes with your most worn piece: ${esc(itemTitle(fav))}`)}</div>` : '') + `
  <div class="stack" style="margin-top:14px">
    <div class="search">${ic('search', 'sm')}<label class="sr" for="cq">Search your closet</label><input id="cq" type="search" data-on="cq" data-search-ac="closet" value="${esc(ui.cq)}" placeholder="Search brand, category or item" autocomplete="off" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="cq-list"><span class="bac" id="cq-list" role="listbox" hidden></span></div>
    <div class="filters">
      <label><span class="sr">Category</span><select id="ccat" data-on="cfilter" data-k="ccat"><option value="">All categories</option>${['Tops','Bottoms','Outerwear','Shoes','Accessories'].map(g => `<option value="g:${g}" ${ui.ccat === 'g:' + g ? 'selected' : ''}>${g} (all)</option>`).join('')}${CATS.map(c => `<option ${ui.ccat === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
      <label><span class="sr">Brand</span><select id="cbrand" data-on="cfilter" data-k="cbrand"><option value="">All brands</option>${brands.map(b => `<option ${ui.cbrand === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select></label>
      <label><span class="sr">Color</span><select id="ccolor" data-on="cfilter" data-k="ccolor"><option value="">All colors</option>${colors.map(c => `<option ${ui.ccolor === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      <label><span class="sr">Sort</span><select id="csort" data-on="cfilter" data-k="csort">${[['recent','Recently added'],['last','Last worn'],['most','Most worn'],['least','Least worn'],['az','A to Z']].map(([v, l]) => `<option value="${v}" ${ui.csort === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    </div>
    <div class="row between"><span class="small mut">${plural(list.length, 'item')} shown</span><label class="sw small"><input type="checkbox" data-on="show-arch" ${ui.showArch ? 'checked' : ''}>Show archived</label></div>
  </div>
  ${list.length ? `<div class="closet" style="margin-top:12px">${list.map(i => { const n = W.count.get(i.id) || 0; return `<a class="ci ${i.archivedAt ? 'arch' : ''}" href="#item-${i.id}"><div class="pic">${itemPic(i)}</div><b>${esc(itemTitle(i))}</b><small>${esc(noBrand(i.brand) ? 'No brand' : i.brand)} · ${esc(i.category)}${i.archivedAt ? ' · archived' : ''}</small><div class="w">${n ? `${plural(n, 'wear')} <span class="mut" style="font-weight:500">· ${wornText(W.last.get(i.id)).replace('Last worn ', '')}</span>` : '<span class="mut" style="font-weight:500">Not worn yet</span>'}</div></a>`; }).join('')}</div>`
    : `<div class="empty" style="margin-top:12px"><h3>${act.length ? 'No matches' : 'Your closet is empty'}</h3><p>${act.length ? 'Try a different search or clear the filters.' : 'Snap a photo of a piece and AI fills in the details, or tag clothing on a fit.'}</p>${act.length ? '<button class="btn" data-act="clear-filters">Clear filters</button>' : `<div class="row" style="justify-content:center"><button class="btn lime" data-act="snap-item">${ic('camera', 'sm')}Snap an item</button><button class="btn" data-act="add-item">Add by hand</button></div>`}</div>`}`;
};

function insightsHtml() {
  const per = ui.period, W = wearIndex(ME, per), act = activeItems(ME);
  const posts = S.posts.filter(p => p.authorId === ME && (!sinceFor(per) || p.date >= sinceFor(per)));
  const days = outfitDays(ME, per);
  const worn = act.map(i => ({i, n:W.count.get(i.id) || 0})).filter(x => x.n).sort((a, b) => b.n - a.n || itemTitle(a.i).localeCompare(itemTitle(b.i)));
  const allW = wearIndex(ME, 'all');
  const recent = act.filter(i => allW.last.has(i.id)).sort((a, b) => allW.last.get(b.id).localeCompare(allW.last.get(a.id))).slice(0, 4);
  const zero = act.filter(i => !(W.count.get(i.id)));
  const br = brandRank(ME, ui.brandMode, ui.brandMode === 'owned' ? 'all' : per);
  const max = Math.max(1, ...br.rows.map(r => r.n));
  const groups = ['Tops','Bottoms','Outerwear','Shoes','Accessories','Dresses','Other'].map(g => [g, act.filter(i => GROUP[i.category] === g).length]).filter(x => x[1]);
  const gmax = Math.max(1, ...groups.map(g => g[1]));
  const heat = [...Array(35)].map((_, i) => ymd(ago(34 - i)));
  const lead = heat[0], pad0 = (parseYmd(lead).getDay() + 6) % 7;
  const priced = act.filter(i => i.price > 0), cpw = priced.filter(i => allW.count.get(i.id)).map(i => ({i, n:allW.count.get(i.id), c:i.price / allW.count.get(i.id)})).sort((a, b) => a.c - b.c);
  const u = me(), perLbl = {all:'all time', '30':'the last 30 days', '7':'the last 7 days'}[per];
  const cols = colorRows(act), colTotal = cols.reduce((n, c) => n + c.n, 0);
  const least = act.map(i => ({i, n:allW.count.get(i.id) || 0})).filter(x => x.n).sort((a, b) => a.n - b.n || (allW.last.get(a.i.id) || '').localeCompare(allW.last.get(b.i.id) || '')).slice(0, 5);
  const cut = ymd(ago(60));
  const stale = act.filter(i => (allW.last.get(i.id) || i.createdAt.slice(0, 10)) < cut).sort((a, b) => (allW.last.get(a.id) || a.createdAt).localeCompare(allW.last.get(b.id) || b.createdAt));
  const fav = worn[0];
  return `<div class="stack" style="margin-top:16px;gap:18px">
  <div class="seg" role="group" aria-label="Time period for wear stats"><button data-act="period" data-v="all" aria-pressed="${per === 'all'}">All time</button><button data-act="period" data-v="30" aria-pressed="${per === '30'}">30 days</button><button data-act="period" data-v="7" aria-pressed="${per === '7'}">7 days</button></div>
  ${fav ? `<p style="font-size:20px;font-weight:600;letter-spacing:-.01em">Your most-worn piece over ${perLbl} is your <span style="background:var(--lime);color:var(--on-lime);padding:0 6px;border-radius:6px">${esc(itemTitle(fav.i))}</span>.</p>` : `<p class="mut">No wears logged in ${perLbl} yet.</p>`}
  <div class="stats"><div class="stat"><b>${act.length}</b><small>Items in current inventory</small></div><div class="stat"><b>${posts.length}</b><small>Fits logged · ${per === 'all' ? 'all time' : per + ' days'}</small></div><div class="stat"><b>${days.size}</b><small>Days with a fit · ${per === 'all' ? 'all time' : per + ' days'}</small></div></div>
  <section class="card pad"><div class="row between"><h2>Outfit log</h2><span class="small mut">${heat.filter(d => days.has(d) || outfitDays().has(d)).length} of the last 35 days</span></div>
    <div class="heat" style="margin-top:12px">${['M','T','W','T','F','S','S'].map(d => `<span class="wd">${d}</span>`).join('')}${'<span style="background:none"></span>'.repeat(pad0)}${heat.map(d => `<span class="${outfitDays().has(d) ? 'on' : ''} ${d === today() ? 'today' : ''}" title="${fmtDay(d)}${outfitDays().has(d) ? ': fit logged' : ''}">${parseYmd(d).getDate()}</span>`).join('')}</div></section>
  <section class="card pad"><div class="row between"><h2>Top brands</h2><div class="seg" role="group" aria-label="Rank brands by" style="min-width:220px"><button data-act="brand-mode" data-v="wears" aria-pressed="${ui.brandMode === 'wears'}">By wears</button><button data-act="brand-mode" data-v="owned" aria-pressed="${ui.brandMode === 'owned'}">By items owned</button></div></div>
    <p class="xs mut" style="margin:6px 0 12px">${ui.brandMode === 'owned' ? 'Current inventory, archived items excluded.' : 'Confirmed wears over ' + perLbl + '. Each fit counts once per item.'}</p>
    ${br.rows.length ? `<div class="bars">${br.rows.slice(0, 6).map(r => `<div class="bar ${r.rank === 1 ? 'top' : ''}"><span class="rk">${r.rank}</span><div class="t"><span>${esc(r.brand)}</span><div class="tr"><i style="width:${r.n / max * 100}%"></i></div></div><span class="n">${r.n}</span></div>`).join('')}</div>` : '<p class="small mut">Nothing to rank yet.</p>'}
    ${br.unknown ? `<p class="xs mut" style="margin-top:10px">No brand / vintage: ${br.unknown} ${ui.brandMode === 'owned' ? 'items' : 'wears'}, kept out of the ranking.</p>` : ''}</section>
  <section class="card pad"><h2>Most worn</h2><div class="bars" style="margin-top:12px">${worn.slice(0, 5).map((x, k) => `<div class="bar ${k === 0 ? 'top' : ''}"><span class="rk">${k + 1}</span><div class="t"><span><a href="#item-${x.i.id}">${esc(itemTitle(x.i))}</a></span><div class="tr"><i style="width:${x.n / worn[0].n * 100}%"></i></div></div><span class="n">${x.n}</span></div>`).join('') || '<p class="small mut">No wears in this period.</p>'}</div></section>
  <div class="two" style="align-items:start">
    <section class="card pad"><h3>Recently worn</h3><div class="list" style="margin-top:6px">${recent.map(i => `<a class="li" href="#item-${i.id}" style="text-decoration:none"><span class="th">${itemPic(i)}</span><span class="tx"><b>${esc(itemTitle(i))}</b><small>${wornText(allW.last.get(i.id))}</small></span></a>`).join('')}</div></section>
    <section class="card pad"><h3>Not worn ${per === 'all' ? 'yet' : 'in ' + per + ' days'} (${zero.length})</h3><div class="list" style="margin-top:6px">${zero.slice(0, 5).map(i => `<a class="li" href="#item-${i.id}" style="text-decoration:none"><span class="th">${itemPic(i)}</span><span class="tx"><b>${esc(itemTitle(i))}</b><small>${esc(i.category)}</small></span></a>`).join('') || '<p class="small mut">Everything got worn.</p>'}</div></section>
  </div>
  <section class="card pad"><div class="row between"><h2>By category</h2><span class="xs mut">Current inventory</span></div><div class="bars" style="margin-top:12px">${groups.map(([g, n]) => `<div class="bar" style="grid-template-columns:minmax(0,1fr) auto"><div class="t"><span>${g}</span><div class="tr"><i style="width:${n / gmax * 100}%"></i></div></div><span class="n">${n}</span></div>`).join('')}</div></section>
  <section class="card pad stack"><div class="row between"><h2>Colors</h2><span class="xs mut">Current inventory</span></div>
    ${cols.length ? `<div class="palette" aria-hidden="true">${cols.slice(0, 10).map(c => `<i style="flex:${c.n};background:${cssColor(c.c)}" title="${esc(c.c)}"></i>`).join('')}</div>
    <div class="bars">${cols.slice(0, 6).map(c => `<div class="bar" style="grid-template-columns:auto minmax(0,1fr) auto"><span class="sw8" style="background:${cssColor(c.c)}"></span><div class="t"><span>${esc(c.c)}</span><div class="tr"><i style="width:${c.n / cols[0].n * 100}%"></i></div></div><span class="n">${Math.round(c.n / colTotal * 100)}%</span></div>`).join('')}</div>
    ${act.length - colTotal ? `<p class="xs mut">${plural(act.length - colTotal, 'item')} with no color left out.</p>` : ''}` : '<p class="small mut">Add colors to your items to see this.</p>'}</section>
  <div class="two" style="align-items:start">
    <section class="card pad"><h3>Least worn</h3><p class="xs mut" style="margin:2px 0 6px">Worn at least once, all time.</p><div class="list">${least.map(x => `<a class="li" href="#item-${x.i.id}" style="text-decoration:none"><span class="th">${itemPic(x.i)}</span><span class="tx"><b>${esc(itemTitle(x.i))}</b><small>${plural(x.n, 'wear')} · ${wornText(allW.last.get(x.i.id))}</small></span></a>`).join('') || '<p class="small mut">Nothing worn yet.</p>'}</div></section>
    <section class="card pad"><h3>Not worn in 60 days (${stale.length})</h3><p class="xs mut" style="margin:2px 0 6px">${stale.length ? 'Give one a turn this week, or archive what you\u2019re done with.' : 'Everything has had a turn lately.'}</p><div class="list">${stale.slice(0, 5).map(i => `<a class="li" href="#item-${i.id}" style="text-decoration:none"><span class="th">${itemPic(i)}</span><span class="tx"><b>${esc(itemTitle(i))}</b><small>${allW.last.get(i.id) ? wornText(allW.last.get(i.id)) : 'Never worn since you added it'}</small></span></a>`).join('')}</div>
      ${stale.length ? `<button class="btn sm" data-act="wear-stale" data-id="${stale[0].id}" style="margin-top:8px">${ic('camera', 'sm')}Wear the ${esc(itemTitle(stale[0]))} today</button>` : ''}</section>
  </div>
  <section class="card pad"><div class="row between"><h2>Cost per wear</h2><span class="pill">${ic('lock')}Private</span></div>
    <p class="xs mut" style="margin:4px 0 10px">Only items with a price you entered and at least one wear. ${act.length - priced.length} items have no price and are left out.</p>
    ${cpw.length ? `<div class="list">${cpw.map(x => `<div class="li" style="cursor:default"><span class="th">${itemPic(x.i)}</span><span class="tx"><b>${esc(itemTitle(x.i))}</b><small>${money(x.i.price)} · ${plural(x.n, 'wear')}</small></span><b>${money(x.c)}</b></div>`).join('')}</div>` : '<p class="small mut">Add prices to items to see this.</p>'}</section>
  <section class="card pad stack"><h2>Show on your profile</h2><p class="small mut">Off by default. Only items you\u2019ve shared, worn in fits people can see, count toward what others see. Private items and spending never appear.</p>
    <label class="sw"><input type="checkbox" data-on="share" data-k="shareWear" ${u.shareWear ? 'checked' : ''}>Show top brands by wears</label>
    <label class="sw"><input type="checkbox" data-on="share" data-k="shareOwned" ${u.shareOwned ? 'checked' : ''}>Show top brands by items owned</label>
    <button class="btn sm" data-act="preview-public" style="justify-self:start">${ic('eye', 'sm')}Preview public profile</button></section>
  </div>`;
}

V.item = ({id}) => {
  const it = item(id);
  if (!it || it.ownerId !== ME) return notFound('That item isn\u2019t in your closet.');
  const W = wearIndex(), n = W.count.get(it.id) || 0, pr = it.productId && product(it.productId);
  const fits = [...(W.posts.get(it.id) || [])].map(post).sort((a, b) => b.date.localeCompare(a.date));
  return `<a class="btn sm ghost" href="#closet" style="margin-left:-10px">${ic('back', 'sm')}Closet</a>
  <div class="fitlayout" style="margin-top:8px">
    <div class="stack" style="gap:10px;align-content:start">
      <div style="aspect-ratio:1;border-radius:var(--r);overflow:hidden;background:var(--soft)">${ui.cutting === it.id ? aiLoader('cut' + it.id, 'Making a clean cut-out', itemPic(it), 'cutload') : itemPic(it)}</div>
      ${it.photo && ui.cutting !== it.id ? `<div class="row">${it.photoBefore ? `<span class="xs mut" style="flex:1">${ic('spark', 'sm')} Clean cut-out</span><button class="btn sm ghost" data-act="cut-undo" data-id="${it.id}">Use the original photo</button>` : `<button class="btn sm" data-act="cut-item" data-id="${it.id}">${ic('spark', 'sm')}Make a clean cut-out</button><span class="xs mut" style="flex:1 1 160px">Removes the background, right on your device.</span>`}</div>` : ''}
    </div>
    <div class="stack meta">
      <div><p class="mut small">${esc(noBrand(it.brand) ? 'No brand / vintage' : it.brand)} · ${esc(it.category)}${it.archivedAt ? ' · archived' : ''}</p><h1 style="margin-top:4px">${esc(itemTitle(it))}</h1></div>
      ${findItHtml(it, false)}
      <div class="stats"><div class="stat"><b>${n}</b><small>Confirmed wears</small></div><div class="stat"><b style="font-size:18px">${W.first.get(it.id) ? fmtDay(W.first.get(it.id)) : '—'}</b><small>First worn</small></div><div class="stat"><b style="font-size:18px">${W.last.get(it.id) ? fmtDay(W.last.get(it.id)) : '—'}</b><small>Last worn</small></div></div>
      ${!n ? `<p class="small mut">No wears logged yet. It\u2019ll count the first time you tag it in a fit.</p>` : ''}
      ${fits.length ? `<section><h3 style="margin-bottom:8px">Recent fits</h3><div class="chips">${fits.slice(0, 8).map(p => `<a href="#fit-${p.id}" class="tile" style="width:84px;flex:none">${postImg(p)}</a>`).join('')}</div></section>` : ''}
      <dl class="kv card pad">${it.color ? `<dt>Color</dt><dd>${esc(it.color)}</dd>` : ''}${it.size ? `<dt>Size</dt><dd>${esc(it.size)}</dd>` : ''}${it.price ? `<dt>Price</dt><dd>${money(it.price)} <span class="xs mut">private</span></dd>` : ''}${it.purchasedAt ? `<dt>Purchased</dt><dd>${fmtDay(it.purchasedAt, {month:'short', day:'numeric', year:'numeric'})}</dd>` : ''}<dt>Added</dt><dd>${new Date(it.createdAt).toLocaleDateString('en-US', {month:'short', day:'numeric', year:'numeric'})}</dd>${it.notes ? `<dt>Notes</dt><dd>${esc(it.notes)}</dd>` : ''}</dl>
      ${pr ? `<div class="prod"><div class="th">${pr.photo ? thumb(pr.photo, pr.name) : `<div class="ph">${catIcon(pr.category)}</div>`}</div><div><b>${esc(pr.name)}</b><div class="xs mut">Confirmed match${shopItem(pr.id) ? ` · ${money(PRICE[pr.id])} at ${STORE}` : ''}</div><div class="row" style="gap:4px">${shopItem(pr.id) ? `<a class="btn sm" href="#shop-${pr.id}">${ic('bag', 'sm')}Buy again</a>` : ''}<button class="btn sm ghost" data-act="unlink-prod" data-id="${it.id}">Remove match</button></div></div></div>`
        : `<div class="note">${ic('info', 'sm')}<span style="flex:1">Brand only. No exact product confirmed.</span>${lookupOn() ? `<button class="btn sm" data-act="find-for-item" data-id="${it.id}">Find product</button>` : ''}</div>`}
      <fieldset style="border:0;padding:0;margin:0" class="stack"><legend class="small" style="font-weight:600;margin-bottom:6px">Item details on shared fits</legend>
        <label class="opt"><input type="radio" name="ish" value="audience" data-on="item-share" data-id="${it.id}" ${it.share === 'audience' ? 'checked' : ''}><span><b>${ic('eye', 'sm')}Follow each fit\u2019s audience</b><span class="small mut">People who can see a fit can see this item\u2019s tag.</span></span></label>
        <label class="opt"><input type="radio" name="ish" value="private" data-on="item-share" data-id="${it.id}" ${it.share === 'private' ? 'checked' : ''}><span><b>${ic('lock', 'sm')}Private to me</b><span class="small mut">Hidden on every fit, and left out of profile brand stats.</span></span></label>
      </fieldset>
      ${it.archivedAt || !CLOUD ? '' : `<button class="btn" data-act="pairs" data-id="${it.id}" style="justify-self:start">${ic('spark', 'sm')}What goes with this${isPremium() ? '' : ' <span class="pill" style="margin-left:4px">Pro</span>'}</button>`}
      ${it.archivedAt ? '' : completeLookHtml(it, 'Pieces that pair with this one')}
      <div class="row"><button class="btn sm" data-act="edit-item" data-id="${it.id}">${ic('edit', 'sm')}Edit</button><button class="btn sm" data-act="merge-item" data-id="${it.id}">${ic('merge', 'sm')}Merge duplicate</button><button class="btn sm" data-act="archive-item" data-id="${it.id}">${ic('archive', 'sm')}${it.archivedAt ? 'Unarchive' : 'Archive'}</button><button class="btn sm bad" data-act="del-item" data-id="${it.id}">${ic('trash', 'sm')}Delete</button></div>
    </div></div>`;
};

/* item add / edit sheet */
let IF = null;
function openItemSheet(existing, preset = {}) {
  const it = existing ? item(existing) : null;
  IF = {id:existing, form:it ? {category:it.category, brand:it.brand, name:it.name, color:it.color, notes:it.notes, price:it.price ?? '', size:it.size, purchasedAt:it.purchasedAt, link:it.link || '', photo:it.photo} : {category:'', brand:'', name:'', color:'', notes:'', price:'', size:'', purchasedAt:'', photo:null, ...preset.form}, productId:it?.productId || preset.productId || null, results:null, none:false, err:'', cropOffer:preset.cropOffer, onSave:preset.onSave};
  const e = sheet({title:it ? 'Edit item' : 'Add item', body:'', onClose:() => { if (IF) dropSnap(IF.snap); IF = null; }});
  e.render = drawItemSheet; drawItemSheet();
}
function drawItemSheet() {
  setSheet(itemFormHtml(IF, 'if') + (IF.err ? `<p class="err" role="alert">${esc(IF.err)}</p>` : '') + (!IF.id ? `<p class="xs mut">New items start with zero wears. They count once you tag them in a fit.</p>` : ''), `<button class="btn" data-act="close">Cancel</button><button class="btn dark" data-act="if-save">${IF.id ? 'Save changes' : 'Add to closet'}</button>`);
}
function newItemFrom(f, productId) {
  return {id:uid('c'), ownerId:ME, photo:f.photo || null, category:f.category, brand:(f.brand || '').trim(), name:(f.name || '').trim(), color:(f.color || '').trim(), notes:(f.notes || '').trim(), size:(f.size || '').trim(), price:f.price === '' || f.price == null ? null : Math.max(0, Number(f.price)), purchasedAt:f.purchasedAt || '', link:cleanLink(f.link) || '', createdAt:new Date().toISOString(), archivedAt:null, productId:productId || null, share:'audience'};
}

/* --- Haul --- */
V.haul = () => {
  const f = ui.haulForm, d = {form:f, productId:f.productId, results:ui.haulResults, none:ui.haulNone, snap:ui.haulSnap, brandGuess:ui.haulSnap?.brandGuess, brandWhy:ui.haulSnap?.brandWhy};
  return `<a class="btn sm ghost" href="#closet" style="margin-left:-10px">${ic('back', 'sm')}Closet</a>
  <h1 style="margin-top:6px">Add new finds</h1>
  <p class="mut">Just went shopping? Add one piece or a whole haul. Only the category is required. New items start with zero wears.</p>
  <div class="fitlayout" style="margin-top:16px">
    <section class="card pad stack"><h2>${ui.haulEdit ? 'Edit item' : 'Add an item'}</h2>${itemFormHtml(d, 'hf')}
      ${ui.haulErr ? `<p class="err" role="alert">${esc(ui.haulErr)}</p>` : ''}
      <div class="row"><button class="btn dark" data-act="haul-add" style="flex:1">${ui.haulEdit ? 'Update item' : `${ic('plus', 'sm')}Add to list`}</button>${ui.haulEdit ? '<button class="btn" data-act="haul-cancel">Cancel</button>' : ''}</div>
    </section>
    <section class="stack meta"><div class="row between"><h2>Review (${ui.haul.length})</h2>${ui.haul.length ? '<button class="btn sm ghost" data-act="haul-clear">Clear list</button>' : ''}</div>
      ${ui.haul.length ? `<div>${ui.haul.map(h => `<div class="haul-row"><span class="th">${h.photo ? thumb(h.photo, '') : `<div class="ph">${catIcon(h.category)}</div>`}</span><span><b>${esc(itemTitle(h) || h.category)}</b><div class="xs mut">${esc(h.brand || 'No brand')} · ${esc(h.category)}${h.productId ? ' · product confirmed' : ''}</div></span><span class="row" style="gap:2px"><button class="ib" data-act="haul-edit" data-id="${h.tmp}" aria-label="Edit ${esc(itemTitle(h))}">${ic('edit', 'sm')}</button><button class="ib" data-act="haul-del" data-id="${h.tmp}" aria-label="Remove ${esc(itemTitle(h))}">${ic('trash', 'sm')}</button></span></div>`).join('')}</div>
      <button class="btn lime" data-act="haul-save">${ic('check')}Add ${plural(ui.haul.length, 'item')} to closet</button>
      <p class="xs mut">Your new finds stay private. Sharing a haul post isn\u2019t part of this prototype.</p>`
      : `<div class="empty"><h3>Nothing added yet</h3><p>Items you add appear here so you can check them before saving.</p></div>`}
    </section></div>`;
};

/* --- Discover --- */
V.discover = () => {
  const q = ui.dq.trim().toLowerCase();
  const list = S.posts.filter(p => p.audience === 'public' && canViewOutfit(ME, p) && canViewOutfit(ANON, p))
    .filter(p => ui.dfilter === 'All' || p.styles.includes(ui.dfilter))
    .filter(p => {
      if (!q) return true;
      const a = user(p.authorId);
      const hay = [a.name, a.handle, p.caption, ...p.styles, ...visibleTags(ANON, p).map(t => { const i = tagInfo(t); return `${i.brand} ${i.name} ${i.category}`; })].join(' ').toLowerCase();
      return hay.includes(q);
    }).sort((a, b) => b.at.localeCompare(a.at));
  return `<h1>Discover</h1><p class="mut">Fits people chose to make public. Friends stay your home feed.</p>
  <div class="search" style="margin-top:16px">${ic('search', 'sm')}<label class="sr" for="dq">Search public fits</label><input id="dq" type="search" data-on="dq" value="${esc(ui.dq)}" placeholder="Search brands, styles or @usernames"></div>
  <div class="chips" style="margin-top:10px" role="group" aria-label="Style filter">${['All', ...STYLES].map(s => `<button class="chip" data-act="dfilter" data-v="${s}" aria-pressed="${ui.dfilter === s}">${s}</button>`).join('')}</div>
  ${list.length ? `<div class="grid g3" style="margin-top:10px">${list.map(p => { const a = user(p.authorId); return `<a class="tile" href="#fit-${p.id}" aria-label="${esc(a.name)}: ${esc(p.caption || 'outfit')}">${postImg(p)}<div class="cap"><span class="pill">${esc(a.name)}</span>${visibleTags(ANON, p).length ? `<span class="pill">${ic('tag')}${visibleTags(ANON, p).length}</span>` : ''}</div></a>`; }).join('')}</div>
  <p class="demo" style="justify-content:center;margin-top:16px">${plural(list.length, 'public fit')}. That\u2019s all for now.</p>`
    : `<div class="empty" style="margin-top:12px"><h3>No public fits match</h3><p>Try another style or search. Private and friends-only fits never show here.</p><button class="btn" data-act="clear-discover">Clear search</button></div>`}`;
};

/* --- Profiles --- */
V.profile = () => {
  const viewer = {me:ME, friend:FRIEND_PREVIEW, public:ANON}[ui.viewAs];
  return (ui.viewAs !== 'me' ? previewBanner('profile') : '') + profileHtml(ME, viewer);
};
V.user = ({id}) => id === ME ? V.profile() : (S.users.some(u => u.id === id) ? profileHtml(id, ME) : notFound());
function profileHtml(uid0, viewer) {
  const u = user(uid0), own = viewer === uid0, isMeProfile = uid0 === ME;
  const posts = S.posts.filter(p => p.authorId === uid0 && canViewOutfit(viewer, p)).sort((a, b) => b.at.localeCompare(a.at));
  const showFriends = own || u.showFriends;
  if (isMeProfile && own && CLOUD && !ui.inviteCode && !ui.inviteAsk) { ui.inviteAsk = true; myInvite().catch(() => { ui.inviteAsk = false; }); }
  let action = '';
  if (isMeProfile && own) action = `<button class="btn sm" data-act="edit-profile">Edit profile</button><button class="btn sm" data-act="invite-share">Share profile</button><button class="btn sm sq" data-act="profile-more" aria-label="More options">${ic('more', 'sm')}</button>`;
  else if (!isMeProfile) action = followBtn(u, true);
  // One simple "Top brands" card: by wears when that's shared (or it's you), else by items owned.
  const mode = own || u.shareWear ? 'wears' : u.shareOwned ? 'owned' : null;
  const shared = mode === 'wears' ? u.shareWear : u.shareOwned;
  let br = mode ? brandRank(uid0, mode, 'all', own ? uid0 : viewer) : null;
  if (own && !(br && br.rows.length)) br = brandRank(uid0, 'owned', 'all', uid0);
  const top = br && br.rows.length ? br.rows.slice(0, 3) : [];
  const brandCard = top.length ? `<a class="topbrands" ${own && isMeProfile ? 'href="#insights"' : ''}><span class="tbh">Top brands${own ? (shared ? '' : ` ${ic('lock')}`) : ''}</span><ol>${top.map(x => `<li>${esc(x.brand)}</li>`).join('')}</ol></a>` : '';
  const tabs = own ? [['outfits','Outfits','grid'],['calendar','Calendar','cal'],['saved','Saved','save']] : [];
  const tab = own ? ui.ptab : 'outfits';
  const stat = (n, l) => `<span><b>${n}</b>${l}</span>`;
  const fc = followCounts(uid0), nf = fc?.followers ?? 0, fcount = fc?.friends ?? 0;
  const link = x => isMeProfile ? `<a href="#people">${x}</a>` : x;
  const stats = [stat(posts.length, posts.length === 1 ? 'fit' : 'fits'), showFriends && fc ? link(stat(fcount, fcount === 1 ? 'friend' : 'friends')) : '',
    showFriends && fc ? link(stat(nf, nf === 1 ? 'follower' : 'followers')) : '',
    own ? stat(activeItems(uid0).length, activeItems(uid0).length === 1 ? 'item' : 'items') : ''].join('');
  // Fits go to Friends only by default, so a tile only gets an icon when it's set wider or narrower than that.
  const audMark = p => own && p.audience !== 'friends' ? `<span class="aud" title="${AUD[p.audience].label}">${ic(AUD[p.audience].icon)}</span>` : '';
  return `<div class="ph2"><div class="phead">${av(u, 'xl')}<div class="pmain"><h1>${esc(u.name)}</h1>${!isMeProfile && areFriends(ME, uid0) ? `<span class="friendtag">${ic('check', 'sm')}Your friend</span>` : ''}<div class="pstats">${stats}</div></div></div>
  <p class="phandle mut">@${esc(u.handle)}${!isMeProfile && follow(uid0, ME) && !follow(ME, uid0) ? ' \u00b7 Follows you' : ''}</p>${u.bio ? `<p class="pbio">${esc(u.bio)}</p>` : ''}
  ${u.tiktok || u.instagram ? `<p class="psocial">${u.tiktok ? `<a href="https://www.tiktok.com/@${encodeURIComponent(u.tiktok)}" target="_blank" rel="noopener noreferrer">TikTok @${esc(u.tiktok)}</a>` : ''}${u.instagram ? `<a href="https://www.instagram.com/${encodeURIComponent(u.instagram)}/" target="_blank" rel="noopener noreferrer">Instagram @${esc(u.instagram)}</a>` : ''}</p>` : ''}
  ${action ? `<div class="pact">${action}</div>` : ''}
  ${brandCard}</div>
  ${tabs.length ? `<div class="ptabs" role="tablist" aria-label="Profile section">${tabs.map(([k, l, i]) => `<button role="tab" data-act="ptab" data-v="${k}" aria-selected="${tab === k}" aria-label="${l}">${ic(i)}</button>`).join('')}</div>` : '<div class="ptabs solo"></div>'}
  ${tab === 'outfits' ? (posts.length ? `<div class="pgrid">${posts.map(p => `<a class="tile" href="#fit-${p.id}" aria-label="Fit from ${fmtDay(p.date)}${own ? ', ' + AUD[p.audience].label : ''}">${postImg(p)}${audMark(p)}</a>`).join('')}</div>`
      : `<div class="empty" style="margin-top:12px"><h3>${own ? 'No fits yet' : 'No shared fits'}</h3><p>${own ? 'Post your first fit check to start your diary.' : areFriends(ME, uid0) ? 'They haven\u2019t shared anything yet.' : follow(ME, uid0) ? 'Fits they set to Everyone show up here and in your feed. If they follow you back, you\u2019ll see their Friends-only fits too.' : 'Follow them to see their public fits in your feed. If you follow each other, you\u2019re friends.'}</p></div>`)
    : tab === 'calendar' ? calendarHtml() : savedHtml()}`;
}
function calendarHtml() {
  const base = ui.calMonth ? parseYmd(ui.calMonth) : new Date(); base.setDate(1);
  const y = base.getFullYear(), m = base.getMonth(), days = new Date(y, m + 1, 0).getDate(), lead = (base.getDay() + 6) % 7;
  const byDay = new Map(); S.posts.filter(p => p.authorId === ME).forEach(p => { if (!byDay.has(p.date)) byDay.set(p.date, []); byDay.get(p.date).push(p); });
  const sel = ui.calDay && byDay.get(ui.calDay);
  const mk = n => ymd(new Date(y, m, n));
  const cnt = [...Array(days)].filter((_, i) => byDay.has(mk(i + 1))).length;
  return `<div class="card pad" style="margin-top:12px"><div class="row between"><button class="ib" data-act="cal" data-v="-1" aria-label="Previous month">${ic('back')}</button><h2>${base.toLocaleDateString('en-US', {month:'long', year:'numeric'})}</h2><button class="ib" data-act="cal" data-v="1" aria-label="Next month">${ic('next')}</button></div>
  <p class="small mut" style="text-align:center;margin:2px 0 12px">${plural(cnt, 'day')} with a fit</p>
  <div class="cal">${['M','T','W','T','F','S','S'].map(d => `<span>${d}</span>`).join('')}${'<span></span>'.repeat(lead)}${[...Array(days)].map((_, i) => { const d = mk(i + 1), ps = byDay.get(d); return ps ? `<button data-act="cal-day" data-v="${d}" class="${d === today() ? 'td' : ''}" aria-label="${fmtDay(d)}: ${plural(ps.length, 'fit')}">${postImg(ps[0])}<b>${i + 1}</b></button>` : `<button class="no ${d === today() ? 'td' : ''}" disabled aria-label="${fmtDay(d)}: no fit"><b>${i + 1}</b></button>`; }).join('')}</div></div>
  ${sel ? `<section class="sec"><h2>${fmtDay(ui.calDay, {weekday:'long', month:'long', day:'numeric'})}</h2><div class="grid g3" style="margin-top:10px">${sel.map(p => `<a class="tile" href="#fit-${p.id}">${postImg(p)}<div class="cap"><span class="pill">${ic(AUD[p.audience].icon)}${AUD[p.audience].label}</span></div></a>`).join('')}</div></section>` : ''}`;
}
function savedHtml() {
  const ps = S.saved.map(post).filter(p => p && canViewOutfit(ME, p));
  return `<p class="small mut" style="margin-top:12px">${ic('lock', 'sm')} Saved fits and inspiration are private to you.</p>
  ${ps.length ? `<div class="grid g3" style="margin-top:10px">${ps.map(p => `<a class="tile" href="#fit-${p.id}">${postImg(p)}<div class="cap"><span class="pill">${esc(user(p.authorId).name)}</span></div></a>`).join('')}</div>` : '<div class="empty" style="margin-top:10px"><h3>No saved fits</h3><p>Tap the bookmark on a fit to keep it here.</p></div>'}
  <section class="sec"><h2>Inspiration items (${S.inspo.length})</h2><p class="small mut" style="margin-top:4px">Pieces from other people\u2019s fits. These are not in your closet.</p>
  ${S.inspo.length ? `<div class="list" style="margin-top:8px">${S.inspo.map(x => `<div class="li" style="cursor:default"><span class="th"><div class="ph">${catIcon(x.category)}</div></span><span class="tx"><b>${esc(itemTitle(x))}</b><small>${esc(x.brand || 'No brand')} · from ${esc(user(x.from).name)}</small></span><button class="btn sm ghost" data-act="inspo-del" data-id="${x.id}">Remove</button></div>`).join('')}</div>` : ''}</section>`;
}

/* --- People --- */
V.people = () => {
  const q = ui.pq.trim().toLowerCase();
  const fr = friendIds(ME).map(user);
  const others = S.users.filter(u => u.id !== ME && !follow(ME, u.id) && !follow(u.id, ME) && !blocked(ME, u.id));
  const results = q ? S.users.filter(u => u.id !== ME && (u.name + ' ' + u.handle).toLowerCase().includes(q)) : null;
  const row = (u, act) => `<div class="li" style="cursor:default"><a class="who" href="#user-${u.id}" style="text-decoration:none;flex:1">${av(u)}<span><b>${esc(u.name)}</b><small>@${esc(u.handle)}</small></span></a>${act}</div>`;
  const actFor = u => followBtn(u);
  const fids = friendIds(ME).map(user), t = today();
  const posted = fids.map(u => ({u, p:S.posts.filter(x => x.authorId === u.id && x.date === t && canViewOutfit(ME, x)).sort((a, b) => b.at.localeCompare(a.at))[0]}));
  posted.sort((a, b) => (b.p ? 1 : 0) - (a.p ? 1 : 0));
  if (CLOUD) loadSuggested();
  const may = CLOUD ? (ui.sugPeople || []).filter(x => !follow(ME, x.id)) : [];
  return `<h1>Friends</h1><p class="mut">Follow people to see their public fits. When you follow each other, you\u2019re friends and see each other\u2019s Friends-only fits too.${CLOUD ? '' : ' Everyone here is a fictional demo account.'}</p>
  <div style="margin-top:14px">${inviteCard(false)}</div>
  ${CLOUD && ui.inviteCode ? `<p class="xs mut" style="margin-top:6px">Your link: <span class="mono">${esc(inviteUrl(ui.inviteCode).replace(/^https?:\/\//, ''))}</span> <button class="linkbtn" data-act="invite-reset">Reset link</button></p>` : ''}
  ${fids.length ? `<section class="sec"><header><h2>Wearing today</h2><span class="small mut">${posted.filter(x => x.p).length} of ${fids.length} posted</span></header>
  <div class="chips wt">${posted.map(({u, p}) => p ? `<a class="wtile" href="#fit-${p.id}">${postImg(p)}<span>${esc(u.name)}</span></a>` : `<a class="wtile none" href="#user-${u.id}"><div>Not yet</div><span>${esc(u.name)}</span></a>`).join('')}</div></section>` : ''}
  <div class="search" style="margin-top:16px">${ic('search', 'sm')}<label class="sr" for="pq">Search people</label><input id="pq" type="search" data-on="pq" value="${esc(ui.pq)}" placeholder="Search by name or @username"></div>
  ${results ? `<section class="sec"><h2>Results</h2><div class="list" style="margin-top:6px">${results.length ? results.map(u => row(u, actFor(u))).join('') : '<p class="mut small" style="padding:10px 0">No one matches that search.</p>'}</div></section>` : ''}
  <section class="sec"><h2>Friends (${fr.length})</h2><div class="list" style="margin-top:6px">${fr.length ? fr.map(u => row(u, followBtn(u))).join('') : '<div class="empty"><h3>No friends yet</h3><p>Follow someone. When they follow you back, you\u2019re friends.</p></div>'}</div></section>
  ${followersHtml(row)}
  ${may.length ? `<section class="sec"><h2>People you may know</h2><div class="list" style="margin-top:6px">${may.map(x => { const u = user(x.id); return `<div class="li" style="cursor:default"><a class="who" href="#user-${u.id}" style="text-decoration:none;flex:1">${av(u)}<span><b>${esc(u.name)}</b><small>@${esc(u.handle)} \u00b7 ${plural(x.mutual, 'mutual friend')}</small></span></a>${actFor(u)}</div>`; }).join('')}</div></section>` : ''}
  ${!CLOUD && others.length ? `<section class="sec"><h2>People you might know</h2><div class="list" style="margin-top:6px">${others.map(u => row(u, actFor(u))).join('')}</div></section>` : ''}`;
};

// Followers and Following, under Friends. Followers only see your fits set to Everyone.
function followersHtml(row) {
  const ers = followerIds(ME).filter(id => !areFriends(ME, id)).map(user), ing = followingIds(ME).filter(id => !areFriends(ME, id)).map(user);
  const off = !canFollow(me());
  if (!ers.length && !ing.length && !off) return '';
  return `${ers.length || off ? `<section class="sec"><h2>Followers (${ers.length})</h2>
    <p class="small mut" style="margin-top:4px">${off ? 'New followers are off in Settings. People already following you stay until you remove them.' : 'They see your fits set to Everyone. Follow back to be friends.'}</p>
    ${ers.length ? `<div class="list" style="margin-top:6px">${ers.map(u => row(u, `${followBtn(u)}<button class="btn sm ghost" data-act="remove-follower" data-id="${u.id}" aria-label="Remove ${esc(u.name)} as a follower">Remove</button>`)).join('')}</div>` : ''}</section>` : ''}
  ${ing.length ? `<section class="sec"><h2>Following (${ing.length})</h2><p class="small mut" style="margin-top:4px">You see their fits set to Everyone. If they follow you back, you\u2019re friends.</p>
    <div class="list" style="margin-top:6px">${ing.map(u => row(u, followBtn(u))).join('')}</div></section>` : ''}`;
}
// Follower counts. Your own come from your follows; other people's from the server (it knows them all).
function followCounts(id) {
  const local = {friends: friendIds(id).length, followers: followerIds(id).length, following: followingIds(id).length};
  if (!CLOUD || id === ME) return local;
  ui.fcounts ||= {};
  const c = ui.fcounts[id];
  if (!c || Date.now() - c.at > 120000) {
    ui.fcounts[id] = {at: Date.now(), v: c?.v ?? null};
    CLOUD.followCounts(id).then(v => { ui.fcounts[id] = {at: Date.now(), v}; if (route().v === 'user') render(); });
  }
  return ui.fcounts[id].v;
}

/* --- Activity --- */
V.activity = () => {
  const ns = [...S.notifications].sort((a, b) => b.at.localeCompare(a.at));
  return `<div class="row between"><h1>Activity</h1><div class="row">${ns.some(n => !n.read) ? '<button class="btn sm" data-act="read-all">Mark all read</button>' : ''}${ns.length ? '<button class="btn sm ghost" data-act="clear-notifs">Clear all</button>' : ''}</div></div>
  ${ns.length ? `<div style="margin-top:12px">${ns.map(n => { const u = n.userId ? user(n.userId) : null; const href = n.postId ? '#fit-' + n.postId : n.type === 'reward' ? '#premium' : n.type === 'request' ? '#people' : n.userId ? '#user-' + n.userId : '#post';
    return `<div class="notif ${n.read ? '' : 'unread'}">${u ? av(u, 'sm') : `<span class="av sm" style="background:var(--lime)">${ic('sun', 'sm')}</span>`}<div class="tx"><a href="${href}" data-act="notif-open" data-id="${n.id}" style="text-decoration:none">${u ? `<b>${esc(u.name)}</b> ` : ''}${esc(n.text)}</a><div class="xs mut">${rel(n.at)}</div></div><button class="btn sm ghost" data-act="notif-toggle" data-id="${n.id}">${n.read ? 'Mark unread' : 'Mark read'}</button></div>`; }).join('')}</div>`
    : '<div class="empty" style="margin-top:14px"><h3>All clear</h3><p>Likes, comments and new followers will show up here.</p></div>'}
  <p class="demo" style="margin-top:16px">${CLOUD ? 'Activity shows here when you open Friday Looks. Push notifications aren\u2019t on yet.' : 'Notifications here are local demo data. No push notifications are sent.'}</p>`;
};

/* --- Settings --- */
let IS_ADMIN = null; // Back office link, only for people in the admins table
let MFA_F = null;    // the admin's authenticator app (two-step sign-in), once it's set up
V.settings = () => {
  const u = me();
  if (CLOUD && IS_ADMIN === null && CLOUD.isAdmin) {
    IS_ADMIN = false;
    CLOUD.isAdmin().then(async v => {
      IS_ADMIN = v;
      if (v) MFA_F = await CLOUD.auth.mfa.factor().catch(() => null);
      if (v && route().v === 'settings') render();
    });
  }
  const sw = (k, label, hint = '') => `<label class="sw"><input type="checkbox" data-on="set" data-k="${k}" ${u[k] ? 'checked' : ''}><span>${label}${hint ? `<span class="xs mut" style="display:block;font-weight:400">${hint}</span>` : ''}</span></label>`;
  return `<h1>Settings</h1>
  <section class="sec card pad stack"><h2>Where your fits post</h2><p class="small mut">Every fit you snap posts here right away. To post one somewhere else, tap the button in the camera\u2019s corner, or change it on the fit afterwards. Fits you already posted keep their audience.</p>
    ${Object.entries(AUD).map(([k, a]) => `<label class="opt"><input type="radio" name="defaud" value="${k}" data-on="def-aud" ${u.defaultAudience === k ? 'checked' : ''}><span><b>${ic(a.icon, 'sm')}${a.label}</b><span class="small mut">${a.desc}</span></span></label>`).join('')}</section>
  <section class="sec">${reminderCard()}</section>
  <section class="sec card pad stack"><h2>Profile and sharing</h2>
    ${sw('shareWear', 'Show top brands by wears', 'Off by default')}${sw('shareOwned', 'Show top brands by items owned', 'Off by default')}
    ${sw('showFriends', 'Show my friend and follower counts on my profile')}
    <label class="sw"><input type="checkbox" data-on="set" data-k="allowFollow" ${canFollow(u) ? 'checked' : ''}><span>Let people follow me<span class="xs mut" style="display:block;font-weight:400">Followers see fits you set to Everyone. Follow someone back and you\u2019re friends. When this is off, only people you follow can follow you.</span></span></label>
    ${sw('featureOk', 'Feature my fits in Top Fits', 'Every Friday the 5 most-liked fits set to Everyone may be reposted by FridayLooks on TikTok, Instagram and Discord, with your @handle. Off by default. Fits set to Friends or Just me are never used.')}
    <p class="small mut">Closet insights, prices and private fits are always private.</p></section>
  <section class="sec card pad stack"><h2>AI and lookups</h2>
    ${CLOUD ? sw('aiSuggest', 'Find my clothes with AI', 'When you post a fit, the photo is sent to Claude (by Anthropic) to spot each piece and match it to your closet. Nothing is added until you confirm. Off means you tag by hand.')
      : `${sw('aiSuggest', 'Closet match suggestions', 'Simulated for the demo photo only. Nothing is sent anywhere.')}
    ${sw('productLookup', 'Product lookup', 'Searches a built-in demo catalog. No live store search.')}
    ${sw('imageConsent', 'Allow future image processing', 'Off. No image service is connected in this prototype.')}`}
    ${CLOUD ? `<p class="small mut">Outfit ideas, the planner, packing lists and Style DNA send your closet list (not photos), plus your rough location\u2019s forecast if you share it, trip details you type, and event titles you add to the planner.</p>${PRO?.scanLimit ? `<p class="small mut">Free plan: ${PRO.scanLimit} AI fit scans a day (${Math.min(PRO.scansToday || 0, PRO.scanLimit)} used today) and ${PRO.importLimit ?? FREE_IMPORTS} photos imported from your camera roll (${Math.min(PRO.importsUsed || 0, PRO.importLimit ?? FREE_IMPORTS)} used). Pro has unlimited scans and imports.</p>` : ''}` : ''}</section>
  <section class="sec card pad stack"><h2>Plan</h2>
    <p class="small">${isPremium() ? `Pro${CLOUD ? (PRO?.early ? ' (free during early access)' : PRO?.comped ? ' (on the house)' : PRO?.reward ? ` (free from invites until ${longDay(PRO.rewardUntil)})` : PRO?.status === 'trialing' ? ` (free trial until ${longDay(PRO.trialEnd || PRO.periodEnd)})` : PRO?.cancelAtPeriodEnd ? ` (ends ${longDay(PRO.periodEnd)})` : '') : ' (demo)'}. Planner, packing lists, Style DNA, unlimited scans and imports, and an unlimited closet.` : `Free plan. ${activeItems(ME).length} of ${FREE_LIMIT} closet items used.${SHOP_DEMO ? " Sponsored fits show in your feed." : ""}`}</p>
    <a class="btn sm" href="#premium" style="justify-self:start">${ic('spark', 'sm')}${isPremium() ? (CLOUD && PRO?.hasBilling ? 'Plan and billing' : 'See Pro') : 'See Pro'}</a></section>
  ${CLOUD ? `<section class="sec card pad stack"><h2>Account</h2>
    <p class="small">Signed in as <b>${esc(CLOUD.email)}</b></p>
    ${signInMethods()}
    ${IS_ADMIN ? twoStep() : ''}
    <div class="row"><button class="btn sm" data-act="sign-out">${ic('out', 'sm')}Sign out</button><button class="btn sm" data-act="change-pw">${hasPassword() ? 'Change password' : 'Set a password'}</button><button class="btn sm" data-act="export">${ic('copy', 'sm')}Copy my data</button></div>
    ${IS_ADMIN ? `<a class="btn sm" href="admin.html" style="justify-self:start">${ic('spark', 'sm')}Back office</a>` : ''}
    <button class="btn sm bad" data-act="delete-account" style="justify-self:start">${ic('trash', 'sm')}Delete my account</button>
  </section>
  <section class="sec stack small mut"><h2 style="color:var(--ink)">About</h2>
    <a class="btn sm" href="index.html" style="justify-self:start;color:var(--ink)">${ic('back', 'sm')}Friday Looks homepage</a>
    <p>Your fits, closet and friends are stored in your account. Privacy rules on the server decide who sees what, so a fit set to Just me is never sent to anyone else.</p>
    <p>Every fit you share is checked automatically for nudity and harmful content. A fit that breaks the rules is greyed out for everyone. Report a fit with the flag on it.</p>
    <p><a href="privacy.html">Privacy policy</a> \u00b7 <a href="terms.html">Terms of service</a></p></section>` : `<section class="sec card pad stack"><h2>Demo data</h2>
    <p class="small mut">Everything is saved in this browser only. There\u2019s no account, sign-in, payment or upload.</p>
    <div class="row"><button class="btn sm" data-act="onboarding">${ic('spark', 'sm')}Preview onboarding</button><button class="btn sm" data-act="export">${ic('copy', 'sm')}Copy data as JSON</button><button class="btn sm bad" data-act="reset">${ic('trash', 'sm')}Reset demo</button></div>
  </section>
  <section class="sec stack small mut"><h2 style="color:var(--ink)">About this prototype</h2>
    <a class="btn sm" href="index.html" style="justify-self:start;color:var(--ink)">${ic('back', 'sm')}Friday Looks homepage</a>
    <p><b>Simulated:</b> closet match suggestions, product lookup (demo catalog), notifications and reminders, all other people and their activity, sponsored fits and brand stores (fictional brands), affiliate shop links, Pro and its outfit ideas.</p>
    <p><b>Would need a real backend:</b> accounts and sign-in, server-side privacy enforcement, secure image storage, real friend graph, moderation and reporting, blocking, push notifications, licensed product search.</p>
    <p><b>Photos:</b> sample outfit and clothing photos from Pexels (free license). People shown are not the fictional users.</p></section>`}`;
};

/* --- onboarding --- */
let OB = null;
function openOnboarding() {
  const u = me(); OB = {step:1, name:u.name, handle:u.handle, aud:u.defaultAudience, remOn:u.reminderOn, time:u.reminderTime, err:''};
  const e = sheet({title:'Welcome to Friday Looks', body:'', onClose:() => { OB = null; }}); e.render = drawOb; drawOb();
}
function drawOb() {
  const d = OB, steps = `<div class="steps" aria-hidden="true">${[1, 2, 3].map(i => `<i class="${d.step >= i ? 'on' : ''}"></i>`).join('')}</div>`;
  let body = steps;
  if (d.step === 1) body += `<p class="mut">Step 1 of 3 · ${CLOUD ? 'This is how friends find you.' : 'This is a demo account. Nothing is collected.'}</p><label class="f">Display name<input id="ob-name" type="text" data-on="ob" data-k="name" value="${esc(d.name)}" maxlength="30"></label><label class="f">Username<input id="ob-handle" type="text" data-on="ob" data-k="handle" value="${esc(d.handle)}" maxlength="20"></label>`;
  if (d.step === 2) body += `<p class="mut">Step 2 of 3 · Where should your fits post? Snapping a fit posts it here right away. You can change it in Settings or on any fit.</p>${Object.entries(AUD).map(([k, a]) => `<label class="opt"><input type="radio" name="obaud" value="${k}" data-on="ob" data-k="aud" ${d.aud === k ? 'checked' : ''}><span><b>${ic(a.icon, 'sm')}${a.label}${k === 'friends' ? ' <span class="xs mut">(default)</span>' : ''}</b><span class="small mut">${a.desc}</span></span></label>`).join('')}`;
  if (d.step === 3) body += `<p class="mut">Step 3 of 3 · A gentle morning nudge. Optional.</p><label class="sw"><input type="checkbox" data-on="ob" data-k="remOn" ${d.remOn ? 'checked' : ''}>Morning reminder</label><label class="f">Time<input id="ob-time" type="time" data-on="ob" data-k="time" value="${esc(d.time)}"></label><p class="xs mut">${CLOUD ? 'You can turn on notifications for it later in Settings.' : 'Simulated in the website. Your browser won\u2019t ask for notification permission.'}</p>`;
  if (d.err) body += `<p class="err" role="alert">${esc(d.err)}</p>`;
  setSheet(body, `${d.step > 1 ? '<button class="btn" data-act="ob-back">Back</button>' : '<button class="btn ghost" data-act="close">Skip</button>'}<button class="btn ${d.step === 3 ? 'lime' : 'dark'}" data-act="ob-next">${d.step === 3 ? 'Get started' : 'Continue'}</button>`);
}

/* ---------- actions ---------- */
const A = {};
const H = {};
const rerender = () => { const top = stack[stack.length - 1]; render(); if (top?.render) top.render(); };
const go = h => { if (location.hash === h) render(); else location.hash = h; };
function notify(type, userId, text, postId) { S.notifications.push({id:uid('n'), type, userId, text, postId, at:new Date().toISOString(), read:false}); }

A.close = () => closeSheet();
A['close-then'] = el => { closeSheet(true); go(el.getAttribute('href')); };
A['dismiss-rem'] = () => { S.remDismissed = today(); save(); render(); };
A.like = el => {
  const id = el.dataset.id, i = S.reactions.findIndex(r => r.postId === id && r.userId === ME);
  if (i >= 0) S.reactions.splice(i, 1); else S.reactions.push({postId:id, userId:ME});
  save(); render(); if (i < 0) window.FLFeel?.pop('like', id);
};
// Double-tap a friend's photo to like it: a heart pops up where you tapped and floats away.
// A single tap on the photo does nothing; "See fit" at the top of the card opens it.
// A double tap only ever likes, never unlikes, like other photo apps.
let tap = null;
document.addEventListener('click', e => {
  const ph = e.target.closest?.('[data-like]');
  if (!ph || e.detail === 0 || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.target.closest('[data-act]')) return;
  const id = ph.dataset.like, href = ph.getAttribute('href'), now = performance.now();
  e.preventDefault();
  if (tap && tap.id === id && now - tap.t < 320 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 50) {
    clearTimeout(tap.timer); tap = null;
    window.FLFeel?.heart(e.clientX, e.clientY);
    if (!S.reactions.some(r => r.postId === id && r.userId === ME)) A.like({dataset:{id}});
    return;
  }
  clearTimeout(tap?.timer);
  tap = {id, t:now, x:e.clientX, y:e.clientY, timer: href ? setTimeout(() => { tap = null; go(href); }, 320) : 0};
}, true);
A.save = el => { const id = el.dataset.id, i = S.saved.indexOf(id); if (i >= 0) { S.saved.splice(i, 1); toast('Removed from saved'); } else { S.saved.push(id); toast('Saved to your profile'); } save(); render(); if (i < 0) window.FLFeel?.pop('save', id); };
A['del-comment'] = el => {
  // Its replies and likes go with it.
  const id = el.dataset.id, gone = new Set([id, ...S.comments.filter(c => c.parentId === id).map(c => c.id)]);
  S.comments = S.comments.filter(c => !gone.has(c.id));
  S.commentLikes = (S.commentLikes || []).filter(l => !gone.has(l.commentId));
  if (gone.has(ui.replyTo?.parentId)) ui.replyTo = null;
  save(); render(); toast('Comment deleted');
};
A['like-comment'] = el => {
  const c = S.comments.find(x => x.id === el.dataset.id); if (!c) return;
  S.commentLikes ||= [];
  const i = S.commentLikes.findIndex(l => l.commentId === c.id && l.userId === ME);
  if (i >= 0) S.commentLikes.splice(i, 1); else S.commentLikes.push({commentId:c.id, postId:c.postId, userId:ME, at:new Date().toISOString()});
  save(); render(); if (i < 0) window.FLFeel?.pop('like-comment', c.id);
};
// Reply: the box below says who you're replying to and starts with their @name.
A['reply-comment'] = el => {
  const c = S.comments.find(x => x.id === el.dataset.id); if (!c) return;
  const inp = $('#cmf-' + c.postId), typed = (inp?.value || '').replace(/^@[a-z0-9._]+\s*/i, '');
  const u = user(c.userId), parentId = c.parentId || c.id;
  ui.replyTo = {postId:c.postId, parentId, userId:u.id};
  ui.openReplies.add(parentId);
  render();
  const box = $('#cmf-' + c.postId); if (!box) return;
  box.value = (u.id !== ME ? '@' + u.handle + ' ' : '') + typed;
  box.focus(); box.setSelectionRange(box.value.length, box.value.length);
};
A['cancel-reply'] = () => { const p = ui.replyTo?.postId, v = $('#cmf-' + p)?.value || ''; ui.replyTo = null; render(); const b = $('#cmf-' + p); if (b) { b.value = v.replace(/^@[a-z0-9._]+\s*/i, ''); b.focus(); } };
A['toggle-replies'] = el => { const id = el.dataset.id; if (ui.openReplies.has(id)) ui.openReplies.delete(id); else ui.openReplies.add(id); render(); };

/* follows */
function addFollow(id) {
  S.follows ||= [];
  if (id === ME || follow(ME, id)) return;
  S.follows.push({id:uid('fo'), follower:ME, followee:id, at:new Date().toISOString()});
  if (ui.fcounts?.[id]?.v) { ui.fcounts[id].v.followers++; if (follow(id, ME)) ui.fcounts[id].v.friends++; }
  S.notifications.forEach(n => { if (n.type === 'follow' && n.userId === id) n.read = true; });
}
A.follow = el => {
  const u = user(el.dataset.id), back = !!follow(u.id, ME); if (!back && !canFollow(u)) return;
  addFollow(u.id); save(); render();
  toast(back ? `You and ${u.name} are friends now` : `Following ${u.name}. If they follow you back, you\u2019re friends`);
};
A.unfollow = async el => {
  const u = user(el.dataset.id), f = follow(ME, u.id); if (!f) return;
  const fr = areFriends(ME, u.id);
  if (fr && !await confirmBox({title:`Unfollow ${u.name}?`, text:`You won\u2019t be friends anymore, so you\u2019ll stop seeing each other\u2019s Friends-only fits. They aren\u2019t notified.`, ok:'Unfollow', danger:true})) return;
  S.follows = S.follows.filter(x => x !== f);
  if (ui.fcounts?.[u.id]?.v) { ui.fcounts[u.id].v.followers = Math.max(0, ui.fcounts[u.id].v.followers - 1); if (fr) ui.fcounts[u.id].v.friends = Math.max(0, ui.fcounts[u.id].v.friends - 1); }
  save(); render(); toast(`Unfollowed ${u.name}`);
};
A['remove-follower'] = async el => {
  const u = user(el.dataset.id), f = follow(u.id, ME); if (!f) return;
  if (!await confirmBox({title:`Remove ${u.name} as a follower?`, text:`They stop seeing your fits in their feed. They aren\u2019t notified, and they could follow you again unless you turn off new followers in Settings.`, ok:'Remove follower', danger:true})) return;
  S.follows = S.follows.filter(x => x !== f); save(); render(); toast(`Removed ${u.name} as a follower`);
};
A['dismiss-follower'] = el => { S.notifications.forEach(n => { if (n.type === 'follow' && n.userId === el.dataset.id) n.read = true; }); save(); render(); };

/* posting: the camera */
const CAM = {el:null, stream:null, facing:(() => { try { return localStorage.getItem('fl-cam-facing') || 'environment'; } catch (e) { return 'environment'; } })(), menu:false, busy:false, err:''};
document.addEventListener('keydown', e => { if (e.key === 'Escape' && CAM.el && !stack.length) { if (CAM.menu) { CAM.menu = false; drawCam(); } else A['cam-close'](); } });
const camAud = () => (ui.draft?.audience) || me().defaultAudience;
function openCam() {
  if (route().v !== 'post' || ui.draft?.postId || (CLOUD && !ME)) return;
  if (!CAM.el) {
    CAM.el = document.createElement('div'); CAM.el.id = 'cam'; CAM.el.className = 'cam';
    CAM.el.setAttribute('role', 'dialog'); CAM.el.setAttribute('aria-label', 'Post your fit');
    document.body.append(CAM.el); document.body.classList.add('camon');
    if (!ui.draft) ui.draft = {audience:me().defaultAudience};
    drawCam(); startStream();
  }
}
function closeCam() {
  if (!CAM.el) return;
  stopStream();
  const el = CAM.el; CAM.el = null; CAM.menu = false; CAM.busy = false;
  document.body.classList.remove('camon');
  el.classList.add('out'); setTimeout(() => el.remove(), 260);
}
function drawCam() {
  const el = CAM.el; if (!el) return;
  const a = camAud(), def = me().defaultAudience, live = !!CAM.stream;
  el.innerHTML = `<video playsinline muted autoplay class="${CAM.facing === 'user' ? 'mir' : ''}"></video>
    ${live ? '' : `<div class="cam-off">${ic('camera')}<p>${esc(CAM.err || 'Starting the camera\u2026')}</p></div>`}
    <div class="cam-top">
      <button class="cam-ib" data-act="cam-close" aria-label="Close camera">${ic('x')}</button>
      <div class="cam-aud"><button class="cam-chip" data-act="cam-aud" aria-expanded="${CAM.menu}" aria-label="Posts to ${AUD[a].label}. Change for this fit">${ic(AUD[a].icon, 'sm')}${AUD[a].label}</button>
        ${CAM.menu ? `<div class="cam-menu" role="menu">${Object.entries(AUD).map(([k, v]) => `<button role="menuitemradio" aria-checked="${a === k}" data-act="cam-aud-set" data-v="${k}">${ic(v.icon, 'sm')}<span>${v.label}${k === def ? ' <small>default</small>' : ''}</span>${a === k ? ic('check', 'sm') : ''}</button>`).join('')}<a href="#settings" class="cam-menu-foot">Change the default in Settings</a></div>` : ''}</div>
    </div>
    ${ui.planned?.length ? `<p class="cam-note">${ic('spark', 'sm')}Wearing today\u2019s pick? Its pieces will be ready to confirm.</p>` : ''}
    <div class="cam-bot">
      <button class="cam-ib" data-act="cam-lib" aria-label="Choose a photo">${ic('image')}</button>
      <button class="shutter" data-act="cam-snap" aria-label="Take photo and post" ${CAM.busy ? 'disabled' : ''}><span></span></button>
      ${live ? `<button class="cam-ib" data-act="cam-flip" aria-label="Switch camera">${ic('flip')}</button>` : CLOUD ? '<span class="cam-ib" aria-hidden="true" style="visibility:hidden"></span>' : `<button class="cam-ib" data-act="demo-photo" aria-label="Use the demo photo">${ic('user')}</button>`}
    </div>`;
  const v = el.querySelector('video');
  if (CAM.stream) { v.srcObject = CAM.stream; v.play?.().catch(() => {}); }
}
async function startStream() {
  stopStream();
  if (!navigator.mediaDevices?.getUserMedia) { CAM.err = 'Tap the button to open your camera.'; drawCam(); return; }
  try {
    const s = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:CAM.facing}, width:{ideal:1920}, height:{ideal:1920}}, audio:false});
    if (!CAM.el) { s.getTracks().forEach(t => t.stop()); return; }
    CAM.stream = s; CAM.err = '';
  } catch (e) {
    CAM.err = e?.name === 'NotAllowedError' ? 'Camera access is off. Tap the button to take a photo instead, or allow the camera in your browser settings.' : 'The camera didn\u2019t start. Tap the button to take a photo instead.';
  }
  drawCam();
}
function stopStream() { CAM.stream?.getTracks().forEach(t => t.stop()); CAM.stream = null; }
document.addEventListener('visibilitychange', () => {
  if (!CAM.el) return;
  if (document.visibilityState === 'hidden') { stopStream(); drawCam(); } else if (!CAM.busy) startStream();
});
A['cam-close'] = () => { ui.draft = null; closeCam(); go('#today'); };
A['cam-aud'] = () => { CAM.menu = !CAM.menu; drawCam(); };
A['cam-aud-set'] = el => { ui.draft.audience = el.dataset.v; CAM.menu = false; drawCam(); };
A['cam-flip'] = () => { CAM.facing = CAM.facing === 'user' ? 'environment' : 'user'; try { localStorage.setItem('fl-cam-facing', CAM.facing); } catch (e) {} startStream(); };
A['cam-snap'] = async () => {
  if (CAM.busy) return;
  const v = CAM.el?.querySelector('video');
  if (!CAM.stream || !v?.videoWidth) return camFile(true);
  CAM.busy = true;
  // Keep exactly what the screen showed: the photo fills the frame, edge to edge.
  const vw = v.videoWidth, vh = v.videoHeight, ar = Math.max(.5, Math.min(1, v.clientWidth / v.clientHeight || 4 / 5));
  const sw = Math.min(vw, vh * ar), sh = sw / ar, sx = (vw - sw) / 2, sy = (vh - sh) / 2;
  const k = Math.min(1, 1200 / Math.max(sw, sh));
  const c = document.createElement('canvas'); c.width = Math.round(sw * k); c.height = Math.round(sh * k);
  const g = c.getContext('2d');
  if (CAM.facing === 'user') { g.translate(c.width, 0); g.scale(-1, 1); } // save it the way the preview showed it
  g.drawImage(v, sx, sy, sw, sh, 0, 0, c.width, c.height);
  try { navigator.vibrate?.(10); } catch (e) {}
  const url = c.toDataURL('image/jpeg', .84);
  camFreeze(url);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .84));
  stopStream();
  try { const r = await storeBlob(blob, c.width, c.height); publishFit(r.ref); }
  catch (e) { camFail(e.upload ? 'Your photo didn\u2019t upload. Check your connection and try again.' : 'That photo couldn\u2019t be saved. Try again.'); }
};
A['cam-lib'] = () => camFile(false);
async function camFile(camera) {
  if (CAM.busy) return;
  CAM.busy = true;
  const r = await intakeImage(await pickFile(camera));
  if (r.cancel) { CAM.busy = false; return; }
  if (r.error) return camFail(r.error);
  camFreeze(src(r.ref)); publishFit(r.ref);
}
// The snapped photo flashes, then shrinks into place on the Posted screen.
function camFreeze(url) {
  if (!CAM.el) return;
  const f = document.createElement('div'); f.className = 'cam-freeze';
  f.innerHTML = `<img src="${esc(url)}" alt=""><i class="cam-flash"></i>`;
  CAM.el.append(f);
  requestAnimationFrame(() => f.classList.add('go'));
}
function camFail(msg) {
  CAM.busy = false; CAM.el?.querySelector('.cam-freeze')?.remove();
  toast(msg, true); if (CAM.el) startStream();
}
A['demo-photo'] = () => { camFreeze('img/alex-hero.jpg'); publishFit('alex-hero', true); };
function publishFit(img, demo) {
  const d = ui.draft || {}, now = new Date(), date = ymd(now);
  const ai = Vision.connected && me().aiSuggest;
  const p = {id:uid('p'), authorId:ME, img, at:now.toISOString(), date, caption:'', audience:d.audience || me().defaultAudience, styles:[], primary:!S.posts.some(x => x.authorId === ME && x.date === date), alt:demo ? 'Gray hoodie, gray sweatpants and high-top sneakers' : 'Your outfit photo', updatedAt:now.toISOString()};
  if (ai) p.aiPending = true; // cleared when the scan finishes, so a scan cut short picks up next time the app opens
  S.posts.push(p);
  S.suggestions.push(...Vision.suggest(p));
  if (ui.planned?.length) { planned.set(p.id, ui.planned); ui.planned = null; }
  if (!ai) S.suggestions.push(...plannedSugs(p, new Set(S.suggestions.filter(x => x.postId === p.id).map(x => x.itemId))));
  save();
  ui.draft = {postId:p.id, fresh:true};
  setTimeout(() => { if (ui.draft?.postId === p.id) { render(); ui.draft.fresh = false; } }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 420);
  toast(`Posted to ${AUD[p.audience].label}`);
  if (ai) findClothes(p);
}
H['post-cap'] = el => { const p = post(el.dataset.id); if (!p) return; p.caption = el.value.trim().slice(0, 200); p.updatedAt = new Date().toISOString(); save(); };
// Fit scans that didn't finish (the app was closed or lost its connection) run again when the app is back.
// With the scan cache on the server, a scan that finished there comes back without counting again.
const resumed = new Map();
function resumeScans() {
  if (!CLOUD || !ME || !S || !me().aiSuggest) return;
  const cut = ymd(ago(3)), impCut = ago(14).toISOString();
  S.posts.filter(p => p.aiPending && p.authorId === ME && (p.importId ? (p.importedAt || '') >= impCut : p.date >= cut)).forEach(p => {
    const st = aiState.get(p.id), n = resumed.get(p.id) || 0;
    if (st === 'working' || st?.pro || n >= 3 || IMP.queue.includes(p.id)) return;
    resumed.set(p.id, n + 1);
    if (p.importId) { if (!IMP.stop) IMP.queue.push(p.id); } else findClothes(p);
  });
  importPump();
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(resumeScans, 800); });
A['ai-retry'] = el => { const p = post(el.dataset.id); if (p) findClothes(p); };
A['post-done'] = () => { ui.draft = null; go('#today'); };

/* suggestions */
const sug = id => S.suggestions.find(s => s.id === id);
A['sug-ok'] = el => {
  const s = sug(el.dataset.id); if (!s) return;
  S.tags.push({id:uid('t'), postId:s.postId, itemId:s.itemId, standalone:null, x:s.x, y:s.y, vis:'audience', createdAt:new Date().toISOString()});
  S.suggestions = S.suggestions.filter(x => x !== s); dropCrop(s); save(); render();
  toast(`Confirmed: ${itemTitle(item(s.itemId))} now has ${wearIndex().count.get(s.itemId)} wears`);
};
A['sug-all'] = el => {
  const list = S.suggestions.filter(s => s.postId === el.dataset.id && s.itemId && item(s.itemId));
  list.forEach(s => S.tags.push({id:uid('t'), postId:s.postId, itemId:s.itemId, standalone:null, x:s.x, y:s.y, vis:'audience', createdAt:new Date().toISOString()}));
  S.suggestions = S.suggestions.filter(s => !list.includes(s)); list.forEach(dropCrop); save(); render();
  toast(`Confirmed ${plural(list.length, 'piece')}`);
};
A['sug-no'] = el => { const s = sug(el.dataset.id); if (!s) return; S.suggestions = S.suggestions.filter(x => x !== s); dropCrop(s); save(); render(); toast('Suggestion dismissed'); };
A['sug-other'] = el => { const s = sug(el.dataset.id); openTagSheet({postId:s.postId, x:s.x, y:s.y, sugId:s.id, mode:'existing', cat:s.itemId ? item(s.itemId).category : s.category}); };
A['sug-new'] = el => { const s = sug(el.dataset.id); openTagSheet({postId:s.postId, x:s.x, y:s.y, sugId:s.id, mode:'new', cropOffer:s.photo, cropCut:!!s.cut, brandGuess:s.brandGuess || '', brandWhy:s.brandWhy || '', form:{category:s.category, brand:s.brand || '', name:s.name || '', color:s.color, notes:'', price:'', size:'', purchasedAt:'', photo:s.cut ? s.photo : null}}); };
A['sug-focus'] = el => { const s = sug(el.dataset.id); s.itemId ? A['sug-other'](el) : A['sug-new'](el); };

/* tagging */
A['stage-tap'] = (el, e) => {
  if (e.target.closest('.hs')) return;
  const r = el.querySelector('img').getBoundingClientRect();
  const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
  openTagSheet({postId:el.dataset.id, x:+x.toFixed(3), y:+y.toFixed(3)});
};
A['tag-list'] = () => openTagSheet({postId:route().id, x:.5, y:.5});
A['edit-tag'] = el => { const t = S.tags.find(x => x.id === el.dataset.id); openTagSheet({postId:t.postId, tagId:t.id}); };
A['td-mode'] = el => { TD.mode = el.dataset.v; TD.err = ''; drawTagSheet(); };
A['td-pick'] = el => { TD.itemId = el.dataset.id; TD.err = ''; drawTagSheet(); };
A['td-find'] = () => { const f = TD.form; TD.results = ProductSearch.search({text:f.name, category:f.category, brand:f.brand, color:f.color}); TD.none = false; drawTagSheet(); };
A['td-prod'] = el => { TD.productId = el.dataset.id; TD.results = null; drawTagSheet(); };
A['td-none'] = () => { TD.productId = null; TD.results = null; TD.none = true; drawTagSheet(); };
A['td-unprod'] = () => { TD.productId = null; drawTagSheet(); };
A['td-photo'] = async () => { const r = await intakeImage(await pickFile(false), 800); if (r.ref) { TD.form.photo = r.ref; drawTagSheet(); } else if (r.error) toast(r.error, true); };
A['td-nophoto'] = () => { TD.form.photo = null; drawTagSheet(); };
A['td-remove'] = async () => {
  const t = S.tags.find(x => x.id === TD.tagId);
  if (!await confirmBox({title:'Remove this tag?', text:t.itemId ? 'The item stays in your closet. This fit will no longer count as a wear for it.' : 'The tag will be removed from this fit.', ok:'Remove tag', danger:true})) return;
  S.tags = S.tags.filter(x => x !== t); save(); closeSheet(true); TD = null; render(); toast('Tag removed');
};
A['td-save'] = () => {
  const d = TD, p = post(d.postId);
  let itemId = null, standalone = null;
  if (d.mode === 'existing') { if (!d.itemId) { d.err = 'Choose an item from your closet, or switch to Add new item.'; return drawTagSheet(); } itemId = d.itemId; }
  else {
    if (!d.form.category) { d.err = 'Choose a category. Everything else is optional.'; drawTagSheet(); document.getElementById('td-category')?.focus(); return; }
    if (cleanLink(d.form.link) == null) { d.err = BAD_LINK; drawTagSheet(); document.getElementById('td-link')?.focus(); return; }
    if (d.addToCloset) { const it = newItemFrom(d.form, d.productId); S.items.push(it); itemId = it.id; }
    else standalone = {category:d.form.category, brand:(d.form.brand || '').trim(), name:(d.form.name || '').trim(), color:(d.form.color || '').trim(), link:cleanLink(d.form.link) || '', productId:d.productId || null};
  }
  const dup = itemId && S.tags.some(t => t.postId === p.id && t.itemId === itemId && t.id !== d.tagId);
  if (d.tagId) Object.assign(S.tags.find(t => t.id === d.tagId), {itemId, standalone, vis:d.vis});
  else S.tags.push({id:uid('t'), postId:p.id, itemId, standalone, x:d.x, y:d.y, vis:d.vis, createdAt:new Date().toISOString()});
  if (d.sugId) { const s0 = sug(d.sugId); S.suggestions = S.suggestions.filter(s => s.id !== d.sugId); if (s0) dropCrop(s0); }
  save(); closeSheet(true); TD = null; render();
  if (itemId) { const n = wearIndex().count.get(itemId); toast(dup ? `Already tagged here. Still counts once (${plural(n, 'wear')})` : `Tagged. ${itemTitle(item(itemId))}: ${plural(n, 'wear')}`); }
  else toast('Tagged on this fit only');
};

/* fit detail */
A['open-tag'] = el => openTagView(S.tags.find(t => t.id === el.dataset.id), el.dataset.viewer || ME);
A['fit-as'] = el => { ui.fitAs = el.dataset.v; render(); };
/* --- reporting --- */
const REPORT_WHY = [['nudity', 'Nudity or sexual content'], ['minor', 'Involves someone under 18'], ['harassment', 'Bullying or harassment'],
  ['hate', 'Hate speech or symbols'], ['violence', 'Violence or threats'], ['self_harm', 'Self-harm or suicide'], ['spam', 'Spam or scam'],
  ['ip', 'Uses my photo without asking'], ['other', 'Something else']];
function reportBtn(p, big) {
  const done = S.reported?.includes(p.id);
  return big
    ? `<button class="btn sm ghost" data-act="report" data-id="${p.id}" ${done ? 'disabled' : ''}>${ic('flag', 'sm')}${done ? 'Reported' : 'Report'}</button>`
    : `<button class="ib sm rep" data-act="report" data-id="${p.id}" aria-label="${done ? 'You reported this fit' : 'Report this fit'}" ${done ? 'disabled' : ''}>${ic('flag', 'sm')}</button>`;
}
// The owner's view of their own flagged fit.
function modNote(p) {
  const m = modOf(p); if (!m) return '';
  const asked = ui.reviewAsked?.has(p.id);
  return `<div class="note bad" role="status">${ic('hide', 'sm')}<span style="flex:1"><b>${esc(m.why)}</b><br><span class="small">${m.status === 'removed' ? 'Only you can see this fit.' : 'Our automatic check or reports from other people hid this fit from everyone else. If it\u2019s a mistake, ask for a review and a person will look at it.'}</span></span>${m.status === 'flagged' && CLOUD ? `<button class="btn sm" data-act="mod-review" data-id="${p.id}" ${asked ? 'disabled' : ''}>${asked ? 'Review asked' : 'Ask for a review'}</button>` : ''}</div>`;
}
A['report'] = el => {
  const p = post(el.dataset.id); if (!p || isMine(p)) return;
  const a = user(p.authorId);
  sheet({title:'Report this fit', small:true, body:`<p class="small mut">Why are you reporting @${esc(a.handle)}\u2019s fit? They won\u2019t know who reported it.</p>
    <div class="stack" style="gap:8px;margin-top:10px">${REPORT_WHY.map(([k, l]) => `<label class="opt"><input type="radio" name="rwhy" value="${k}"><span><b>${esc(l)}</b></span></label>`).join('')}</div>
    <label class="f" style="margin-top:10px">Anything else? <small>Optional</small><textarea id="rnote" maxlength="300"></textarea></label>
    <p class="xs mut rerr" role="alert"></p>`,
    foot:`<button class="btn" data-act="close">Cancel</button><button class="btn dark" data-act="report-send" data-id="${p.id}">Send report</button>`});
};
A['report-send'] = async el => {
  const box = el.closest('.sheet'), why = box.querySelector('input[name=rwhy]:checked')?.value, note = box.querySelector('#rnote').value.trim();
  if (!why) { box.querySelector('.rerr').textContent = 'Pick a reason first.'; return; }
  el.disabled = true;
  try { if (CLOUD) await CLOUD.report(el.dataset.id, why, note); }
  catch (e) { el.disabled = false; box.querySelector('.rerr').textContent = e?.code === 'PT429' ? 'That\u2019s a lot of reports for one day. Try again tomorrow.' : 'Your report didn\u2019t send. Check your connection and try again.'; return; }
  S.reported = [...(S.reported || []), el.dataset.id];
  closeSheet(true); render();
  toast('Thanks. We\u2019ll take a look.');
};
A['mod-review'] = async el => {
  el.disabled = true;
  try { await CLOUD.askReview(el.dataset.id); (ui.reviewAsked ||= new Set()).add(el.dataset.id); render(); toast('Review asked. A person will look at it.'); }
  catch { el.disabled = false; toast('That didn\u2019t go through. Try again.', true); }
};
A['del-post'] = async el => {
  const p = post(el.dataset.id);
  if (!await confirmBox({title:'Delete this fit?', text:'The photo, its tags, likes and comments will be deleted, and wear counts update. Closet items stay. This can\u2019t be undone.', ok:'Delete fit', danger:true})) return;
  S.posts = S.posts.filter(x => x !== p); S.tags = S.tags.filter(t => t.postId !== p.id);
  S.reactions = S.reactions.filter(r => r.postId !== p.id); S.comments = S.comments.filter(c => c.postId !== p.id); S.commentLikes = (S.commentLikes || []).filter(l => l.postId !== p.id);
  S.suggestions = S.suggestions.filter(s => s.postId !== p.id); S.saved = S.saved.filter(x => x !== p.id);
  if (isUpload(p.img) && !S.posts.some(x => x.img === p.img)) forget(p.img);
  if (p.primary) { const next = S.posts.filter(x => x.authorId === ME && x.date === p.date).sort((a, b) => a.at.localeCompare(b.at))[0]; if (next) next.primary = true; }
  save(); ui.fitAs = 'me'; go('#profile'); toast('Fit deleted');
};
A.inspo = el => {
  const t = S.tags.find(x => x.id === el.dataset.id), inf = tagInfo(t), p = post(t.postId);
  S.inspo.push({id:uid('s'), from:p.authorId, postId:p.id, category:inf.category, brand:inf.brand, name:inf.name, color:inf.color});
  save(); closeSheet(); toast('Saved to inspiration. It\u2019s not added to your closet.');
};
A['own-this'] = async el => {
  const t = S.tags.find(x => x.id === el.dataset.id), inf = tagInfo(t);
  closeSheet(true);
  if (!await confirmBox({title:'Add to your closet?', text:`This creates a new item in your closet: ${itemTitle(inf)}${noBrand(inf.brand) ? '' : ' by ' + inf.brand}. It starts with zero wears. Nothing changes for ${user(post(t.postId).authorId).name}.`, ok:'Add to my closet'})) return;
  const it = newItemFrom({category:inf.category, brand:inf.brand, name:inf.name, color:inf.color, link:inf.link}, inf.productId); S.items.push(it); save(); render(); toast('Added to your closet');
};

/* closet */
A.ctab = el => { ui.closetTab = el.dataset.v; go('#closet'); render(); };
A['feed-tab'] = el => { ui.feedTab = el.dataset.v === 'all' ? 'all' : 'friends'; try { localStorage.setItem('fl-feed-tab', ui.feedTab); } catch (e) { /* private mode */ } render(); };
A['feature-on'] = () => { me().featureOk = true; save(); render(); toast('You\u2019re in. If one of your Everyone fits makes the weekly top 5, FridayLooks may repost it with your @handle. Turn it off any time in Settings.'); };
A['clear-filters'] = () => { Object.assign(ui, {cq:'', ccat:'', cbrand:'', ccolor:''}); render(); };
A.period = el => { ui.period = el.dataset.v; render(); };
A['brand-mode'] = el => { ui.brandMode = el.dataset.v; render(); };
A['preview-public'] = () => { ui.viewAs = 'public'; go('#profile'); };
A['add-item'] = () => closetFull() || openItemSheet(null, {onSave:it => go('#item-' + it.id)});
A['edit-item'] = el => openItemSheet(el.dataset.id);
A['if-find'] = () => { const f = IF.form; IF.results = ProductSearch.search({text:f.name, category:f.category, brand:f.brand, color:f.color}); IF.none = false; drawItemSheet(); };
A['if-prod'] = el => { IF.productId = el.dataset.id; IF.results = null; drawItemSheet(); };
A['if-none'] = () => { IF.productId = null; IF.results = null; IF.none = true; drawItemSheet(); };
A['if-unprod'] = () => { IF.productId = null; drawItemSheet(); };
A['if-cam'] = () => snapPhoto('if', true);
A['if-photo'] = () => snapPhoto('if', false);
A['if-nophoto'] = () => { dropSnap(IF.snap, true); IF.snap = null; IF.form.photo = null; drawItemSheet(); };
A['if-usecut'] = () => { IF.form.photo = IF.snap.cut; drawItemSheet(); };
A['if-useorig'] = () => { IF.form.photo = IF.snap.orig; drawItemSheet(); };
A['snap-item'] = () => { if (closetFull()) return; openItemSheet(null, {onSave:it => go('#item-' + it.id)}); A['if-cam'](); };
A['if-save'] = () => {
  const f = IF.form;
  if (!f.category) { IF.err = 'Choose a category. Everything else is optional.'; drawItemSheet(); document.getElementById('if-category')?.focus(); return; }
  if (cleanLink(f.link) == null) { IF.err = BAD_LINK; drawItemSheet(); document.getElementById('if-link')?.focus(); return; }
  let it;
  if (IF.id && item(IF.id).photoBefore && f.photo !== item(IF.id).photo) {
    // a new photo replaces the cut-out, so its original isn't needed anymore
    const it0 = item(IF.id), b = it0.photoBefore; delete it0.photoBefore;
    if (b !== f.photo && isUpload(b) && !S.items.some(x => x !== it0 && (x.photo === b || x.photoBefore === b))) forget(b);
  }
  if (IF.id) { it = item(IF.id); Object.assign(it, {category:f.category, brand:(f.brand || '').trim(), name:(f.name || '').trim(), color:(f.color || '').trim(), notes:(f.notes || '').trim(), size:(f.size || '').trim(), price:f.price === '' || f.price == null ? null : Math.max(0, Number(f.price)), purchasedAt:f.purchasedAt || '', link:cleanLink(f.link) || '', photo:f.photo || null, productId:IF.productId}); }
  else { it = newItemFrom(f, IF.productId); if (IF.snap?.cut && f.photo === IF.snap.cut) it.photoBefore = IF.snap.orig; S.items.push(it); }
  const cb = IF.onSave, editing = IF.id, snapped = IF.snap;
  save(); closeSheet(true); IF = null; render(); dropSnap(snapped);
  toast(editing ? 'Item updated. Past tags stay linked.' : 'Added to your closet');
  if (cb) cb(it);
};
A['cut-item'] = async el => {
  const it = item(el.dataset.id); if (!it?.photo || ui.cutting) return;
  ui.cutting = it.id; aiStart.set('cut' + it.id, Date.now()); render();
  try {
    const ph = await photoData(it.photo), ref = await cutPiece(ph, FULL, it.category, true);
    if (!ref) toast('Couldn\u2019t find a clear outline in this photo. Try one with the piece on a plain background.', true);
    else if (item(it.id)) { it.photoBefore = it.photo; it.photo = ref; save(); toast('Clean cut-out saved. You can switch back anytime.'); }
  } catch (e) { console.warn('Friday Looks cut-out', e); toast('Cut-outs need a connection the first time, to download the tool. Try again in a moment.', true); }
  ui.cutting = null; render();
};
A['cut-undo'] = el => {
  const it = item(el.dataset.id); if (!it?.photoBefore) return;
  const cut = it.photo; it.photo = it.photoBefore; delete it.photoBefore;
  if (isUpload(cut) && !S.items.some(x => x.photo === cut || x.photoBefore === cut)) forget(cut);
  save(); render(); toast('Back to the original photo');
};
A['find-for-item'] = el => { openItemSheet(el.dataset.id); A['if-find'](); };
A['unlink-prod'] = el => { item(el.dataset.id).productId = null; save(); render(); toast('Product match removed. Brand-only now.'); };
A['archive-item'] = el => { const it = item(el.dataset.id); it.archivedAt = it.archivedAt ? null : new Date().toISOString(); save(); render(); toast(it.archivedAt ? 'Archived. Wear history is kept.' : 'Back in your current closet'); };
A['del-item'] = async el => {
  const it = item(el.dataset.id), n = S.tags.filter(t => t.itemId === it.id).length;
  if (!await confirmBox({title:`Delete ${itemTitle(it)}?`, text:`It leaves your closet and its wear history is removed.${n ? ` The ${plural(n, 'tag')} on your fits will stay as plain tags.` : ''} Archive instead if you just don\u2019t wear it anymore.`, ok:'Delete item', danger:true})) return;
  S.tags.forEach(t => { if (t.itemId === it.id) { t.itemId = null; t.standalone = {category:it.category, brand:it.brand, name:it.name, color:it.color, link:it.link || '', productId:it.productId}; } });
  S.items = S.items.filter(x => x !== it);
  [it.photo, it.photoBefore].forEach(r => { if (isUpload(r) && !S.items.some(x => x.photo === r || x.photoBefore === r)) forget(r); });
  save(); go('#closet'); toast('Item deleted');
};
A['merge-item'] = el => {
  const it = item(el.dataset.id), others = activeItems(ME).filter(i => i.id !== it.id).sort((a, b) => (a.category === it.category ? -1 : 1) - (b.category === it.category ? -1 : 1));
  sheet({title:'Merge a duplicate', body:`<p class="small mut">Pick the duplicate of <b>${esc(itemTitle(it))}</b>. Its tags move here, then the duplicate is deleted. Wear counts combine, counting each fit once.</p>
    <div class="list">${others.map(o => `<button class="li" data-act="merge-pick" data-a="${it.id}" data-b="${o.id}"><span class="th">${itemPic(o)}</span><span class="tx"><b>${esc(itemTitle(o))}</b><small>${esc(o.brand || 'No brand')} · ${esc(o.category)} · ${plural(wearIndex().count.get(o.id) || 0, 'wear')}</small></span></button>`).join('')}</div>`});
};
A['merge-pick'] = async el => {
  const a = item(el.dataset.a), b = item(el.dataset.b);
  closeSheet(true);
  if (!await confirmBox({title:'Merge these items?', text:`${itemTitle(b)} will be merged into ${itemTitle(a)} and deleted. This can\u2019t be undone.`, ok:'Merge', danger:true})) return;
  S.tags.forEach(t => { if (t.itemId === b.id) t.itemId = a.id; });
  S.items = S.items.filter(x => x !== b); save(); render(); toast(`Merged. ${itemTitle(a)} now has ${plural(wearIndex().count.get(a.id) || 0, 'wear')}`);
};

/* haul */
const hf = () => ui.haulForm;
A['hf-find'] = () => { const f = hf(); ui.haulResults = ProductSearch.search({text:f.name, category:f.category, brand:f.brand, color:f.color}); ui.haulNone = false; render(); };
A['hf-prod'] = el => { hf().productId = el.dataset.id; ui.haulResults = null; render(); };
A['hf-none'] = () => { hf().productId = null; ui.haulResults = null; ui.haulNone = true; render(); };
A['hf-unprod'] = () => { hf().productId = null; render(); };
A['hf-cam'] = () => snapPhoto('hf', true);
A['hf-photo'] = () => snapPhoto('hf', false);
A['hf-nophoto'] = () => { dropSnap(ui.haulSnap, true); ui.haulSnap = null; hf().photo = null; render(); };
A['hf-usecut'] = () => { hf().photo = ui.haulSnap.cut; render(); };
A['hf-useorig'] = () => { hf().photo = ui.haulSnap.orig; render(); };
A['hf-useguess'] = () => { hf().brand = ui.haulSnap.brandGuess; render(); };
A['haul-add'] = () => {
  const f = hf();
  if (!f.category) { ui.haulErr = 'Choose a category. Everything else is optional.'; render(); document.getElementById('hf-category')?.focus(); return; }
  if (cleanLink(f.link) == null) { ui.haulErr = BAD_LINK; render(); document.getElementById('hf-link')?.focus(); return; }
  const x = ui.haulSnap;
  f.photoBefore = !f.photo ? undefined : x ? (x.cut && f.photo === x.cut ? x.orig : undefined) : f.photoBefore;
  if (ui.haulEdit) { Object.assign(ui.haul.find(h => h.tmp === ui.haulEdit), f); toast('Item updated'); }
  else { ui.haul.push({tmp:uid('h'), ...f}); toast('Added to the list'); }
  const snapped = ui.haulSnap;
  ui.haulForm = {}; ui.haulEdit = null; ui.haulErr = ''; ui.haulResults = null; ui.haulNone = false; ui.haulSnap = null; render(); dropSnap(snapped);
  document.getElementById('hf-category')?.focus();
};
A['haul-edit'] = el => { const h = ui.haul.find(x => x.tmp === el.dataset.id); ui.haulForm = {...h}; ui.haulEdit = h.tmp; render(); document.getElementById('hf-category')?.focus(); };
A['haul-cancel'] = () => { dropSnap(ui.haulSnap); ui.haulForm = {}; ui.haulEdit = null; ui.haulSnap = null; render(); };
A['haul-del'] = el => { ui.haul = ui.haul.filter(x => x.tmp !== el.dataset.id); render(); toast('Removed from the list'); };
A['haul-clear'] = async () => { if (await confirmBox({title:'Clear the list?', text:'Items you haven\u2019t saved will be removed.', ok:'Clear', danger:true})) { ui.haul = []; render(); } };
A['haul-save'] = () => {
  const n = ui.haul.length;
  if (!isPremium() && activeItems(ME).length + n > FREE_LIMIT) { sheet({title:'Your closet is full', small:true, body:`<p>The free plan holds ${FREE_LIMIT} items, so ${plural(n, 'new find')} won\u2019t fit. Pro makes your closet unlimited.</p>`, foot:`<button class="btn" data-act="close">Not now</button><a class="btn dark" href="#premium" data-act="close-then">See Pro</a>`}); return; }
  ui.haul.forEach(h => { const it = newItemFrom(h, h.productId); if (h.photoBefore) it.photoBefore = h.photoBefore; S.items.push(it); });
  ui.haul = []; ui.haulForm = {}; save(); ui.closetTab = 'items'; ui.csort = 'recent'; go('#closet');
  toast(`${plural(n, 'item')} added. Owned counts updated, wears start at zero.`);
};

/* discover / profile */
A.dfilter = el => { ui.dfilter = el.dataset.v; render(); };
A['clear-discover'] = () => { ui.dq = ''; ui.dfilter = 'All'; render(); };
A['view-as'] = el => { ui.viewAs = el.dataset.v; render(); };
A.ptab = el => { ui.ptab = el.dataset.v; render(); };
A['profile-more'] = () => {
  const row = (act, v, icon, t, sub) => `<button class="li" data-act="${act}" ${v ? `data-v="${v}"` : ''} style="width:100%;text-align:left;background:none;border:0"><span class="th"><div class="ph">${ic(icon)}</div></span><span class="tx"><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</span></button>`;
  sheet({title:'Profile', small:true, body:`<div class="list">
    ${row('more-go', 'settings', 'gear', 'Settings', 'Default audience, notifications, account')}
    ${row('more-go', 'insights', 'spark', 'Insights', 'Your top brands and what others see')}
    ${row('more-view', 'friend', 'eye', 'View as a friend', '')}
    ${row('more-view', 'public', 'globe', 'View as public', 'Someone who isn\u2019t your friend')}</div>`});
};
A['more-go'] = el => { closeSheet(true); go('#' + el.dataset.v); };
A['more-view'] = el => { closeSheet(true); ui.viewAs = el.dataset.v; render(); window.scrollTo(0, 0); };
A.cal = el => { const b = ui.calMonth ? parseYmd(ui.calMonth) : new Date(); b.setDate(1); b.setMonth(b.getMonth() + Number(el.dataset.v)); ui.calMonth = ymd(b); ui.calDay = null; render(); };
A['cal-day'] = el => { ui.calDay = el.dataset.v; render(); };
A['inspo-del'] = el => { S.inspo = S.inspo.filter(x => x.id !== el.dataset.id); save(); render(); };
// TikTok / Instagram username from what was typed: "@name", "name" or a profile link. '' when empty, null when not valid.
function socialHandle(v) {
  let t = String(v || '').trim();
  if (!t) return '';
  t = t.replace(/^https?:\/\/(www\.)?(tiktok\.com|instagram\.com)\//i, '').replace(/^@/, '').replace(/[/?#].*$/, '').replace(/^@/, '').toLowerCase();
  return /^[a-z0-9._]{2,30}$/.test(t) ? t : null;
}
A['edit-profile'] = () => {
  const u = me(); let st = {name:u.name, handle:u.handle, bio:u.bio, tiktok:u.tiktok || '', instagram:u.instagram || '', color:avColor(u), avatar:u.avatar || null, err:{}};
  const colors = AV_COLORS;
  const draw = () => setSheet(`
    <div class="row ep-pic">${av({id:u.id, name:st.name || '?', color:st.color, avatar:st.avatar}, 'lg')}<div class="stack" style="gap:8px">
      <div class="row" style="gap:6px"><button class="btn sm" data-act="ep-photo" ${st.picBusy ? 'disabled' : ''}>${ic('image', 'sm')}${st.picBusy ? 'Adding photo…' : st.avatar ? 'Change photo' : 'Choose photo'}</button>${st.avatar ? '<button class="btn sm ghost" data-act="ep-nophoto">Remove photo</button>' : ''}</div>
      ${st.avatar ? '' : `<div class="row" role="group" aria-label="Letter color" style="gap:6px">${colors.map(c => `<button class="av sm" style="background:${c};cursor:pointer;${st.color === c ? 'outline:2px solid var(--ink);outline-offset:2px' : ''}" data-act="ep-color" data-v="${c}" aria-label="Letter color ${c}" aria-pressed="${st.color === c}"></button>`).join('')}</div>`}
      ${st.picErr ? `<span class="err">${esc(st.picErr)}</span>` : ''}</div></div>
    <label class="f">Display name<input id="ep-name" type="text" data-on="ep" data-k="name" value="${esc(st.name)}" maxlength="30" required>${st.err.name ? `<span class="err">${st.err.name}</span>` : ''}</label>
    <label class="f">Username <small>3 to 20 letters, numbers, dots or underscores</small><input id="ep-handle" type="text" data-on="ep" data-k="handle" value="${esc(st.handle)}" maxlength="20" autocapitalize="off">${st.err.handle ? `<span class="err">${st.err.handle}</span>` : ''}</label>
    <label class="f">Bio <small>Optional</small><textarea id="ep-bio" data-on="ep" data-k="bio" maxlength="120">${esc(st.bio)}</textarea></label>
    <label class="f">TikTok <small>Optional. If your fit makes Top Fits, we tag you here</small><span class="atin"><span aria-hidden="true">@</span><input id="ep-tiktok" type="text" data-on="ep" data-k="tiktok" value="${esc(st.tiktok)}" maxlength="60" autocapitalize="off" autocomplete="off" placeholder="yourname"></span>${st.err.tiktok ? `<span class="err">${st.err.tiktok}</span>` : ''}</label>
    <label class="f">Instagram <small>Optional</small><span class="atin"><span aria-hidden="true">@</span><input id="ep-instagram" type="text" data-on="ep" data-k="instagram" value="${esc(st.instagram)}" maxlength="60" autocapitalize="off" autocomplete="off" placeholder="yourname"></span>${st.err.instagram ? `<span class="err">${st.err.instagram}</span>` : ''}</label>`, `<button class="btn" data-act="close">Cancel</button><button class="btn dark" data-act="ep-save">Save</button>`);
  const e = sheet({title:'Edit profile', body:''}); e.render = draw; draw();
  H.ep = el => { st[el.dataset.k] = el.value; };
  A['ep-color'] = el => { st.color = el.dataset.v; draw(); };
  const added = new Set(); // photos picked in this sheet: the ones not kept are deleted
  A['ep-photo'] = async () => {
    st.picErr = ''; const file = await pickFile(false); if (!file) return;
    st.picBusy = true; draw();
    const r = await squarePhoto(file);
    st.picBusy = false;
    if (r.error) st.picErr = r.error; else { added.add(r.ref); st.avatar = r.ref; }
    draw();
  };
  A['ep-nophoto'] = () => { st.avatar = null; draw(); };
  e.onClose = () => added.forEach(r => r !== u.avatar && forget(r));
  A['ep-save'] = async () => {
    st.err = {};
    if (!st.name.trim()) st.err.name = 'Enter a display name.';
    const h = st.handle.trim().toLowerCase();
    if (!/^[a-z0-9._]{3,20}$/.test(h)) st.err.handle = 'Use 3 to 20 letters, numbers, dots or underscores.';
    else if (S.users.some(x => x.id !== ME && x.handle === h) || (CLOUD && h !== u.handle && await CLOUD.handleTaken(h).catch(() => false))) st.err.handle = 'That username is taken.';
    const tt = socialHandle(st.tiktok), ig = socialHandle(st.instagram);
    if (tt === null) st.err.tiktok = 'Use your TikTok username: letters, numbers, dots or underscores.';
    if (ig === null) st.err.instagram = 'Use your Instagram username: letters, numbers, dots or underscores.';
    if (Object.keys(st.err).length) return draw();
    const old = u.avatar;
    Object.assign(u, {name:st.name.trim(), handle:h, bio:st.bio.trim(), color:st.color});
    if (tt) u.tiktok = tt; else delete u.tiktok;
    if (ig) u.instagram = ig; else delete u.instagram;
    if (st.avatar) u.avatar = st.avatar; else delete u.avatar;
    if (old && old !== u.avatar) forget(old);
    added.forEach(r => r !== u.avatar && forget(r));
    save(); closeSheet(true); render(); toast('Profile updated');
  };
};

/* activity */
A['notif-toggle'] = el => { const n = S.notifications.find(x => x.id === el.dataset.id); n.read = !n.read; save(); render(); };
A['notif-open'] = el => { const n = S.notifications.find(x => x.id === el.dataset.id); n.read = true; save(); go(el.getAttribute('href')); };
A['read-all'] = () => { S.notifications.forEach(n => { n.read = true; }); save(); render(); };
A['clear-notifs'] = async () => { if (await confirmBox({title:'Clear all activity?', text:CLOUD ? 'All your notifications will be removed.' : 'All demo notifications will be removed.', ok:'Clear all', danger:true})) { S.notifications = []; save(); render(); } };

/* settings */
A.onboarding = () => openOnboarding();
A['ob-back'] = () => { OB.step--; OB.err = ''; drawOb(); };
A['ob-next'] = async () => {
  if (OB.step === 1) { const h = OB.handle.trim().toLowerCase(); if (!OB.name.trim()) { OB.err = 'Enter a display name.'; return drawOb(); } if (!/^[a-z0-9._]{3,20}$/.test(h)) { OB.err = 'Usernames use 3 to 20 letters, numbers, dots or underscores.'; return drawOb(); } if (CLOUD && h !== me().handle && await CLOUD.handleTaken(h).catch(() => false)) { OB.err = 'That username is taken. Try another.'; return drawOb(); } }
  OB.err = '';
  if (OB.step < 3) { OB.step++; return drawOb(); }
  Object.assign(me(), {name:OB.name.trim(), handle:OB.handle.trim().toLowerCase(), defaultAudience:OB.aud, reminderOn:OB.remOn, reminderTime:OB.time || '08:00'});
  save(); closeSheet(true); ui.draft = null; go('#post'); toast('All set. Time for your first fit check.');
};
A.export = async () => {
  const json = JSON.stringify(S, null, 2);
  try { await navigator.clipboard.writeText(json); toast(CLOUD ? 'Your data is copied to the clipboard' : 'Demo data copied to clipboard'); }
  catch (e) { sheet({title:CLOUD ? 'Your data' : 'Your demo data', body:`<p class="small mut">Copying isn\u2019t allowed here. Select the text below and copy it.</p><textarea readonly style="min-height:300px;font-size:12px;font-family:ui-monospace,monospace">${esc(json)}</textarea>`}); }
};
A.reset = async () => {
  if (!await confirmBox({title:'Reset the demo?', text:'Every change you made, including uploaded photos, new items and posts, will be erased and the sample data restored.', ok:'Reset demo', danger:true})) return;
  await idbClear(); imgCache.clear(); S = seed(); ui = freshUi(); save(); go('#today'); toast('Demo reset');
};

/* ---------- input handlers ---------- */
H['td-q'] = el => { TD.q = el.value; drawTagSheet(); };
H['td-cat'] = el => { TD.cat = el.value; drawTagSheet(); };
A['td-useguess'] = () => { TD.form.brand = TD.brandGuess; drawTagSheet(); };
A['if-useguess'] = () => { IF.form.brand = IF.brandGuess; drawItemSheet(); };
H['td-f'] = el => { TD.form[el.dataset.k] = el.value; if (el.dataset.k === 'category') { TD.err = ''; drawTagSheet(); } };
H['td-vis'] = el => { TD.vis = el.value; };
H['td-closet'] = el => { TD.addToCloset = el.checked; drawTagSheet(); };
H['td-crop'] = el => { TD.form.photo = el.checked ? TD.cropOffer : null; drawTagSheet(); };
H['if-f'] = el => { IF.form[el.dataset.k] = el.value; };
H['if-crop'] = el => { IF.form.photo = el.checked ? IF.cropOffer : null; drawItemSheet(); };
H['hf-f'] = el => { hf()[el.dataset.k] = el.value; };
H['show-tags'] = el => { ui.showTags = el.checked; render(); };
H['fit-aud'] = async el => {
  const p = post(el.dataset.id), v = el.value, prev = p.audience;
  const order = {private:0, friends:1, public:2};
  if (order[v] > order[prev] && !await confirmBox({title:`Share with ${AUD[v].label.toLowerCase()}?`, text:`${AUD[v].desc} Item tags set to private stay hidden.`, ok:`Change to ${AUD[v].label}`})) { el.value = prev; return; }
  p.audience = v; p.updatedAt = new Date().toISOString(); save(); render(); toast(`This fit is now ${AUD[v].label}`);
};
H.cq = el => { ui.cq = el.value; render(); };
H.cfilter = el => { ui[el.dataset.k] = el.value; render(); };
H['show-arch'] = el => { ui.showArch = el.checked; render(); };
H['item-share'] = el => { item(el.dataset.id).share = el.value; save(); render(); toast(el.value === 'private' ? 'Item is private on every fit' : 'Item follows each fit\u2019s audience'); };
H.share = el => { me()[el.dataset.k] = el.checked; save(); render(); toast(el.checked ? 'Shown on your profile' : 'Hidden from your profile'); };
H.dq = el => { ui.dq = el.value; render(); };
let pqT = null;
H.pq = el => {
  ui.pq = el.value; render();
  if (!CLOUD) return;
  clearTimeout(pqT);
  pqT = setTimeout(async () => {
    const q = ui.pq; if (q.trim().length < 2) return;
    const found = await CLOUD.searchPeople(q).catch(() => []);
    found.forEach(u => { if (!S.users.some(x => x.id === u.id)) S.users.push(u); });
    if (ui.pq === q && found.length) render();
  }, 300);
};
H.set = el => { me()[el.dataset.k] = el.checked; save(); render(); };
H['def-aud'] = el => { me().defaultAudience = el.value; save(); render(); toast(`New fits default to ${AUD[el.value].label}. Existing fits keep their audience.`); };
H['rem-time'] = el => { if (el.value) { me().reminderTime = el.value; save(); } };
H.ob = el => { OB[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value; };

/* ---------- shopping, sponsored fits and Pro (demo data, fictional brands and store) ---------- */
// Prices for the demo catalog, used for affiliate "Shop" links on tagged items.
const PRICE = {pr1:100, pr2:90, pr3:79.5, pr4:69.5, pr5:115, pr6:125, pr7:55, pr8:85, pr9:110, pr10:14.9, pr11:39.9, pr12:28, pr13:30, pr14:68, pr15:100, pr16:98, pr17:49.9, pr18:165, pr19:39.9, pr20:89.5};
const STORE = 'Rackhouse'; // fictional multi-brand store that affiliate links point to in this demo
const FREE_LIMIT = 100;    // closet items on the free plan
const SPONSORS = [
  {id:'b1', name:'Lune & Linen', handle:'luneandlinen', color:'#E9DCC6'},
  {id:'b2', name:'Kestrel Denim', handle:'kestreldenim', color:'#C9D6E8'},
  {id:'b3', name:'Harbor & Hide', handle:'harborhide', color:'#D8CFC4'}
];
const sponsor = id => SPONSORS.find(b => b.id === id);
const SPROD = [
  ['sp1','b1','Relaxed linen shirt','Shirts','Natural',68,'s-lune-shirt'],
  ['sp2','b1','Linen mini skirt','Skirts','Sand',54,'s-lune-skirt'],
  ['sp3','b1','Soft leather crossbody','Bags','Tan',89,'s-lune-bag'],
  ['sp4','b1','Suede slide sandals','Shoes','Cognac',62,'s-lune-sandals'],
  ['sp5','b2','Washed logo cap','Hats','Navy',32,'s-kes-cap'],
  ['sp6','b2','Ribbed crop tank','Tops','Heather gray',24,'s-kes-tank'],
  ['sp7','b2','High-rise straight jeans','Jeans','Mid blue',98,'s-kes-jeans'],
  ['sp8','b3','Quilted field overshirt','Jackets','Dark brown',148,'s-har-jacket']
].map(([id, brandId, name, category, color, price, photo]) => ({id, brandId, brand:sponsor(brandId).name, name, category, color, price, photo, kind:'sponsored', store:sponsor(brandId).name}));
const ADS = [
  {id:'ad1', brandId:'b1', img:'priya2', caption:'Linen that goes from the market to dinner.', alt:'Model in a cream linen shirt, linen skirt, tan bag and suede sandals', why:'you save Smart casual and Seasonal fits', spots:[['sp1',.52,.3],['sp2',.47,.62],['sp3',.34,.7],['sp4',.42,.93]]},
  {id:'ad2', brandId:'b2', img:'riley2', caption:'Straight jeans that feel worn in from day one.', alt:'Model in a navy cap, gray crop tank and blue jeans', why:'jeans are some of your most worn pieces', spots:[['sp5',.56,.41],['sp6',.47,.63],['sp7',.51,.8]]},
  {id:'ad3', brandId:'b3', img:'theo1', caption:'The overshirt that layers over everything this winter.', alt:'Model in a dark quilted overshirt holding a camera', why:'you wear jackets on cooler days', spots:[['sp8',.4,.84]]}
];
// One shape for everything you can shop: a sponsor's product (opens the brand's site) or a catalog product (affiliate link to the store).
function shopItem(id) {
  if (!SHOP_DEMO) return null;
  const s = SPROD.find(p => p.id === id); if (s) return s;
  const p = product(id); if (!p || PRICE[id] == null) return null;
  return {...p, price:PRICE[id], kind:'affiliate', store:STORE};
}
const shopLabel = s => s.kind === 'sponsored' ? 'Sponsored' : 'Affiliate link';
const shopPic = s => s.photo ? thumb(s.photo, s.name) : `<div class="ph">${catIcon(s.category)}</div>`;
const shopCard = s => `<a class="sp" href="#shop-${s.id}"><span class="th">${shopPic(s)}</span><span class="xs mut">${esc(s.brand)}</span><b>${esc(s.name)}</b><small>${money(s.price)} · ${shopLabel(s)}</small></a>`;
const tagShop = t => { const inf = tagInfo(t); return inf?.productId ? shopItem(inf.productId) : null; };
const isPremium = () => CLOUD ? !!PRO?.pro : !!S.premium;
const feedAds = () => !SHOP_DEMO || isPremium() ? [] : ADS.filter(a => !S.hiddenAds.includes(a.id));
const brandAv = b => `<span class="av brandav" style="background:${esc(b.color)}" aria-hidden="true">${esc(b.name[0])}</span>`;

function adCard(ad) {
  const b = sponsor(ad.brandId), liked = S.adLikes.includes(ad.id), prods = ad.spots.map(([id]) => shopItem(id));
  return `<article class="card post ad" aria-label="Sponsored fit from ${esc(b.name)}">
    <header><span class="who">${brandAv(b)}<span><b>${esc(b.name)}</b><small class="spons">Sponsored</small></span></span><button class="ib" data-act="ad-why" data-id="${ad.id}" aria-label="Why you\u2019re seeing this ad" style="margin-left:auto">${ic('info', 'sm')}</button></header>
    <div class="photo adphoto"><img src="${esc(src(ad.img))}" alt="${esc(ad.alt)}" loading="lazy">
      ${ad.spots.map(([id, x, y]) => `<a class="hs shop" href="#shop-${id}" style="left:${x * 100}%;top:${y * 100}%" aria-label="Shop ${esc(shopItem(id).name)}"><span>${ic('bag')}</span></a>`).join('')}
    </div>
    <a class="adcta" href="#shop-${prods[0].id}">Shop ${esc(b.name)}${ic('next', 'sm')}</a>
    <div class="acts"><button class="ib heart" data-act="ad-like" data-id="${ad.id}" aria-pressed="${liked}" aria-label="${liked ? 'Unlike' : 'Like'}">${ic('heart')}</button></div>
    <div class="body">
      <p class="cm"><b>${esc(b.name)}</b>${esc(ad.caption)}</p>
      <div class="shopstrip" aria-label="Shop the look">${prods.map(shopCard).join('')}</div>
    </div></article>`;
}

// "Complete the look": pieces from other categories, leaning toward the ones your closet has least of.
function completeLook(base, n = 4) {
  const act = activeItems(ME), owned = new Set(act.map(i => i.productId).filter(Boolean));
  const have = g => act.filter(i => GROUP[i.category] === g).length;
  const skip = new Set([base && GROUP[base.category], 'Dresses', 'Other']);
  const pool = [...(isPremium() ? [] : SPROD), ...CATALOG.map(p => shopItem(p.id)).filter(Boolean).filter(p => !owned.has(p.id))]
    .filter(p => !skip.has(GROUP[p.category]));
  pool.sort((a, b) => have(GROUP[a.category]) - have(GROUP[b.category]) || (a.kind === b.kind ? 0 : a.kind === 'sponsored' ? -1 : 1));
  // At most two paid placements, and one pick per category before any repeats.
  const out = [], groups = new Set(), ok = p => !out.includes(p) && (p.kind !== 'sponsored' || out.filter(o => o.kind === 'sponsored').length < 2);
  for (const p of pool) { if (out.length >= n) break; if (!groups.has(GROUP[p.category]) && ok(p)) { groups.add(GROUP[p.category]); out.push(p); } }
  for (const p of pool) { if (out.length >= n) break; if (ok(p)) out.push(p); }
  return out;
}
function completeLookHtml(base, lead) {
  if (!SHOP_DEMO) return '';
  const picks = completeLook(base);
  if (!picks.length) return '';
  return `<section class="card pad stack ctl" aria-label="Complete the look">
    <div class="row between"><div><h2>Complete the look</h2><p class="small mut">${lead}</p></div><span class="pill">${ic('bag')}Shop</span></div>
    <div class="shopstrip">${picks.map(shopCard).join('')}</div>
    <p class="xs mut">${isPremium() ? '' : 'Sponsored picks are paid for by the brand. '}Affiliate links may earn Friday Looks a small commission at no extra cost to you.</p>
  </section>`;
}

// Simulated AI outfit ideas: built from your own closet, nudging toward pieces you haven't worn lately.
const FORECAST = [[58,'Sunny'],[47,'Rain'],[62,'Cloudy'],[71,'Sunny'],[52,'Windy']];
function outfitFor(k, seed, temp = 60) {
  const act = activeItems(ME), W = wearIndex(ME, '30');
  const by = g => act.filter(i => GROUP[i.category] === g).sort((a, b) => (W.count.get(a.id) || 0) - (W.count.get(b.id) || 0) || a.id.localeCompare(b.id));
  const pick = (arr, off) => arr.length ? arr[(k * (off + 2) + seed * (off + 1) + off * 3) % arr.length] : null;
  const warm = temp >= 68;
  const tops = by('Tops').filter(i => warm ? /T-shirts|Tops|Shirts/.test(i.category) : true);
  const bottoms = by('Bottoms').filter(i => warm ? true : i.category !== 'Shorts');
  const items = [pick(tops, 0), pick(bottoms, 1), pick(by('Shoes'), 2), temp < 55 ? pick(by('Outerwear'), 3) : pick(by('Accessories'), 3)].filter(Boolean);
  const fresh = items.find(i => !(W.count.get(i.id)));
  return {items, why: fresh ? `Brings back your ${itemTitle(fresh)}, not worn this month` : 'Mixes pieces you already love'};
}
const outfitHtml = o => `<div class="outfit">${o.items.map(i => `<a class="op" href="#item-${i.id}" title="${esc(itemTitle(i))}">${itemPic(i)}</a>`).join('')}</div>`;

V.premium = () => {
  if (CLOUD) return premiumCloud();
  const on = isPremium(), n = activeItems(ME).length, plan = ui.plan || 'year', seed = ui.seed || 0;
  const perks = [['hanger','Unlimited closet',`Free plan holds ${FREE_LIMIT} items. You have ${n}.`],['spark','AI outfit ideas','Daily outfits built from your own closet.'],['cal','Outfit planner','Plan the week around the forecast.'],['eye','No ads','No sponsored fits or sponsored picks.']];
  const lock = html => on ? html : `<div class="locked"><div aria-hidden="true" inert>${html}</div><button class="btn lime" data-act="premium-on">${ic('lock', 'sm')}Unlock with Pro</button></div>`;
  const head = `<a class="btn sm ghost" href="#profile" style="margin-left:-10px">${ic('back', 'sm')}Profile</a>
  <section class="prem card">
    <span class="pill">${ic('spark')}Pro${on ? ' · active' : ''}</span>
    <h1>${on ? 'You\u2019re on Pro' : 'Get more from your closet'}</h1>
    <p class="mut">${on ? (CLOUD ? 'Thanks for trying Pro.' : `Thanks for trying Pro. ${S.premium.plan === 'month' ? '$3.99 a month' : '$29.99 a year'} after the 7-day trial.`) : 'Unlimited closet, outfit ideas from what you already own, a weekly planner and no ads.'}</p>
    ${on ? `<div class="row"><button class="btn" data-act="premium-off">${CLOUD ? 'Turn off Pro' : 'Cancel Pro'}</button></div>` : `
    <div class="seg" role="group" aria-label="Billing" style="max-width:420px"><button data-act="plan" data-v="month" aria-pressed="${plan === 'month'}">$3.99 / month</button><button data-act="plan" data-v="year" aria-pressed="${plan === 'year'}">$29.99 / year <span class="xs">save 37%</span></button></div>
    <div class="row"><button class="btn lime" data-act="premium-on">${ic('spark', 'sm')}${CLOUD ? 'Try Pro free' : 'Start 7-day free trial'}</button></div>`}
    <p class="demo">${CLOUD ? '<b>EARLY ACCESS</b> Payments aren\u2019t switched on yet, so Pro is free for now.' : '<b>DEMO</b> No payment is taken. This only switches the prototype to Pro.'}</p>
  </section>
  <div class="perks sec">${perks.map(([i, t, d]) => `<div class="card pad">${ic(i)}<b>${t}</b><small class="mut">${d}</small></div>`).join('')}</div>`;
  if (CLOUD && on) return head + aiIdeasHtml();
  const ideas = [0, 1, 2].map(k => outfitFor(k, seed));
  return head + `
  <section class="sec stack"><div class="row between"><h2>Outfit ideas for today</h2>${on ? `<button class="btn sm" data-act="shuffle">${ic('spark', 'sm')}New ideas</button>` : ''}</div>
    ${lock(`<div class="ideas">${ideas.map(o => `<div class="card pad stack" style="gap:8px">${outfitHtml(o)}<p class="small">${esc(o.why)}</p></div>`).join('')}</div>`)}
    <p class="xs mut">${CLOUD ? 'With Pro, AI builds these from your own closet and the weather where you are.' : 'Simulated: picked by simple rules from your closet. A real version would use an AI model.'}</p></section>
  <section class="sec stack"><h2>Plan your week</h2>
    ${lock(`<div class="plan">${FORECAST.map(([t, sky], k) => { const d = ago(-k); return `<div class="card pad stack" style="gap:8px"><div class="row between"><b>${k ? d.toLocaleDateString('en-US', {weekday:'short'}) : 'Today'}</b><span class="xs mut">${t}\u00b0 · ${sky}</span></div>${outfitHtml(outfitFor(k + 3, seed, t))}</div>`; }).join('')}</div>`)}
    <p class="xs mut">${CLOUD ? 'Example week. Pro uses your real local forecast.' : 'Sample forecast. Jackets are added on days under 55\u00b0.'}</p></section>`;
};

// Real outfit ideas: Claude picks from your closet, using your local forecast when you share a location.
function aiIdeasHtml() {
  const n = activeItems(ME).length, A0 = S.aiIdeas, fresh = A0 && A0.date === today();
  if (S.weatherLoc && !ui.fc && !ui.fcBusy && !ui.fcErr) setTimeout(loadForecast);
  const wantWeather = S.weatherLoc && !ui.fcErr;
  if (n >= 3 && !fresh && !ui.ideasBusy && !ui.ideasErr && (!wantWeather || ui.fc)) setTimeout(fetchIdeas);
  const days = new Map((ui.fc || []).map(d => [d.date, d]));
  const pieces = o => ({items:(o.itemIds || []).map(item).filter(i => i && !i.archivedAt), why:o.why});
  const wx = ui.fc?.[0];
  const where = `<div class="note">${ic('sun', 'sm')}<span style="flex:1">${S.weatherLoc ? (ui.fcErr ? esc(ui.fcErr) : wx ? `Today near you: ${wx.hi}\u00b0 high, ${wx.lo}\u00b0 low, ${esc(wx.sky.toLowerCase())}.` : 'Checking the forecast\u2026') : 'Share your location once to dress for the real weather. Only your rough area is saved, to your account.'}</span><button class="btn sm" data-act="use-location">${S.weatherLoc ? 'Update location' : 'Use my location'}</button></div>`;
  const busyNote = aiLoader('ideas', 'AI is putting outfits together from your closet');
  if (n < 3) return `<section class="sec stack"><h2>Outfit ideas for today</h2><div class="empty"><h3>Add a few more pieces</h3><p>AI needs at least 3 items in your closet to build outfits. Tag clothes on your fits or add items to your closet.</p><a class="btn" href="#closet">Go to closet</a></div></section>`;
  return `<section class="sec stack"><div class="row between"><h2>Outfit ideas for today</h2><button class="btn sm" data-act="ai-ideas" ${ui.ideasBusy ? 'disabled' : ''}>${ic('spark', 'sm')}New ideas</button></div>
    ${where}
    ${ui.ideasBusy ? busyNote : ''}
    ${ui.ideasErr ? `<div class="note" role="alert">${ic('info', 'sm')}<span style="flex:1">${esc(ui.ideasErr)}</span><button class="btn sm" data-act="ai-ideas">Try again</button></div>` : ''}
    ${A0?.ideas?.length ? `<div class="ideas">${A0.ideas.map(pieces).filter(o => o.items.length >= 2).map(o => `<div class="card pad stack" style="gap:8px">${outfitHtml(o)}<p class="small">${esc(o.why)}</p></div>`).join('')}</div>` : ''}
    ${A0 ? `<p class="xs mut">Made by AI from your closet${A0.weather ? ' and the forecast' : ''}, ${rel(A0.at)}. It only uses clothes you own.</p>` : ''}</section>
  <section class="sec stack"><h2>Plan your week</h2><a class="card pad row" href="#planner" style="text-decoration:none">${ic('cal')}<span style="flex:1"><b>Weekly planner</b><br><small class="mut">Outfits for the next seven days, around the forecast and your plans.</small></span>${ic('next', 'sm')}</a></section>`;
}
async function loadForecast() {
  if (!CLOUD || !S.weatherLoc || ui.fcBusy) return;
  ui.fcBusy = true;
  try { ui.fc = await CLOUD.forecast(S.weatherLoc.lat, S.weatherLoc.lon); ui.fcErr = ''; }
  catch (e) { ui.fcErr = 'The forecast isn\u2019t available right now, so ideas skip the weather.'; }
  ui.fcBusy = false; rerender();
}
/* Today's fit: one outfit from your own closet for today's weather, waiting on the Feed
   when you open the app. With the cloud, Claude picks it once a day (one AI call) and it
   is saved to your account; in the demo, simple rules pick it. */
const aiCloset = () => {
  const W = wearIndex(ME, '30'), Wall = wearIndex(ME);
  return activeItems(ME).map(i => ({id:i.id, category:i.category, brand:noBrand(i.brand) ? '' : i.brand, name:i.name, color:i.color, wears30:W.count.get(i.id) || 0, lastWorn:Wall.last.get(i.id) || null}));
};
const skyIcon = sky => /sun|clear/i.test(sky || '') ? ic('sun', 'sm') : '';
function todayPick() {
  const t = today();
  if (!CLOUD) {
    const seed = dayDiff(t, '2026-01-01') + (ui.tseed || 0), [hi, sky] = FORECAST[0], o = outfitFor(seed % 7, seed, hi);
    return {items:o.items, why:o.why, wx:{hi, lo:hi - 11, sky}, sample:true};
  }
  const pd = S.planner?.days?.[t];
  if (isPremium() && pd?.itemIds?.length >= 2) {
    const items = pd.itemIds.map(item).filter(i => i && !i.archivedAt);
    if (items.length >= 2) return {items, why:pd.why, wx:pd.wx, planned:true};
  }
  const F = S.todayFit;
  if (!F || F.date !== t) return null;
  const items = (F.itemIds || []).map(item).filter(i => i && !i.archivedAt);
  return items.length >= 2 ? {items, why:F.why, wx:F.wx} : null;
}
function todayFitHtml() {
  const n = activeItems(ME).length;
  if (n < 3) return `<section class="card tfit"><div class="tfit-head"><div><p class="eyebrow">Today\u2019s fit</p><h2>Your daily outfit pick lives here</h2></div></div>
    <p class="small mut">Add ${n ? `${plural(3 - n, 'more piece')}` : 'three pieces'} to your closet and every morning you\u2019ll get an outfit built from your own clothes and the weather.</p>
    <div class="row"><a class="btn sm" href="#closet">${ic('hanger', 'sm')}Go to closet</a></div></section>`;
  if (CLOUD) {
    if (S.weatherLoc && !ui.fc && !ui.fcBusy && !ui.fcErr) setTimeout(loadForecast);
    const waitWx = S.weatherLoc && !ui.fc && !ui.fcErr;
    if (!todayPick() && !ui.todayBusy && !ui.todayErr && !waitWx) setTimeout(fetchToday);
  }
  const o = todayPick(), wx = o?.wx;
  const wxHtml = wx ? `<span class="wx">${skyIcon(wx.sky)}${wx.hi}\u00b0 · ${esc(wx.sky)}</span>`
    : CLOUD && !S.weatherLoc ? `<button class="btn sm ghost" data-act="use-location">${ic('sun', 'sm')}Add weather</button>` : '';
  let body;
  if (ui.todayBusy || (CLOUD && !o && !ui.todayErr)) body = aiLoader('today', 'Picking today\u2019s fit from your closet');
  else if (ui.todayErr && !o) body = `<div class="note" role="alert">${ic('info', 'sm')}<span style="flex:1">${esc(ui.todayErr)}</span><button class="btn sm" data-act="today-again">Try again</button></div>`;
  else body = `${outfitHtml(o)}<p class="small">${esc(o.why)}${o.sample ? ' <span class="xs mut">(Demo: sample weather, picked by simple rules.)</span>' : ''}</p>
    <div class="row"><button class="btn sm lime" data-act="wear-today">${ic('camera', 'sm')}Wear this</button>${o.planned ? `<a class="btn sm" href="#planner">${ic('cal', 'sm')}Open planner</a>` : `<button class="btn sm" data-act="today-again">${ic('spark', 'sm')}Another idea</button>`}</div>`;
  return `<section class="card tfit" aria-label="Today\u2019s fit"><div class="tfit-head"><div><p class="eyebrow">Today\u2019s fit</p><h2>${o?.planned ? 'From your weekly planner' : o ? 'Picked from your closet' : 'Putting today\u2019s fit together'}</h2></div>${wxHtml}</div>
    ${body}
    ${ui.todayErr && o ? `<p class="xs" role="alert" style="color:var(--bad)">${esc(ui.todayErr)}</p>` : ''}</section>`;
}
async function fetchToday() {
  if (!CLOUD || ui.todayBusy) return;
  const prev = S.todayFit?.date === today() ? S.todayFit : null;
  ui.todayBusy = true; ui.todayErr = ''; aiStart.set('today', Date.now()); rerender();
  try {
    const wx = ui.fc?.[0];
    const avoid = [...(prev?.seen || []), prev?.itemIds].filter(Boolean).slice(-4);
    const r = await CLOUD.ai('outfits', {closet:aiCloset(), days:wx ? [{...wx, label:'Today'}] : [], count:1, week:false, avoid});
    const o = (r.ideas || [])[0];
    if (!o) throw new Error('AI couldn\u2019t put an outfit together this time. Try again.');
    S.todayFit = {date:today(), at:new Date().toISOString(), itemIds:o.itemIds, why:o.why, wx:wx ? {hi:wx.hi, lo:wx.lo, sky:wx.sky} : null, seen:avoid};
    save();
  } catch (e) { ui.todayErr = e.message || 'AI couldn\u2019t pick an outfit right now.'; }
  ui.todayBusy = false; rerender();
}
A['today-again'] = () => { ui.todayErr = ''; if (CLOUD) fetchToday(); else { ui.tseed = (ui.tseed || 0) + 1; render(); } };
A['wear-stale'] = el => { ui.planned = [el.dataset.id]; go('#post'); };
A['wear-today'] = () => { const o = todayPick(); ui.planned = o ? o.items.map(i => i.id) : null; go('#post'); };

async function fetchIdeas() {
  if (!CLOUD || ui.ideasBusy) return;
  ui.ideasBusy = true; ui.ideasErr = ''; aiStart.set('ideas', Date.now()); rerender();
  try {
    const closet = aiCloset();
    const days = (ui.fc || []).slice(0, 5).map((d, k) => ({...d, label:k ? parseYmd(d.date).toLocaleDateString('en-US', {weekday:'long'}) : 'Today'}));
    const r = await CLOUD.ai('outfits', {closet, days:days.slice(0, 1), count:3, week:false});
    S.aiIdeas = {date:today(), at:new Date().toISOString(), ideas:r.ideas || [], week:r.week || [], weather:days.length > 0};
    save();
  } catch (e) { if (!onProError(e)) ui.ideasErr = e.message || 'AI couldn\u2019t build outfits right now.'; }
  ui.ideasBusy = false; rerender();
}
A['ai-ideas'] = () => { ui.ideasErr = ''; fetchIdeas(); };
A['use-location'] = () => {
  if (!navigator.geolocation) { toast('This browser can\u2019t share a location.', true); return; }
  navigator.geolocation.getCurrentPosition(pos => {
    // about 1 km of precision is plenty for a forecast
    S.weatherLoc = {lat:+pos.coords.latitude.toFixed(2), lon:+pos.coords.longitude.toFixed(2)};
    ui.fc = null; ui.fcErr = ''; S.aiIdeas = null; S.todayFit = null; ui.todayErr = ''; save(); loadForecast(); toast('Location saved for the forecast');
  }, () => toast('Location wasn\u2019t shared. Ideas will skip the weather.', true), {maximumAge:3600e3, timeout:15000});
};

V.shop = ({id}) => {
  const s = shopItem(id);
  if (!s) return notFound('That product isn\u2019t available.');
  const sizes = /Shoes/.test(s.category) ? ['7','8','9','10','11'] : /Bags|Hats/.test(s.category) ? ['One size'] : ['XS','S','M','L','XL'];
  return `<div class="banner" role="status">${ic('out', 'sm')}<span style="flex:1 1 220px">${s.kind === 'sponsored' ? `This stands in for ${esc(s.brand)}\u2019s own website.` : `This stands in for ${STORE}, opened through an affiliate link.`} In the live app it opens in your browser.</span><button class="btn sm" data-act="shop-back">${ic('back', 'sm')}Back to Friday Looks</button></div>
  <div class="store">
    <header class="storehead"><b>${esc(s.store)}</b><span class="xs mut">Free shipping over $75 · Demo store</span></header>
    <div class="fitlayout">
      <div class="storepic">${shopPic(s)}</div>
      <div class="stack meta">
        <div><p class="mut small">${esc(s.brand)} · ${esc(s.category)}</p><h1 style="margin-top:4px">${esc(s.name)}</h1></div>
        <p class="price">${money(s.price)}</p>
        <p class="small">Color: <b>${esc(s.color)}</b></p>
        <div class="chips" role="group" aria-label="Size">${sizes.map((z, i) => `<button class="chip" data-act="size" aria-pressed="${i === Math.min(2, sizes.length - 1)}">${z}</button>`).join('')}</div>
        <button class="btn dark" data-act="shop-buy">${ic('bag', 'sm')}Add to bag</button>
        <p class="xs mut">${s.kind === 'sponsored' ? `You came from a sponsored fit. ${esc(s.brand)} pays Friday Looks for the visit.` : `Friday Looks may earn a commission if you buy. The price is the same for you.`}</p>
      </div>
    </div>
  </div>`;
};

A['ad-like'] = el => { const id = el.dataset.id, i = S.adLikes.indexOf(id); i >= 0 ? S.adLikes.splice(i, 1) : S.adLikes.push(id); save(); render(); if (i < 0) window.FLFeel?.pop('ad-like', id); };
A['ad-why'] = el => {
  const ad = ADS.find(a => a.id === el.dataset.id), b = sponsor(ad.brandId);
  sheet({title:'Why you\u2019re seeing this', small:true, body:`
    <div class="row">${brandAv(b)}<div><b>${esc(b.name)}</b><div class="xs mut">@${esc(b.handle)} · Sponsored</div></div></div>
    <p class="small">${esc(b.name)} paid to show this fit. You\u2019re seeing it because ${esc(ad.why)}.</p>
    <p class="small mut">Sponsored fits are always labeled, and your feed shows at most one for every three friend posts. Brands never see who you are.</p>`,
    foot:`<button class="btn" data-act="hide-ad" data-id="${ad.id}">Hide this ad</button><a class="btn dark" href="#premium" data-act="close-then">Remove ads</a>`});
};
A['hide-ad'] = el => { S.hiddenAds.push(el.dataset.id); save(); closeSheet(true); render(); toast('Ad hidden. You won\u2019t see it again.'); };
A['shop-back'] = () => { if (history.length > 1) history.back(); else go('#today'); };
A['shop-buy'] = () => toast('Demo store. In the live app this is the brand\u2019s own checkout.');
A.size = el => { el.parentElement.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', c === el)); };
A.plan = el => { ui.plan = el.dataset.v; render(); };
A['premium-on'] = () => { S.premium = {since:new Date().toISOString(), plan:ui.plan || 'year'}; save(); closeSheet(true); go('#premium'); render(); toast('Pro is on. Ads are gone.'); };
A['premium-off'] = async () => {
  if (!await confirmBox({title:'Cancel Pro?', text:'You\u2019ll go back to the free plan with sponsored fits in your feed. Your closet and fits stay as they are.', ok:'Cancel Pro', danger:true})) return;
  S.premium = false; save(); render(); toast('Back on the free plan');
};
A.shuffle = () => { ui.seed = (ui.seed || 0) + 1; render(); };
function closetFull() {
  if (isPremium() || activeItems(ME).length < FREE_LIMIT) return false;
  sheet({title:'Your closet is full', small:true, body:`<p>The free plan holds ${FREE_LIMIT} items. Pro makes your closet unlimited, adds outfit ideas and removes ads.</p>`,
    foot:`<button class="btn" data-act="close">Not now</button><a class="btn dark" href="#premium" data-act="close-then">See Pro</a>`});
  return true;
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]');
  if (!t || t.disabled) return;
  const f = A[t.dataset.act]; if (!f) return;
  if (t.tagName === 'A' && !['close-then','notif-open'].includes(t.dataset.act)) return;
  e.preventDefault(); f(t, e);
});
const TEXTY = /^(text|search|number|date|time)$/;
document.addEventListener('input', e => { const t = e.target; if (!t.dataset.on || !(TEXTY.test(t.type) || t.tagName === 'TEXTAREA')) return; H[t.dataset.on]?.(t, e); });
document.addEventListener('change', e => { const t = e.target; if (!t.dataset.on || TEXTY.test(t.type) || t.tagName === 'TEXTAREA') return; H[t.dataset.on]?.(t, e); });
document.addEventListener('submit', e => {
  const f = e.target;
  if (f.dataset.form === 'auth') { e.preventDefault(); authSubmit(f); return; }
  if (f.dataset.form === 'pw') { e.preventDefault(); pwSubmit(f); return; }
  if (f.dataset.form === 'mfa') { e.preventDefault(); mfaSubmit(f); return; }
  if (f.dataset.form === 'apply') { e.preventDefault(); applySubmit(f); return; }
  if (f.dataset.form !== 'comment') return; e.preventDefault();
  const inp = f.querySelector('input'), txt = inp.value.trim(); if (!txt) return;
  const rt = ui.replyTo?.postId === f.dataset.id && S.comments.some(c => c.id === ui.replyTo.parentId) ? ui.replyTo : null;
  S.comments.push({id:uid('k'), postId:f.dataset.id, userId:ME, text:txt.slice(0, 200), at:new Date().toISOString(), ...(rt ? {parentId:rt.parentId} : {})});
  if (rt) ui.openReplies.add(rt.parentId);
  ui.replyTo = null;
  save(); render(); toast(rt ? 'Reply added' : 'Comment added');
});
window.addEventListener('hashchange', () => { while (stack.length) closeSheet(true); const r = route(); if (r.v !== 'fit') { ui.fitAs = 'me'; ui.replyTo = null; } if (r.v !== 'profile') ui.viewAs = 'me'; if (r.v !== 'post') { closeCam(); if (ui.draft && !ui.draft.postId) ui.draft = null; } if (r.v === 'post' && ui.draft?.postId) ui.draft = null; render(); });

/* ---------- camera roll import: old outfit photos fill the closet ----------
   Pick many photos at once. Each one is uploaded and becomes a private fit on the day it was taken
   (read from the photo's own date), then the AI finds the pieces in it, two photos at a time. The
   server keeps each scan going if the app closes and saves the answer (see the ai function), and
   photos that weren't sent yet are picked up next time the app opens (resumeScans). Everything
   found waits on one review screen (#import): the same piece seen in several photos is one card. */
const IMP = {up:0, total:0, failed:0, dupes:0, cut:0, queue:[], running:0, stop:'', picking:false};
const IMPORT_RUN = 2;                   // scans at once
const FREE_IMPORTS = 60;                // free plan, all time (the server has the final say: FREE_IMPORTS)
const IMPORT_MAX = 200;                 // photos in one go
const impPosts = () => S.posts.filter(p => p.importId && p.authorId === ME && !p.importDone);
const importNew = () => { const ids = new Set(impPosts().map(p => p.id)); return S.suggestions.filter(s => s.kind === 'new' && !s.same && ids.has(s.postId)); };
const importsLeft = () => {
  if (isPremium()) return Infinity;
  const limit = PRO?.importLimit ?? FREE_IMPORTS, queued = S.posts.filter(p => p.importId && p.aiPending).length;
  return Math.max(0, limit - (PRO?.importsUsed || 0) - queued);
};
function importStop(msg) {
  IMP.stop = msg;
  // Photos still waiting stay as private fits you can tag by hand; "Scan them" tries again later.
  IMP.queue.splice(0).forEach(id => { const p = post(id); if (p?.aiPending) { delete p.aiPending; p.importSkipped = true; } });
  save(); rerender();
}
function importPump() {
  while (IMP.running < IMPORT_RUN && IMP.queue.length && !IMP.stop) {
    const p = post(IMP.queue.shift());
    if (!p || !p.aiPending || aiState.get(p.id) === 'working') continue;
    IMP.running++;
    findClothes(p).finally(() => { IMP.running--; importPump(); if (route().v === 'import') render(); });
  }
}

// The date a photo was taken, from its EXIF data (JPEG). Falls back to the file's date.
async function photoTaken(file) {
  try {
    const v = new DataView(await file.slice(0, 256 * 1024).arrayBuffer());
    if (v.getUint16(0) === 0xFFD8) {
      for (let o = 2; o + 4 < v.byteLength;) {
        const m = v.getUint16(o), len = v.getUint16(o + 2);
        if (m === 0xFFE1 && v.getUint32(o + 4) === 0x45786966) { const d = exifDate(v, o + 10); if (d) return d; break; }
        if ((m & 0xFF00) !== 0xFF00 || m === 0xFFDA) break;
        o += 2 + len;
      }
    }
  } catch (e) { /* not readable: use the file date */ }
  const d = new Date(file.lastModified || Date.now());
  return d > new Date() ? new Date() : d;
}
function exifDate(v, t) {
  const le = v.getUint16(t) === 0x4949, u16 = o => v.getUint16(t + o, le), u32 = o => v.getUint32(t + o, le);
  const read = (ifd, want) => { const n = u16(ifd); for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12; if (u16(e) === want) return {type:u16(e + 2), count:u32(e + 4), val:u32(e + 8)}; } return null; };
  const text = e => e && e.type === 2 && e.count >= 19 ? String.fromCharCode(...new Uint8Array(v.buffer, v.byteOffset + t + e.val, 19)) : '';
  const ifd0 = u32(4), sub = read(ifd0, 0x8769);
  const s = (sub && text(read(sub.val, 0x9003))) || text(read(ifd0, 0x0132)); // DateTimeOriginal, else DateTime
  const m = s.match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/);
  if (!m || m[1] < '1990') return null;
  const d = new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  return isNaN(d) || d > new Date() ? null : d;
}
function pickFiles() {
  return new Promise(res => {
    const inp = $('#fileMany');
    inp.value = '';
    const done = () => { window.removeEventListener('focus', onFocus); inp.onchange = null; inp.oncancel = null; };
    const onFocus = () => setTimeout(() => { if (!inp.files.length) { done(); res([]); } }, 800);
    inp.onchange = () => { done(); res([...inp.files]); };
    inp.oncancel = () => { done(); res([]); };
    window.addEventListener('focus', onFocus);
    inp.click();
  });
}
A['imp-pick'] = async () => {
  if (IMP.picking) return;
  IMP.picking = true;
  let files;
  try { files = await pickFiles(); } finally { IMP.picking = false; }
  if (files.length) importFiles(files);
};
async function importFiles(all) {
  if (!CLOUD || !ME) return;
  const keyOf = f => `${f.name}|${f.size}|${f.lastModified}`;
  const known = new Set(S.posts.filter(p => p.importKey).map(p => p.importKey));
  let files = all.filter(f => /^image\//i.test(f.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name));
  const fresh = files.filter(f => !known.has(keyOf(f)));
  IMP.dupes = files.length - fresh.length;
  const room = Math.min(IMPORT_MAX, importsLeft());
  IMP.cut = Math.max(0, fresh.length - room);
  files = fresh.slice(0, room);
  if (!files.length) { render(); return toast(IMP.dupes ? 'You\u2019ve already imported those photos.' : room ? 'Those files aren\u2019t photos.' : 'You\u2019ve used the free plan\u2019s imports. Pro imports as many as you like.', !IMP.dupes); }
  IMP.stop = ''; IMP.total += files.length; render();
  const batch = uid('imp'), ai = me().aiSuggest;
  let next = 0;
  const one = async () => {
    while (next < files.length) {
      const f = files[next++];
      try {
        const [taken, r] = await Promise.all([photoTaken(f), intakeImage(f, 1200)]);
        if (r.error || !r.ref) { IMP.failed++; continue; }
        const date = ymd(taken), now = new Date().toISOString();
        const p = {id:uid('p'), authorId:ME, img:r.ref, at:taken.toISOString(), date, caption:'', audience:'private', styles:[],
          primary:!S.posts.some(x => x.authorId === ME && x.date === date), alt:'Your outfit photo', updatedAt:now,
          importId:batch, importedAt:now, importKey:keyOf(f)};
        if (ai) { p.aiPending = true; IMP.queue.push(p.id); }
        S.posts.push(p); save(); importPump();
      } catch (e) { IMP.failed++; }
      finally { IMP.up++; if (route().v === 'import') render(); }
    }
  };
  await Promise.all([one(), one(), one()]);
  if (IMP.up >= IMP.total) { IMP.up = IMP.total = 0; }
  render();
  if (IMP.failed) toast(`${plural(IMP.failed, 'photo')} didn\u2019t upload. Check your connection and pick them again.`, true);
  IMP.failed = 0;
}

// What the scans found, ready to review: new pieces grouped across photos, and pieces already in the closet.
const words = t => new Set((t || '').toLowerCase().split(/[^a-z]+/).filter(w => w.length > 2));
function importReview() {
  const posts = impPosts(), ids = new Set(posts.map(p => p.id));
  const sugs = S.suggestions.filter(s => ids.has(s.postId));
  const news = sugs.filter(s => s.kind === 'new'), up = new Map(news.map(s => [s.id, s.id]));
  const root = id => { while (up.get(id) !== id) id = up.get(id); return id; };
  const join = (a, b) => { const x = root(a), y = root(b); if (x !== y) { const [lo, hi] = x < y ? [x, y] : [y, x]; up.set(hi, lo); } };
  news.forEach(s => { if (s.same && up.has(s.same)) join(s.id, s.same); });
  // Scans that ran side by side can miss each other: same kind and color with a similar name is the same piece.
  for (let i = 0; i < news.length; i++) for (let j = i + 1; j < news.length; j++) {
    const a = news[i], b = news[j];
    if (a.postId === b.postId || GROUP[a.category] !== GROUP[b.category] || (a.color || '').toLowerCase().trim() !== (b.color || '').toLowerCase().trim()) continue;
    const wa = words(a.name), wb = words(b.name), both = [...wa].filter(w => wb.has(w)).length;
    if (both / Math.max(1, Math.min(wa.size, wb.size)) >= .6) join(a.id, b.id);
  }
  const groups = new Map();
  news.forEach(s => { const k = root(s.id); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); });
  const newGroups = [...groups].map(([key, list]) => {
    const head = list.find(s => s.id === key) || list[0], rep = list.find(s => s.cut && s.photo) || list.find(s => s.photo) || head;
    const ed = ui.impEdit?.[key] || {};
    return {key, list, photo:rep.photo, cut:!!rep.cut, posts:[...new Set(list.map(s => s.postId))],
      category:ed.category || head.category, name:ed.name ?? head.name ?? '', color:ed.color ?? head.color ?? '', brand:ed.brand ?? head.brand ?? '', brandGuess:head.brandGuess || ''};
  }).sort((a, b) => b.posts.length - a.posts.length || a.key.localeCompare(b.key));
  const m = new Map();
  sugs.filter(s => s.kind === 'match' && s.itemId && item(s.itemId)).forEach(s => { if (!m.has(s.itemId)) m.set(s.itemId, []); m.get(s.itemId).push(s); });
  const matches = [...m].map(([itemId, list]) => ({itemId, list, posts:[...new Set(list.map(s => s.postId))]})).sort((a, b) => b.posts.length - a.posts.length);
  return {posts, newGroups, matches,
    pending:posts.filter(p => p.aiPending), empty:posts.filter(p => p.importEmpty && !p.aiPending), skipped:posts.filter(p => p.importSkipped && !p.aiPending),
    failed:posts.filter(p => aiState.get(p.id)?.error && !p.aiPending)};
}
const impOff = () => (ui.impOff ||= new Set());

V.import = () => {
  if (!CLOUD) return `<a class="btn sm ghost" href="#closet" style="margin-left:-10px">${ic('back', 'sm')}Closet</a><h1 style="margin-top:6px">Import old fits</h1>
    <div class="empty" style="margin-top:16px"><h3>Sign in to import</h3><p>Importing old outfit photos uses AI to find each piece, so it works in the real app, not the demo.</p></div>`;
  const R = importReview(), left = importsLeft(), on = me().aiSuggest, off = impOff();
  const uploading = IMP.total > 0 && IMP.up < IMP.total, scanning = R.pending.length;
  const done = R.posts.length - scanning, chosen = R.newGroups.filter(g => !off.has(g.key)), wears = R.matches.filter(x => !off.has('i:' + x.itemId));
  const room = isPremium() ? Infinity : Math.max(0, FREE_LIMIT - activeItems(ME).length);
  const thumbOf = p => { const st = aiState.get(p.id); return `<a class="impph ${p.aiPending ? 'wait' : st?.error ? 'bad' : p.importEmpty ? 'none' : 'ok'}" href="#fit-${p.id}" title="${esc(fmtDay(p.date, {month:'short', day:'numeric', year:'numeric'}))}">${postImg(p)}<span aria-hidden="true">${p.aiPending ? '' : st?.error ? ic('info', 'sm') : p.importEmpty ? ic('x', 'sm') : ic('check', 'sm')}</span></a>`; };
  const pickCard = `<section class="card pad stack impstart">
    <div class="row" style="gap:14px;align-items:flex-start">${ic('image')}<div class="stack" style="gap:6px;flex:1"><h2>${R.posts.length ? 'Add more photos' : 'Pick photos from your camera roll'}</h2>
    <p class="small mut">Mirror selfies and full-length photos work best. Pick as many as you like: each one becomes a private fit on the day it was taken, so your wear history fills in too. Nothing is added to your closet until you say so.</p></div></div>
    ${on ? `<button class="btn lime" data-act="imp-pick" style="justify-self:start" ${left <= 0 ? 'disabled' : ''}>${ic('upload', 'sm')}Choose photos</button>` :
      `<div class="note">${ic('info', 'sm')}<span style="flex:1">Importing needs \u201cFind my clothes with AI\u201d, which is off.</span><button class="btn sm" data-act="imp-ai-on">Turn it on</button></div>`}
    <p class="xs mut">${isPremium() ? 'Pro: import as many photos as you like.' : left > 0 ? `Free plan: ${plural(left, 'photo')} left to import (${PRO?.importLimit ?? FREE_IMPORTS} in total). Imports don\u2019t use your daily fit scans.` : `You\u2019ve used the free plan\u2019s ${PRO?.importLimit ?? FREE_IMPORTS} imports. <a href="#premium">Pro</a> imports as many as you like.`}
      Photos go to Claude (by Anthropic) to spot the clothes. <a href="privacy.html#ai">Privacy</a></p>
    ${IMP.dupes || IMP.cut ? `<p class="xs mut">${IMP.dupes ? `Skipped ${plural(IMP.dupes, 'photo')} you already imported. ` : ''}${IMP.cut ? `${plural(IMP.cut, 'photo')} didn\u2019t fit in this import${isPremium() ? ` (${IMPORT_MAX} at a time)` : ' on the free plan'}.` : ''}</p>` : ''}
  </section>`;
  const progress = uploading || scanning ? `<section class="card pad stack" aria-live="polite">
    <div class="row between"><b>${uploading ? `Uploading ${Math.min(IMP.up + 1, IMP.total)} of ${IMP.total}\u2026` : `AI is scanning ${plural(scanning, 'photo')}\u2026`}</b><span class="xs mut">${done} of ${R.posts.length + (uploading ? IMP.total - IMP.up : 0)} done</span></div>
    <div class="aiload-bar impbar"><span style="width:${Math.round(100 * done / Math.max(1, R.posts.length + (uploading ? IMP.total - IMP.up : 0)))}%"></span></div>
    <p class="xs mut">${uploading ? 'Keep Friday Looks open until your photos finish uploading.' : 'You can leave this screen or close the app. Scans keep going and pick up where they left off next time you open Friday Looks.'}</p></section>` : '';
  const stop = IMP.stop || R.skipped.length ? `<div class="note" role="alert">${ic('info', 'sm')}<span style="flex:1">${esc(IMP.stop || 'Some photos weren\u2019t scanned.')}${R.skipped.length ? ` ${plural(R.skipped.length, 'photo')} wait${R.skipped.length === 1 ? 's' : ''} as private fits you can tag by hand.` : ''}</span>${isPremium() && R.skipped.length ? `<button class="btn sm" data-act="imp-rescan">Scan them</button>` : `<a class="btn sm lime" href="#premium">${ic('spark', 'sm')}See Pro</a>`}</div>` : '';
  const card = g => { const offG = off.has(g.key); return `<div class="impc ${offG ? 'off' : ''}">
      <button class="impc-pic" data-act="imp-toggle" data-k="${esc(g.key)}" aria-pressed="${!offG}" aria-label="${offG ? 'Add' : 'Skip'} ${esc(aiLabel(g))}">${g.photo ? thumb(g.photo, '') : `<div class="ph">${catIcon(g.category)}</div>`}<span class="impc-tick" aria-hidden="true">${ic(offG ? 'plus' : 'check', 'sm')}</span></button>
      <div class="impc-txt"><b>${esc(aiLabel(g))}</b><span class="xs mut">${esc(g.category)}${g.brand ? ` \u00b7 ${esc(g.brand)}` : g.brandGuess ? ` \u00b7 maybe ${esc(g.brandGuess)}` : ''}</span>
      <span class="xs mut">${g.posts.length > 1 ? `In ${g.posts.length} photos` : 'In 1 photo'}</span></div>
      <button class="ib" data-act="imp-edit" data-k="${esc(g.key)}" aria-label="Edit ${esc(aiLabel(g))}">${ic('edit', 'sm')}</button></div>`; };
  const review = R.newGroups.length || R.matches.length ? `
    <section class="sec"><div class="row between"><h2>New pieces (${R.newGroups.length})</h2>${R.newGroups.length ? `<button class="btn sm ghost" data-act="imp-all" data-v="${chosen.length === R.newGroups.length ? 'none' : 'all'}">${chosen.length === R.newGroups.length ? 'Skip all' : 'Select all'}</button>` : ''}</div>
      <p class="small mut">Tap a piece to skip it. The same piece in several photos shows once.</p>
      ${R.newGroups.length ? `<div class="impgrid">${R.newGroups.map(card).join('')}</div>` : '<p class="mut small">Nothing new so far.</p>'}</section>
    ${R.matches.length ? `<section class="sec"><h2>Already in your closet (${R.matches.length})</h2><p class="small mut">Each photo they\u2019re in counts as a wear.</p>
      <div class="list" style="margin-top:6px">${R.matches.map(x => { const it = item(x.itemId), o = off.has('i:' + x.itemId); return `<label class="haul-row" style="cursor:pointer"><span class="th">${itemPic(it)}</span><span><b>${esc(itemTitle(it))}</b><div class="xs mut">+${plural(x.posts.length, 'wear')}</div></span><input type="checkbox" data-on="imp-item" data-id="${it.id}" ${o ? '' : 'checked'} aria-label="Count wears for ${esc(itemTitle(it))}"></label>`; }).join('')}</div></section>` : ''}
    <div class="impbar-foot"><button class="btn lime" data-act="imp-add" ${chosen.length || wears.length ? '' : 'disabled'}>${ic('check', 'sm')}${chosen.length ? `Add ${plural(chosen.length, 'piece')} to closet` : 'Save wears'}</button>
      <span class="xs mut">${chosen.length > room ? `Your free closet has room for ${room} more. ` : ''}${scanning ? 'Photos still scanning stay here for later.' : 'Skipped pieces are dismissed.'}</span></div>` : '';
  return `<a class="btn sm ghost" href="#closet" style="margin-left:-10px">${ic('back', 'sm')}Closet</a>
  <h1 style="margin-top:6px">Import old fits</h1>
  <p class="mut">Your camera roll already knows your closet. Pick old outfit photos and AI fills your closet from them.</p>
  <div class="stack" style="margin-top:16px;gap:14px">${progress}${stop}${pickCard}</div>
  ${R.posts.length ? `<section class="sec"><div class="row between"><h2>Photos (${R.posts.length})</h2>${R.empty.length ? `<button class="btn sm ghost" data-act="imp-drop-empty">Remove ${plural(R.empty.length, 'photo')} with no outfit</button>` : ''}</div><div class="chips wt impstrip">${R.posts.slice().sort((a, b) => b.at.localeCompare(a.at)).map(thumbOf).join('')}</div></section>` : ''}
  ${review}`;
};
A['imp-ai-on'] = () => { me().aiSuggest = true; save(); render(); toast('AI is on. Pick your photos.'); };
A['imp-toggle'] = el => { const s = impOff(), k = el.dataset.k; s.has(k) ? s.delete(k) : s.add(k); render(); };
A['imp-all'] = el => { const s = impOff(); importReview().newGroups.forEach(g => el.dataset.v === 'all' ? s.delete(g.key) : s.add(g.key)); render(); };
H['imp-item'] = el => { const s = impOff(), k = 'i:' + el.dataset.id; el.checked ? s.delete(k) : s.add(k); render(); };
A['imp-rescan'] = () => {
  IMP.stop = '';
  impPosts().filter(p => p.importSkipped).forEach(p => { delete p.importSkipped; p.aiPending = true; aiState.delete(p.id); IMP.queue.push(p.id); });
  save(); importPump(); render();
};
A['imp-drop-empty'] = async () => {
  const list = importReview().empty;
  if (!await confirmBox({title:`Remove ${plural(list.length, 'photo')}?`, text:'The AI didn\u2019t see an outfit in these, so they\u2019re taken out of your history. The photos on your phone aren\u2019t touched.', ok:'Remove', danger:true})) return;
  const ids = new Set(list.map(p => p.id));
  S.posts = S.posts.filter(p => !ids.has(p.id)); S.tags = S.tags.filter(t => !ids.has(t.postId));
  S.suggestions.filter(s => ids.has(s.postId)).forEach(dropCrop); S.suggestions = S.suggestions.filter(s => !ids.has(s.postId));
  list.forEach(p => {
    if (isUpload(p.img) && !S.posts.some(x => x.img === p.img)) forget(p.img);
    if (p.primary) { const nx = S.posts.filter(x => x.authorId === ME && x.date === p.date).sort((a, b) => a.at.localeCompare(b.at))[0]; if (nx) nx.primary = true; }
  });
  save(); render(); toast(`Removed ${plural(list.length, 'photo')}`);
};
let IE = null;
A['imp-edit'] = el => {
  const g = importReview().newGroups.find(x => x.key === el.dataset.k); if (!g) return;
  IE = {key:g.key, category:g.category, name:g.name, color:g.color, brand:g.brand, guess:g.brandGuess};
  const fld = (k, label, extra = '') => `<label class="f">${label}<input id="ie-${k}" type="text" data-on="ie" data-k="${k}" value="${esc(IE[k])}" ${extra}></label>`;
  sheet({title:'Edit piece', small:true, body:`<div class="stack">
    <label class="f">Category<select data-on="ie" data-k="category">${CATS.map(c => `<option ${c === IE.category ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
    ${fld('name', 'Name', 'maxlength="60"')}${fld('color', 'Color', 'maxlength="30"')}${fld('brand', 'Brand', 'maxlength="40" list="brandlist"')}
    ${IE.guess && !IE.brand ? `<p class="xs mut">${ic('spark', 'sm')} Looks like ${esc(IE.guess)}. <button class="linkbtn" data-act="ie-guess">Use it</button></p>` : ''}</div>`,
    foot:`<button class="btn" data-act="close">Cancel</button><button class="btn dark" data-act="ie-save">Save</button>`, onClose:() => { IE = null; }});
};
H.ie = el => { if (IE) IE[el.dataset.k] = el.value; };
A['ie-guess'] = () => { const i = $('#ie-brand'); if (IE && i) { IE.brand = IE.guess; i.value = IE.guess; } };
A['ie-save'] = () => {
  if (!IE) return;
  (ui.impEdit ||= {})[IE.key] = {category:IE.category, name:IE.name.trim(), color:IE.color.trim(), brand:IE.brand.trim()};
  closeSheet(true); IE = null; render();
};
A['imp-add'] = async () => {
  const R = importReview(), off = impOff();
  let chosen = R.newGroups.filter(g => !off.has(g.key));
  const wears = R.matches.filter(x => !off.has('i:' + x.itemId));
  const room = isPremium() ? Infinity : Math.max(0, FREE_LIMIT - activeItems(ME).length);
  if (chosen.length > room) {
    if (!await confirmBox({title:'Your free closet is almost full', text:`The free plan holds ${FREE_LIMIT} items, so ${room ? `only ${plural(room, 'piece')} fit${room === 1 ? 's' : ''}. Add the ${room === 1 ? 'one' : room} you wear most now? The rest stay here` : 'no more pieces fit. Wears still count. New pieces stay here'} until you make room or get Pro.`, ok:room ? `Add ${room}` : 'Save wears'})) return;
    chosen = chosen.slice(0, room);
  }
  const now = new Date().toISOString(), tagged = new Set(S.tags.map(t => t.postId + ':' + t.itemId));
  const tag = (s, itemId) => { const k = s.postId + ':' + itemId; if (tagged.has(k)) return; tagged.add(k); S.tags.push({id:uid('t'), postId:s.postId, itemId, standalone:null, x:s.x, y:s.y, vis:'audience', createdAt:now}); };
  const used = new Set();
  chosen.forEach(g => {
    const it = newItemFrom({category:g.category, brand:g.brand, name:g.name, color:g.color, photo:g.photo});
    S.items.push(it);
    g.list.forEach(s => { tag(s, it.id); used.add(s.id); });
  });
  wears.forEach(x => x.list.forEach(s => { tag(s, x.itemId); used.add(s.id); }));
  // Pieces that didn't fit stay for later; everything else on the scanned photos is done.
  const keep = new Set(R.newGroups.filter(g => !off.has(g.key) && !chosen.includes(g)).flatMap(g => g.list.map(s => s.id)));
  const scanned = new Set(R.posts.filter(p => !p.aiPending).map(p => p.id));
  const gone = S.suggestions.filter(s => scanned.has(s.postId) && !keep.has(s.id));
  S.suggestions = S.suggestions.filter(s => !gone.includes(s));
  gone.forEach(dropCrop);
  if (!keep.size) R.posts.filter(p => scanned.has(p.id)).forEach(p => { p.importDone = true; delete p.importEmpty; delete p.importSkipped; });
  ui.impOff = new Set(); ui.impEdit = {};
  save();
  const w = wears.reduce((n, x) => n + x.posts.length, 0) + chosen.reduce((n, g) => n + g.posts.length, 0);
  toast(chosen.length ? `Added ${plural(chosen.length, 'piece')} to your closet, with ${plural(w, 'wear')} from your photos.` : `Saved ${plural(w, 'wear')} from your photos.`);
  if (!keep.size && !R.pending.length) { ui.closetTab = 'items'; ui.csort = 'recent'; go('#closet'); } else render();
};

/* ---------- friend invites, people you may know and the first feed ---------- */
let INV = null; // an invite link this browser opened: {code, from, seen}
const inviteUrl = code => `${location.origin}${location.pathname}?invite=${encodeURIComponent(code)}`;
async function myInvite(reset) {
  if (!CLOUD) return 'demo';
  if (!reset && ui.inviteCode) return ui.inviteCode;
  ui.inviteCode = await CLOUD.invites.mine(reset);
  return ui.inviteCode;
}
const inviteText = () => `Join me on Friday Looks. Post your fit and your closet builds itself.`;
async function copyText(t) { try { await navigator.clipboard.writeText(t); return true; } catch (e) { return false; } }
A['invite-share'] = async () => {
  if (!CLOUD) return toast('Invite links work in the real app, not the demo.');
  try {
    const known = ui.inviteCode, url = inviteUrl(known || await myInvite());
    // Sharing has to start straight from the tap, so it's only offered once the link is ready.
    if (known && navigator.share) { try { await navigator.share({title:'Friday Looks', text:inviteText(), url}); } catch (e) { /* closed the share sheet */ } return; }
    toast(await copyText(`${inviteText()} ${url}`) ? 'Invite link copied. Paste it in a text or DM.' : url);
    render();
  } catch (e) { toast('Your invite link isn\u2019t ready. Try again in a minute.', true); }
};
A['invite-copy'] = async () => {
  if (!CLOUD) return toast('Invite links work in the real app, not the demo.');
  try { const url = inviteUrl(await myInvite()); toast(await copyText(url) ? 'Invite link copied' : url); }
  catch (e) { toast('Your invite link isn\u2019t ready. Try again in a minute.', true); }
};
A['invite-reset'] = async () => {
  if (!await confirmBox({title:'Reset your invite link?', text:'Links you already sent stop working, so nobody new can use them to become your friend. Friends you have stay friends.', ok:'Reset link'})) return;
  try { await myInvite(true); render(); toast('New invite link ready. Old links no longer work.'); }
  catch (e) { toast('Couldn\u2019t reset your link. Try again.', true); }
};
function inviteCard(big) {
  if (CLOUD && !ui.inviteCode && !ui.inviteAsk) { ui.inviteAsk = true; myInvite().then(() => { if (/^(today|people)$/.test(route().v)) render(); }).catch(() => { ui.inviteAsk = false; }); }
  const R = rewards();
  return `<section class="card pad invite ${big ? 'big' : ''}">${ic('link')}<div class="stack" style="gap:4px;flex:1 1 220px"><h2>${R ? 'Invite a friend, you both get a week of Pro' : big ? 'Bring your friends' : 'Invite friends'}</h2>
    <p class="small mut">${R ? 'Send your link in a text or DM. When a friend joins and posts their first fit, you both get a free week of Pro. You\u2019re friends right away.' : 'Send your link in a text or DM. Whoever opens it is your friend right away, no request to accept.'}</p>${R ? rewardBar(R) : ''}</div>
    <div class="row"><button class="btn lime" data-act="invite-share">${ic('upload', 'sm')}${navigator.share ? 'Share link' : 'Copy invite'}</button>${navigator.share ? `<button class="btn" data-act="invite-copy">${ic('copy', 'sm')}Copy</button>` : ''}</div></section>`;
}
// Invite rewards (live app, once the server has them): {earnedWeeks, cap, pending, capped}, or null.
const rewards = () => CLOUD && PRO?.referrals && !PRO.early ? PRO.referrals : null;
function rewardBar(R) {
  const cap = R.cap || 4, got = Math.min(R.earnedWeeks || 0, cap), left = cap - got;
  const line = !left ? `You\u2019ve earned all ${cap} free weeks. Thanks for bringing friends! New friends still get their own week.`
    : got ? `${got} of ${cap} free weeks earned. Invite ${left} more for a month of Pro.`
    : `Invite ${cap} friends for a month of free Pro.`;
  return `<div class="rwbar" role="progressbar" aria-valuemin="0" aria-valuemax="${cap}" aria-valuenow="${got}" aria-label="Free Pro weeks earned">${Array.from({length:cap}, (_, i) => `<span class="${i < got ? 'on' : ''}"></span>`).join('')}</div>
    <p class="xs mut">${line}${R.pending ? ` ${plural(R.pending, 'friend')} joined and ${R.pending === 1 ? 'hasn\u2019t' : 'haven\u2019t'} posted a fit yet.` : ''}</p>`;
}
// Links opened in this browser: remembered until you're signed in.
function captureInvite() {
  const qs = new URLSearchParams(location.search), c = qs.get('invite');
  if (c && /^[A-Za-z0-9_-]{6,40}$/.test(c)) {
    try { localStorage.setItem('fl-invite', c); } catch (e) {}
    qs.delete('invite');
    history.replaceState(null, '', location.pathname + (qs.toString() ? '?' + qs : '') + location.hash);
  }
  let code = c;
  try { code = localStorage.getItem('fl-invite') || c; } catch (e) {}
  if (!code) return;
  INV = {code, from:undefined, seen:false};
  CLOUD.invites.preview(code).then(f => { if (INV?.code === code) { INV.from = f || null; if (!ME && document.body.dataset.auth === 'out') renderAuth(); } }).catch(() => { if (INV) INV.from = null; });
  if (AU.mode === 'in') AU.mode = 'up';
}
function inviteBanner() {
  if (!INV || !['in', 'up'].includes(AU.mode) || INV.from === undefined) return '';
  INV.seen = true;
  const f = INV.from;
  const wait = f && f.skip === false; // invite-only: friends' links still go on the list
  return f ? `<div class="note invban">${av({name:f.name, color:f.color || '#ddd'})}<span><b>${esc(f.name)}</b> (@${esc(f.handle)}) invited you. ${wait
      ? `${AU.mode === 'up' ? 'Create your account to ask for a spot' : 'Sign in'}. Friday Looks is invite-only for now, and you\u2019ll be friends as soon as you\u2019re let in.`
      : `${AU.mode === 'up' ? 'Create your account' : 'Sign in'} and you\u2019re friends right away.`}${f.reward && AU.mode === 'up' ? ' Post your first fit and you both get a free week of Pro.' : ''}</span></div>`
    : `<div class="note">${ic('info', 'sm')}<span>This invite link doesn\u2019t work anymore. You can still join and add friends by username.</span></div>`;
}
const clearInvite = () => { INV = null; try { localStorage.removeItem('fl-invite'); } catch (e) {} };
// After signing in: connect with whoever sent the link. Someone who was already signed in confirms first.
async function useInvite() {
  const saved = CLOUD.invites.saved, code = INV?.code || saved;
  if (!code) return;
  if (!INV?.seen && !saved) {
    const from = INV?.from ?? await CLOUD.invites.preview(code).catch(() => null);
    if (!from) { clearInvite(); return; }
    if (friendIds(ME).some(id => user(id).handle === from.handle)) { clearInvite(); return toast(`You and ${from.name} are already friends`); }
    if (!await confirmBox({title:`Be friends with ${from.name}?`, text:`${from.name} (@${from.handle}) sent you their invite link. You\u2019ll see each other\u2019s friends-only fits.`, ok:'Be friends'})) { clearInvite(); return; }
  }
  clearInvite(); if (saved) CLOUD.invites.clearSaved();
  try {
    const r = await CLOUD.invites.use(code);
    if (r?.why === 'self') return toast('That\u2019s your own invite link. Send it to a friend.');
    if (r?.why === 'gone') return toast('That invite link was reset. Ask your friend for a new one, or find them by username.', true);
    if (!r?.ok) return;
    await CLOUD.flush(S);
    S = await CLOUD.load(); CLOUD.adopt(S); await hydrateCloud().catch(() => {}); render();
    toast(r.already ? `You and ${user(r.friend).name} are already friends` : `You and ${user(r.friend).name} are friends now`);
  } catch (e) { console.warn('Friday Looks invite', e); toast('Couldn\u2019t open that invite. Try the link again.', true); }
}
// Friends of friends, from the server. Fetched when the Friends page opens, at most every few minutes.
async function loadSuggested(force) {
  if (!CLOUD || !ME || ui.sugAsk && !force && Date.now() - ui.sugAsk < 180000) return;
  ui.sugAsk = Date.now();
  try {
    const list = await CLOUD.suggestedPeople();
    list.forEach(({user:u}) => { if (!S.users.some(x => x.id === u.id)) S.users.push(u); });
    ui.sugPeople = list.map(x => ({id:x.user.id, mutual:x.mutual}));
    if (route().v === 'people') render();
  } catch (e) { console.warn('Friday Looks suggestions', e); }
}
// The first feed: something to see and do before friends have posted anything.
function firstFeed(hasFriends) {
  const pub = S.posts.filter(p => p.audience === 'public' && p.authorId !== ME && canViewOutfit(ME, p)).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 9);
  return `${hasFriends ? `<div class="empty"><h3>Quiet in here</h3><p>None of your friends have shared a fit yet. Invite a few more, or check back later.</p></div>` : ''}
  ${inviteCard(!hasFriends)}
  ${pub.length ? `<section class="sec"><header class="row between"><h2>Public on Friday Looks</h2><a class="small" href="#discover">See all</a></header>
    <div class="grid g3" style="margin-top:8px">${pub.map(p => { const a = user(p.authorId); return `<a class="tile" href="#fit-${p.id}" aria-label="${esc(a.name)}: ${esc(p.caption || 'outfit')}">${postImg(p)}<div class="cap"><span class="pill">${esc(a.name)}</span></div></a>`; }).join('')}</div></section>` : ''}`;
}
function getStarted() {
  if (S.gsHidden) return '';
  const mine = S.posts.filter(p => p.authorId === ME), nf = friendIds(ME).length;
  const steps = [
    [mine.some(p => !p.importId), '#post', 'camera', 'Post today\u2019s fit', 'One tap. It goes in your diary, even if nobody else sees it.'],
    [mine.some(p => p.importId) || activeItems(ME).length >= 10, '#import', 'image', 'Import old fits', 'Pick old outfit photos. AI fills your closet from them.'],
    [nf > 0, '#people', 'users', 'Add a friend', 'Send your invite link, or find people by username.']];
  const left = steps.filter(s => !s[0]).length;
  if (!left) return '';
  return `<section class="card pad gs" aria-label="Get started"><div class="row between"><h2>Get started</h2><button class="ib" data-act="gs-hide" aria-label="Hide get started">${ic('x', 'sm')}</button></div>
    <ol>${steps.map(([ok, href, i, t, d]) => `<li class="${ok ? 'ok' : ''}"><a href="${href}"><span class="gs-dot">${ic(ok ? 'check' : i, 'sm')}</span><span><b>${t}</b><small class="mut">${d}</small></span></a></li>`).join('')}</ol></section>`;
}
A['gs-hide'] = () => { S.gsHidden = true; save(); render(); };

/* ---------- accounts (cloud only) ---------- */
let AU = {mode:'in', email:'', err:'', msg:'', busy:false}, recovering = false;
let PROVIDERS = []; // 'apple' and/or 'google', once they're turned on in Supabase
const PROV = {
  apple: {name:'Apple', logo:'<svg class="i sm" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" stroke="none" d="M16.37 12.6c-.02-2.3 1.88-3.4 1.96-3.46-1.07-1.56-2.73-1.77-3.32-1.8-1.41-.14-2.76.83-3.47.83-.72 0-1.82-.81-2.99-.79-1.54.02-2.96.9-3.75 2.27-1.6 2.78-.41 6.89 1.15 9.14.76 1.1 1.67 2.34 2.86 2.3 1.15-.05 1.58-.74 2.97-.74 1.38 0 1.77.74 2.98.72 1.24-.02 2.02-1.12 2.77-2.23.87-1.28 1.23-2.52 1.25-2.58-.03-.01-2.39-.92-2.41-3.66ZM14.1 5.86c.63-.77 1.06-1.83.94-2.89-.91.04-2.01.61-2.67 1.37-.58.67-1.1 1.76-.96 2.8 1.02.08 2.06-.52 2.69-1.28Z"/></svg>'},
  google: {name:'Google', logo:'<svg class="i sm" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" stroke="none" d="M22.5 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.9a5.04 5.04 0 0 1-2.19 3.31v2.75h3.54c2.08-1.92 3.25-4.74 3.25-8.07Z"/><path fill="#34A853" stroke="none" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.54-2.75c-.98.66-2.24 1.05-3.74 1.05-2.87 0-5.3-1.94-6.17-4.54H2.18v2.84A11 11 0 0 0 12 23Z"/><path fill="#FBBC05" stroke="none" d="M5.83 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.65-2.84Z"/><path fill="#EA4335" stroke="none" d="M12 5.38c1.62 0 3.07.56 4.21 1.65l3.15-3.15A10.6 10.6 0 0 0 12 1 11 11 0 0 0 2.18 7.06l3.65 2.84C6.7 7.3 9.13 5.38 12 5.38Z"/></svg>'}
};
const oauthButtons = () => PROVIDERS.length ? `<div class="stack oauth">${PROVIDERS.map(p => `<button class="btn oauth-${p}" data-act="au-oauth" data-v="${p}" ${AU.busy ? 'disabled' : ''}>${PROV[p].logo}Continue with ${PROV[p].name}</button>`).join('')}
    <p class="or small mut"><span>or with email</span></p></div>` : '';
const hasPassword = () => { const ids = CLOUD.identities; return !ids.length || ids.some(i => i.provider === 'email'); };
function renderAuth() {
  document.body.dataset.auth = 'out';
  window.FLSplash?.done();
  ['#tabs', '#railLinks', '#topIcons', '#side'].forEach(q => { const el = $(q); if (el) el.innerHTML = ''; });
  const m = AU.mode, f = (id, label, type, extra = '') => `<label class="f">${label}<input id="au-${id}" name="${id}" type="${type}" ${extra}></label>`;
  const titles = {in:'Sign in', up:'Create your account', forgot:'Reset your password', reset:'Choose a new password', check:'Check your email', code:'Enter your code'};
  const leads = {in:'Your fits, your closet, your friends.', up:'Friday Looks is invite-only while a small group tests it. Make an account to ask for a spot.', forgot:'We\u2019ll email you a link to choose a new password.', reset:'Pick a new password for your account.', check:'', code:'Open your authenticator app and type the 6-digit code for Friday Looks.'};
  let body = '';
  if (m === 'in') body = f('email', 'Email', 'email', `autocomplete="email" required value="${esc(AU.email)}"`) + f('password', 'Password', 'password', 'autocomplete="current-password" required minlength="6"');
  if (m === 'up') body = f('name', 'Your name', 'text', 'autocomplete="name" required maxlength="30"') + f('handle', 'Username <small>3 to 20 letters, numbers, dots or underscores</small>', 'text', 'autocapitalize="off" autocomplete="username" required pattern="[A-Za-z0-9._]{3,20}" maxlength="20"')
    + f('email', 'Email', 'email', `autocomplete="email" required value="${esc(AU.email)}"`) + f('password', 'Password <small>At least 8 characters</small>', 'password', 'autocomplete="new-password" required minlength="8"')
    + `<label class="sw"><input type="checkbox" name="age" required><span>I\u2019m 13 or older</span></label>`;
  if (m === 'forgot') body = f('email', 'Email', 'email', `autocomplete="email" required value="${esc(AU.email)}"`);
  if (m === 'reset') body = f('password', 'New password <small>At least 8 characters</small>', 'password', 'autocomplete="new-password" required minlength="8"');
  if (m === 'code') body = f('code', 'Code', 'text', 'inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required');
  const btn = {in:'Sign in', up:'Create account', forgot:'Send reset link', reset:'Save password', code:'Continue'}[m];
  $('#main').innerHTML = `<section class="authbox stack" aria-labelledby="au-title">
    ${inviteBanner()}<h1 id="au-title">${titles[m]}</h1>${leads[m] ? `<p class="mut">${leads[m]}</p>` : ''}
    ${m === 'check' ? `<div class="note">${ic('check', 'sm')}<span>${esc(AU.msg)}</span></div><button class="btn" data-act="au-mode" data-v="in">Back to sign in</button>` : `
    ${m === 'in' || m === 'up' ? oauthButtons() : ''}
    <form class="stack" data-form="auth" novalidate>${body}
      ${AU.err ? `<p class="err" role="alert">${esc(AU.err)}</p>` : ''}${AU.msg ? `<p class="small" role="status">${esc(AU.msg)}</p>` : ''}
      <button class="btn lime" ${AU.busy ? 'disabled' : ''}>${AU.busy ? 'One moment\u2026' : btn}</button>
    </form>`}
    <div class="row small" style="gap:14px">${m === 'in' ? `<button class="btn sm ghost" data-act="au-mode" data-v="up">Create an account</button><button class="btn sm ghost" data-act="au-mode" data-v="forgot">Forgot password?</button>`
      : m === 'up' || m === 'forgot' ? `<button class="btn sm ghost" data-act="au-mode" data-v="in">I already have an account</button>`
      : m === 'code' ? `<button class="btn sm ghost" data-act="sign-out">Use a different account</button>` : ''}</div>
    ${(m === 'in' || m === 'up') && PROVIDERS.length ? `<p class="xs mut">Continuing with ${PROVIDERS.map(p => PROV[p].name).join(' or ')} creates an account if you don\u2019t have one yet. That means you agree to the <a href="terms.html" target="_blank" rel="noopener">Terms of service</a> and <a href="privacy.html" target="_blank" rel="noopener">Privacy policy</a> and confirm you\u2019re 13 or older.</p>` : ''}
    ${m === 'up' ? '<p class="xs mut">By creating an account you agree to the <a href="terms.html" target="_blank" rel="noopener">Terms of service</a> and <a href="privacy.html" target="_blank" rel="noopener">Privacy policy</a>. Fits you post are private to you until you choose to share them.</p>' : ''}
    <p class="xs mut row" style="gap:14px"><a href="index.html">About Friday Looks</a><a href="privacy.html">Privacy</a><a href="terms.html">Terms</a></p>
  </section>`;
}
A['au-oauth'] = async el => {
  AU = {...AU, err:'', msg:'', busy:true}; renderAuth();
  const {error} = await CLOUD.auth.oauth(el.dataset.v); // leaves the page for Apple or Google, then comes back signed in
  if (error) { AU = {...AU, busy:false, err:authMsg(error)}; renderAuth(); }
};
A['au-mode'] = el => { AU = {...AU, mode:el.dataset.v, err:'', msg:''}; renderAuth(); $('#main input')?.focus(); };
const authMsg = e => {
  const m = (e && e.message) || '';
  if (/invalid login/i.test(m)) return 'That email and password don\u2019t match. Try again or reset your password.';
  if (/not confirmed/i.test(m)) return 'Please confirm your email first. Check your inbox for the link.';
  if (/rate limit|too many/i.test(m)) return 'Too many tries. Wait a minute and try again.';
  if (/already registered/i.test(m)) return 'There\u2019s already an account with that email. Sign in instead.';
  if (/provider is not enabled|unsupported provider/i.test(m)) return 'That sign-in option isn\u2019t switched on yet. Use your email for now.';
  if (/manual linking is disabled/i.test(m)) return 'Connecting another sign-in isn\u2019t switched on yet.';
  if (/identity is already linked|already linked to another user/i.test(m)) return 'That account is already used by a different Friday Looks account. Sign in with it and delete that account first, or use another one.';
  if (/same password|should be different/i.test(m)) return 'Your new password must be different from the old one.';
  if (/weak|at least/i.test(m) && /password/i.test(m)) return 'Pick a longer or less common password.';
  return m || 'Something went wrong. Try again.';
};
async function authSubmit(form) {
  const v = n => (form.elements[n]?.value || '').trim(), m = AU.mode;
  AU.email = v('email') || AU.email; AU.err = ''; AU.msg = '';
  const bad = msg => { AU.err = msg; AU.busy = false; renderAuth(); };
  if (m === 'code') return codeSubmit(v('code').replace(/\s/g, ''), bad);
  if (m !== 'reset' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(AU.email)) return bad('Enter a valid email address.');
  if (m === 'up') {
    if (!v('name')) return bad('Enter your name.');
    if (!/^[a-z0-9._]{3,20}$/i.test(v('handle'))) return bad('Usernames use 3 to 20 letters, numbers, dots or underscores.');
    if (form.elements.password.value.length < 8) return bad('Use at least 8 characters for your password.');
    if (!form.elements.age.checked) return bad('You need to be 13 or older to use Friday Looks.');
  }
  if (m === 'reset' && form.elements.password.value.length < 8) return bad('Use at least 8 characters for your password.');
  AU.busy = true; renderAuth();
  try {
    const pw = form.elements.password?.value;
    if (m === 'in') { const {error} = await CLOUD.auth.signIn(AU.email, pw); if (error) throw error; }
    if (m === 'up') {
      const {data, error} = await CLOUD.auth.signUp(AU.email, pw, {name:v('name'), handle:v('handle').toLowerCase(), ...(INV?.code ? {invite:INV.code} : {})});
      if (error) throw error;
      if (!data.session) { AU = {...AU, mode:'check', busy:false, msg:`We sent a link to ${AU.email}. Open it on this device to finish signing up.`}; return renderAuth(); }
    }
    if (m === 'forgot') {
      const {error} = await CLOUD.auth.forgot(AU.email); if (error) throw error;
      AU = {...AU, mode:'check', busy:false, msg:`If there\u2019s an account for ${AU.email}, a reset link is on its way. Open it on this device.`}; return renderAuth();
    }
    if (m === 'reset') {
      const {data, error} = await CLOUD.auth.setPassword(pw); if (error) throw error;
      recovering = false; AU = {mode:'in', email:'', err:'', msg:'', busy:false};
      toast('Password updated'); await enter(data.user); return;
    }
    AU.busy = false;
  } catch (e) { bad(authMsg(e)); }
}
let pollT = null, refreshing = false;
// Second step of sign-in, for accounts with an authenticator app.
let verifyingCode = false;
async function codeSubmit(code, bad) {
  if (!/^\d{6}$/.test(code)) return bad('Type the 6 digits from your authenticator app.');
  AU.busy = true; renderAuth();
  verifyingCode = true;
  try { await CLOUD.auth.mfa.verify(null, code); }
  catch (e) { verifyingCode = false; return bad(/invalid|expired/i.test(e.message || '') ? 'That code didn\u2019t work. Codes change every 30 seconds, so try the newest one.' : authMsg(e)); }
  verifyingCode = false;
  AU = {mode:'in', email:'', err:'', msg:'', busy:false};
  const s = await CLOUD.auth.session();
  if (s?.user) await enter(s.user);
}
async function enter(u) {
  if (!u || (ME === u.id && (S || WAIT))) return;
  if (await CLOUD.auth.mfa.needsCode().catch(() => false)) { AU = {mode:'code', email:'', err:'', msg:'', busy:false}; renderAuth(); setTimeout(() => $('#au-code')?.focus()); return; }
  CLOUD.setUser(u); ME = u.id; S = null; WAIT = null;
  document.body.dataset.auth = 'in';
  $('#main').innerHTML = window.FLFeel ? FLFeel.skeleton() : '<p class="mut">Loading your closet\u2026</p>';
  let joined = null;
  try {
    const gate = await letIn(u);
    if (!gate) return;
    joined = gate.friend || null;
    S = await CLOUD.load(); CLOUD.adopt(S);
  }
  catch (e) {
    console.error(e);
    $('#main').innerHTML = `<div class="empty"><h3>Couldn\u2019t load your closet</h3><p>${esc(e.message || 'Check your connection.')}</p><button class="btn" data-act="reload">Try again</button></div>`;
    window.FLSplash?.done();
    ME = null; return;
  }
  ui = freshUi(); lastHash = null;
  await Promise.all([hydrateCloud().catch(() => {}), loadPro()]);
  render();
  if (!me().onboarded) { me().onboarded = true; save(); openOnboarding(); }
  setTimeout(resumeScans, 1500);
  if (joined) toast(`You and ${user(joined).name} are friends now`);
  else useInvite().catch(e => console.warn('Friday Looks invite', e));
  if (checkoutSession) { const sid = checkoutSession; checkoutSession = null; afterCheckout(sid); }
  clearInterval(pollT); pollT = setInterval(refresh, 30000);
}
A.reload = () => location.reload();

/* ---------- invite-only: the waiting list ---------- */
// New accounts wait until an admin approves them in the back office. The database enforces it
// (20261231000000_invite_only.sql); this is the screen they see meanwhile.
let WAIT = null, waitT = null; // WAIT: {status, note, since, invitedBy, user, saved}
// Resolves {friend} (or {}) when this person may use the app, false after showing the waiting screen.
async function letIn(u) {
  let acc = await CLOUD.access.mine();
  if (!acc || acc.status === 'approved') return {};
  // A friend's invite link: put it on the request (and, if invite links skip the list, it lets them in).
  const code = INV?.code || CLOUD.invites.saved;
  if (code && acc.status === 'pending') {
    const r = await CLOUD.invites.use(code).catch(() => null);
    if (r) { clearInvite(); if (CLOUD.invites.saved) CLOUD.invites.clearSaved(); } // saved on the request now
    if (r?.ok) return {friend:r.already ? null : r.friend};
    acc = await CLOUD.access.mine() || acc;
    if (acc.status === 'approved') return {};
  }
  WAIT = {...acc, user:u};
  renderWaiting();
  clearInterval(waitT); waitT = setInterval(checkWait, 30000);
  return false;
}
async function checkWait(manual) {
  if (!WAIT || (!manual && document.visibilityState !== 'visible')) return;
  const u = WAIT.user;
  try {
    const acc = await CLOUD.access.mine();
    if (!WAIT || WAIT.user !== u) return;
    if (!acc || acc.status === 'approved') {
      clearInterval(waitT); WAIT = null; ME = null;
      await enter(u);
      toast('You\u2019re in. Welcome to Friday Looks!');
      return;
    }
    const changed = acc.status !== WAIT.status;
    WAIT = {...WAIT, ...acc};
    if (changed || manual) renderWaiting();
    if (manual && !changed) toast('Still waiting. We\u2019ll let you in soon.');
  } catch (e) { if (manual) toast('Couldn\u2019t check right now. Try again in a minute.', true); }
}
document.addEventListener('visibilitychange', () => { if (WAIT && document.visibilityState === 'visible') checkWait(); });
function renderWaiting() {
  const w = WAIT; if (!w) return;
  document.body.dataset.auth = 'out';
  window.FLSplash?.done();
  ['#tabs', '#railLinks', '#topIcons', '#side'].forEach(q => { const el = $(q); if (el) el.innerHTML = ''; });
  const first = (CLOUD.name || '').split(' ')[0], f = w.invitedBy, no = w.status === 'declined';
  $('#main').innerHTML = `<section class="authbox stack waitbox" aria-labelledby="wait-title">
    <span class="wait-ic" aria-hidden="true">${ic(no ? 'info' : 'check')}</span>
    <h1 id="wait-title">${no ? 'Not this time' : `You\u2019re on the list${first ? ', ' + esc(first) : ''}`}</h1>
    ${no ? `<p class="mut">Friday Looks is invite-only while a small group tests it, and we couldn\u2019t make room for you yet. We\u2019ll keep your account in case a spot opens up.</p>`
      : `<p class="mut">Friday Looks is invite-only while a small group tests it. We\u2019ll let you in soon, and this page opens the app by itself when we do.</p>
    ${f ? `<div class="note invban">${av({name:f.name, color:f.color || '#ddd'})}<span><b>${esc(f.name)}</b> (@${esc(f.handle)}) invited you. You\u2019ll be friends as soon as you\u2019re in.</span></div>` : ''}
    <form class="stack" data-form="apply" novalidate>
      <label class="f">Anything we should know? <small>Optional. Your Instagram, who told you about us, what you\u2019d use it for.</small><textarea id="wait-note" name="note" rows="3" maxlength="500">${esc(w.note || '')}</textarea></label>
      ${w.saved ? `<p class="small" role="status">${ic('check', 'sm')} Thanks, we\u2019ve got it.</p>` : ''}
      <div class="row" style="gap:10px"><button class="btn lime">${w.note ? 'Update' : 'Send'}</button><button class="btn" type="button" data-act="wait-check">Check again</button></div>
    </form>`}
    <p class="xs mut">Signed in as ${esc(CLOUD.email)}.</p>
    <div class="row small" style="gap:14px"><button class="btn sm ghost" data-act="sign-out">Sign out</button><button class="btn sm ghost" data-act="delete-account">Delete my account</button></div>
    <p class="xs mut row" style="gap:14px"><a href="index.html">About Friday Looks</a><a href="privacy.html">Privacy</a><a href="terms.html">Terms</a></p>
  </section>`;
}
async function applySubmit(form) {
  const note = (form.elements.note?.value || '').trim().slice(0, 500), btn = form.querySelector('.btn.lime');
  if (btn) btn.disabled = true;
  try { await CLOUD.access.apply(note); WAIT = {...WAIT, note, saved:true}; renderWaiting(); }
  catch (e) { if (btn) btn.disabled = false; toast('Couldn\u2019t send that. Try again.', true); }
}
A['wait-check'] = () => checkWait(true);

function signedOut() {
  clearInterval(pollT); clearInterval(waitT); WAIT = null; while (stack.length) closeSheet(true);
  ME = null; S = null; PRO = null; IS_ADMIN = null; MFA_F = null; CLOUD.setUser(null); imgCache.clear(); blobs.clear(); aiState.clear(); ui = freshUi();
  IMP.queue.length = 0; IMP.stop = ''; IMP.up = IMP.total = 0;
  AU = {mode:'in', email:'', err:'', msg:'', busy:false}; renderAuth();
}
// Pulls in friends' new fits, likes and comments. Skips while you're in the middle of something.
async function refresh() {
  if (!CLOUD || !ME || !S || refreshing || document.visibilityState !== 'visible' || stack.length) return;
  const a = document.activeElement; if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.value) return;
  refreshing = true;
  try {
    await CLOUD.flush(S);
    const mark = CLOUD.dirtyAt, who = ME, next = await CLOUD.load();
    if (CLOUD.dirtyAt !== mark || ME !== who || CLOUD.pending() || stack.length) return;
    S = next; CLOUD.adopt(S);
    await hydrateCloud().catch(() => {});
    render();
  } catch (e) { console.warn('Friday Looks refresh', e); }
  finally { refreshing = false; }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); });
A['sign-out'] = async () => {
  if (CLOUD.pending()) await CLOUD.flush(S).catch(() => {});
  await CLOUD.auth.signOut(); // fires SIGNED_OUT, which resets the app
  signedOut();
};
function signInMethods() {
  const ids = CLOUD.identities, can = ids.length > 1;
  if (!ids.length) return '';
  const label = i => i.provider === 'email' ? 'Email and password' : PROV[i.provider]?.name || i.provider;
  const rows = ids.map(i => `<li class="row between"><span>${PROV[i.provider]?.logo || ic('check', 'sm')} <b>${esc(label(i))}</b>${i.provider !== 'email' && i.identity_data?.email ? ` <small class="mut">${esc(i.identity_data.email)}</small>` : ''}</span>${can && i.provider !== 'email' ? `<button class="btn sm ghost" data-act="unlink-id" data-v="${esc(i.identity_id || i.id)}">Remove</button>` : ''}</li>`).join('');
  const add = PROVIDERS.filter(p => !ids.some(i => i.provider === p));
  return `<div class="stack"><h3 class="small" style="margin:0">Ways to sign in</h3><ul class="ids stack">${rows}</ul>
    ${add.length ? `<div class="row">${add.map(p => `<button class="btn sm" data-act="link-id" data-v="${p}">${PROV[p].logo}Connect ${PROV[p].name}</button>`).join('')}</div>
    <p class="xs mut">Connect ${add.map(p => PROV[p].name).join(' or ')} to sign in with it to this same account, even if it uses a different email.</p>` : ''}</div>`;
}
A['link-id'] = async el => {
  const {error} = await CLOUD.auth.link(el.dataset.v); // leaves the page, then comes back to Settings
  if (error) toast(authMsg(error), true);
};
A['unlink-id'] = async el => {
  const i = CLOUD.identities.find(x => (x.identity_id || x.id) === el.dataset.v); if (!i) return;
  const name = PROV[i.provider]?.name || i.provider;
  if (!await confirmBox({title:`Remove ${name} sign-in?`, text:`You won\u2019t be able to sign in with ${name} anymore. Your account and everything in it stay.`, ok:'Remove'})) return;
  const {error} = await CLOUD.auth.unlink(i);
  if (error) toast(authMsg(error), true); else { toast(`${name} sign-in removed`); render(); }
};
// Two-step sign-in (admins): an authenticator app code after the password.
function twoStep() {
  return `<div class="stack"><h3 class="small" style="margin:0">Two-step sign-in</h3>
    <p class="xs mut">${MFA_F ? 'On. Signing in asks for a code from your authenticator app, and the back office only opens after it.' : 'Off. Admins should turn this on: signing in will also ask for a code from an authenticator app (like Google Authenticator, 1Password or Authy), so a stolen password alone can\u2019t open the back office.'}</p>
    <button class="btn sm" data-act="${MFA_F ? 'mfa-off' : 'mfa-on'}" style="justify-self:start">${MFA_F ? 'Turn off' : 'Turn on two-step sign-in'}</button></div>`;
}
let MFA = null;
A['mfa-on'] = async () => {
  busy(true);
  try { MFA = await CLOUD.auth.mfa.enroll(); }
  catch (e) { toast(authMsg(e), true); return; }
  finally { busy(false); }
  sheet({title:'Turn on two-step sign-in', small:true, onClose:() => { MFA = null; }, body:`<form class="stack" data-form="mfa" id="mfa-form" novalidate>
      <p class="small">1. In your authenticator app, add an account and scan this code.</p>
      <img src="${esc(MFA.qr)}" alt="QR code for your authenticator app" width="180" height="180" style="background:#fff;border-radius:12px;padding:8px;justify-self:start">
      <p class="xs mut">Can\u2019t scan? Type this key instead: <code style="user-select:all;word-break:break-all">${esc(MFA.secret)}</code></p>
      <label class="f">2. Type the 6-digit code it shows<input id="mfa-code" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>
      <p class="err" id="mfa-err" role="alert" hidden></p>
    </form>`, foot:`<button class="btn" data-act="close">Cancel</button><button class="btn dark" type="submit" form="mfa-form" id="mfa-save">Turn on</button>`});
};
async function mfaSubmit(f) {
  if (!MFA) return;
  const code = f.elements.code.value.replace(/\s/g, ''), m = $('#mfa-err'), b = $('#mfa-save');
  const bad = msg => { if (m) { m.textContent = msg; m.hidden = false; } if (b) b.disabled = false; };
  if (!/^\d{6}$/.test(code)) return bad('Type the 6 digits from your authenticator app.');
  if (b) b.disabled = true;
  try { await CLOUD.auth.mfa.verify(MFA.id, code); }
  catch (e) { return bad(/invalid|expired/i.test(e.message || '') ? 'That code didn\u2019t work. Try the newest one.' : authMsg(e)); }
  MFA = null; closeSheet(true);
  MFA_F = await CLOUD.auth.mfa.factor().catch(() => null);
  render(); toast('Two-step sign-in is on');
}
A['mfa-off'] = async () => {
  if (!MFA_F) return;
  if (!await confirmBox({title:'Turn off two-step sign-in?', text:'Signing in will only need your password again, and so will the back office.', ok:'Turn off', danger:true})) return;
  try { await CLOUD.auth.mfa.unenroll(MFA_F.id); MFA_F = null; render(); toast('Two-step sign-in is off'); }
  catch (e) { toast(authMsg(e), true); }
};
let PW = null;
A['change-pw'] = () => {
  PW = {has:hasPassword(), busy:false};
  // Drawn once: errors and the busy state are set in place so typed passwords aren't wiped.
  sheet({title:PW.has ? 'Change password' : 'Set a password', small:true, onClose:() => { PW = null; }, body:`<form class="stack" data-form="pw" id="pw-form" novalidate>
      ${PW.has ? `<label class="f">Current password<input id="pw-cur" name="cur" type="password" autocomplete="current-password" required></label>` : `<p class="small mut">You sign in with ${CLOUD.identities.map(i => PROV[i.provider]?.name).filter(Boolean).join(' or ') || 'another account'}. Add a password to also sign in with <b>${esc(CLOUD.email)}</b>.</p>`}
      <label class="f">New password <small>At least 8 characters</small><input id="pw-new" name="pw" type="password" autocomplete="new-password" required minlength="8"></label>
      <label class="f">Type it again<input id="pw-new2" name="pw2" type="password" autocomplete="new-password" required minlength="8"></label>
      <p class="err" id="pw-err" role="alert" hidden></p>
      ${PW.has ? `<button type="button" class="btn sm ghost" data-act="pw-forgot" style="justify-self:start">Forgot it? Email me a reset link</button>` : ''}
    </form>`, foot:`<button class="btn" data-act="close">Cancel</button><button class="btn dark" type="submit" form="pw-form" id="pw-save">Save password</button>`});
};
const pwState = (busy, err = '') => {
  if (PW) PW.busy = busy;
  const b = $('#pw-save'), m = $('#pw-err');
  if (b) { b.disabled = busy; b.textContent = busy ? 'One moment\u2026' : 'Save password'; }
  if (m) { m.textContent = err; m.hidden = !err; }
};
A['pw-forgot'] = async () => {
  const {error} = await CLOUD.auth.forgot(CLOUD.email);
  if (!error) closeSheet(true);
  toast(error ? authMsg(error) : `We emailed a link to ${CLOUD.email} to set a new password`, !!error);
};
async function pwSubmit(f) {
  if (!PW || PW.busy) return;
  const cur = f.elements.cur?.value || '', pw = f.elements.pw.value, pw2 = f.elements.pw2.value, had = PW.has;
  const bad = msg => pwState(false, msg);
  if (had && !cur) return bad('Enter your current password.');
  if (pw.length < 8) return bad('Use at least 8 characters for your new password.');
  if (pw !== pw2) return bad('The two new passwords don\u2019t match.');
  if (had && pw === cur) return bad('Your new password must be different from the old one.');
  pwState(true);
  try {
    if (had) {
      const {error} = await CLOUD.auth.checkPassword(cur);
      if (error) return bad(/invalid login/i.test(error.message || '') ? 'That\u2019s not your current password.' : authMsg(error));
    }
    const {error} = await CLOUD.auth.changePassword(pw); if (error) throw error;
    await CLOUD.auth.refreshUser().catch(() => {});
    if (PW) { PW = null; closeSheet(true); }
    render();
    toast(had ? 'Password changed' : 'Password added. You can now sign in with your email too.');
  } catch (e) { bad(authMsg(e)); }
}
A['delete-account'] = async () => {
  if (!await confirmBox({title:'Delete your account?', text:'Your fits, photos, closet, friends, likes and comments are permanently deleted. This can\u2019t be undone.', ok:'Delete everything', danger:true})) return;
  busy(true);
  try { await CLOUD.deleteAccount(); await CLOUD.auth.signOut().catch(() => {}); signedOut(); toast('Your account was deleted'); }
  catch (e) { toast(e.message || 'Couldn\u2019t delete your account. Try again.', true); }
  finally { busy(false); }
};
window.addEventListener('beforeunload', e => { if (CLOUD && ME && CLOUD.pending()) { CLOUD.flush(S); e.preventDefault(); } });

/* ---------- boot ---------- */
let checkoutSession = null; // back from Stripe Checkout (?checkout=done&session_id=...)
async function startCloud() {
  const qs = new URLSearchParams(location.search);
  if (qs.get('checkout') === 'done') {
    checkoutSession = qs.get('session_id') || '';
    history.replaceState(null, '', location.pathname + (location.hash || '#premium'));
  }
  $('#brandlist').innerHTML = BRANDS.map(b => `<option value="${esc(b)}">`).join('');
  captureInvite();
  // app.html?join (the homepage's Request access button) opens on Create account.
  { const q = new URLSearchParams(location.search); if (q.has('join')) { if (AU.mode === 'in') AU.mode = 'up'; q.delete('join'); history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash); } }
  CLOUD.auth.providers().then(p => { PROVIDERS = p; if (!PROVIDERS.length) return; if (document.body.dataset.auth === 'out' && !AU.busy) renderAuth(); else if (ME && S && route().v === 'settings' && !stack.length) render(); });
  let warned = false, urlErr = '';
  CLOUD.onError(e => { console.warn(e); if (!warned) { warned = true; toast('Some changes haven\u2019t saved yet. Retrying\u2026', true); setTimeout(() => { warned = false; }, 20000); } });
  CLOUD.auth.onChange((ev, session) => {
    // Supabase asks that no other auth calls run inside this callback, so work is deferred.
    if (ev === 'PASSWORD_RECOVERY') { recovering = true; AU = {mode:'reset', email:'', err:'', msg:'', busy:false}; setTimeout(renderAuth); return; }
    if (ev === 'SIGNED_OUT') { if (ME) setTimeout(signedOut); return; }
    if (session?.user && !recovering && !verifyingCode && session.user.id !== ME) setTimeout(() => enter(session.user));
    else if (ev === 'INITIAL_SESSION' && !session) setTimeout(renderAuth);
    // An Apple or Google error coming back: on the sign-in screen when signed out, as a note when signed in (a failed Connect).
    if (ev === 'INITIAL_SESSION' && urlErr) { const m = authMsg({message:urlErr}); urlErr = ''; setTimeout(() => { if (session) toast(m, true); else { AU.err = m; renderAuth(); } }, 600); }
  });
  if (/[?&](code|error_description)=/.test(location.search)) {
    urlErr = new URLSearchParams(location.search).get('error_description') || '';
    setTimeout(() => history.replaceState(null, '', location.pathname + location.hash), 1500);
  }
}
async function start(d) {
  if (CLOUD) return startCloud();
  S = load() || d?.S || seed();
  S.hiddenAds ??= []; S.adLikes ??= []; S.premium ??= false; S.commentLikes ??= [];
  // Demo data saved before follows replaced friend requests: friends follow each other, a request becomes a follow.
  if (!S.follows) {
    S.follows = [];
    S.friendships.filter(f => f.status !== 'blocked').forEach(f => {
      S.follows.push({id:uid('fo'), follower:f.a, followee:f.b, at:f.at});
      if (f.status === 'accepted') S.follows.push({id:uid('fo'), follower:f.b, followee:f.a, at:f.at});
    });
    S.friendships = S.friendships.filter(f => f.status === 'blocked');
  }
  save();
  $('#brandlist').innerHTML = BRANDS.map(b => `<option value="${esc(b)}">`).join('');
  await hydrateIdb();
  render();
  window.claude?.hot?.snapshot?.(() => ({S}));
}
/* ---------- links from a tagged item to the brand's own site (data/brand-sites.txt) ----------
   Tapping a tagged item offers, best first: the exact product page the poster pasted
   (Product link field), a search of the brand's own website for what they typed
   (brand, color, item name), or a web search when the brand's site isn't on the list.
   The site search runs through Google with site:, because every brand's own search
   page works differently and changes often; Google's results are the brand's product
   pages. Add brands to data/brand-sites.txt as "Brand|domain". */
let brandSites = null, siteLoad = null;
function loadBrandSites() {
  return siteLoad ||= fetch('data/brand-sites.txt').then(r => r.ok ? r.text() : Promise.reject(new Error('brand sites ' + r.status))).then(t => {
    const m = new Map();
    t.split('\n').forEach(line => { if (!line || line[0] === '#') return; const [b, d] = line.split('|'); if (b && d && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(d.trim())) m.set(fold(b), d.trim().toLowerCase()); });
    brandSites = m;
  }).catch(e => { console.warn('Friday Looks brand sites', e); siteLoad = null; });
}
setTimeout(() => (window.requestIdleCallback || setTimeout)(() => loadBrandSites()), 5000);
function brandSite(brand) {
  if (!brandSites || noBrand(brand)) return null;
  const k = fold(brand);
  return brandSites.get(k) || brandSites.get(fold(canonBrand(brand))) || null;
}
const BAD_LINK = 'That product link doesn\u2019t look right. Paste the whole web address, like https://www.nike.com/t/\u2026, or leave it empty.';
// '' for no link, null for one that isn't a web address, otherwise a clean https link.
function cleanLink(v) {
  const t = (v || '').trim();
  if (!t) return '';
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : 'https://' + t);
    if (!/^https?:$/.test(u.protocol) || !/\.[a-z]{2,}$/i.test(u.hostname)) return null;
    u.username = u.password = '';
    return u.href.length <= 500 ? u.href : null;
  } catch { return null; }
}
const linkHost = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
function findItHtml(inf, primary) {
  if (!inf) return '';
  const brand = noBrand(inf.brand) ? '' : (inf.brand || '').trim(), link = cleanLink(inf.link), site = brandSite(brand);
  const what = inf.name || inf.category || '', words = [brand, inf.color && !fold(what).includes(fold(inf.color)) ? inf.color : '', what].filter(Boolean).join(' ');
  const btn = (href, label, sub, dark) => `<a class="btn${dark ? ' dark' : ''}" href="${esc(href)}" target="_blank" rel="noopener noreferrer nofollow">${ic('out', 'sm')}${label} <span class="xs ${dark ? '' : 'mut'}" style="${dark ? 'opacity:.75' : ''}">${sub}</span></a>`;
  const out = [];
  if (link) out.push(btn(link, 'View this exact item', `opens ${esc(linkHost(link))}`, primary));
  if (site) out.push(btn(`https://www.google.com/search?q=${encodeURIComponent(`site:${site} ${words}`)}`, `Find it on ${esc(brand)}\u2019s site`, `searches ${esc(site)}`, primary && !link));
  else if (brand && !link) out.push(btn(`https://www.google.com/search?q=${encodeURIComponent(words)}`, `Find it from ${esc(brand)}`, 'searches the web', primary));
  return out.join('');
}

/* ---------- brand autocomplete (data/brands.txt) ----------
   Thousands of brands, so the list isn't part of the app's start-up: it is fetched once
   (about 25 KB over the wire) the first time a Brand field is used, or a few seconds after
   the app opens, and the service worker keeps a copy for offline use. Until it arrives
   the short BRANDS list above answers. Line 1 of the file is "#top=N": the first N brands
   are the common ones and rank first. Other names follow a brand after "|" (typing
   "lulu" finds Lululemon, "TNF" The North Face). Edit tools/brands/*.txt, then run
   node tools/build-brands.mjs to rebuild the file. */
const fold = t => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const brandWords = b => b.split(/[\s&+.\-/]+/).map(fold).filter(Boolean);
let brandIdx = null, brandKeys = null, brandLoad = null;
function brandIndex(lines, top) {
  const seen = new Set(), idx = [], keys = new Map();
  lines.forEach((line, i) => {
    const [b, ...alts] = line.split('|'), k = fold(b);
    if (!k || seen.has(k)) return;
    seen.add(k);
    const e = {b, k, r:i < top ? 25 - 2 * i / top : 0, w:brandWords(b).slice(1), a:alts.map(fold).filter(a => a && a !== k)};
    idx.push(e); keys.set(k, e); e.a.forEach(a => { if (!keys.has(a)) keys.set(a, e); });
  });
  brandIdx = idx; brandKeys = keys;
}
function loadBrands() {
  return brandLoad ||= fetch('data/brands.txt').then(r => r.ok ? r.text() : Promise.reject(new Error('brands ' + r.status))).then(t => {
    const lines = t.split('\n').filter(Boolean), m = /^#top=(\d+)/.exec(lines[0] || '');
    if (m) lines.shift();
    brandIndex([...BRANDS, ...lines], BRANDS.length + (m ? +m[1] : 0));
    const inp = document.activeElement;
    if (inp?.matches?.('[data-brand-ac]')) brandList(inp);
  }).catch(e => { console.warn('Friday Looks brand list', e); brandLoad = null; });
}
setTimeout(() => (window.requestIdleCallback || setTimeout)(() => loadBrands()), 4000);
/* The brand's usual spelling for a name the AI read or guessed ("ADIDAS" becomes
   "adidas", "Levis" becomes "Levi's", "TNF" becomes "The North Face"). A guess that
   starts with a known brand, like "Nike Air Force 1", becomes that brand. Anything not
   on the list is kept as the AI wrote it. */
function canonBrand(name) {
  const t = (name || '').trim();
  if (!t || !brandKeys) return t;
  const hit = brandKeys.get(fold(t));
  if (hit) return hit.b;
  const w = t.split(/\s+/);
  for (let n = w.length - 1; n >= 1; n--) { const e = brandKeys.get(fold(w.slice(0, n).join(' '))); if (e) return e.b; }
  return t;
}
async function canonAi(...found) {
  await loadBrands();
  for (const f of found) if (f) { if (f.brand) f.brand = canonBrand(f.brand); if (f.brandGuess) f.brandGuess = canonBrand(f.brandGuess); }
}
function brandMatches(q) {
  if (!brandIdx) brandIndex(BRANDS, BRANDS.length);
  // brands already in your closet come first, most used first
  const mine = new Map();
  (S?.items || []).forEach(i => { if (i.ownerId === ME && i.brand && !noBrand(i.brand)) { const k = fold(i.brand); const m = mine.get(k) || {b:i.brand.trim(), n:0}; m.n++; mine.set(k, m); } });
  const k = fold(q);
  if (!k) return [...mine.values()].sort((a, b) => b.n - a.n).slice(0, 6).map(m => ({b:m.b, mine:true}));
  const scored = new Map();
  const add = (b, key, score) => { const prev = scored.get(key); if (!prev || prev.score < score) scored.set(key, {b, score}); };
  mine.forEach((m, key) => { if (key.startsWith(k)) add(m.b, key, 300 + m.n); else if (key.includes(k)) add(m.b, key, 150 + m.n); });
  // Typed start of the name, then of another name, then of a later word, then anywhere
  // (3+ letters). A common brand found by another name or a later word still beats a
  // rare brand's name ("nort" shows The North Face before Northwave); shorter names win ties.
  for (const e of brandIdx) {
    const bonus = e.r - e.k.length / 100;
    if (e.k.startsWith(k)) add(e.b, e.k, 100 + bonus);
    else if (e.a.some(a => a.startsWith(k))) add(e.b, e.k, 80 + bonus);
    else if (e.w.some(w => w.startsWith(k))) add(e.b, e.k, 60 + bonus);
    else if (k.length >= 3 && e.k.includes(k)) add(e.b, e.k, 30 + bonus);
  }
  return [...scored.values()].sort((a, b) => b.score - a.score).slice(0, 7).map(x => ({b:x.b, mine:mine.has(fold(x.b))}));
}
/* Suggestions for the Closet search: brands, categories, colors and item names from
   your own closet that start with (or contain) what you've typed. */
function closetMatches(q) {
  const k = fold(q); if (!k) return [];
  const seen = new Map();
  const add = (v, tag) => { v = (v || '').trim(); const key = fold(v); if (!key || noBrand(v) && tag === 'Brand') return; const m = seen.get(key + tag); if (m) m.n++; else seen.set(key + tag, {b:v, tag, key, n:1}); };
  activeItems(ME).forEach(i => { add(i.brand, 'Brand'); add(i.category, 'Category'); add(i.color, 'Color'); add(i.name, 'Item'); });
  const score = m => m.key.startsWith(k) ? 3 : brandWords(m.b).some(w => w.startsWith(k)) ? 2 : m.key.includes(k) ? 1 : 0;
  return [...seen.values()].map(m => ({...m, s:score(m)})).filter(m => m.s).sort((a, b) => b.s - a.s || b.n - a.n || a.b.length - b.b.length).slice(0, 6);
}
const AC = '[data-brand-ac],[data-search-ac]';
function brandList(inp, show = true) {
  const box = document.getElementById(inp.getAttribute('aria-controls'));
  if (!box) return;
  const list = !show ? [] : inp.dataset.searchAc ? closetMatches(inp.value) : brandMatches(inp.value);
  const exact = list.length === 1 && list[0].b.toLowerCase() === inp.value.trim().toLowerCase();
  if (!list.length || exact) { box.hidden = true; box.innerHTML = ''; inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant'); return; }
  const q = inp.value.trim(), hi = b => { const i = q ? b.toLowerCase().indexOf(q.toLowerCase()) : -1; return i < 0 ? esc(b) : esc(b.slice(0, i)) + '<b>' + esc(b.slice(i, i + q.length)) + '</b>' + esc(b.slice(i + q.length)); };
  box.innerHTML = (q ? '' : '<span class="bac-h">In your closet</span>') + list.map((m, i) => `<span class="bac-o" role="option" id="${box.id}-${i}" data-v="${esc(m.b)}" aria-selected="false"><span>${hi(m.b)}</span>${m.tag ? `<small>${m.tag}</small>` : m.mine && q ? '<small>in your closet</small>' : ''}</span>`).join('');
  box.hidden = false; inp.setAttribute('aria-expanded', 'true');
}
function brandPick(inp, v) {
  inp.value = v;
  inp.dispatchEvent(new Event('input', {bubbles:true}));
  brandList(inp, false);
}
document.addEventListener('input', e => { if (e.target.matches?.(AC)) brandList(e.target); });
document.addEventListener('focusin', e => { if (e.target.matches?.(AC)) { if (e.target.dataset.brandAc != null) loadBrands(); brandList(e.target); } });
document.addEventListener('focusout', e => { if (e.target.matches?.(AC)) setTimeout(() => { if (document.activeElement !== e.target) brandList(e.target, false); }, 150); });
document.addEventListener('pointerdown', e => {
  const o = e.target.closest?.('.bac-o'); if (!o) return;
  e.preventDefault(); // keep the keyboard open
  const inp = o.closest('.bacwrap,.search').querySelector('input');
  brandPick(inp, o.dataset.v); inp.focus();
});
document.addEventListener('click', e => { if (e.target.closest?.('.bac')) e.preventDefault(); }, true);
document.addEventListener('keydown', e => {
  const inp = e.target; if (!inp.matches?.(AC)) return;
  const box = document.getElementById(inp.getAttribute('aria-controls')); if (!box || box.hidden) return;
  const opts = [...box.querySelectorAll('.bac-o')], cur = opts.findIndex(o => o.getAttribute('aria-selected') === 'true');
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const n = e.key === 'ArrowDown' ? (cur + 1) % opts.length : (cur <= 0 ? opts.length : cur) - 1;
    opts.forEach((o, i) => o.setAttribute('aria-selected', i === n)); inp.setAttribute('aria-activedescendant', opts[n].id); opts[n].scrollIntoView({block:'nearest'});
  } else if (e.key === 'Enter' && cur >= 0) { e.preventDefault(); brandPick(inp, opts[cur].dataset.v); }
  else if (e.key === 'Escape') { e.stopPropagation(); brandList(inp, false); }
}, true);

/* ---------- Friday Looks Pro (live app): plan, checkout, planner, trips, Style DNA ----------
   The server decides who has Pro (see supabase/functions/pro). PRO holds its answer:
   {configured, pro, early, status, plan, periodEnd, trialEnd, cancelAtPeriodEnd, trialUsed, comped,
    hasBilling, scansToday, scanLimit, importsUsed, importLimit, vapidKey, prices, trialDays}. Until payments are set up
   (or if the pro function can't be reached) everyone has Pro, as early access. */
async function loadPro(sessionId) {
  if (!CLOUD) return;
  try {
    PRO = await Promise.race([CLOUD.pro('status', sessionId ? {session_id:sessionId} : {}), new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 9000))]);
  } catch (e) {
    console.warn('Friday Looks plan', e);
    if (!PRO) PRO = {configured:false, pro:true, early:true, offline:true, scanLimit:null};
  }
}
const longDay = iso => iso ? new Date(iso).toLocaleDateString('en-US', {month:'long', day:'numeric'}) : '';
const PRO_TOOLS = [['planner','Weekly planner','cal','Plan the week around the forecast and your calendar, with a morning reminder.'],
  ['trips','Packing lists','bag','Outfits and a checklist for any trip, all from your closet.'],
  ['style','Style DNA','spark','A monthly read of your style, the gaps worth filling, and what goes with any piece.']];
function proPitch(title, text) {
  return `<section class="card pad stack prolock">${ic('lock')}<h2>${esc(title)}</h2><p class="mut">${esc(text)}</p>
    <div class="row"><a class="btn lime" href="#premium">${ic('spark', 'sm')}See Pro</a></div></section>`;
}
function proSheet(text) {
  sheet({title:'Part of Friday Looks Pro', small:true, body:`<p>${esc(text)}</p>`,
    foot:`<button class="btn" data-act="close">Not now</button><a class="btn dark" href="#premium" data-act="close-then">See Pro</a>`});
}
// An AI call came back "Pro only": the plan may have changed since the app opened.
function onProError(e) { if (e?.code !== 'pro') return false; loadPro().then(rerender); proSheet('This is part of Pro. Your plan may have just changed.'); return true; }
const proBack = () => `<a class="btn sm ghost" href="#premium" style="margin-left:-10px">${ic('back', 'sm')}Pro</a>`;
const proToolsRow = () => `<nav class="protools" aria-label="Pro tools">${PRO_TOOLS.map(([k, l, i]) => `<a class="chip" href="#${k}">${ic(i, 'sm')}${l}</a>`).join('')}</nav>`;

function premiumCloud() {
  const P = PRO || {}, on = isPremium(), plan = ui.plan || 'year', n = activeItems(ME).length;
  const pr = P.prices || {month:3.99, year:29.99}, days = P.trialDays || 7;
  const per = P.plan === 'year' ? 'year' : 'month', amt = money(pr[per]);
  let line;
  if (P.early) line = 'Payments aren\u2019t switched on yet, so every Pro feature is free during early access.';
  else if (P.comped) line = 'Pro is on the house for your account. Enjoy.';
  else if (on && P.reward) line = `You have free Pro from invites until ${longDay(P.rewardUntil)}. Keep it after that with a plan below, and you won\u2019t be charged before then.`;
  else if (on && P.status === 'past_due') line = 'Your last payment didn\u2019t go through. Update your card in Manage billing to keep Pro.';
  else if (on && P.cancelAtPeriodEnd) line = `Pro is canceled and ends ${longDay(P.periodEnd)}. You won\u2019t be charged again.`;
  else if (on && P.status === 'trialing') line = `Your free trial runs until ${longDay(P.trialEnd || P.periodEnd)}. Then it\u2019s ${amt} a ${per}, unless you cancel.`;
  else if (on) line = `Renews ${longDay(P.periodEnd)} at ${amt} a ${per}.`;
  else line = 'A weekly planner, packing lists, Style DNA, unlimited fit scans and camera roll imports, and an unlimited closet.';
  const trial = !P.trialUsed;
  const banked = P.rewardBankedDays > 0 ? `<p class="xs mut">You have ${plural(Math.round(P.rewardBankedDays / 7), 'free week')} from invites saved. ${P.comped ? '' : 'They start if your paid plan ends.'}</p>` : '';
  const buy = P.configured && (!on || P.reward) ? `
    <div class="seg" role="group" aria-label="Billing" style="max-width:420px"><button data-act="plan" data-v="month" aria-pressed="${plan === 'month'}">${money(pr.month)} / month</button><button data-act="plan" data-v="year" aria-pressed="${plan === 'year'}">${money(pr.year)} / year <span class="xs">save ${Math.round((1 - pr.year / (pr.month * 12)) * 100)}%</span></button></div>
    <div class="row"><button class="btn lime" data-act="pro-checkout" ${ui.payBusy ? 'disabled' : ''}>${ic('spark', 'sm')}${ui.payBusy ? 'Opening checkout\u2026' : P.reward ? 'Keep Pro after that' : trial ? `Start ${days}-day free trial` : 'Get Pro'}</button></div>
    <p class="xs mut">${P.reward ? `Free until ${longDay(P.rewardUntil)}${trial ? `, plus your ${days}-day trial` : ''}, then ` : trial ? `Free for ${days} days, then ` : ''}${money(pr[plan])} a ${plan}. Cancel anytime in Manage billing.${trial ? ' You won\u2019t be charged if you cancel during the trial.' : ''} Renews automatically until you cancel. Payments are handled by Stripe. See the <a href="terms.html#pro" target="_blank" rel="noopener">subscription terms</a> and <a href="privacy.html" target="_blank" rel="noopener">privacy policy</a>.</p>` : '';
  const manage = P.configured && P.hasBilling && !P.comped ? `<div class="row"><button class="btn" data-act="pro-portal" ${ui.payBusy ? 'disabled' : ''}>${ic('gear', 'sm')}${on ? 'Manage billing' : 'Billing history'}</button></div>
    ${on ? '<p class="xs mut">Change your card, switch between monthly and yearly, see receipts or cancel. Opens Stripe.</p>' : ''}` : '';
  const scans = P.scanLimit ? `Free plan: ${P.scanLimit} a day. You\u2019ve used ${Math.min(P.scansToday || 0, P.scanLimit)} today.` : 'Find the clothes in every fit with AI, as often as you like.';
  const imps = P.importLimit ? `Free plan: ${P.importLimit} old photos from your camera roll. You\u2019ve used ${Math.min(P.importsUsed || 0, P.importLimit)}.` : 'Bring in your whole camera roll of old fits.';
  const perks = [...PRO_TOOLS.map(([k, l, i, d]) => [i, l, d, '#' + k]), ['camera', 'Unlimited fit scans', scans, ''], ['image', 'Unlimited imports', imps, '#import'], ['hanger', 'Unlimited closet', `Free plan holds ${FREE_LIMIT} items. You have ${n}.`, '#closet']];
  return `<a class="btn sm ghost" href="#profile" style="margin-left:-10px">${ic('back', 'sm')}Profile</a>
  <section class="prem card">
    <span class="pill">${ic('spark')}Pro${on ? (P.early ? ' · early access' : P.reward ? ' · free from invites' : P.status === 'trialing' ? ' · trial' : ' · active') : ''}</span>
    <h1>${on ? 'You\u2019re on Pro' : 'Get more from your closet'}</h1>
    <p class="mut">${line}</p>
    ${buy}${manage}${banked}
    ${P.offline ? '<p class="xs mut">Couldn\u2019t check your plan just now, so everything is open. <button class="linkbtn" data-act="pro-refresh">Check again</button></p>' : ''}
  </section>
  <div class="perks sec">${perks.map(([i, t, d, h]) => h ? `<a class="card pad" href="${h}">${ic(i)}<b>${t}</b><small class="mut">${d}</small></a>` : `<div class="card pad">${ic(i)}<b>${t}</b><small class="mut">${d}</small></div>`).join('')}</div>
  ${rewards() ? `<div class="sec">${inviteCard(false)}</div>` : ''}
  ${on ? aiIdeasHtml() : ''}`;
}
A['pro-checkout'] = async () => {
  if (ui.payBusy) return;
  ui.payBusy = true; render();
  try {
    const r = await CLOUD.pro('checkout', {plan:ui.plan || 'year', return_url:location.origin + location.pathname});
    await CLOUD.flush(S);
    location.href = r.url; return;
  } catch (e) {
    toast(e.message || 'Checkout couldn\u2019t open. Try again.', true);
    if (e.code === 'has_pro') await loadPro();
  }
  ui.payBusy = false; render();
};
A['pro-portal'] = async () => {
  if (ui.payBusy) return;
  ui.payBusy = true; render();
  try { const r = await CLOUD.pro('portal', {return_url:location.origin + location.pathname}); await CLOUD.flush(S); location.href = r.url; return; }
  catch (e) { toast(e.message || 'Billing couldn\u2019t open. Try again.', true); }
  ui.payBusy = false; render();
};
A['pro-refresh'] = async () => { PRO = null; await loadPro(); render(); };
// Back from Stripe Checkout: confirm the subscription right away instead of waiting for the webhook.
async function afterCheckout(sessionId) {
  await loadPro(sessionId);
  for (let i = 0; i < 4 && !isPremium(); i++) { await new Promise(r => setTimeout(r, 2500)); await loadPro(sessionId); }
  render();
  toast(isPremium() ? (PRO.status === 'trialing' ? 'Welcome to Pro. Your free trial has started.' : 'Welcome to Pro') : 'Payment is still processing. Pro turns on in a minute.', !isPremium());
}

/* --- Weekly planner (Pro) --- */
const planDays = () => [...Array(7)].map((_, i) => ymd(ago(-i)));
function plannerData() {
  if (!S.planner || typeof S.planner !== 'object' || !S.planner.days) S.planner = {days:{}};
  const keep = ymd(ago(1));
  for (const d of Object.keys(S.planner.days)) if (d < keep) delete S.planner.days[d];
  return S.planner;
}
const weekday = d => d === today() ? 'Today' : dayDiff(d, today()) === 1 ? 'Tomorrow' : parseYmd(d).toLocaleDateString('en-US', {weekday:'long'});
V.planner = () => {
  const head = `${proBack()}<h1 style="margin-top:6px">Weekly planner</h1><p class="mut">Plan a week of fits around the forecast and what\u2019s on, all from your own closet.</p>`;
  if (!CLOUD) return head + `<div class="empty" style="margin-top:16px"><h3>Part of the live app</h3><p>The planner uses AI, so it works when you\u2019re signed in to Friday Looks.</p></div>`;
  if (!isPremium()) return head + `<div style="margin-top:16px">${proPitch('Plan your week with Pro', 'Pick outfits for the next seven days around the weather and your plans, then get this morning\u2019s fit as a reminder.')}</div>`;
  if (activeItems(ME).length < 3) return head + `<div class="empty" style="margin-top:16px"><h3>Add a few more pieces</h3><p>The planner needs at least 3 items in your closet.</p><a class="btn" href="#closet">Go to closet</a></div>`;
  if (S.weatherLoc && !ui.fc && !ui.fcBusy && !ui.fcErr) setTimeout(loadForecast);
  const P = plannerData(), fc = new Map((ui.fc || []).map(d => [d.date, d])), busySet = ui.planBusy || new Set();
  const planned = planDays().filter(d => P.days[d]?.itemIds?.length).length;
  const cards = planDays().map(d => {
    const day = P.days[d] || {}, w = fc.get(d) || day.wx, items = (day.itemIds || []).map(item).filter(i => i && !i.archivedAt);
    const body = busySet.has(d) ? `<p class="small mut">${ic('spark', 'sm')} Planning\u2026</p>`
      : items.length >= 2 ? `${outfitHtml({items})}<p class="xs mut">${esc(day.why || '')}</p>` : '<p class="small mut">Not planned yet.</p>';
    return `<div class="card pad stack pday ${d === today() ? 'is-today' : ''}" style="gap:8px">
      <div class="row between"><b>${weekday(d)}${day.locked ? ` <span class="xs mut">${ic('lock', 'sm')}</span>` : ''}</b><span class="xs mut">${w ? `${w.hi}\u00b0 · ${esc(w.sky)}` : fmtDay(d)}</span></div>
      <label><span class="sr">Plans for ${weekday(d)}</span><input class="pin" type="text" data-on="plan-event" data-d="${d}" value="${esc(day.event || '')}" maxlength="60" placeholder="What\u2019s on? Work, dinner, gym\u2026"></label>
      ${body}
      <div class="row" style="gap:4px">${items.length >= 2 ? `<button class="btn sm" data-act="plan-swap" data-d="${d}" ${ui.planBusy ? 'disabled' : ''}>${ic('spark', 'sm')}Swap</button><button class="btn sm ghost" data-act="plan-lock" data-d="${d}" aria-pressed="${!!day.locked}">${day.locked ? 'Unlock' : 'Keep'}</button>${d === today() ? `<button class="btn sm lime" data-act="plan-wear">${ic('camera', 'sm')}Wear this</button>` : ''}`
        : `<button class="btn sm" data-act="plan-swap" data-d="${d}" ${ui.planBusy ? 'disabled' : ''}>${ic('spark', 'sm')}Plan this day</button>`}</div>
    </div>`;
  }).join('');
  const where = `<div class="note">${ic('sun', 'sm')}<span style="flex:1">${S.weatherLoc ? (ui.fcErr ? esc(ui.fcErr) : ui.fc ? 'Using your local 7-day forecast.' : 'Checking the forecast\u2026') : 'Share your location once so the planner dresses you for the real weather.'}</span>${S.weatherLoc ? '' : '<button class="btn sm" data-act="use-location">Use my location</button>'}</div>`;
  return head + `<div class="row" style="margin-top:14px">
      <button class="btn lime" data-act="plan-week" ${ui.planBusy ? 'disabled' : ''}>${ic('spark', 'sm')}${planned ? 'Re-plan the week' : 'Plan my week'}</button>
      <button class="btn" data-act="plan-ics">${ic('cal', 'sm')}Add plans from a calendar file</button></div>
    <p class="xs mut" style="margin-top:6px">Type what\u2019s on each day, or add a calendar file (.ics) from Google Calendar, Apple Calendar or Outlook. Only event titles for the next 7 days are used, and the file stays on your device. Days you mark Keep stay as they are when you re-plan.</p>
    <div style="margin-top:12px">${where}</div>
    ${ui.planBusy ? `<div style="margin-top:12px">${aiLoader('plan', 'AI is planning your week from your closet')}</div>` : ''}
    ${ui.planErr ? `<div class="note" role="alert" style="margin-top:12px">${ic('info', 'sm')}<span style="flex:1">${esc(ui.planErr)}</span><button class="btn sm" data-act="plan-week">Try again</button></div>` : ''}
    <div class="plan" style="margin-top:12px">${cards}</div>
    <section class="sec">${reminderCard()}</section>`;
};
async function planWeek(dates, swap) {
  if (!CLOUD || ui.planBusy || !dates.length) return;
  const P = plannerData();
  ui.planBusy = new Set(dates); ui.planErr = ''; aiStart.set('plan', Date.now()); rerender();
  try {
    const fc = new Map((ui.fc || []).map(d => [d.date, d]));
    const days = dates.map(d => ({...(fc.get(d) || {}), date:d, label:weekday(d), event:P.days[d]?.event || ''}));
    // Outfits already decided: the rest of the week, and when swapping, the one being replaced.
    const keep = planDays().filter(d => (swap || !dates.includes(d)) && P.days[d]?.itemIds?.length >= 2).map(d => ({date:d, itemIds:P.days[d].itemIds}));
    const r = await CLOUD.ai('plan', {closet:aiCloset(), days, keep});
    if (!r.week?.length) throw new Error('AI couldn\u2019t plan those days this time. Try again.');
    for (const o of r.week) {
      const w = fc.get(o.date);
      P.days[o.date] = {...(P.days[o.date] || {}), itemIds:o.itemIds, why:o.why, wx:w ? {hi:w.hi, lo:w.lo, sky:w.sky} : null, at:new Date().toISOString()};
    }
    save();
  } catch (e) { if (!onProError(e)) ui.planErr = e.message || 'AI couldn\u2019t plan your week right now.'; }
  ui.planBusy = null; rerender();
}
A['plan-week'] = () => { const P = plannerData(); planWeek(planDays().filter(d => !P.days[d]?.locked)); };
A['plan-swap'] = el => planWeek([el.dataset.d], true);
A['plan-lock'] = el => { const P = plannerData(), d = el.dataset.d; P.days[d] = {...(P.days[d] || {}), locked:!P.days[d]?.locked}; save(); render(); };
A['plan-wear'] = () => { const d = plannerData().days[today()]; ui.planned = d?.itemIds || null; go('#post'); };
H['plan-event'] = el => { const P = plannerData(), d = el.dataset.d; P.days[d] = {...(P.days[d] || {}), event:el.value.slice(0, 60)}; save(); };
A['plan-ics'] = () => {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = '.ics,text/calendar';
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    if (f.size > 8e6) { toast('That calendar file is too big. Export a single calendar instead.', true); return; }
    const evs = icsEvents(await f.text(), planDays());
    const P = plannerData(); let n = 0;
    for (const d of planDays()) {
      const t = evs.get(d); if (!t?.length) continue;
      P.days[d] = {...(P.days[d] || {}), event:t.slice(0, 3).join(', ').slice(0, 60)}; n++;
    }
    save(); render();
    toast(n ? `Added plans for ${plural(n, 'day')} from your calendar` : 'No events in the next 7 days in that file.', !n);
  };
  inp.click();
};
/* Reads an iCalendar (.ics) file: event titles per day for the given dates.
   Handles all-day and timed events, multi-day events and simple repeats (daily, weekly, monthly, yearly). */
function icsEvents(text, dates) {
  const want = new Set(dates), first = dates[0], last = dates[dates.length - 1], out = new Map();
  const add = (d, t) => { if (!want.has(d)) return; const a = out.get(d) || []; if (!a.includes(t)) a.push(t); out.set(d, a); };
  const lines = text.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
  const dateOf = (v, params) => {
    const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/); if (!m) return null;
    if (m[7]) return ymd(new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]))); // UTC time: the day where you are
    return `${m[1]}-${m[2]}-${m[3]}`;
  };
  let ev = null;
  for (const raw of lines) {
    if (raw === 'BEGIN:VEVENT') { ev = {}; continue; }
    if (raw === 'END:VEVENT') {
      if (ev?.start && ev.title && ev.status !== 'CANCELLED') {
        let len = 1;
        if (ev.end) { len = Math.max(1, dayDiff(ev.end, ev.start) + (ev.allDay ? 0 : 1)); if (ev.allDay && len < 1) len = 1; }
        len = Math.min(len, 31);
        const span = s => { for (let i = 0; i < len; i++) add(ymd(new Date(parseYmd(s).getTime() + i * 864e5 + 3600e3)), ev.title); };
        if (!ev.rrule) span(ev.start);
        else {
          const r = Object.fromEntries(ev.rrule.split(';').map(p => p.split('=')));
          const every = Math.max(1, +r.INTERVAL || 1), until = r.UNTIL ? dateOf(r.UNTIL) : null, count = +r.COUNT || 0;
          const days = r.BYDAY ? r.BYDAY.split(',').map(x => ['SU','MO','TU','WE','TH','FR','SA'].indexOf(x.slice(-2))) : null;
          const s0 = parseYmd(ev.start); let n = 0;
          for (let d = new Date(s0); ymd(d) <= last && n < 3000; d.setDate(d.getDate() + 1)) {
            const k = ymd(d); if (until && k > until) break;
            const diff = dayDiff(k, ev.start);
            let hit = false;
            if (r.FREQ === 'DAILY') hit = diff % every === 0;
            else if (r.FREQ === 'WEEKLY') hit = Math.floor(((s0.getDay() + 6) % 7 + diff) / 7) % every === 0 && (days ? days.includes(d.getDay()) : d.getDay() === s0.getDay());
            else if (r.FREQ === 'MONTHLY') hit = d.getDate() === s0.getDate() && ((d.getFullYear() - s0.getFullYear()) * 12 + d.getMonth() - s0.getMonth()) % every === 0;
            else if (r.FREQ === 'YEARLY') hit = d.getDate() === s0.getDate() && d.getMonth() === s0.getMonth();
            if (!hit) continue;
            n++; if (count && n > count) break;
            if (!(ev.ex || []).includes(k) && k >= first) span(k);
          }
        }
      }
      ev = null; continue;
    }
    if (!ev) continue;
    const i = raw.indexOf(':'); if (i < 0) continue;
    const [name, ...params] = raw.slice(0, i).split(';'), val = raw.slice(i + 1);
    if (name === 'SUMMARY') ev.title = val.replace(/\\([,;\\])/g, '$1').replace(/\\n/gi, ' ').trim().slice(0, 40);
    else if (name === 'DTSTART') { ev.start = dateOf(val, params); ev.allDay = params.includes('VALUE=DATE') || /^\d{8}$/.test(val); }
    else if (name === 'DTEND') ev.end = dateOf(val, params);
    else if (name === 'RRULE') ev.rrule = val;
    else if (name === 'EXDATE') (ev.ex ||= []).push(...val.split(',').map(v => dateOf(v)).filter(Boolean));
    else if (name === 'STATUS') ev.status = val;
  }
  return out;
}

/* --- Morning reminder (Web Push) --- */
const pushable = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
async function checkPush() {
  if (!pushable()) { ui.pushState = 'unsupported'; return; }
  if (Notification.permission === 'denied') { ui.pushState = 'denied'; return; }
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    ui.pushState = reg && await reg.pushManager.getSubscription() ? 'on' : 'off';
  } catch (e) { ui.pushState = 'off'; }
}
function reminderCard() {
  const u = me();
  if (CLOUD && ui.pushState === undefined) { ui.pushState = 'checking'; checkPush().then(rerender); }
  const st = ui.pushState, pro = isPremium();
  const what = pro ? 'Each morning you get the outfit from your planner (or a nudge to take your fit check if nothing is planned).' : 'A gentle nudge each morning to take your fit check. With Pro, it\u2019s the outfit from your weekly planner.';
  let push = '';
  if (!CLOUD) push = '<div class="note">' + ic('info', 'sm') + '<span>The demo can\u2019t send notifications, so the reminder only shows on the Today screen.</span></div>';
  else if (st === 'unsupported') push = `<div class="note">${ic('info', 'sm')}<span>${isIOS() && !isStandalone() ? 'On iPhone, add Friday Looks to your home screen first (Share, then Add to Home Screen), open it from there, and turn on notifications here.' : 'This browser can\u2019t show notifications, so the reminder shows on the Today screen instead.'}</span></div>`;
  else if (st === 'denied') push = `<div class="note">${ic('info', 'sm')}<span>Notifications are blocked for Friday Looks in this browser. Allow them in the site settings, then come back here.</span></div>`;
  else if (st === 'on') push = `<div class="row"><span class="small" style="flex:1">${ic('check', 'sm')} Notifications are on for this device.</span><button class="btn sm" data-act="push-test" ${ui.pushBusy ? 'disabled' : ''}>Send a test</button><button class="btn sm ghost" data-act="push-off" ${ui.pushBusy ? 'disabled' : ''}>Turn off</button></div>`;
  else if (st === 'off') push = `<div class="row"><button class="btn sm lime" data-act="push-on" ${ui.pushBusy ? 'disabled' : ''}>${ic('bell', 'sm')}Turn on notifications</button><span class="xs mut" style="flex:1 1 200px">Your browser will ask first. Only this device gets them.</span></div>`;
  return `<div class="card pad stack" id="reminder"><h2>Morning reminder</h2><p class="small mut">${what}</p>
    <label class="sw"><input type="checkbox" data-on="set" data-k="reminderOn" ${u.reminderOn ? 'checked' : ''}><span>Remind me every morning</span></label>
    <label class="f">Reminder time<input id="remtime" type="time" data-on="rem-time" value="${esc(u.reminderTime)}" ${u.reminderOn ? '' : 'disabled'}></label>
    ${push}</div>`;
}
const b64u = s => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4)); return Uint8Array.from(b, c => c.charCodeAt(0)); };
A['push-on'] = async () => {
  ui.pushBusy = true; rerender();
  try {
    if (await Notification.requestPermission() !== 'granted') { ui.pushState = Notification.permission === 'denied' ? 'denied' : 'off'; throw new Error('Notifications weren\u2019t allowed.'); }
    if (!PRO?.vapidKey) await loadPro();
    if (!PRO?.vapidKey) throw new Error('Reminders aren\u2019t set up on the server yet.');
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({userVisibleOnly:true, applicationServerKey:b64u(PRO.vapidKey)});
    await CLOUD.pro('push_on', {sub:sub.toJSON(), tz:Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'});
    if (!me().reminderOn) { me().reminderOn = true; save(); }
    ui.pushState = 'on'; toast(`You\u2019ll get a reminder at ${fmtTime(me().reminderTime)}`);
  } catch (e) { toast(e.message || 'Notifications couldn\u2019t be turned on.', true); }
  ui.pushBusy = false; rerender();
};
A['push-off'] = async () => {
  ui.pushBusy = true; rerender();
  try {
    const reg = await navigator.serviceWorker.getRegistration(), sub = reg && await reg.pushManager.getSubscription();
    if (sub) { await CLOUD.pro('push_off', {endpoint:sub.endpoint}).catch(() => {}); await sub.unsubscribe(); }
    ui.pushState = 'off'; toast('Notifications are off for this device');
  } catch (e) { toast('Couldn\u2019t turn notifications off. Try again.', true); }
  ui.pushBusy = false; rerender();
};
A['push-test'] = async () => {
  ui.pushBusy = true; rerender();
  try { await CLOUD.flush(S); await CLOUD.pro('push_test'); toast('Test sent. It should pop up in a few seconds.'); }
  catch (e) { toast(e.message || 'The test couldn\u2019t be sent.', true); }
  ui.pushBusy = false; rerender();
};

/* --- Packing lists (Pro) --- */
const trip = id => (S.trips || []).find(t => t.id === id);
const tripDates = t => `${fmtDay(t.start)}${t.end !== t.start ? ` \u2013 ${fmtDay(t.end)}` : ''} · ${plural(dayDiff(t.end, t.start) + 1, 'day')}`;
const packKeys = t => t.plan ? [...t.plan.pack.map(i => 'i:' + i).filter(k => item(k.slice(2))), ...t.plan.extras.map(x => 'x:' + x)] : [];
V.trips = () => {
  const head = `${proBack()}<div class="row between" style="align-items:flex-end;margin-top:6px"><div><h1>Packing lists</h1><p class="mut">Tell us where and when. Get outfits for each day and a checklist, all from your closet.</p></div>
    ${CLOUD && isPremium() ? `<button class="btn lime" data-act="trip-new">${ic('plus', 'sm')}New trip</button>` : ''}</div>`;
  if (!CLOUD) return head + `<div class="empty" style="margin-top:16px"><h3>Part of the live app</h3><p>Packing lists use AI, so they work when you\u2019re signed in to Friday Looks.</p></div>`;
  if (!isPremium()) return head + `<div style="margin-top:16px">${proPitch('Pack smarter with Pro', 'Outfits for every day of a trip, fitted to the forecast and your plans, plus a checklist so nothing gets left behind.')}</div>`;
  const list = [...(S.trips || [])].sort((a, b) => (a.end < today()) - (b.end < today()) || a.start.localeCompare(b.start));
  if (!list.length) return head + `<div class="empty" style="margin-top:16px"><h3>No trips yet</h3><p>Going somewhere? Add the place and dates and AI packs from your own closet.</p><button class="btn lime" data-act="trip-new">${ic('plus', 'sm')}New trip</button></div>`;
  return head + `<div class="list" style="margin-top:16px">${list.map(t => { const k = packKeys(t), done = k.filter(x => (t.checked || []).includes(x)).length;
    return `<a class="li card" href="#trip-${t.id}" style="text-decoration:none"><span class="th"><div class="ph">${ic('bag')}</div></span><span class="tx"><b>${esc(t.place.name)}</b><small>${tripDates(t)}${t.end < today() ? ' · past' : ''}</small></span><span class="small mut">${t.plan ? `${done} of ${k.length} packed` : ui.tripBusy === t.id ? 'Packing\u2026' : 'Not packed yet'}</span></a>`; }).join('')}</div>`;
};
V.trip = ({id}) => {
  const t = trip(id);
  if (!t) return notFound('That trip isn\u2019t here anymore.');
  if (!isPremium()) return V.trips();
  const back = `<a class="btn sm ghost" href="#trips" style="margin-left:-10px">${ic('back', 'sm')}Packing lists</a>`;
  const head = `${back}<h1 style="margin-top:6px">${esc(t.place.name)}</h1><p class="mut">${esc(t.place.area)}${t.place.area ? ' · ' : ''}${tripDates(t)}</p>${t.notes ? `<p class="small" style="margin-top:6px">${esc(t.notes)}</p>` : ''}`;
  const actions = `<div class="row" style="margin-top:12px"><button class="btn sm" data-act="trip-make" data-id="${t.id}" ${ui.tripBusy ? 'disabled' : ''}>${ic('spark', 'sm')}${t.plan ? 'Pack again' : 'Pack for this trip'}</button><button class="btn sm" data-act="trip-edit" data-id="${t.id}">${ic('edit', 'sm')}Edit trip</button><button class="btn sm bad" data-act="trip-del" data-id="${t.id}">${ic('trash', 'sm')}Delete</button></div>`;
  if (ui.tripBusy === t.id) return head + actions + `<div style="margin-top:14px">${aiLoader('trip' + t.id, `AI is packing for ${t.place.name} from your closet`)}</div>`;
  const err = ui.tripErr && ui.tripErrId === t.id ? `<div class="note" role="alert" style="margin-top:12px">${ic('info', 'sm')}<span style="flex:1">${esc(ui.tripErr)}</span><button class="btn sm" data-act="trip-make" data-id="${t.id}">Try again</button></div>` : '';
  if (!t.plan) return head + actions + err;
  const P = t.plan, ch = new Set(t.checked || []), keys = packKeys(t), done = keys.filter(k => ch.has(k)).length;
  const row = (k, pic, label, sub) => `<label class="li packrow ${ch.has(k) ? 'done' : ''}"><input type="checkbox" data-on="trip-check" data-id="${t.id}" data-k="${esc(k)}" ${ch.has(k) ? 'checked' : ''}>${pic}<span class="tx"><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span></label>`;
  const clothes = P.pack.map(item).filter(Boolean);
  return head + actions + err + `
  ${P.weatherNote ? `<div class="note" style="margin-top:14px">${ic('sun', 'sm')}<span>${esc(P.weatherNote)}${wxSplit(P.days)}</span></div>` : ''}
  <section class="sec card pad stack"><div class="row between"><h2>Packing list</h2><span class="small mut">${done} of ${keys.length} packed</span></div>
    <div class="tr" style="height:6px;border-radius:9px;background:var(--soft);overflow:hidden"><i style="display:block;height:100%;width:${keys.length ? done / keys.length * 100 : 0}%;background:#fff"></i></div>
    <h3>Clothes (${clothes.length})</h3><div class="list">${clothes.map(i => row('i:' + i.id, `<span class="th">${itemPic(i)}</span>`, esc(itemTitle(i)), esc(i.category))).join('')}</div>
    ${P.extras.length ? `<h3>Don\u2019t forget</h3><div class="list">${P.extras.map(x => row('x:' + x, '', esc(x), '')).join('')}</div>` : ''}
    ${P.tip ? `<p class="small mut">${ic('spark', 'sm')} ${esc(P.tip)}</p>` : ''}</section>
  <section class="sec stack"><h2>Outfits, day by day</h2><div class="plan">${P.days.map(o => { const items = o.itemIds.map(item).filter(Boolean); return items.length < 2 ? '' : `<div class="card pad stack" style="gap:8px"><div class="row between"><b>${parseYmd(o.date).toLocaleDateString('en-US', {weekday:'short', month:'short', day:'numeric'})}</b>${o.wx ? `<span class="row" style="gap:8px"><span class="xs mut">${o.wx.typical ? '~' : ''}${o.wx.hi}\u00b0 · ${esc(o.wx.sky)}</span>${wxTag(o.wx)}</span>` : `<span class="pill xs wxk none">No weather</span>`}</div>${outfitHtml({items})}<p class="xs mut">${esc(o.why)}</p></div>`; }).join('')}</div>
    <p class="xs mut">Made by AI from your closet${P.days.some(o => o.wx) ? ' and the weather' : ''}, ${rel(P.at)}. <b>Forecast</b> days use the live forecast. <b>Typical</b> days are too far ahead for a forecast, so they use the usual weather on those dates in recent years. Tap Pack again closer to the trip for the real forecast.</p></section>`;
};
let TR = null; // trip draft
function openTripSheet(t) {
  TR = t ? {id:t.id, q:t.place.name, results:null, place:t.place, start:t.start, end:t.end, notes:t.notes || '', err:''} : {id:null, q:'', results:null, place:null, start:ymd(ago(-7)), end:ymd(ago(-10)), notes:'', err:''};
  sheet({title:t ? 'Edit trip' : 'New trip'});
  drawTripSheet();
}
function drawTripSheet() {
  const d = TR;
  setSheet(`<div class="stack">
    <label class="f">Where to?<span class="row" style="gap:6px;flex-wrap:nowrap"><input id="tr-q" type="search" data-on="tr" data-k="q" value="${esc(d.q)}" placeholder="City or place" autocomplete="off" style="flex:1"><button class="btn sm" data-act="tr-search">${ic('search', 'sm')}Find</button></span></label>
    ${d.place ? `<div class="note">${ic('check', 'sm')}<span style="flex:1"><b>${esc(d.place.name)}</b> <span class="mut">${esc(d.place.area)}</span></span></div>` : ''}
    ${d.results ? (d.results.length ? `<div class="list">${d.results.map((p, i) => `<button class="li" data-act="tr-pick" data-i="${i}" style="text-align:left"><span class="tx"><b>${esc(p.name)}</b><small>${esc(p.area)}</small></span></button>`).join('')}</div>` : '<p class="small mut">No places found. Try another spelling.</p>') : ''}
    <div class="two"><label class="f">First day<input id="tr-start" type="date" data-on="tr" data-k="start" value="${esc(d.start)}" min="${today()}"></label>
    <label class="f">Last day<input id="tr-end" type="date" data-on="tr" data-k="end" value="${esc(d.end)}" min="${today()}"></label></div>
    <label class="f">What\u2019s the trip? <small>Optional</small><textarea id="tr-notes" data-on="tr" data-k="notes" maxlength="300" placeholder="A wedding on Saturday, lots of walking, carry-on only\u2026">${esc(d.notes)}</textarea></label>
    <p class="xs mut">The place, dates and these notes go to Claude (by Anthropic) with your closet list to plan outfits. Trips are up to 14 days.</p>
    ${d.err ? `<p class="small" role="alert" style="color:var(--bad)">${esc(d.err)}</p>` : ''}</div>`,
    `<button class="btn" data-act="close">Cancel</button><button class="btn dark" data-act="tr-save">${d.id ? 'Save and pack again' : 'Pack for this trip'}</button>`);
}
H.tr = el => { TR[el.dataset.k] = el.value; if (el.dataset.k === 'q') TR.place = null; };
A['tr-search'] = async () => {
  const q = TR.q.trim(); if (q.length < 2) { TR.err = 'Type a place to search for.'; drawTripSheet(); return; }
  TR.err = '';
  try { TR.results = await CLOUD.places(q); } catch (e) { TR.err = e.message; TR.results = null; }
  drawTripSheet();
};
A['tr-pick'] = el => { TR.place = TR.results[+el.dataset.i]; TR.q = TR.place.name; TR.results = null; drawTripSheet(); };
A['tr-save'] = () => {
  const d = TR;
  if (!d.place) { d.err = 'Search for the place and pick it from the list.'; drawTripSheet(); return; }
  if (!d.start || !d.end || d.end < d.start) { d.err = 'Pick a first and last day, with the last day on or after the first.'; drawTripSheet(); return; }
  if (dayDiff(d.end, d.start) > 13) { d.err = 'Trips can be up to 14 days.'; drawTripSheet(); return; }
  if (d.end < today()) { d.err = 'That trip is already over. Pick upcoming dates.'; drawTripSheet(); return; }
  S.trips ||= [];
  let t = d.id && trip(d.id);
  if (t) Object.assign(t, {place:d.place, start:d.start, end:d.end, notes:d.notes.trim()});
  else { t = {id:uid('t'), place:d.place, start:d.start, end:d.end, notes:d.notes.trim(), plan:null, checked:[], at:new Date().toISOString()}; S.trips.push(t); }
  S.trips = S.trips.slice(-30);
  save(); closeSheet(true); go('#trip-' + t.id); makeTrip(t);
};
const wxSplit = days => { const f = days.filter(o => o.wx && !o.wx.typical).length, ty = days.filter(o => o.wx?.typical).length;
  return f && ty ? `<br><span class="xs mut">${f} ${f === 1 ? 'day' : 'days'} from the forecast, ${ty} from typical weather.</span>` : ty ? `<br><span class="xs mut">Too far ahead for a forecast, so this is typical weather for these dates.</span>` : f ? `<br><span class="xs mut">From the forecast.</span>` : ''; };
const tripDays = t => { const out = []; for (let d = parseYmd(t.start); ymd(d) <= t.end && out.length < 14; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) out.push(ymd(d)); return out; };
const wxTag = wx => wx.typical ? `<span class="pill xs wxk typ" title="No forecast yet. This is the usual weather on these dates in recent years.">Typical</span>` : `<span class="pill xs wxk fc" title="From the weather forecast">Forecast</span>`;
async function makeTrip(t) {
  if (!CLOUD || ui.tripBusy) return;
  ui.tripBusy = t.id; ui.tripErr = ''; aiStart.set('trip' + t.id, Date.now()); rerender();
  try {
    let days = [];
    const max = ymd(ago(-15)); // the forecast reaches about 16 days out
    if (t.start <= max) days = await CLOUD.forecast(t.place.lat, t.place.lon, t.start < today() ? today() : t.start, t.end < max ? t.end : max).catch(() => []);
    // Days the forecast doesn't reach get the usual weather: the same dates in recent years.
    const have = new Set(days.map(d => d.date)), rest = tripDays(t).filter(d => !have.has(d) && d >= today());
    if (rest.length) days = days.concat((await CLOUD.typical(t.place.lat, t.place.lon, rest[0], rest[rest.length - 1]).catch(() => [])).filter(d => rest.includes(d.date)));
    const r = await CLOUD.ai('pack', {closet:aiCloset(), place:[t.place.name, t.place.area].filter(Boolean).join(', '), start:t.start, end:t.end, days, notes:t.notes});
    const wx = new Map(days.map(d => [d.date, {hi:d.hi, lo:d.lo, sky:d.sky, typical:!!d.typical}]));
    const cur = trip(t.id);
    if (cur) { cur.plan = {at:new Date().toISOString(), weatherNote:r.weatherNote, tip:r.tip, days:(r.days || []).map(o => ({...o, wx:wx.get(o.date) || null})), pack:r.pack || [], extras:r.extras || []}; cur.checked = []; save(); }
  } catch (e) { if (!onProError(e)) { ui.tripErr = e.message || 'AI couldn\u2019t pack for this trip right now.'; ui.tripErrId = t.id; } }
  ui.tripBusy = null; rerender();
}
A['trip-new'] = () => openTripSheet(null);
A['trip-edit'] = el => openTripSheet(trip(el.dataset.id));
A['trip-make'] = el => { const t = trip(el.dataset.id); if (t) makeTrip(t); };
A['trip-del'] = async el => {
  const t = trip(el.dataset.id); if (!t) return;
  if (!await confirmBox({title:'Delete this trip?', text:`Your packing list for ${t.place.name} will be removed. Your closet stays as it is.`, ok:'Delete', danger:true})) return;
  S.trips = S.trips.filter(x => x !== t); save(); go('#trips'); toast('Trip deleted');
};
H['trip-check'] = el => {
  const t = trip(el.dataset.id); if (!t) return;
  const k = el.dataset.k, s = new Set(t.checked || []);
  el.checked ? s.add(k) : s.delete(k); t.checked = [...s]; save(); render();
};

/* --- Style DNA and "what goes with this" (Pro) --- */
const COLOR_MAP = {navy:'#1f2a44', cream:'#f1e9d2', offwhite:'#f4f1e8', ivory:'#f6f1e1', beige:'#d9c4a3', tan:'#c8a27a', camel:'#c19a6b', khaki:'#c3b091', olive:'#6b6b2a', charcoal:'#36454f', burgundy:'#6d1a2a', maroon:'#6d1a2a', denim:'#3d5a80', lightblue:'#a9c6e8', heathergray:'#9a9a9a', heathergrey:'#9a9a9a', multi:'linear-gradient(135deg,#e66,#fc6,#6c9,#69f)', multicolor:'linear-gradient(135deg,#e66,#fc6,#6c9,#69f)', pattern:'repeating-linear-gradient(45deg,#777 0 4px,#bbb 4px 8px)'};
function cssColor(name) {
  const k = (name || '').toLowerCase().replace(/[^a-z]/g, '');
  if (!k) return '#555';
  if (COLOR_MAP[k]) return COLOR_MAP[k];
  if (window.CSS?.supports?.('color', k)) return k;
  const last = (name || '').toLowerCase().split(/[\s/-]+/).filter(Boolean).pop() || '';
  return COLOR_MAP[last] || (window.CSS?.supports?.('color', last) ? last : '#555');
}
function colorRows(items) {
  const m = new Map();
  for (const i of items) { const c = (i.color || '').trim(); if (!c) continue; const k = c.toLowerCase(); const e = m.get(k) || {c, n:0}; e.n++; m.set(k, e); }
  return [...m.values()].sort((a, b) => b.n - a.n);
}
V.style = () => {
  const head = `${proBack()}<h1 style="margin-top:6px">Style DNA</h1><p class="mut">A monthly read of how you dress, from what you own and actually wear.</p>`;
  if (!CLOUD) return head + `<div class="empty" style="margin-top:16px"><h3>Part of the live app</h3><p>Style DNA uses AI, so it works when you\u2019re signed in to Friday Looks.</p></div>`;
  if (!isPremium()) return head + `<div style="margin-top:16px">${proPitch('Meet your Style DNA with Pro', 'Each month, AI reads your closet and wear history: your signature pieces, the colors you reach for, the gaps worth filling, and what goes with any piece you own.')}</div>`;
  const act = activeItems(ME);
  if (act.length < 5) return head + `<div class="empty" style="margin-top:16px"><h3>Add a few more pieces</h3><p>Style DNA needs at least 5 items in your closet. You have ${act.length}.</p><a class="btn" href="#closet">Go to closet</a></div>`;
  const D = S.styleDna, month = today().slice(0, 7);
  if ((!D || D.month !== month) && !ui.styleBusy && !ui.styleErr) setTimeout(fetchStyle);
  const cols = colorRows(act), total = cols.reduce((s, c) => s + c.n, 0) || 1;
  const palette = cols.length ? `<div class="palette" aria-hidden="true">${cols.slice(0, 8).map(c => `<i style="flex:${c.n};background:${cssColor(c.c)}" title="${esc(c.c)}"></i>`).join('')}</div>
    <p class="xs mut">${cols.slice(0, 5).map(c => `${esc(c.c)} ${Math.round(c.n / total * 100)}%`).join(' · ')}</p>` : '';
  let body;
  if (ui.styleBusy || (!D && !ui.styleErr)) body = aiLoader('style', 'AI is reading your closet');
  else if (ui.styleErr && !D) body = `<div class="note" role="alert">${ic('info', 'sm')}<span style="flex:1">${esc(ui.styleErr)}</span><button class="btn sm" data-act="style-again">Try again</button></div>`;
  else {
    const sig = (D.signature || []).map(item).filter(i => i && !i.archivedAt);
    body = `<section class="card pad stack dna"><p class="eyebrow">${new Date(D.at).toLocaleDateString('en-US', {month:'long', year:'numeric'})}</p><h2 style="font-size:26px">${esc(D.headline)}</h2>
      ${D.words?.length ? `<div class="chips">${D.words.map(w => `<span class="chip">${esc(w)}</span>`).join('')}</div>` : ''}
      <p>${esc(D.summary)}</p></section>
    ${sig.length ? `<section class="card pad stack"><h2>Signature pieces</h2>${outfitHtml({items:sig})}<p class="xs mut">The pieces that define your look right now.</p></section>` : ''}
    <section class="card pad stack"><h2>Your colors</h2>${palette}${D.palette ? `<p class="small">${esc(D.palette)}</p>` : ''}</section>
    ${D.gaps?.length ? `<section class="card pad stack"><h2>Gaps worth filling</h2><div class="list">${D.gaps.map(g => `<div class="li" style="cursor:default"><span class="th"><div class="ph">${ic('plus')}</div></span><span class="tx"><b>${esc(g.piece)}</b><small>${esc(g.why)}</small></span></div>`).join('')}</div><p class="xs mut">Ideas, not ads. Nobody pays to be suggested here.</p></section>` : ''}
    ${D.tips?.length ? `<section class="card pad stack"><h2>Try this month</h2><ul class="tips">${D.tips.map(t => `<li>${esc(t)}</li>`).join('')}</ul></section>` : ''}
    <p class="xs mut">Made by AI from your closet and what you wore in the last 30 days, ${rel(D.at)}. It refreshes each month. <button class="linkbtn" data-act="style-again" ${ui.styleBusy ? 'disabled' : ''}>Refresh now</button></p>
    ${ui.styleErr ? `<p class="xs" role="alert" style="color:var(--bad)">${esc(ui.styleErr)}</p>` : ''}`;
  }
  const pick = [...act].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 24);
  return head + `<div class="stack" style="margin-top:16px;gap:14px">${body}
    <section class="card pad stack"><h2>What goes with this?</h2><p class="small mut">Pick any piece and AI builds three outfits around it from your closet.</p>
      <div class="pickgrid">${pick.map(i => `<button class="op" data-act="pairs" data-id="${i.id}" title="${esc(itemTitle(i))}" aria-label="What goes with ${esc(itemTitle(i))}">${itemPic(i)}</button>`).join('')}</div>
      ${act.length > pick.length ? '<p class="xs mut">Showing your newest pieces. Every item page in your closet has a What goes with this button too.</p>' : ''}</section></div>`;
};
async function fetchStyle() {
  if (!CLOUD || ui.styleBusy) return;
  ui.styleBusy = true; ui.styleErr = ''; aiStart.set('style', Date.now()); rerender();
  try {
    const r = await CLOUD.ai('style', {closet:aiCloset()});
    S.styleDna = {...r, month:today().slice(0, 7), at:new Date().toISOString()}; save();
  } catch (e) { if (!onProError(e)) ui.styleErr = e.message || 'AI couldn\u2019t read your style right now.'; }
  ui.styleBusy = false; rerender();
}
A['style-again'] = () => { ui.styleErr = ''; fetchStyle(); };
async function openPairs(id, again) {
  const it = item(id); if (!it) return;
  if (!CLOUD || !isPremium()) { proSheet('See three outfits built around any piece you own, from the rest of your closet. It\u2019s part of Pro.'); return; }
  ui.pairs ||= {};
  const draw = () => {
    const P = ui.pairs[id];
    const body = !P || P.busy ? aiLoader('pairs' + id, `Finding what goes with your ${itemTitle(it)}`, itemPic(it))
      : P.err ? `<div class="note" role="alert">${ic('info', 'sm')}<span>${esc(P.err)}</span></div>`
      : `<div class="stack">${P.ideas.map(o => ({items:o.itemIds.map(item).filter(Boolean), why:o.why})).filter(o => o.items.length >= 2).map(o => `<div class="card pad stack" style="gap:8px">${outfitHtml(o)}<p class="small">${esc(o.why)}</p></div>`).join('') || '<p class="small mut">No outfits this time. Try again.</p>'}</div>`;
    setSheet(body, `<button class="btn" data-act="close">Done</button><button class="btn dark" data-act="pairs-again" data-id="${id}" ${!P || P.busy ? 'disabled' : ''}>${ic('spark', 'sm')}More ideas</button>`);
  };
  if (!again || !stack.length) sheet({title:'What goes with this', body:''});
  if (ui.pairs[id] && !again && !ui.pairs[id].err) { draw(); return; }
  aiStart.set('pairs' + id, Date.now());
  ui.pairs[id] = {busy:true}; draw();
  try {
    const wx = ui.fc?.[0];
    const r = await CLOUD.ai('pairs', {closet:aiCloset(), item_id:id, day:wx ? {...wx, label:'Today'} : null});
    ui.pairs[id] = {ideas:r.ideas || []};
  } catch (e) { if (e.code === 'pro') { closeSheet(true); onProError(e); return; } ui.pairs[id] = {err:e.message || 'AI couldn\u2019t build outfits right now.'}; }
  if (stack.length) draw();
}
A.pairs = el => openPairs(el.dataset.id);
A['pairs-again'] = el => openPairs(el.dataset.id, true);

/* ---------- home screen app (manifest.webmanifest + sw.js) ---------- */
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let installEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (S) render(); });
window.addEventListener('appinstalled', () => { installEvt = null; localStorage.setItem('fl-install', 'done'); if (S) render(); toast('Friday Looks is on your home screen'); });
function installHint() {
  if (isStandalone() || localStorage.getItem('fl-install') || !(installEvt || isIOS())) return '';
  return `<section class="card install" aria-label="Install the app"><img src="icon-192.png" alt=""><div><b>Add to home screen</b><small>Opens full screen, like an app.</small></div>
    <button class="btn sm lime" data-act="install">${installEvt ? 'Install' : 'Show me'}</button><button class="ib" data-act="install-no" aria-label="Hide this tip">${ic('x', 'sm')}</button></section>`;
}
A.install = async () => {
  if (installEvt) {
    const e = installEvt; installEvt = null; e.prompt();
    try { const c = await e.userChoice; if (c.outcome === 'accepted') localStorage.setItem('fl-install', 'done'); } catch (err) { /* closed */ }
    render(); return;
  }
  const share = `<span class="kbd" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M8 7l4-4 4 4M6 11H5v10h14V11h-1"/></svg></span>`;
  sheet({title:'Add to your home screen', small:true, body:`
    <ol class="steps-ol">
      <li>Tap the <b>Share</b> button ${share} in ${/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent) ? 'your browser\u2019s address bar' : 'Safari\u2019s toolbar at the bottom of the screen'}.</li>
      <li>Scroll down and tap <b>Add to Home Screen</b>.</li>
      <li>Tap <b>Add</b>. Friday Looks shows up next to your other apps.</li>
    </ol>
    <p class="small mut">Open it from your home screen and sign in once more. The home screen app keeps its own sign-in, separate from Safari.</p>`,
    foot:`<button class="btn" data-act="install-no">Don\u2019t show again</button><button class="btn dark" data-act="close">Got it</button>`});
};
A['install-no'] = () => { localStorage.setItem('fl-install', 'no'); closeSheet(true); render(); };
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost') && !window.claude?.hot) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(e => console.warn('Friday Looks offline support', e)));
}

const hot = window.claude?.hot;
hot?.ready ? hot.ready(start) : start(hot?.data ?? {});
}
