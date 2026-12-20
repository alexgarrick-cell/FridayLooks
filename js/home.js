// Moved out of index.html so the page's Content Security Policy can forbid inline scripts.
{
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const nav = document.querySelector('.nav');
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
if (!reduce && 'IntersectionObserver' in window) {
  const root = document.documentElement;
  root.classList.add('js');

  // Fade, rise and unblur blocks as they enter, staggered among siblings
  const sel = '.hero .eyebrow,.hero h1 span,.hero .lede,.hero .appsoon,.prob .kick,.prob .sub,.pain,.cycle,.hero .ctas,.hero .fine,.strip .cap,.band h2,.band .sub,.step,.feat>div:not(.media),.priv .sub,.aud>div,.nevers p,.webcard,.hero .wl,.proof .kick,.proof h2,.proof .sub,.slot,.faq h2,.qs details,.join h2,.join .sub,.join .wl,.join .alt,.setup .kick,.vs article,.setup .note,.price .kick,.price h2,.price .sub,.plan,.price .soonline';
  document.querySelectorAll(sel).forEach(el => {
    el.classList.add('rv');
    const sibs = [...el.parentElement.children].filter(c => c.matches(sel));
    el.style.setProperty('--d', (sibs.indexOf(el) * 0.08).toFixed(2) + 's');
  });
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), {threshold: 0.12, rootMargin: '0px 0px -6% 0px'});
  document.querySelectorAll('.rv, .hero mark').forEach(el => io.observe(el));

  // Loop chips light up one after another once the cycle is on screen
  const cyc = document.querySelector('.cycle');
  new IntersectionObserver(es => es.forEach(e => cyc.classList.toggle('live', e.isIntersecting))).observe(cyc);

  // Split the big statement headings into words that light up as you scroll past
  const fills = [...document.querySelectorAll('.prob h2, .priv h2')].map(h => {
    h.classList.add('fill');
    const walk = n => [...n.childNodes].forEach(c => {
      if (c.nodeType === 3) {
        const frag = document.createDocumentFragment();
        c.textContent.split(/(\s+)/).forEach(t => {
          if (!t) return;
          if (/^\s+$/.test(t)) { frag.append(t); return; }
          const w = document.createElement('span'); w.className = 'w'; w.textContent = t; frag.append(w);
        });
        c.replaceWith(frag);
      } else walk(c);
    });
    walk(h);
    return {h, words: [...h.querySelectorAll('.w')]};
  });

  const hero = document.querySelector('.hero'), stage = document.querySelector('.demo'), heroText = hero.querySelector('.htxt');
  document.querySelectorAll('.media .phone').forEach((p, i) => { p.dataset.par = '0.16'; p.dataset.rt = i % 2 ? '-6' : '6'; });
  const par = [...document.querySelectorAll('[data-par]')];
  const rows = [...document.querySelectorAll('[data-drift]')], strip = document.querySelector('.strip');
  const medias = [...document.querySelectorAll('.media')];
  const risers = [...document.querySelectorAll('.step .crop .phone, .webcard .shot .phone')];
  const webcard = document.querySelector('.webcard');
  const bar = document.querySelector('.sprog');
  const vis = r => r.bottom > -200 && r.top < innerHeight + 200;

  let busy = false;
  const update = () => {
    busy = false;
    const vh = innerHeight, y = scrollY;
    nav.classList.toggle('sc', y > 8);
    bar.style.transform = `scaleX(${clamp(y / (document.documentElement.scrollHeight - vh)).toFixed(4)})`;

    // Hero: text drifts up and fades, closet pieces spread out
    const hp = clamp(y / (vh * 0.9));
    stage.style.setProperty('--hp', hp.toFixed(3));
    heroText.style.transform = `translateY(${(-hp * 80).toFixed(1)}px)`;
    heroText.style.opacity = (1 - hp * 0.9).toFixed(3);

    for (const el of par) {
      const r = el.getBoundingClientRect();
      if (!vis(r)) continue;
      const c = clamp((r.top + r.height / 2 - vh / 2) / vh, -1, 1);
      el.style.setProperty('--py', (c * +el.dataset.par * 100).toFixed(1) + 'px');
      if (el.dataset.rt) el.style.setProperty('--rt', (c * +el.dataset.rt).toFixed(2) + 'deg');
    }

    // Photo strip: rows slide in opposite directions
    const sr = strip.getBoundingClientRect();
    if (vis(sr)) {
      const p = (vh - sr.top) / (vh + sr.height);
      rows.forEach(rw => {
        const span = rw.scrollWidth / 2 - innerWidth;
        const x = +rw.dataset.drift < 0 ? -p * span * 0.6 : -span * 0.6 + p * span * 0.6;
        rw.style.setProperty('--x', x.toFixed(1) + 'px');
      });
    }

    // Headings fill word by word
    for (const f of fills) {
      const r = f.h.getBoundingClientRect();
      if (!vis(r)) continue;
      const p = clamp((vh * 0.85 - r.top) / (vh * 0.5));
      const lit = Math.round(p * f.words.length);
      f.words.forEach((w, i) => w.classList.toggle('lit', i < lit));
    }

    // Feature panels grow to full size as they arrive
    for (const m of medias) {
      const r = m.getBoundingClientRect();
      if (!vis(r)) continue;
      const p = clamp((vh - r.top) / (vh * 0.7));
      m.style.setProperty('--ms', (0.88 + p * 0.12).toFixed(4));
    }

    // Phones rise out of their frames
    for (const ph of risers) {
      const r = ph.parentElement.getBoundingClientRect();
      if (!vis(r)) continue;
      const p = clamp((vh - r.top) / (vh * 0.75));
      ph.style.setProperty('--rise', ((1 - p) * 160).toFixed(1) + 'px');
    }

    const wr = webcard.getBoundingClientRect();
    if (vis(wr)) webcard.style.setProperty('--ms', (0.92 + clamp((vh - wr.top) / (vh * 0.8)) * 0.08).toFixed(4));
  };
  addEventListener('scroll', () => { if (!busy) { busy = true; requestAnimationFrame(update); } }, {passive: true});
  addEventListener('resize', update);
  update();
} else {
  addEventListener('scroll', () => nav.classList.toggle('sc', scrollY > 8), {passive: true});
}
}
