# Part B: Review of the AI-written fills / P&L code

The code under review is copied verbatim into
[`apps/api/src/review/ai-pnl.original.ts`](apps/api/src/review/ai-pnl.original.ts). **Line numbers below refer to
that file.**

Supporting files:

- [`ai-pnl.fixed.ts`](apps/api/src/review/ai-pnl.fixed.ts): a corrected version, with each fix tagged by its bug
  number.
- [`ai-pnl.spec.ts`](apps/api/src/review/ai-pnl.spec.ts): tests that pass on the fix and demonstrate the bugs in the
  original. They run with `npm test`.

---

## 1. What the code is trying to do (for a new junior developer)

At the end of the day the broker sends us a list of **fills**: every trade that actually executed. Each fill says
which contract (e.g. `NIFTY 29DEC 24000 CE`), whether we bought or sold, how many lots, the price per unit and the
time. The desk wants three numbers per day:

- **Position per contract.** How many units we still hold (positive = long, negative = short) and what they cost us
  on average.
- **Realised P&L.** Profit already locked in by closing trades: sell what we bought, or buy back what we sold.
- **Unrealised P&L.** Profit or loss on what is still open, marking each open position at the current last traded
  price (LTP).

Then it subtracts **charges** (brokerage and taxes) to get the day's net.

`buildPositions` walks through the fills, keeping a running position per symbol. A fill in the same direction as
the position (or into a flat position) _adds_ to it and updates the average cost. A fill in the opposite direction
_reduces_ it and books realised P&L on the closed quantity. `dayPnl` sums realised P&L, marks the open quantity to
the LTP for unrealised P&L, adds brokerage and STT per fill, and returns rounded totals.

The idea is right. The arithmetic is wrong in many places, and most of the errors make the day look **better** than
it was.

---

## 2. Problems found

| #   | Line(s) | Problem                                                                                |
| --- | ------- | -------------------------------------------------------------------------------------- |
| 1   | 32      | Average price is a simple average of two prices, and halves the cost on the first fill |
| 2   | 37      | Realised P&L assumes every position is long, so short trades get the wrong sign        |
| 3   | 36–38   | A fill that flips the position keeps the old average price                             |
| 4   | 30–33   | Average price is not reset when a position goes flat                                   |
| 5   | 25      | Fills are not sorted by time                                                           |
| 6   | 53      | A missing LTP produces `NaN`, even for closed positions                                |
| 7   | 18, 26  | One hard-coded lot size (75) for every symbol and date                                 |
| 8   | 57      | Turnover leaves out the lot size                                                       |
| 9   | 59      | STT is charged on buys as well as sells                                                |
| 10  | 56–60   | Most statutory charges are missing                                                     |
| 11  | 58      | Brokerage is charged per fill, not per order                                           |
| 12  | 46      | Positions carried in from previous days are ignored                                    |
| 13  | 53      | Positions in expired contracts are not settled at intrinsic value                      |
| 14  | 25–28   | No input validation                                                                    |
| 15  | 62–67   | Each figure is rounded separately, so they don't add up                                |

### #1. The average price is wrong, and halves the cost on the first fill (line 32)

```ts
pos.avgPrice = (pos.avgPrice + f.price) / 2;
```

- **Why it is wrong.** The cost basis of an options position is the **quantity-weighted** average premium:
  `(oldAvg × |oldQty| + price × qty) / |newQty|`. This line averages two _prices_ and ignores quantities. It is even
  worse on the first fill: a new position starts with `avgPrice: 0`, so buying at ₹100 records a cost of
  **(0 + 100) / 2 = ₹50**. Every subsequent unrealised and realised number is measured from that wrong cost.
- **What the trader sees.**
  - Every long option shows a **phantom profit** the moment it is bought. 1 lot at ₹100 with the LTP still ₹100
    shows **+₹3,750** unrealised.
  - Every short shows a phantom loss of the same size.
  - Adding to a position (1 lot at ₹100, then 3 lots at ₹200) shows a cost of ₹125 instead of ₹175, so a position
    under water looks profitable.
  - Risk looks smaller than it is, and a losing day can show as a winning one.

### #2. Realised P&L assumes every position is long (line 37)

