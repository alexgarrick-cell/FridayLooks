// Waitlist and brand-inquiry forms.
// Signups go to Formspree (free plan: 50 submissions a month).
// To turn collection on: create a form at https://formspree.io, then paste
// its id (the part after /f/ in the endpoint, e.g. "xyzabcde") below.
// Until then, entries are only kept in this browser's localStorage so the
// form still works as a demo, and nothing is sent anywhere.
const FORMSPREE_ID = '';

(() => {
  const endpoint = FORMSPREE_ID ? `https://formspree.io/f/${FORMSPREE_ID}` : '';
  const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

  document.querySelectorAll('form[data-form]').forEach(form => {
    const status = form.querySelector('.fstatus');
    const btn = form.querySelector('button[type=submit]');
    const say = (msg, kind) => { status.textContent = msg; status.dataset.kind = kind || ''; };

    form.addEventListener('submit', async e => {
      e.preventDefault();
      const email = form.querySelector('input[type=email]');
      if (!emailOk(email.value.trim())) { say('Please enter a valid email address.', 'err'); email.focus(); return; }
      const data = new FormData(form);
      data.set('form', form.dataset.form);
      data.set('page', location.pathname);
      btn.disabled = true;
      say('Sending…');
      try {
        if (endpoint) {
          const r = await fetch(endpoint, {method: 'POST', body: data, headers: {Accept: 'application/json'}});
          if (!r.ok) throw new Error(r.status);
        } else {
          const key = 'fl-signups';
          const all = JSON.parse(localStorage.getItem(key) || '[]');
          all.push({...Object.fromEntries(data), at: new Date().toISOString()});
          localStorage.setItem(key, JSON.stringify(all));
        }
        form.classList.add('done');
        say(form.dataset.ok || 'You’re on the list. We’ll email you when it’s ready.', 'ok');
        form.reset();
      } catch {
        say('That didn’t go through. Please try again in a moment.', 'err');
      } finally {
        btn.disabled = false;
      }
    });
  });
})();
