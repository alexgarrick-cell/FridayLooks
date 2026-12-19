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

## 4. Pro: payments, scan limits and reminders

Pro costs $3.99 a month or $29.99 a year, with a 7-day free trial (one per person). It adds the weekly planner, packing lists, Style DNA, unlimited fit scans (the free plan gets 3 a day) and an unlimited closet (the free plan holds 50 items). Closet insights are free for everyone.

Until the `STRIPE_SECRET_KEY` secret is set, payments are off and everyone gets Pro as early access, so the steps can be done in any order.

1. **Database:** SQL Editor > New query: paste `supabase/migrations/20261220000000_pro.sql` and press **Run**.
2. **Functions:** redeploy `ai` with the new `supabase/functions/ai/index.ts`, and deploy a new function named `pro` from `supabase/functions/pro/index.ts`. Turn **Verify JWT with legacy secret** off for `pro` too (Stripe's webhook and the reminder timer call it without a sign-in; it checks the rest itself).
3. **Stripe** (account "Friday Looks"): Developers > Webhooks has an endpoint for `https://iurehfludtufjugnqptm.supabase.co/functions/v1/pro/webhook` with the events `checkout.session.completed`, `customer.subscription.created/updated/deleted/paused/resumed`, `invoice.paid` and `invoice.payment_failed`.
4. **Edge Functions > Secrets:** add `STRIPE_SECRET_KEY` (Developers > API keys > Secret key) and `STRIPE_WEBHOOK_SECRET` (the webhook endpoint's Signing secret, `whsec_...`). Use the test-mode (sandbox) pair first: checkout then takes the test card `4242 4242 4242 4242`. For real money, switch to the live keys and make the same webhook in live mode.
   The Pro product and its two prices are created in Stripe automatically on the first checkout (lookup keys `fl_pro_month` and `fl_pro_year`). To change prices, edit `PRICES` in `supabase/functions/pro/index.ts`, archive the old prices in Stripe and redeploy.
5. **Reminders:** SQL Editor: paste `supabase/cron.sql` and press **Run**. Every 15 minutes it sends the morning reminders that are due (Pro members get the outfit from their planner). The Web Push key is made by the server on first use and kept in the `app_keys` table.

Optional secrets: `FREE_SCANS_PER_DAY` (default 3), `AI_PRO_DAILY_LIMIT` (fair-use cap on all AI calls for Pro, default 150), `AI_DAILY_LIMIT` (free plan, default 40).

**Giving someone Pro for free:** Table Editor > `subscriptions`: add or edit their row (their user id) and tick `comped`.

**What happens when:** checkout writes the subscription as soon as the person lands back in the app, and the webhook keeps it in step after that (renewals, failed cards, cancellations). A failed renewal keeps Pro on while Stripe retries the card. Canceling in Manage billing (Stripe's customer portal) keeps Pro until the paid period ends. Deleting a Friday Looks account cancels its subscription first.

## 4b. Background fit scans

When someone posts a fit, the AI scan keeps going on the server even if they close the app, and the answer waits for them. Next time the app opens it picks the answer up without counting a second scan.

1. **Database:** SQL Editor > New query: paste `supabase/migrations/20261223000000_fit_scans.sql` and press **Run**.
2. **Functions:** redeploy `ai` with the new `supabase/functions/ai/index.ts` (Verify JWT stays off).

Without these two steps the app still resumes an unfinished scan when it reopens, but that scan runs again and counts toward the free plan's 3 a day.

## 5. Things to know

- **Email:** Supabase's built-in email sender is rate limited (a few emails an hour) and meant for testing. Before a real launch, add your own SMTP sender under **Authentication > Emails > SMTP Settings** (Resend, Postmark and others have free tiers).
- **Who sees what:** fits are Just me, Friends or Public. Friends-only fits, their photos, tags and comments are only readable by accepted friends. Private tags and private closet items are never sent to anyone else. Notifications are written by the database, so nobody can fake one.
- **Deleting an account** (Settings > Delete my account) removes the person's photos and every row they own.
- **Free plan limits:** 500 MB database, 1 GB photo storage, 500,000 function calls a month. Free projects pause after a week with no activity. Upgrade to Pro before launch to avoid that.
- **Demo mode:** `app.html?demo` runs the original sample-data demo in the browser, with no account.
