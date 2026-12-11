import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ChainsController } from './chains.controller';
import { ChainsService } from './chains.service';
import { ChainSnapshot, ChainSnapshotSchema } from './schemas/chain-snapshot.schema';

@Module({
  imports: [MongooseModule.forFeature([{ name: ChainSnapshot.name, schema: ChainSnapshotSchema }])],
  controllers: [ChainsController],
  providers: [ChainsService],
  exports: [ChainsService],
})
export class ChainsModule {}
