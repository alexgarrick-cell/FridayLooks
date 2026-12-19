# Friday Looks

Website and web app for **Friday Looks**, a social fashion app: post a daily outfit photo ("fit check"), tag the clothes you're wearing, and build a digital closet that counts what you wear.

The site is static (GitHub Pages, no build step). The app's backend is [Supabase](https://supabase.com) (accounts, database, private photo storage) plus one server function that calls Claude for the AI features. See [SETUP.md](SETUP.md) for how it is wired up. Open `app.html?demo` for the old sample-data demo that runs entirely in the browser.

## What's here

| Path | What it is |
| --- | --- |
| `index.html` | Marketing homepage that explains the app, with screenshots |
| `brands.html` | "For brands" page pitching sponsored fits and affiliate partnerships, with a partner inquiry form |
| `SETUP.md` | How the Supabase project and Claude API key are set up |
| `admin.html` + `js/admin.js` | Back office (mock): waitlist, brand leads, campaigns, affiliate, Premium, moderation. Not linked from the site and marked noindex, but **not secured**, so keep real data out of it until it has a real login |
| `js/waitlist.js` | Handles the waitlist and brand inquiry forms (Formspree) |
| `app.html` + `app.js` | The web app: sign-in, feed, fit check posting, AI clothing detection, tagging, closet, insights, friends, activity, Premium with AI outfit ideas |
| `js/cloud.js` | Connects the app to Supabase: sign-in, syncing changes, photo uploads, AI calls, weather |
| `js/config.js` | Supabase project address and public key (leave empty for demo mode) |
| `js/vendor/` | Supabase's JavaScript client, saved here so the site has no build step |
| `supabase/migrations/` | The database: tables, privacy rules (row level security), triggers, photo storage rules |
| `supabase/functions/ai/` | Server function that calls Claude to find clothes in photos and build outfits, and deletes accounts |
| `img/` | Sample outfit photos and closet item crops used by the prototype |
| `shots/` | App screenshots shown on the homepage |
| `favicon.svg`, `favicon-32.png`, `apple-touch-icon-180.png` | Logo icons |

## Run it locally

No build step. Serve the folder with any static server, for example:

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000 for the homepage, or http://localhost:8000/app.html for the app.

Fonts load from Google Fonts (Geist), so an internet connection is needed for the intended typography.

## Waitlist and brand inquiry forms

The waitlist (top and bottom of the homepage) and the brand inquiry form on `brands.html` save to the `signups` table in Supabase. Read them in Supabase > Table Editor > signups. Visitors can add entries but can't read them. (Without Supabase they fall back to Formspree via `FORMSPREE_ID` in `js/waitlist.js`, or to the visitor's own browser.)

The back office (`admin.html`) is still a mock with no login and doesn't read these tables.

## AI features

- **Find my clothes:** after you post a fit, the photo goes to Claude (model `claude-opus-5-5`), which lists each piece with a box around it and matches it to your closet when it can. You confirm, pick a different item, add it as new (with an optional crop from the photo as its picture) or dismiss. Nothing is added without your OK, and it can be turned off in Settings.
- **Outfit ideas and week planner (Premium):** Claude builds outfits only from clothes you own, favoring pieces you haven't worn lately, and plans five days around your local forecast (Open-Meteo, after you share your location once).
- Each person gets 40 AI calls a day (change with the `AI_DAILY_LIMIT` secret).

## Ways Friday Looks makes money (mocked in the demo)

All brands and stores here are made up, and no money changes hands. In the real app (Supabase connected), sponsored fits, shop links and the product catalog are switched off until there are real brand and affiliate deals, and Premium is free during early access.

- **Sponsored fits:** brand posts in the friends feed that look like normal fits but are labeled "Sponsored". Tap the bag dots on the photo, the product strip, or "Shop" to open the brand's store (a stand-in page, `#shop-…`). At most one ad per three friend posts; the info button explains why it's shown and lets you hide it.
- **Shoppable tags:** tagged items with a confirmed product show a price and a "Shop it" button that goes through a labeled affiliate link to a fictional store, Rackhouse.
- **Complete the look:** the closet and each item page suggest pieces from categories you own least of, mixing up to two sponsored picks with affiliate picks.
- **Premium** (`#premium`, $3.99/month or $29.99/year in the mock): unlimited closet (the free plan holds 50 items), outfit ideas from your own closet, a weekly planner by forecast, and no ads. The trial button only flips a flag in the browser.
