# CLAUDE.md

Car deal analyzer for buyers in Brazil. Static site, vanilla ES modules, no dependencies, no build step.

## Commands
- `npm test`: unit tests (`node --test`). Run after any change to `src/deal.js`.
- `npm run dev`: local static server.

## Conventions
- All math lives in `src/deal.js` as pure functions. Keep it DOM-free and covered by `test/deal.test.js`.
- Money is BRL as plain numbers. Rates are monthly decimals (`0.01` = 1% a.m.). Convert annual rates with `annualToMonthly`.
- UI text is pt-BR. Code, comments and commits are English.
- Each model has a "difference to pay" (price − trade-in). Express negotiation targets in that unit, not as separate price/trade-in numbers.
- App state goes in the URL hash only. Don't add analytics, and don't send deal data to any server without explicit opt-in (LGPD).

## Domain notes
- Dealer trade-in offers usually land at 80–92% of FIPE. 85–92% is "fair".
- "Taxa zero" financing is worth the gap between the financed amount and the present value of the installments at the buyer's opportunity rate. A cash discount above that beats it.
- Always ask for the CET in writing. TAC, IOF and prestamista insurance often hide inside "0%" offers.

## Next steps (see README roadmap)
1. FIPE lookup: a public FIPE API. Verify the current endpoint before using it, and cache responses.
2. Quote reader: paste a WhatsApp text or photo → LLM extracts fields → prefill the form.
