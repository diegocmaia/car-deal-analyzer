# Car Deal Analyzer

Dealers split a car deal into three numbers (new car price, trade-in value, financing terms), so buyers can't see what they actually pay. This tool combines them into one number and gives the buyer targets and a script for the negotiation.

**What it shows**

- **The difference you pay** on top of your used car, both in nominal terms and in today's money.
- **The trade-in offer as a % of FIPE**, rated against a realistic dealer range (85–92%), plus how much you leave on the table if you accept.
- **What the financing is worth to you.** Any cash discount above that amount beats the "taxa zero" offer.
- **A negotiation ladder** (opening ask, target, walk-away), expressed as the difference to pay.
- **A pt-BR script** for the dealer, with a copy button.

Inputs are kept in the URL hash. They stay in the browser (never sent to a server), and a deal can be bookmarked.

## Run

No build step and no dependencies.

```bash
npm run dev     # serves the folder (npx serve)
npm test        # node --test, Node 20+
```

Or open `index.html` through any static server. ES modules don't load from `file://`.

## Deploy

GitHub Pages: Settings → Pages → Deploy from branch → `main` / root.

## Structure

```
index.html          UI shell (pt-BR)
src/deal.js         pure deal math, no DOM, fully tested
src/app.js          form ↔ URL hash ↔ render
src/styles.css
test/deal.test.js
```

## Roadmap

1. **FIPE lookup.** Fetch the used car's value by brand/model/year or FIPE code instead of typing it.
2. **Quote reader.** Paste a dealer's WhatsApp message or a photo of the proposal; an LLM extracts the numbers and flags hidden costs (TAC, prestamista insurance, accessory bundles).
3. **Crowdsourced real prices.** Anonymous reports of closed deals and trade-ins, by model and city.
4. **Reverse auction.** Dealers and instant-offer buyers bid separately on the new car and the trade-in.

The tool supports negotiation. It is not financial advice.
