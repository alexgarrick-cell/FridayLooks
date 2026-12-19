# Setting up the Friday Looks backend

The live project is already set up (Supabase project `fridaylooks`, ref `iurehfludtufjugnqptm`). These are the steps, for reference or to set up a fresh copy.

## 1. Supabase project

1. Create a free project at [supabase.com](https://supabase.com/dashboard).
2. **SQL Editor > New query:** paste all of `supabase/migrations/20261219000000_fridaylooks.sql` and press **Run**. It creates the tables, the privacy rules, the notification triggers and the private `photos` storage bucket. Running it again is safe.
3. **Authentication > URL Configuration:** set **Site URL** to the app's address (`https://fridaylooks.com/app.html`) and add `https://fridaylooks.com/**`, `https://www.fridaylooks.com/**` and `https://alexgarrick-cell.github.io/FridayLooks/**` under **Redirect URLs**. Confirmation and password-reset emails link back here.
4. **Project Settings > API Keys:** copy the project URL and the `anon` public key into `js/config.js`. Both are meant to be public. The privacy rules decide what each person can see.

## 2. Custom domain

The site is served by GitHub Pages at **fridaylooks.com** (registered at Namecheap; the `CNAME` file in this repo holds the domain). Namecheap **Advanced DNS** has four `A` records for `@` pointing at GitHub Pages (`185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`) and a `CNAME` record `www` -> `alexgarrick-cell.github.io.`. In the repo's **Settings > Pages**, the custom domain is `fridaylooks.com` with **Enforce HTTPS** on. The old github.io address redirects to the domain.

## 3. The AI function

1. **Edge Functions > Deploy a new function > Via editor:** name it `ai`, paste `supabase/functions/ai/index.ts`, and deploy. (With the Supabase CLI: `supabase functions deploy ai --no-verify-jwt`.)
2. In the function's **Settings**, turn **Verify JWT with legacy secret** off. The function checks who is signed in itself.
3. **Edge Functions > Secrets:** add `ANTHROPIC_API_KEY` with a key from [platform.claude.com/settings/keys](https://platform.claude.com/settings/keys). Optional: `AI_DAILY_LIMIT` (AI calls per person per day, default 40).

After changing `supabase/functions/ai/index.ts`, redeploy it the same way (paste and deploy). The app keeps working with an older copy; it just misses the newest options.

The function uses Claude Opus 5.5 (`claude-opus-5-5`) with structured outputs, and falls back to another model automatically if a request is declined. A clothing scan costs a few cents. Outfit ideas cost less because they send no photo.

## 4. Things to know

- **Email:** Supabase's built-in email sender is rate limited (a few emails an hour) and meant for testing. Before a real launch, add your own SMTP sender under **Authentication > Emails > SMTP Settings** (Resend, Postmark and others have free tiers).
- **Who sees what:** fits are Just me, Friends or Public. Friends-only fits, their photos, tags and comments are only readable by accepted friends. Private tags and private closet items are never sent to anyone else. Notifications are written by the database, so nobody can fake one.
- **Deleting an account** (Settings > Delete my account) removes the person's photos and every row they own.
- **Free plan limits:** 500 MB database, 1 GB photo storage, 500,000 function calls a month. Free projects pause after a week with no activity. Upgrade to Pro before launch to avoid that.
- **Demo mode:** `app.html?demo` runs the original sample-data demo in the browser, with no account.
