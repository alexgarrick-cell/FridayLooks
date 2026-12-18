# Friday Looks

Prototype website for **Friday Looks**, a social fashion app concept: post a daily outfit photo ("fit check"), tag the clothes you're wearing, and build a digital closet that counts what you wear.

This is a static mock. There is no backend; all data in the app is demo data kept in the browser.

## What's here

| Path | What it is |
| --- | --- |
| `index.html` | Marketing homepage that explains the app, with screenshots |
| `app.html` + `app.js` | Clickable web app prototype (feed, fit check posting, tagging, closet, insights) |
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
