/* Friday Looks app feel: screen transitions, the closet grid animating in, like pops,
   swipe to dismiss sheets, swipeable outfit ideas and skeleton loading for photos.
   app.js calls window.FLFeel at a few points; everything here is optional polish, so
   the app works the same without it. Motion is skipped when the phone or computer asks
   for reduced motion. */
(function () {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const phone = matchMedia('(max-width: 699px)');
  const still = () => reduced.matches;

  /* ---------- photos: gray shimmer until each photo arrives, then a soft fade in ---------- */
  const seen = new Set();
  const mark = img => { img.classList.add('ld'); if (img.currentSrc || img.src) seen.add(img.currentSrc || img.src); };
  document.addEventListener('load', e => { if (e.target.tagName === 'IMG') mark(e.target); }, true);
  document.addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.classList.add('ld'); }, true);
  // Photos shown before (on another screen or before a re-render) appear at once, without the shimmer.
  function prep(root) {
    root.querySelectorAll('img:not(.ld)').forEach(img => { if ((img.complete && img.naturalWidth) || seen.has(img.src)) img.classList.add('ld'); });
    root.querySelectorAll('.ideas').forEach(dots);
  }

  /* ---------- screens ---------- */
  const TABS = ['today', 'people', 'post', 'closet', 'profile'];
  const TAB_OF = {fit:'', tag:'post', item:'closet', haul:'closet', insights:'closet', user:'people', settings:'profile'};
  const tabOf = v => (v in TAB_OF ? TAB_OF[v] : v);
  const isTab = v => TABS.includes(v) || v === 'insights';
  const VT = ['vt-left', 'vt-right', 'vt-push', 'vt-back', 'vt-fade'];
  function screen(main, changed, prevV, v) {
    prep(main);
    if (!changed || still()) return;
    let dir = 'vt-fade';
    if (prevV) {
      const a = TABS.indexOf(tabOf(prevV)), b = TABS.indexOf(tabOf(v));
      if (isTab(prevV) && isTab(v) && a >= 0 && b >= 0 && a !== b) dir = b > a ? 'vt-left' : 'vt-right';
      else if (isTab(prevV) && !isTab(v)) dir = 'vt-push';
      else if (!isTab(prevV) && isTab(v)) dir = 'vt-back';
    }
    main.classList.remove(...VT); void main.offsetWidth; main.classList.add(dir);
    main.addEventListener('animationend', function end(e) { if (e.target === main) { main.classList.remove(dir); main.removeEventListener('animationend', end); } });
    // Grids and lists rise in one after another
    main.querySelectorAll('.closet, .grid, .ideas, .feedgrid, .plan, .perks').forEach(g => {
      [...g.children].slice(0, 14).forEach((c, i) => c.style.setProperty('--i', i));
      g.classList.add('fl-stagger');
    });
  }

  /* ---------- like, save: a little pop and a tap of haptics where the phone has it ---------- */
  function pop(act, id) {
    document.querySelectorAll(`[data-act="${act}"][data-id="${CSS.escape(id)}"]`).forEach(b => b.classList.add('fl-pop'));
    if (act !== 'save') try { navigator.vibrate?.(8); } catch (e) {}
  }

  /* ---------- double-tap like: a heart where the finger landed, floating up and away ---------- */
  function heart(x, y) {
    const h = document.createElement('div');
    h.className = 'fl-heart';
    h.setAttribute('aria-hidden', 'true');
    h.style.left = x + 'px'; h.style.top = y + 'px';
    h.style.setProperty('--tilt', (Math.random() * 30 - 15).toFixed(1) + 'deg');
    h.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 20s-7.5-4.5-9-9.5C2 7 4.5 4 7.6 4c2 0 3.4 1.1 4.4 2.6C13 5.1 14.4 4 16.4 4 19.5 4 22 7 21 10.5 19.5 15.5 12 20 12 20z"/></svg>';
    document.body.appendChild(h);
    h.addEventListener('animationend', () => h.remove());
    setTimeout(() => h.remove(), 1500);
    try { navigator.vibrate?.(10); } catch (e) {}
  }

  /* ---------- sheets: slide away when closed, and swipe down to dismiss on phones ---------- */
  function closing(wrap) {
    if (still()) { wrap.remove(); return; }
    wrap.classList.add('fl-out');
    setTimeout(() => wrap.remove(), 220);
  }
  let drag = null;
  const NO_DRAG = 'input,textarea,select,[contenteditable],.bac,.chips,.shopstrip,.protools,.ideas,.pickgrid,.cropbox,[data-nodrag]';
  document.addEventListener('touchstart', e => {
    drag = null;
    if (!phone.matches || e.touches.length !== 1) return;
    const sheet = e.target.closest?.('#layer .sheet'); if (!sheet) return;
    const wrap = sheet.parentElement; if (wrap !== wrap.parentElement.lastElementChild || wrap.classList.contains('fl-out')) return;
    if (e.target.closest(NO_DRAG)) return;
    const sb = sheet.querySelector('.sb'), inHead = !e.target.closest('.sb,.sf');
    if (!inHead && sb.scrollTop > 0) return;
    const t = e.touches[0];
    drag = {sheet, wrap, sb, x:t.clientX, y:t.clientY, t:performance.now(), on:false, dy:0};
  }, {passive:true});
  document.addEventListener('touchmove', e => {
    if (!drag) return;
    const t = e.touches[0], dx = t.clientX - drag.x, dy = t.clientY - drag.y;
    if (!drag.on) {
      if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return;
      if (dy <= 0 || Math.abs(dx) > dy || drag.sb.scrollTop > 0) { drag = null; return; }
      drag.on = true; drag.sheet.style.transition = 'none'; drag.sheet.style.animation = 'none';
    }
    e.preventDefault();
    drag.dy = Math.max(0, dy);
    drag.sheet.style.transform = `translateY(${drag.dy}px)`;
    drag.wrap.style.backgroundColor = `rgba(0,0,0,${Math.max(0, .6 * (1 - drag.dy / (drag.sheet.offsetHeight || 1)))})`;
  }, {passive:false});
  const release = () => {
    if (!drag || !drag.on) { drag = null; return; }
    const {sheet, wrap, dy, t} = drag, v = dy / Math.max(1, performance.now() - t);
    drag = null;
    sheet.style.transition = 'transform .22s cubic-bezier(.2,.8,.2,1)';
    if (dy > Math.min(140, sheet.offsetHeight * .3) || v > .6) {
      wrap.dataset.dragged = '';
      sheet.style.transform = 'translateY(105%)';
      window.closeSheet?.();
    } else {
      sheet.style.transform = ''; wrap.style.backgroundColor = '';
    }
  };
  document.addEventListener('touchend', release);
  document.addEventListener('touchcancel', release);

  /* ---------- outfit ideas: on phones they become a swipeable row with dots ---------- */
  function dots(row) {
    const n = row.children.length;
    let d = row.nextElementSibling?.classList.contains('fl-dots') ? row.nextElementSibling : null;
    if (n < 2) { d?.remove(); return; }
    if (!d) { d = document.createElement('div'); d.className = 'fl-dots'; d.setAttribute('aria-hidden', 'true'); row.after(d); }
    if (d.children.length !== n) d.innerHTML = '<i></i>'.repeat(n);
    const sync = () => {
      const w = row.firstElementChild.getBoundingClientRect().width || 1;
      const k = Math.min(n - 1, Math.round(row.scrollLeft / w));
      [...d.children].forEach((x, i) => x.classList.toggle('on', i === k));
    };
    if (!row.dataset.dots) { row.dataset.dots = '1'; row.addEventListener('scroll', sync, {passive:true}); }
    sync();
  }

  /* ---------- skeleton for the first load ---------- */
  function skeleton() {
    const post = `<div class="fl-skpost"><div class="row" style="padding:12px 14px"><span class="sk" style="width:40px;height:40px;border-radius:50%"></span><span style="display:grid;gap:6px;flex:1"><span class="sk" style="width:40%;height:12px"></span><span class="sk" style="width:22%;height:10px"></span></span></div>
      <span class="sk" style="aspect-ratio:4/5;margin:0 10px;border-radius:var(--fl-r-md)"></span>
      <div style="display:grid;gap:8px;padding:14px 16px 16px"><span class="sk" style="width:55%;height:12px"></span><span class="sk" style="width:80%;height:12px"></span></div></div>`;
    return `<div class="fl-skel" aria-busy="true"><span class="sr" role="status">Loading your closet\u2026</span>
      <span class="sk" style="width:120px;height:13px"></span><span class="sk" style="width:min(320px,70%);height:30px;margin-top:10px;border-radius:10px"></span>
      <span class="sk" style="height:132px;margin-top:20px;border-radius:var(--fl-r-lg)"></span>
      <span class="sk" style="width:84px;height:11px;margin:26px 4px 12px"></span>
      <div class="feedgrid">${post}${post}</div></div>`;
  }

  // Lets :active styles show on iPhone taps
  document.addEventListener('touchstart', () => {}, {passive:true});

  window.FLFeel = {screen, prep, pop, heart, closing, skeleton};
  const m = document.getElementById('main');
  if (m && !m.dataset.v) m.innerHTML = skeleton();
})();
