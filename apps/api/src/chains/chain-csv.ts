import { parse } from 'csv-parse/sync';
import type { OptionType } from '../engine';

/**
 * Parsing and validating an uploaded option chain CSV.
 * Pure function (no NestJS, no database) so it is easy to unit test.
 */

export const CHAIN_COLUMNS = [
  'symbol',
  'expiry',
  'strike',
  'type',
  'ltp',
  'bid',
  'ask',
  'oi',
] as const;
export const MAX_CHAIN_ROWS = 2000;

export interface ChainRow {
  strike: number;
  type: OptionType;
  ltp: number;
  bid: number;
  ask: number;
  oi: number;
}

export interface ParsedChain {
  symbol: string;
  expiry: string;
  rows: ChainRow[];
}

/** One problem in the file. `row` is the line number in the CSV (the header is line 1). */
export interface RowError {
  row: number;
  field?: string;
  value?: string;
  message: string;
}

export type ParseResult = { ok: true; chain: ParsedChain } | { ok: false; errors: RowError[] };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// A plain decimal number: no exponents, hex, "Infinity" or thousands separators.
const NUMBER_RE = /^-?\d+(\.\d+)?$/;

export function parseChainCsv(text: string): ParseResult {
  let records: Array<{ record: string[]; info: { lines: number } }>;
  try {
    records = parse(text.replace(/^\uFEFF/, ''), {
      info: true,
      skip_empty_lines: true,
      trim: true,
      relax_column_count: true,
    }) as unknown as Array<{ record: string[]; info: { lines: number } }>;
  } catch (e) {
    return {
      ok: false,
      errors: [{ row: 0, message: `Could not read the CSV: ${(e as Error).message}` }],
    };
  }

  const header = records[0];
  if (!header) return { ok: false, errors: [{ row: 1, message: 'The file is empty' }] };

  const got = header.record.map((h) => h.toLowerCase());
  if (got.length !== CHAIN_COLUMNS.length || CHAIN_COLUMNS.some((c, i) => got[i] !== c)) {
    return {
      ok: false,
      errors: [
        {
          row: header.info.lines,
          message: `Header must be exactly "${CHAIN_COLUMNS.join(',')}", got "${header.record.join(',')}"`,
        },
      ],
    };
  }

  const data = records.slice(1);
  if (data.length === 0)
    return { ok: false, errors: [{ row: 2, message: 'The file has no data rows' }] };
  if (data.length > MAX_CHAIN_ROWS) {
    return {
      ok: false,
      errors: [{ row: 0, message: `Too many rows: ${data.length} (max ${MAX_CHAIN_ROWS})` }],
    };
  }

  const errors: RowError[] = [];
  const rows: ChainRow[] = [];
  const seen = new Map<string, number>(); // "strike|type" → line it first appeared on
  let symbol: string | undefined;
  let expiry: string | undefined;

  for (const { record, info } of data) {
    const line = info.lines;
    const rowErrors: RowError[] = [];
    const err = (field: string, value: string | undefined, message: string) =>
      rowErrors.push({ row: line, field, value: value ?? '', message });

    if (record.length !== CHAIN_COLUMNS.length) {
      errors.push({
        row: line,
        message: `Expected ${CHAIN_COLUMNS.length} columns, got ${record.length}`,
      });
      continue;
    }
    const [rawSymbol, rawExpiry, rawStrike, rawType, rawLtp, rawBid, rawAsk, rawOi] = record as [
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
    ];

    // symbol and expiry: one chain = one underlying and one expiry.
    if (!rawSymbol) err('symbol', rawSymbol, 'Symbol is empty');
    else if (symbol === undefined) symbol = rawSymbol.toUpperCase();
    else if (rawSymbol.toUpperCase() !== symbol)
      err('symbol', rawSymbol, `All rows must have the same symbol (${symbol})`);

    if (!DATE_RE.test(rawExpiry) || Number.isNaN(Date.parse(`${rawExpiry}T00:00:00Z`))) {
      err('expiry', rawExpiry, 'Expiry must be a date in YYYY-MM-DD format');
    } else if (expiry === undefined) expiry = rawExpiry;
    else if (rawExpiry !== expiry)
      err('expiry', rawExpiry, `All rows must have the same expiry (${expiry})`);

    const type = rawType.toUpperCase();
    if (type !== 'CE' && type !== 'PE') err('type', rawType, 'Type must be CE or PE');

    const num = (field: string, raw: string): number | undefined => {
      if (!NUMBER_RE.test(raw)) {
        err(field, raw, `${field} must be a number`);
        return undefined;
      }
      const v = Number(raw);
      if (v < 0) {
        err(field, raw, `${field} cannot be negative`);
        return undefined;
      }
      return v;
    };
    const strike = num('strike', rawStrike);
    const ltp = num('ltp', rawLtp);
    const bid = num('bid', rawBid);
    const ask = num('ask', rawAsk);
    const oi = num('oi', rawOi);

    if (strike === 0) err('strike', rawStrike, 'Strike must be greater than 0');
    if (oi !== undefined && !Number.isInteger(oi))
      err('oi', rawOi, 'Open interest must be a whole number');
    if (bid !== undefined && ask !== undefined && bid > ask) {
      err('bid', rawBid, `Bid (${rawBid}) is above ask (${rawAsk})`);
    }

    if (strike !== undefined && (type === 'CE' || type === 'PE')) {
      const key = `${strike}|${type}`;
      const first = seen.get(key);
      if (first !== undefined) {
        err('strike', rawStrike, `Duplicate ${strike} ${type}: already on line ${first}`);
      } else {
        seen.set(key, line);
      }
    }

    if (rowErrors.length > 0) {
      errors.push(...rowErrors);
      continue;
    }
    rows.push({
      strike: strike!,
      type: type as OptionType,
      ltp: ltp!,
      bid: bid!,
      ask: ask!,
      oi: oi!,
    });
  }

  if (errors.length > 0) return { ok: false, errors };
  rows.sort((a, b) => a.strike - b.strike || a.type.localeCompare(b.type));
  return { ok: true, chain: { symbol: symbol!, expiry: expiry!, rows } };
}
