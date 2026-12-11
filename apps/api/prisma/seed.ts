/**
 * Idempotent demo seed, run on every container start (after migrations):
 *   - demo user  demo@optionlens.dev / Demo@12345
 *   - the sample NIFTY chain (sample-data/nifty-2026-12-29.csv) in MongoDB
 *   - one saved iron condor built from that chain
 * Running it twice changes nothing.
 */
import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { parseChainCsv } from '../src/chains/chain-csv';
import { ChainSnapshot, ChainSnapshotSchema } from '../src/chains/schemas/chain-snapshot.schema';
import { PrismaClient } from '../src/generated/prisma/client';

export const DEMO_EMAIL = 'demo@optionlens.dev';
export const DEMO_PASSWORD = 'Demo@12345';
const SAMPLE_META = {
  spot: 26080.45,
  lotSize: 65,
  snapshotTime: new Date('2026-12-11T10:30:00+05:30'),
};

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  const mongoUri = process.env.MONGODB_URI;
  if (!databaseUrl || !mongoUri) throw new Error('DATABASE_URL and MONGODB_URI are required');

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
  await mongoose.connect(mongoUri);
  const Chains = mongoose.model(ChainSnapshot.name, ChainSnapshotSchema);

  try {
    const user = await prisma.user.upsert({
      where: { email: DEMO_EMAIL },
      update: {},
      create: { email: DEMO_EMAIL, passwordHash: await bcrypt.hash(DEMO_PASSWORD, 12) },
    });

    let chain = await Chains.findOne({ userId: user.id, fileName: 'nifty-2026-12-29.csv' });
    if (!chain) {
      const csvPath =
        process.env.SAMPLE_CHAIN_PATH ??
        join(process.cwd(), '..', '..', 'sample-data', 'nifty-2026-12-29.csv'); // run from apps/api
      const parsed = parseChainCsv(readFileSync(csvPath, 'utf8'));
      if (!parsed.ok) throw new Error(`Sample chain is invalid: ${JSON.stringify(parsed.errors)}`);
      chain = await Chains.create({
        userId: user.id,
        symbol: parsed.chain.symbol,
        expiry: parsed.chain.expiry,
        ...SAMPLE_META,
        fileName: 'nifty-2026-12-29.csv',
        rows: parsed.chain.rows,
      });
      console.log(`Seeded sample chain ${String(chain._id)} (${parsed.chain.rows.length} rows)`);
    }

    const chainId = String(chain._id);
    const existing = await prisma.strategy.count({ where: { userId: user.id, chainId } });
    if (existing === 0) {
      const ltp = (strike: number, type: 'CE' | 'PE') => {
        const row = chain.rows.find((r) => r.strike === strike && r.type === type);
        if (!row) throw new Error(`Sample chain has no ${strike} ${type}`);
        return row.ltp;
      };
      const legs = [
        { side: 'BUY', type: 'PE', strike: 25600 },
        { side: 'SELL', type: 'PE', strike: 25800 },
        { side: 'SELL', type: 'CE', strike: 26300 },
        { side: 'BUY', type: 'CE', strike: 26500 },
      ] as const;
      await prisma.strategy.create({
        data: {
          userId: user.id,
          name: 'Demo iron condor 25600/25800/26300/26500',
          chainId,
          legs: {
            create: legs.map((l, position) => ({
              ...l,
              position,
              lots: 1,
              premium: ltp(l.strike, l.type),
            })),
          },
        },
      });
      console.log('Seeded demo iron condor');
    }
    console.log(`Seed complete. Demo login: ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
  } finally {
    await prisma.$disconnect();
    await mongoose.disconnect();
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