```ts
pos.realised += (f.price - pos.avgPrice) * closing;
```

- **Why it is wrong.** `(exit − entry)` is only right when closing a **long**. Closing a **short** means buying back
  what you sold: the profit is `(entry − exit)`. Selling a call at ₹100 and buying it back at ₹150 loses ₹50 per
  unit; this line books **+₹50**. With bug #1 the entry is ₹50, so it books **+₹100** per unit, or **+₹7,500** on one
  lot. The fix multiplies by the sign of the open position.
- **What the trader sees.** **Every losing short trade is reported as a winning one**, and every winning short as a
  loss. For an option seller, whose risk is the largest, the realised P&L shows the opposite of what happened.

### #3. A position flip keeps the old average (lines 36–38)

- **Why it is wrong.** If you are long 1 lot and sell 3 lots, 1 lot closes and **2 lots open short at this fill's
  price**. The code books realised P&L on the 1 closed lot (correct), then sets `qty` to −2 lots but leaves `avgPrice`
  at the old **long** entry price. The new short is now valued from a price it never traded at.
- **What the trader sees.** After any reversal, the unrealised P&L of the new position is wrong by
  `(new price − old avg) × qty`. A short opened high can look like a loss, or a loss can look like a profit.

### #4. The average is not reset when a position goes flat (lines 30–33)

- **Why it is wrong.** When a position is closed exactly, `qty` becomes 0 but `avgPrice` keeps the old value. The
  next opening fill takes the `pos.qty === 0` branch and averages with that **stale** price: (old cost + new price)
  / 2.
- **What the trader sees.** If they trade the same contract in and out during the day, the second trade's cost
  basis, and so its P&L, is contaminated by the first. Day traders, who re-enter the most, are hit hardest.

### #5. Fills are not sorted by time (line 25)

- **Why it is wrong.** Position logic is order-dependent: the same buy and sell give a long closed for a profit in one
  order, and a short opened then covered in the other. Broker APIs page and batch fills, and partial fills can
  arrive out of order, so the input order is not guaranteed. The `time` field also carries an offset
  (`+05:30`, or `Z` from some APIs), so it has to be **parsed** to an instant before sorting. Sorting the strings
  would be wrong across offsets.
- **What the trader sees.** P&L that changes from one refresh to the next with no new trades. Closing trades appear
  as new opposite positions ("I'm short? I never sold that").

### #6. A missing LTP produces `NaN`, even for closed positions (line 53)

```ts
unrealised += (ltp[p.symbol] - p.avgPrice) * p.qty;
```

- **Why it is wrong.**
  - If the LTP map has no entry for a symbol (an illiquid strike with no trade, a feed gap, a symbol spelled
    differently), `undefined − number` is `NaN`, and `NaN` poisons the whole sum.
  - The loop also runs for **flat** positions (qty 0), and `NaN × 0` is still `NaN`. So one closed contract without
    an LTP wipes out the entire day's unrealised P&L and total.
  - `Math.round(NaN)` is `NaN`, and `JSON.stringify` turns `NaN` into `null`, which many UIs render as **₹0**.
  - An LTP of 0 (a bad tick) is not caught either: it marks longs at a total loss and shorts at full profit.
- **What the trader sees.** A blank, `NaN` or **₹0** day P&L, or a wildly wrong one from a bad tick, with no error
  telling them the price is missing.

### #7. One hard-coded lot size for every symbol and date (lines 18 and 26)

- **Why it is wrong.** Lot size is a property of each contract, and NSE revises it. NIFTY is 65 since January 2026
  (it was 75), and BANKNIFTY is 30 (it was 35). The fills include BANKNIFTY (see the comment on `symbol`), yet
  everything is multiplied by 75. The lot size must come from the contract master by symbol and expiry, not from a
  constant.
- **What the trader sees.**
  - Every quantity and rupee figure is wrong by a constant factor: NIFTY is overstated by 75/65 (≈ 15%), and
    BANKNIFTY by 75/30 (2.5×).
  - Position sizes on screen do not match the broker's.
  - Risk and P&L are both misstated, so limits based on them are wrong.

### #8. Turnover leaves out the lot size (line 57)

```ts
const turnover = f.price * f.lots;
```

