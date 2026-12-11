import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, type Model } from 'mongoose';
import { ChainsService } from '../chains/chains.service';
import { AppConfig } from '../config/app-config.service';
import { analyzeStrategy } from '../engine';
import { toAnalysisResponse } from './analysis.mapper';
import type { AnalysisResponse } from './analysis.types';
import type { AnalyzeDto } from './dto/analyze.dto';
import { ResultSnapshot, type ResultSnapshotDocument } from './schemas/result-snapshot.schema';

/**
 * Glue between HTTP and the engine: loads the chain, prices the legs from it, calls
 * the pure engine and stores the result. No pricing logic lives here.
 */
@Injectable()
export class AnalysisService {
  constructor(
    private readonly chains: ChainsService,
    private readonly config: AppConfig,
    @InjectModel(ResultSnapshot.name) private readonly results: Model<ResultSnapshot>,
  ) {}

  async analyze(userId: string, dto: AnalyzeDto): Promise<AnalysisResponse> {
    const chain = await this.chains.getOwned(userId, dto.chainId);
    const legs = this.chains.priceLegs(chain, dto.legs);
    const riskFreeRate = this.config.riskFreeRate;
    const ivShiftPoints = dto.ivShiftPoints ?? 0;
    const daysForward = dto.daysForward ?? 0;

    const analysis = analyzeStrategy({
      legs,
      spot: chain.spot,
      lotSize: chain.lotSize,
      snapshotTime: chain.snapshotTime,
      expiry: chain.expiry,
      riskFreeRate,
      ivShiftPoints,
      daysForward,
    });

    const response = toAnalysisResponse(analysis, {
      chain: {
        id: String(chain._id),
        symbol: chain.symbol,
        expiry: chain.expiry,
        spot: chain.spot,
        lotSize: chain.lotSize,
        snapshotTime: chain.snapshotTime.toISOString(),
      },
      riskFreeRate,
      ivShiftPoints,
      daysForward,
      strategyId: dto.strategyId,
      strategyName: dto.strategyName,
    });

    if (dto.persist === false) return response;

    const doc = new this.results({
      userId,
      chainId: response.chain.id,
      strategyId: dto.strategyId,
    });
    response.id = String(doc._id);
    doc.result = response;
    await doc.save();
    return response;
  }

  async getOwned(userId: string, id: string): Promise<ResultSnapshotDocument> {
    if (!isValidObjectId(id)) throw new NotFoundException('Result not found');
    const doc = await this.results.findOne({ _id: id, userId }).exec();
    if (!doc) throw new NotFoundException('Result not found');
    return doc;
  }

  async get(userId: string, id: string): Promise<AnalysisResponse & { explanation: unknown }> {
    const doc = await this.getOwned(userId, id);
    return { ...doc.result, explanation: doc.explanation ?? null };
  }
}
