import { parseChainCsv } from './chain-csv';

const HEADER = 'symbol,expiry,strike,type,ltp,bid,ask,oi';

describe('parseChainCsv', () => {
  it('parses a valid chain and sorts it by strike then type', () => {
    const csv = [
      HEADER,
      'NIFTY,2026-12-29,24100,PE,180.5,180,181,1200',
      'NIFTY,2026-12-29,24000,CE,210,209.5,210.5,5000',
      'NIFTY,2026-12-29,24000,PE,150,149.5,150.5,4000',
    ].join('\n');
    const res = parseChainCsv(csv);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.chain.symbol).toBe('NIFTY');
    expect(res.chain.expiry).toBe('2026-12-29');
    expect(res.chain.rows.map((r) => `${r.strike}${r.type}`)).toEqual([
      '24000CE',
      '24000PE',
      '24100PE',
    ]);
  });

  it('rejects bid above ask, negative prices and duplicate strike + type, naming the line', () => {
    const csv = [
      HEADER,
      'NIFTY,2026-12-29,24000,CE,210,212,211,5000', // line 2: bid > ask
      'NIFTY,2026-12-29,24100,CE,-5,1,2,100', // line 3: negative ltp
      'NIFTY,2026-12-29,24200,PE,90,89,91,100', // line 4: fine
      'NIFTY,2026-12-29,24200,PE,95,94,96,100', // line 5: duplicate of line 4
    ].join('\n');
    const res = parseChainCsv(csv);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.errors).toEqual([
      expect.objectContaining({
        row: 2,
        field: 'bid',
        message: expect.stringMatching(/above ask/),
      }),
      expect.objectContaining({ row: 3, field: 'ltp', message: expect.stringMatching(/negative/) }),
      expect.objectContaining({
        row: 5,
        field: 'strike',
        message: expect.stringMatching(/line 4/),
      }),
    ]);
  });

  it('rejects a wrong header', () => {
    const res = parseChainCsv('symbol,expiry,strike,type,price\nNIFTY,2026-12-29,24000,CE,1');
    expect(res.ok).toBe(false);
  });

  it('rejects mixed expiries and bad types', () => {
    const csv = [
      HEADER,
      'NIFTY,2026-12-29,24000,CE,210,209,211,5000',
      'NIFTY,2027-01-05,24000,PE,150,149,151,4000',
      'NIFTY,2026-12-29,24100,XX,150,149,151,4000',
    ].join('\n');
    const res = parseChainCsv(csv);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.errors.map((e) => [e.row, e.field])).toEqual([
      [3, 'expiry'],
      [4, 'type'],
    ]);
  });
});
