# Friday Looks

Prototype website for **Friday Looks**, a social fashion app concept: post a daily outfit photo ("fit check"), tag the clothes you're wearing, and build a digital closet that counts what you wear.

This is a static mock. There is no backend; all data in the app is demo data kept in the browser.

## What's here

| Path | What it is |
| --- | --- |
| `index.html` | Marketing homepage that explains the app, with screenshots |
| `brands.html` | "For brands" page pitching sponsored fits and affiliate partnerships, with a partner inquiry form |
| `admin.html` + `js/admin.js` | Back office (mock): waitlist, brand leads, campaigns, affiliate, Premium, moderation. Not linked from the site and marked noindex, but **not secured**, so keep real data out of it until it has a real login |
| `js/waitlist.js` | Handles the waitlist and brand inquiry forms (Formspree) |
| `app.html` + `app.js` | Clickable web app prototype (feed, fit check posting, tagging, closet, insights, plus the money-making mockups below) |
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

The waitlist (top and bottom of the homepage) and the brand inquiry form on `brands.html` send to [Formspree](https://formspree.io). To start collecting signups, create a free Formspree form and paste its id (the part after `/f/` in its endpoint) into `FORMSPREE_ID` at the top of `js/waitlist.js`. Until then, submissions are only saved in the visitor's own browser (localStorage) and nothing is sent.
## Ways Friday Looks makes money (mocked in the app)

All brands and stores here are made up, and no money changes hands.

- **Sponsored fits:** brand posts in the friends feed that look like normal fits but are labeled "Sponsored". Tap the bag dots on the photo, the product strip, or "Shop" to open the brand's store (a stand-in page, `#shop-…`). At most one ad per three friend posts; the info button explains why it's shown and lets you hide it.
- **Shoppable tags:** tagged items with a confirmed product show a price and a "Shop it" button that goes through a labeled affiliate link to a fictional store, Rackhouse.
- **Complete the look:** the closet and each item page suggest pieces from categories you own least of, mixing up to two sponsored picks with affiliate picks.
- **Premium** (`#premium`, $3.99/month or $29.99/year in the mock): unlimited closet (the free plan holds 50 items), outfit ideas from your own closet, a weekly planner by forecast, and no ads. The trial button only flips a flag in the browser.