- **Why it is wrong.** Premium turnover is `price × units` = `price × lots × lot size`. This uses lots only, so
  turnover, and every charge proportional to it, is **75× too small**.
- **What the trader sees.** STT and other turnover charges come out almost zero, so net P&L is overstated. Charges
  matter most for frequent option traders, who are the ones this tool is for.

### #9. STT is charged on buys as well as sells (line 59)

- **Why it is wrong.** In India, STT on options is levied on the **sell side** premium only (both opening sells and
  closing sells), not on buys. There is also STT on the intrinsic value when an in-the-money option is exercised at
  expiry. The rate is illustrative here, but the side is structurally wrong.
- **What the trader sees.** Charges are wrong in both directions: overstated for buy-heavy days and missing the
  exercise STT at expiry, which can be a surprisingly large number on a deep ITM long held to expiry.

### #10. Most statutory charges are missing (lines 56–60)

- **Why it is wrong.** Real F&O charges also include:
  - exchange transaction charges (a percentage of premium turnover);
  - the SEBI turnover fee;
  - stamp duty (buy side);
  - **18% GST** on brokerage plus exchange and SEBI charges.
- **What the trader sees.** Net P&L is consistently a little better than the contract note. Over a month of active
  trading, that difference can decide whether the trader was profitable.

### #11. Brokerage is charged per fill, not per order (line 58)

- **Why it is wrong.** Flat-fee brokers charge ₹20 per **executed order**. One order often fills in several pieces
  (partial fills), and each piece is a separate `Fill`. `Fill` has no `orderId`, so the code cannot group them and
  charges ₹20 per fill.
- **What the trader sees.** An order filled in five parts is charged ₹100 instead of ₹20. Charges are overstated, in
  the opposite direction from #8–#10, so the net error depends on the day and is hard to spot.

### #12. Positions carried in from previous days are ignored (line 46)

- **Why it is wrong.** `buildPositions` always starts from zero, but a desk usually holds overnight positions. Closing
  an overnight long today is processed as **opening a new short**. A correct day P&L also marks carried positions
  from **yesterday's close**, not from their original cost.
- **What the trader sees.** Positions that do not exist (a short they never sold), unrealised P&L on them, and no
  P&L at all for the overnight book, which is often where the day's biggest move happens.

### #13. Expired contracts are not settled at intrinsic value (line 53)

