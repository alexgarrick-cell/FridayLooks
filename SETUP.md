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

## 4c. Waitlist, brand leads and the back office

The homepage waitlist and the For brands form save to the `signups` table. Visitors can add a row but can't read any. Someone who joins the waitlist twice is kept once.

1. **Database:** SQL Editor > New query: paste `supabase/migrations/20261224000000_admin_signups.sql` and press **Run**.
2. **Make yourself an admin:** sign up in the app first, then run (with your email):
   ```sql
   insert into public.admins (user_id) select id from auth.users where email = 'you@example.com' on conflict do nothing;
   ```
3. **User accounts and app stats:** SQL Editor > New query: paste `supabase/migrations/20261229000000_admin_stats.sql` and press **Run**. It adds `fl_admin_stats`, which only admins can call.
4. Sign in to the app at `fridaylooks.com/app.html`, then open `fridaylooks.com/admin` (or Settings > Back office in the app). The back office has no sign-in of its own: anyone who isn't a signed-in admin gets the site's 404 page there.

Every back office page has a **Demo stats** switch that swaps in made-up numbers, to preview how it looks once it fills in. Off shows only real data. Campaigns, Affiliate and Moderation stay empty for real until those features exist in the app.

## 4c-2. Camera roll imports and friend invites

Importing old outfit photos (Closet > Import old fits) scans each photo like a fit, but counts it on its own: imports don't use the 3 daily fit scans. The free plan gets 60 imported photos in total; Pro has no total. Invite links (Friends page) make whoever opens them your friend in one tap, and People you may know suggests friends of friends.

1. **Database:** SQL Editor > New query: paste `supabase/migrations/20261226000000_import_invites.sql` and press **Run**.
2. **Functions:** redeploy `ai` and `pro` with the new `supabase/functions/ai/index.ts` and `supabase/functions/pro/index.ts` (Verify JWT stays off for both).

Optional secrets: `FREE_IMPORTS` (free plan total, default 60) and `IMPORTS_PER_DAY` (fair-use cap for everyone, default 200).

Without step 1, invite links and suggestions don't work (the Friends page says the link isn't ready), and imports count as normal fit scans. Without step 2, imports count as normal fit scans.

## 4c-3. Profile photos and invite rewards

People can pick a profile photo (Edit profile > Choose photo); until they do, the app shows the first letter of their name on a color. When a friend joins from your invite link and posts their first fit, you both get a free week of Pro. Someone can earn at most 4 weeks from inviting, a person only gets the "I was invited" week once, and only brand new accounts count. Weeks earned while paying are saved and start when the paid plan ends. Reward weeks don't use up the 7-day Stripe trial.

1. **Database:** SQL Editor > New query: paste `supabase/migrations/20261227000000_avatars_referrals.sql` and press **Run**.
2. **Functions:** redeploy `pro` and `ai` with the new `supabase/functions/pro/index.ts` and `supabase/functions/ai/index.ts` (Verify JWT stays off for both).

Without step 1, profile photos only show to their owner and nobody earns invite weeks (the invite card shows no reward). Without step 2, earned weeks don't unlock Pro yet. They aren't lost: they start counting from when they were earned, so do both steps together.

## 4d. Sending email from fridaylooks.com

Sign-up confirmations and password resets go out through Resend instead of Supabase's test sender, which only allows a few emails an hour.

1. **Resend** (resend.com, free: 3,000 emails a month, 100 a day): add the domain `fridaylooks.com`, then add the DNS records it shows in **Namecheap > Domain List > fridaylooks.com > Advanced DNS** (Resend lists them: a TXT on `resend._domainkey`, CNAMEs on `send` and `rsend`, and a TXT on `_dmarc`. Its **Go to Namecheap** button can add them for you). Wait for Resend to say **Verified**.
2. In Resend, create an API key with **Sending access** for fridaylooks.com.
3. **Supabase > Authentication > Emails > SMTP Settings:** turn on custom SMTP. Sender email `hello@fridaylooks.com`, sender name `Friday Looks`, host `smtp.resend.com`, port `465`, username `resend`, password = the Resend API key.
4. **Authentication > Rate Limits:** raise "Rate limit for sending emails" (for example to 100 an hour).
5. **"You're on the list" email:** run `supabase/migrations/20270101000000_joined_mail.sql` and redeploy `mail`. Then everyone who joins the homepage waiting list gets one confirmation email from hello@ (only right after joining, never twice).
6. **Back office emails:** deploy the `mail` function (`supabase/functions/mail/index.ts`, Verify JWT off) and add the secret `RESEND_API_KEY` (the same key works) under **Edge Functions > Secrets**. Then Approve on Users emails the person "You're in", and Invite on Launch emails sends the invite from hello@fridaylooks.com. Without it, Invite opens your own email app instead.
7. **Getting replies:** emails go out from hello@fridaylooks.com and replies go back there. In **Namecheap > fridaylooks.com > Redirect Email**, forward `hello` to your own inbox (free). That sets the domain's Mail Settings to Email Forwarding, which doesn't touch Resend's records.

