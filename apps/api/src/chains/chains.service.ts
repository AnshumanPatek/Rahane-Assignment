import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, type Model } from 'mongoose';
import { EngineError, yearsToExpiry, type Leg } from '../engine';
import type { LegDto } from '../common/dto/leg.dto';
import { parseChainCsv } from './chain-csv';
import type { UploadChainDto } from './dto/upload-chain.dto';
import { ChainSnapshot, type ChainSnapshotDocument } from './schemas/chain-snapshot.schema';

export interface ChainSummary {
  id: string;
  symbol: string;
  expiry: string;
  spot: number;
  lotSize: number;
  snapshotTime: string;
  rowCount: number;
  fileName?: string;
  createdAt: string;
}

@Injectable()
export class ChainsService {
  constructor(@InjectModel(ChainSnapshot.name) private readonly chains: Model<ChainSnapshot>) {}

  async upload(userId: string, csv: string, meta: UploadChainDto, fileName?: string) {
    const parsed = parseChainCsv(csv);
    if (!parsed.ok) {
      throw new BadRequestException({
        message: `The CSV has ${parsed.errors.length} problem(s); nothing was saved`,
        details: parsed.errors,
      });
    }

    const snapshotTime = new Date(meta.snapshotTime);
    try {
      yearsToExpiry(snapshotTime, parsed.chain.expiry); // rejects a snapshot at/after expiry
    } catch (e) {
      if (e instanceof EngineError) throw new BadRequestException(e.message);
      throw e;
    }

    const doc = await this.chains.create({
      userId,
      symbol: parsed.chain.symbol,
      expiry: parsed.chain.expiry,
      spot: meta.spot,
      lotSize: meta.lotSize,
      snapshotTime,
      fileName,
      rows: parsed.chain.rows,
    });
    return this.toDetail(doc);
  }

  async list(userId: string): Promise<ChainSummary[]> {
    const docs = await this.chains
      .find({ userId }, { rows: 0 })
      .sort({ createdAt: -1 })
      .limit(100)
      .exec();
    // Row counts without loading rows: a second light aggregation keeps the list fast.
    const counts = await this.chains.aggregate<{ _id: unknown; n: number }>([
      { $match: { userId } },
      { $project: { n: { $size: '$rows' } } },
    ]);
    const byId = new Map(counts.map((c) => [String(c._id), c.n]));
    return docs.map((d) => this.toSummary(d, byId.get(String(d._id)) ?? 0));
  }

  /** Loads a chain the user owns, or 404 (never reveals other users' chains). */
  async getOwned(userId: string, id: string): Promise<ChainSnapshotDocument> {
    if (!isValidObjectId(id)) throw new NotFoundException('Chain not found');
    const doc = await this.chains.findOne({ _id: id, userId }).exec();
    if (!doc) throw new NotFoundException('Chain not found');
    return doc;
  }

  /**
   * Turns client legs into engine legs priced at the chain's LTP. Every leg must match
   * a strike + type that exists in the chain.
   */
  priceLegs(chain: ChainSnapshotDocument, legs: LegDto[]): Leg[] {
    return legs.map((l, i) => {
      const row = chain.rows.find((r) => r.strike === l.strike && r.type === l.type);
      if (!row) {
        throw new BadRequestException(`Leg ${i + 1}: ${l.strike} ${l.type} is not in this chain`);
      }
      return { side: l.side, type: l.type, strike: l.strike, lots: l.lots, premium: row.ltp };
    });
  }

  async get(userId: string, id: string) {
    return this.toDetail(await this.getOwned(userId, id));
  }

  private toSummary(
    d: Omit<ChainSnapshot, 'rows'> & { _id: unknown },
    rowCount: number,
  ): ChainSummary {
    return {
      id: String(d._id),
      symbol: d.symbol,
      expiry: d.expiry,
      spot: d.spot,
      lotSize: d.lotSize,
      snapshotTime: d.snapshotTime.toISOString(),
      rowCount,
      fileName: d.fileName,
      createdAt: d.createdAt.toISOString(),
    };
  }

  private toDetail(d: ChainSnapshotDocument) {
    return {
      ...this.toSummary(d, d.rows.length),
      rows: d.rows.map((r) => ({
        strike: r.strike,
        type: r.type,
        ltp: r.ltp,
        bid: r.bid,
        ask: r.ask,
        oi: r.oi,
      })),
    };
  }
}
