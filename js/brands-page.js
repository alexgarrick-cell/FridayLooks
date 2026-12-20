// Moved out of brands.html so the page's Content Security Policy can forbid inline scripts.
if (!matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window) {
  document.documentElement.classList.add('js');
  const sel = '.hero .kick,.hero h1,.hero .lede,.hero .ctas,section:not(.hero) .kick,section:not(.hero) h2,section:not(.hero) .sub,.card,.why div,.rules p,.bform,.qs details';
  document.querySelectorAll(sel).forEach(el => {
    el.classList.add('rv');
    const sibs = [...el.parentElement.children].filter(c => c.matches(sel));
    el.style.setProperty('--d', (sibs.indexOf(el) * 0.08).toFixed(2) + 's');
  });
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), {threshold: 0.12, rootMargin: '0px 0px -6% 0px'});
  document.querySelectorAll('.rv').forEach(el => io.observe(el));
  const post = document.querySelector('.post');
  addEventListener('scroll', () => requestAnimationFrame(() => post.style.setProperty('--py', (-scrollY * 0.12).toFixed(1) + 'px')), {passive: true});
}
