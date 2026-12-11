
# AI usage

> **Fill this in honestly before submitting.** The brief asks for the 3–5 most useful prompts and at least one place
> where the AI was wrong, how you noticed and how you fixed it. Using AI is allowed and not penalised; honesty is
> scored.

## Tools used

- Claude Code (Claude Opus): scaffolding, engine, API, web app, tests, README and the REVIEW.md draft.
- _Add any others (ChatGPT, Copilot, Cursor, …)._

## Most useful prompts

1. _Prompt 1: e.g. the first prompt with the two PDFs and the plan you agreed (scope, Gemini, the slider
   nice-to-have)._
2. _Prompt 2:_
3. _Prompt 3:_
4. _(optional)_
5. _(optional)_

## Where the AI was wrong, how I noticed, how I fixed it

These are real corrections that happened while building the app. Keep the ones you verified yourself, and add your
own.

- **The "P&L today converges to expiry" test was wrong.** The first version expected the today curve to equal the
  expiry payoff everywhere about 1.4 minutes before expiry. It failed by ₹105 at the 24000 strike. The reason: right
  at the strike an option still has time value proportional to σ·√T·S, which is about ₹2 per unit even with
  0.001 days left. The test was changed to compare only points at least ₹50 away from a strike.
  (`payoff.test.ts`)
- **The chart range was too wide.** The first grid was ±12% around spot (≈ 23,000–29,200 for NIFTY). That squashed
  an iron condor into a few pixels, which was visible in the first screenshot. It was changed to the strikes,
  spot and breakevens span padded by half its width, with a minimum of 3% of spot. (`pnl-today.ts`)
- **The lot size was stale.** The first tests used NIFTY lot size 75, the number in the Part B code. A web search
  showed NSE cut it to 65 from January 2026 (circular NSE/FAOP/70616). Tests and sample data were changed to 65.
- **Next.js 16 conventions.** Middleware is now called `proxy.ts` and route `params` are Promises. This was checked
  against the docs bundled in `node_modules/next/dist/docs` rather than written from memory.
- _Add your own: for example, check a Greek by hand against the app and note any mismatch, or record a Gemini output
  that broke a rule (this is also needed for ANSWERS.md Q3)._

## What I checked myself

- _e.g. worked the bull call spread in the README by hand; ran `npm test`; uploaded `bad-chain.csv`; compared one
  leg's delta with an online Black–Scholes calculator; …_
