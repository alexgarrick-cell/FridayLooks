// Moved out of index.html so the page's Content Security Policy can forbid inline scripts.
/* Launch video: loads only when scrolled near, plays muted inline while on screen,
   picks the 720p file on small screens, and never autoplays for reduced motion. */
(function () {
  const frame = document.querySelector('.film .frame'), v = frame && frame.querySelector('video'), btn = frame && frame.querySelector('.tog');
  if (!v) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let userPaused = still, loaded = false;
  const load = () => {
    if (loaded) return; loaded = true;
    const small = matchMedia('(max-width: 900px)').matches || (navigator.connection && navigator.connection.saveData);
    v.src = small ? v.dataset.srcSmall : v.dataset.src;
    v.preload = 'auto';
  };
  const sync = () => { frame.classList.toggle('paused', v.paused); btn.setAttribute('aria-label', v.paused ? 'Play video' : 'Pause video'); };
  v.addEventListener('play', sync); v.addEventListener('pause', sync);
  const play = () => { load(); const p = v.play(); if (p && p.catch) p.catch(sync); };
  btn.addEventListener('click', () => { if (v.paused) { userPaused = false; play(); } else { userPaused = true; v.pause(); } });
  v.addEventListener('click', () => btn.click());
  if (!('IntersectionObserver' in window)) { load(); if (!userPaused) play(); return; }
  new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) load(); }), {rootMargin: '600px 0px'}).observe(frame);
  new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { if (!userPaused) play(); } else if (!v.paused) v.pause(); }), {threshold: 0.35}).observe(frame);
})();