## 4e. Password change, Sign in with Apple and Google

The app already has the code. Each button shows up on its own once its provider is switched on in
Supabase, so nothing breaks before then. Supabase's callback address for both is
`https://iurehfludtufjugnqptm.supabase.co/auth/v1/callback`.

**Changing a password** works now with no setup: Settings > Account > Change password asks for the current
password and a new one. People who only use Apple or Google see "Set a password" instead.

**Connecting Apple or Google to an existing account** (Settings > Account > Ways to sign in) needs one switch:
Supabase > Authentication > Sign In / Providers > **Allow manual linking** on. This is how an account with a
different email (for example a Gmail address on an iCloud account) joins the same account. When the
Apple or Google email matches the account's confirmed email, Supabase links it automatically even without the switch.

**Admin rights** come from the `admins` table, which stores the account's user id, not an email. Any sign-in
method connected to that account gets the same rights in admin.html. A Google or Apple login that is *not*
connected creates a separate account with no admin rights. Connect it in the app's Settings first.

**Google** (Google Cloud Console, free):
1. console.cloud.google.com > create or pick a project > Google Auth Platform > Branding: app name Friday Looks,
   support email, home page https://fridaylooks.com, privacy https://fridaylooks.com/privacy.html, terms
   https://fridaylooks.com/terms.html, authorized domain `fridaylooks.com` (and `supabase.co`).
2. Audience: External, then Publish app. Data access: the default `email`, `profile`, `openid` scopes.
3. Clients > Create client > Web application. Authorized JavaScript origins: `https://fridaylooks.com`.
   Authorized redirect URIs: the Supabase callback above.
4. Copy the Client ID and Client secret into Supabase > Authentication > Sign In / Providers > Google, turn it on, Save.

**Apple** (needs a paid Apple Developer account, $99 a year):
1. developer.apple.com > Certificates, Identifiers & Profiles > Identifiers > + > App IDs > App, e.g.
   `com.fridaylooks.app`, tick Sign in with Apple.
2. Identifiers > + > Services IDs, e.g. `com.fridaylooks.web` (this is the Client ID). Tick Sign in with Apple >
   Configure: primary App ID from step 1, domain `iurehfludtufjugnqptm.supabase.co`, return URL the Supabase callback above.
3. Keys > + > tick Sign in with Apple (primary App ID from step 1) > download the .p8 file once. Note the Key ID and
   your Team ID (top right of the developer site).
4. Supabase > Authentication > Sign In / Providers > Apple: turn it on, put the Services ID in Client IDs, and
   make the Secret Key from the .p8, Team ID, Key ID and Services ID with the generator on Supabase's
   "Login with Apple" docs page. Save.
5. **The Apple secret expires after at most 6 months.** Make a new one from the same .p8 before then, or Apple
   sign-in stops working. Put a reminder in your calendar.

## 4f. Security (December 2026 audit)

**Database fixes.** SQL Editor > New query > paste `supabase/migrations/20261230000000_security.sql` > Run.
Then redeploy the `ai` and `pro` functions from main. It closes four gaps: reading someone else's photo by
pointing your own fit at it, reading someone's closet item by tagging it on your own fit, a blocked person
undoing the block, and moving a comment onto a fit you can't see. It also adds:

- **Waitlist and brand forms:** a hidden field that only bots fill in, and at most 5 sends per visitor (by IP)
  per 10 minutes and 300 per hour in total.
- **AI spending guard** in the `ai` function: `AI_PER_MINUTE` calls per person a minute (default 20) and
  `AI_APP_DAILY_LIMIT` calls a day for the whole app (default 1500). Change them in Edge Function secrets.
- **Two-step sign-in for admins:** Settings > Account > Two-step sign-in (shown to admins only). Once it's on,
  signing in asks for a code from an authenticator app, and the back office only opens after the code.
  Needs Authentication > Multi-Factor > TOTP turned on in Supabase (it is by default).
- **Reminder job key:** the morning reminder cron job now sends a secret key (kept in `app_keys`), so nobody
  else can trigger it. The migration updates the job itself.

