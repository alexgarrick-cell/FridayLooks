// Waitlist and brand-inquiry forms.
// With Supabase set up in js/config.js, entries go to the `signups` table
// (read them in Supabase > Table Editor > signups). Otherwise they can go to
// Formspree (free plan: 50 submissions a month).
// To turn collection on: create a form at https://formspree.io, then paste
// its id (the part after /f/ in the endpoint, e.g. "xyzabcde") below.
// Until then, entries are only kept in this browser's localStorage so the
// form still works as a demo, and nothing is sent anywhere.
const FORMSPREE_ID = '';

(() => {
  const endpoint = FORMSPREE_ID ? `https://formspree.io/f/${FORMSPREE_ID}` : '';
  const sb = window.FL_CONFIG && window.FL_CONFIG.supabaseUrl && window.FL_CONFIG.supabaseAnonKey ? window.FL_CONFIG : null;
  const toSupabase = async data => {
    const extra = {};
    for (const k of new Set(data.keys())) if (!['email', 'form'].includes(k)) { const v = data.getAll(k).map(String); extra[k] = v.length > 1 ? v : v[0]; }
    const r = await fetch(`${sb.supabaseUrl}/rest/v1/signups`, {
      method: 'POST',
      headers: {apikey: sb.supabaseAnonKey, Authorization: `Bearer ${sb.supabaseAnonKey}`, 'Content-Type': 'application/json', Prefer: 'return=minimal'},
      body: JSON.stringify({form: data.get('form') === 'brand-inquiry' ? 'brand' : 'waitlist', email: String(data.get('email')).trim(), data: extra})
    });
    // 409: this email is already on the waitlist, which is fine.
    if (r.status === 429) throw Object.assign(new Error('busy'), {busy: true}); // too many tries (see fl_signup_guard)
    if (!r.ok && r.status !== 409) throw new Error(r.status);
  };
  // Ask the mail function to send "You're on the list" (it sends once, only to someone who just joined).
  const confirmMail = email => fetch(`${sb.supabaseUrl}/functions/v1/mail`, {
    method: 'POST',
    headers: {apikey: sb.supabaseAnonKey, Authorization: `Bearer ${sb.supabaseAnonKey}`, 'Content-Type': 'application/json'},
    body: JSON.stringify({action: 'joined', email}),
    keepalive: true
  }).catch(() => {});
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
      // Hidden from people (see .hp): only bots fill it in. They're told it worked and nothing is sent.
      const trap = form.querySelector('input[name=website]');
      if (trap && trap.value) { form.classList.add('done'); say(form.dataset.ok || 'You’re on the list. We’ll email you when it’s ready.', 'ok'); form.reset(); return; }
      data.delete('website');
      data.set('form', form.dataset.form);
      data.set('page', location.pathname);
      btn.disabled = true;
      say('Sending…');
      try {
        if (sb) {
          await toSupabase(data);
          if (form.dataset.form === 'waitlist') confirmMail(String(data.get('email')).trim());
        } else if (endpoint) {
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
      } catch (err) {
        say(err && err.busy ? 'Too many tries from here. Please wait a few minutes and try again.' : 'That didn’t go through. Please try again in a moment.', 'err');
      } finally {
        btn.disabled = false;
      }
    });
  });
})();
