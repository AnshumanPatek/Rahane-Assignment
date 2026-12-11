import { Controller, Get } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ConnectionStates, type Connection } from 'mongoose';
import { Public } from '../common/decorators/public.decorator';
import { PrismaService } from '../prisma/prisma.service';

/** Liveness and readiness for Docker and the hosting platform. */
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    @InjectConnection() private readonly mongo: Connection,
  ) {}

  @Public()
  @Get()
  async check() {
    const postgres = await this.prisma.$queryRaw`SELECT 1`.then(
      () => 'up',
      () => 'down',
    );
    const mongo = this.mongo.readyState === ConnectionStates.connected ? 'up' : 'down';
    return { status: postgres === 'up' && mongo === 'up' ? 'ok' : 'degraded', postgres, mongo };
  }
}
