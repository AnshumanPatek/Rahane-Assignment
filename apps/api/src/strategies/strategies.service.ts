import { Injectable, NotFoundException } from '@nestjs/common';
import { ChainsService } from '../chains/chains.service';
import { PrismaService } from '../prisma/prisma.service';
import type { SaveStrategyDto } from './dto/strategy.dto';

const withLegs = { legs: { orderBy: { position: 'asc' as const } } };

type StrategyWithLegs = Awaited<ReturnType<StrategiesService['findOwned']>>;

/** Saved strategies live in Postgres: user → strategies → legs is relational data. */
@Injectable()
export class StrategiesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly chains: ChainsService,
  ) {}

  async create(userId: string, dto: SaveStrategyDto) {
    const legs = await this.pricedLegs(userId, dto);
    const s = await this.prisma.strategy.create({
      data: {
        userId,
        name: dto.name.trim(),
        chainId: dto.chainId,
        legs: { create: legs.map((l, position) => ({ ...l, position })) },
      },
      include: withLegs,
    });
    return this.toDto(s);
  }

  async update(userId: string, id: string, dto: SaveStrategyDto) {
    await this.findOwned(userId, id);
    const legs = await this.pricedLegs(userId, dto);
    // Replace the legs atomically: either the new set is saved in full or nothing changes.
    const s = await this.prisma.$transaction(async (tx) => {
      await tx.strategyLeg.deleteMany({ where: { strategyId: id } });
      return tx.strategy.update({
        where: { id },
        data: {
          name: dto.name.trim(),
          chainId: dto.chainId,
          legs: { create: legs.map((l, position) => ({ ...l, position })) },
        },
        include: withLegs,
      });
    });
    return this.toDto(s);
  }

  async list(userId: string) {
    const rows = await this.prisma.strategy.findMany({
      where: { userId },
      include: withLegs,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map((s) => this.toDto(s));
  }

  async get(userId: string, id: string) {
    return this.toDto(await this.findOwned(userId, id));
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.findOwned(userId, id);
    await this.prisma.strategy.delete({ where: { id } });
  }

  private async findOwned(userId: string, id: string) {
    const uuid = /^[0-9a-f-]{36}$/i.test(id) ? id : null;
    const s = uuid
      ? await this.prisma.strategy.findFirst({ where: { id: uuid, userId }, include: withLegs })
      : null;
    if (!s) throw new NotFoundException('Strategy not found');
    return s;
  }

  /** Validates the legs against the user's chain and stores the LTP used at save time. */
  private async pricedLegs(userId: string, dto: SaveStrategyDto) {
    const chain = await this.chains.getOwned(userId, dto.chainId);
    return this.chains.priceLegs(chain, dto.legs);
  }

  private toDto(s: StrategyWithLegs) {
    return {
      id: s.id,
      name: s.name,
      chainId: s.chainId,
      createdAt: s.createdAt.toISOString(),
      updatedAt: s.updatedAt.toISOString(),
      legs: s.legs.map((l) => ({
        side: l.side,
        type: l.type,
        // Decimal → number is safe here: values have 2 decimals and are far below 2^53.
        strike: l.strike.toNumber(),
        lots: l.lots,
        premium: l.premium.toNumber(),
      })),
    };
  }
}