- **Why it is wrong.** Index options are **cash settled** at expiry: an open position at expiry is worth its intrinsic
  value at the settlement price, not the last traded price. On expiry day the LTP of a far-OTM option can be stale,
  and after expiry there is no LTP at all (see #6).
- **What the trader sees.** On expiry day, P&L on positions held to expiry can differ from the final settlement and
  the contract note.

### #14. No input validation (lines 25–28)

- **Why it is wrong.** Negative or fractional `lots`, a negative `price`, an unknown `side` (anything except `'BUY'`
  is treated as a sell), duplicate fill ids (a retried API page) and unparseable times are all accepted silently.
- **What the trader sees.** A duplicated page of fills doubles positions and P&L, and a typo in `side` turns a buy
  into a sell.

### #15. Each figure is rounded separately, so they don't add up (lines 62–67)

- **Why it is wrong.** `total` is computed unrounded and rounded on its own, while the parts are each rounded to
  whole rupees. The displayed `realised + unrealised − charges` can differ from the displayed `total` by ₹1–2, and the
  paise are lost.
- **What the trader sees.** Numbers that do not reconcile with each other or with the contract note. This is minor,
  but it erodes trust and creates support tickets.

---

## 3. Ranking: most to least dangerous

| Rank | #                              | Why it ranks here                                                                                                                       |
| ---- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | **#1 Average price**           | Wrong for **every** position from its **first** fill. Corrupts both realised and unrealised P&L. Silent and plausible-looking.          |
| 2    | #2 Short P&L sign              | Turns every losing short into a gain: the "losing day looks like a winning day" failure for option sellers, who carry the largest risk. |
| 3    | #7 Hard-coded lot size         | Every rupee figure and position size is wrong by 15% to 2.5×, so risk limits are miscalculated.                                         |
| 4    | #12 Carried positions ignored  | Shows positions that don't exist and misses the overnight book entirely.                                                                |
| 5    | #6 Missing LTP → NaN / ₹0      | Can blank or zero the whole P&L. Visible, but it hides the real number when it matters.                                                 |
| 6    | #3 Flip keeps old average      | Wrong unrealised P&L after every reversal.                                                                                              |
| 7    | #5 No time sort                | Order-dependent results and phantom positions. Depends on the broker's API behaviour.                                                   |
| 8    | #4 Average not reset when flat | Corrupts re-entries during the day.                                                                                                     |
| 9    | #8 Turnover without lot size   | Charges 75× too small, so net P&L is overstated.                                                                                        |
| 10   | #9 STT side and exercise STT   | Charges wrong; the exercise STT can be large at expiry.                                                                                 |
| 11   | #10 Missing charges            | Net P&L systematically a bit too high.                                                                                                  |
| 12   | #13 Expiry settlement          | Affects expiry day only.                                                                                                                |
| 13   | #11 Brokerage per fill         | Overstates charges a little.                                                                                                            |
| 14   | #14 Input validation           | Depends on bad input arriving.                                                                                                          |
| 15   | #15 Rounding                   | Cosmetic, but the numbers don't reconcile.                                                                                              |

**Why #1 is the most dangerous.**

- **Universal.** Every position, for every trader, from the very first fill. It needs no unusual input, no shorts and
  no reversal.
- **The foundation.** Average cost is what both realised and unrealised P&L are measured against. Fixing #2, #3 or #4
  still gives wrong numbers while #1 is present.
- **Silent and believable.** A ₹100 option bought "at ₹50" produces neat, plausible figures. Nothing crashes and
  nothing looks like `NaN`. It tells a long-option trader they are up the moment they trade, which encourages
  bigger positions exactly when the real P&L is flat or negative.

For a desk that mainly **sells** options, #2 is equally damaging and could fairly be ranked first.

---

## 4. A unit test that catches the most dangerous problem

From [`ai-pnl.spec.ts`](apps/api/src/review/ai-pnl.spec.ts). The same assertions run against the fixed code (and
pass) and against the original with Jest's `test.failing`, which only passes if the assertions **fail**. That proves
this test would have caught the bug.

```ts
/** Bug #1: average price. Buy at 100 with LTP still 100 → no profit or loss. */
function averagePriceTest({ lot, dayPnl, buildPositions }: Impl) {
  const buy100 = {
    id: '1',
    symbol: SYM,
    side: 'BUY' as const,
    lots: 1,
    price: 100,
    time: T('09:20'),
  };
  expect(dayPnl([buy100], { [SYM]: 100 }).unrealised).toBe(0); // original: (100 − 50) × 75 = +3,750

  // Add 3 lots at 200: average = (1×100 + 3×200) / 4 = 175, not (50 + 200) / 2 = 125.
  const buy200 = { ...buy100, id: '2', lots: 3, price: 200, time: T('09:25') };
  const pos = buildPositions([buy100, buy200]).get(SYM)!;
  expect(pos.qty).toBe(4 * lot);
  expect(pos.avgPrice).toBe(175);
}

describe('Part B, most dangerous bug: average price', () => {
  it('fixed code: cost basis is the quantity-weighted average', () => averagePriceTest(FIXED));
  test.failing('original AI code fails this test (shows a phantom profit)', () =>
    averagePriceTest(ORIGINAL),
  );
});
```

The first assertion is the simplest possible invariant: **buying something and marking it at the price you paid must
show zero P&L.** It fails on the original with +₹3,750. The same file has tests for #2, #3, #5, #6, #8/#9/#11 and #15.

---

## 5. Did I use AI for this part, and did it find everything?

> **To complete honestly before submitting.**
>
> This review was drafted with Claude (an AI assistant) as part of the same session that built the app. It found
> the bugs listed above.
>
> _Add here, in your own words:_
>
> - _which bugs you found yourself before or without the AI;_
> - _which ones you verified by running `ai-pnl.spec.ts` or by working an example by hand;_
> - _anything you think it missed, got wrong or over-ranked, or whether you agree with its ranking;_
> - _whether you checked the Indian charges facts (STT side, lot sizes) against a broker's charges page or the NSE
>   circular._