**Content Security Policy.** Every page has a CSP `<meta>` tag that only allows scripts from this site (and the
cut-out library from jsDelivr in the app), and only talks to Supabase, Open-Meteo and the model files. Inline
`<script>` blocks are blocked, so page scripts live in `js/`. When you add a new outside service, add its address
to the CSP line at the top of the page that uses it. GitHub Pages can't send security headers, so
clickjacking protection (`frame-ancestors`) needs a proxy like Cloudflare in front of the site.

**Leaked-secret scan.** `.github/workflows/secret-scan.yml` runs gitleaks on every push and pull request and fails
if a key or password was committed. The public Supabase anon key in `js/config.js` is the one allowed exception
(`.gitleaks.toml`). If it ever fails: rotate the leaked key first, then remove it from the code.

**Backups.** `.github/workflows/backup.yml` dumps the database every night (accounts, app tables and the photo
list; not the photo files), encrypts it and keeps it 30 days under the repo's Actions tab. To turn it on, add two
repository secrets (GitHub > Settings > Secrets and variables > Actions):
`SUPABASE_DB_URL` (Supabase > Connect > Session pooler string, with the database password) and
`BACKUP_PASSPHRASE` (a long random passphrase; keep a copy, the backups can't be opened without it).
Run it once by hand from Actions > Nightly backup > Run workflow. GitHub pauses scheduled jobs in a repo with no
commits for 60 days; it emails you first, and one click turns it back on.

To restore: download the artifact, then
```
gpg -d fridaylooks-YYYY-MM-DD.dump.gpg > backup.dump
pg_restore --list backup.dump              # see what's inside
pg_restore -d "$NEW_DB_URL" --no-owner --schema=public backup.dump                   # app tables
pg_restore -d "$NEW_DB_URL" --no-owner --data-only --schema=auth backup.dump          # accounts
```

**Also worth doing in the consoles:** two-step login on GitHub, Supabase, Stripe, Namecheap and Resend; a monthly
spend limit and email alerts in the Claude Console (Settings > Limits); Supabase Authentication > Rate Limits
kept low; and Authentication > Attack Protection > CAPTCHA (Cloudflare Turnstile) once you have a Cloudflare account.

## 4g. Invite-only (beta testers)

**Turn it on.** SQL Editor > New query > paste `supabase/migrations/20261231000000_invite_only.sql` > Run, then
redeploy the `ai` and `pro` functions from main. Every account that exists when it runs is let in; nobody already
using the app is locked out.

**What people see.** Anyone can still make an account (web or home-screen app). Until you approve it they get a
"You're on the list" screen, where they can leave a note (their Instagram, who told them about it). The screen
opens the app by itself when you let them in. Turned-away accounts see "Not this time" and can delete their account.

**Approving.** Back office > Users. "Waiting to get in" at the top lists everyone waiting, oldest first, with who
invited them and their note: Approve, Decline, or Approve all. The Access column lets you approve a turned-away
account or remove someone's access later (their fits and closet are kept). The Users tab shows how many are waiting.

**Friends' invite links.** The "Friends' invite links skip the list" switch starts on: a link from an approved person
lets the new account straight in (and they're friends right away). Strangers without a link still wait. Turn it off
and everyone waits; approving someone who came from a friend's link then makes them friends right then.

**How it's enforced.** In the database, not just the screens: every app table and the photo bucket has a
restrictive rule that only approved accounts pass (`fl_approved()`), people still waiting don't appear in search or
"people you may know", and the `ai` and `pro` functions refuse them (so waiting accounts can't spend AI credit).
No email goes out when you approve someone yet (that needs custom SMTP, section 4d); tell testers yourself.

## 4h. Trending feed and Friday Top Fits

The Feed has two tabs. **Friends** is the same as before, with up to 3 trending fits from people you're not friends with at the top. **Trending** shows every fit set to Everyone from the last 14 days, ranked by likes and how new they are, so a fit that collects likes climbs and reaches more people. Fits with 3 or more likes (top 10) get a Trending badge. Only approved accounts can see any of it (invite-only rules).

**Top Fits** goes to Discord every Friday: the week's 5 most-liked fits as 9:16 slides (cover, one slide per fit with the photo, rank, name, TikTok / Instagram handle and like count, closing slide), plus a TikTok description and an Instagram caption that tag each person by their handle on that app. A fit only counts when it's set to Everyone and its owner turned on **Settings > Feature my fits** (off by default). People can add their TikTok and Instagram usernames in Edit profile.

To turn it on:
1. Run `supabase/migrations/20270101000000_top_fits.sql` in the SQL Editor.
2. Redeploy the `pro` function (it gained the `topfits` action).
3. In Discord: channel settings > Integrations > Webhooks > New Webhook > Copy Webhook URL. Add it on GitHub as the repository secret `DISCORD_WEBHOOK_URL`. (`SUPABASE_DB_URL` from the backups is also needed; it's already there.)
4. Optional: repository variables `TOP_FITS_HOUR` (0 to 23, default 10) and `TOP_FITS_TZ` (default America/Los_Angeles).

Test it any time from GitHub: Actions > Top Fits > Run workflow. GitHub turns off scheduled workflows in a repo with no commits for 60 days; re-enable it on the Actions tab if that happens.

## 4i. Automatic checks and reports (moderation)

Every fit that someone other than its owner can see is checked in the background by Claude (photo and caption), the same way Instagram and TikTok run every upload through an automatic classifier before people report anything. Shirtless men, swimwear and underwear worn as an outfit are allowed. A fit that breaks the rules stays in the feed greyed out, with a short reason such as "Nudity or sexual content"; nobody but its owner can load the photo. Every fit also has a small flag button to report it with a reason; three reports hide it until an admin looks. Admins decide on the back office **Moderation** page (Allow or Remove). Fits set to Just me aren't checked until they're shared.

1. Run `supabase/migrations/20270102000000_moderation.sql` in the SQL Editor. It schedules the `fl-moderate` cron job (every minute) and queues every fit already shared for a check.
2. Redeploy the `ai` function from `main` (it has the new `moderate` action). Keep "Verify JWT" off: the database calls it with its own key (`app_keys` 'moderate').
3. Optional secrets: `MODERATION_DAILY_LIMIT` (checks per person per day, default 100; past it, new fits wait for an admin) and `MODERATION_MODEL` (default: the same Claude model as the rest of the app).

Each check costs about half a cent with the default model. Not included: matching photos against known child-abuse image lists (PhotoDNA and the like) and reporting to NCMEC; look at those before opening the app to the public.

## 4j. Discord notifications

Friday Looks posts news to the Friday Looks Discord server as it happens, one channel for each kind. The database sends them itself (pg_net), so no function needs redeploying.

| Channel | What it gets |
|---|---|
| #new-signups | Launch email sign-ups and For brands leads |
| #access-requests | New accounts waiting to get in, the note they leave, friends who got in straight away with an invite link |
| #moderation | Fits hidden by the automatic check or by 3 reports, every report, owners asking for a review, checks that failed |
| #new-fits | Fits shared with Everyone once they pass the check (name and caption only, never the photo) |
| #daily-stats | Every morning at 9 AM Pacific: new accounts, waiting list, fits, likes, comments, sign-ups, leads, AI calls, reports |
| #top-fits | Friday Top Fits slides (section 4h, GitHub secret `DISCORD_WEBHOOK_URL`) |

1. Run `supabase/migrations/20270103000000_discord.sql` in the SQL Editor. It schedules the `fl-discord-daily` cron job.
2. In Discord, make the five channels. For each: **Edit channel > Integrations > Webhooks > New Webhook > Copy Webhook URL**.
3. In the back office, **Settings > Discord**, paste each URL next to its channel and press Save. A "Connected" message shows up in that channel. **Send test** sends another; on #daily-stats it sends today's numbers.

The webhook addresses are kept in `app_keys` 'discord', which the API never returns. Emails in messages are shortened (al•••@gmail.com), people's own words can't ping anyone or post links, and each channel gets at most 30 messages an hour (the 30th says it's pausing). Leave a channel empty to turn it off.

## 4k. Follows (friends are people who follow each other)

There are no friend requests. Everyone has one button, Follow. Following someone shows you their fits set to Everyone in your feed. When two people follow each other they're friends and see each other's Friends-only fits too. Unfollowing a friend, or removing them as a follower, ends the friendship. Settings > "Let people follow me" turns off new followers (following back is still allowed). Invite links make the two people follow each other.

1. Run `supabase/migrations/20270104000000_followers.sql` in the SQL Editor. It turns every existing friendship into two follows and every waiting request into a follow, so nobody loses a friend. No function needs redeploying.

## 5. Things to know

- **Email:** see 4d. Without it, Supabase's built-in sender only sends a few emails an hour.
- **Who sees what:** fits are Just me, Friends or Public. Friends are people who follow each other; followers who aren't friends see only Public fits. Friends-only fits, their photos, tags and comments are only readable by accepted friends. Private tags and private closet items are never sent to anyone else. Notifications are written by the database, so nobody can fake one.
- **Deleting an account** (Settings > Delete my account) removes the person's photos and every row they own.
- **Free plan limits:** 500 MB database, 1 GB photo storage, 500,000 function calls a month. Free projects pause after a week with no activity. Upgrade to Pro before launch to avoid that.
- **Demo mode:** `app.html?demo` runs the original sample-data demo in the browser, with no account.
