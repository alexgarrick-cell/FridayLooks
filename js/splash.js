/* Friday Looks opening logo. The mark draws itself on black while the app loads, then fades
   into the first real screen (feed, sign-in or waiting list) the moment it is ready.

   - It never adds wait time: app.js calls FLSplash.done() as soon as a screen is drawn, and
     the drawing itself is about 0.5 s. A slow load keeps the logo up, but for 1.6 s at most, then
     the usual loading skeleton takes over.
   - Cold start only: once per tab or home-screen launch (sessionStorage). Switching back to
     the app, a reload, or coming back from Stripe or a Google/Apple sign-in doesn't replay it.
   - Skipped when reduced motion is on (CSS in app.html also hides it then).
   - Loaded in <head> so the decision is made before the page paints.

   For the iPhone app later: the same black screen with the white mark is the native launch
   screen, and this animation plays on top of it so the hand-off is seamless. */
(function () {
  var root = document.documentElement, gone = false, skip = false;
  try {
    skip = sessionStorage.getItem('fl-opened') === '1' || matchMedia('(prefers-reduced-motion: reduce)').matches;
    sessionStorage.setItem('fl-opened', '1');
  } catch (e) { /* private mode: play it */ }
  if (skip) { root.classList.add('fl-nosplash'); window.FLSplash = {done: function () {}}; return; }
  function done() {
    if (gone) return; gone = true;
    var el = document.getElementById('splash');
    if (!el) { root.classList.add('fl-nosplash'); return; }
    el.classList.add('out');
    setTimeout(function () { el.remove(); }, 260);
  }
  setTimeout(done, 1600);
  window.FLSplash = {done: done};
})();
