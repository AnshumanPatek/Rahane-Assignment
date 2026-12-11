import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ChainsModule } from '../chains/chains.module';
import { AnalysisController } from './analysis.controller';
import { AnalysisService } from './analysis.service';
import { ResultSnapshot, ResultSnapshotSchema } from './schemas/result-snapshot.schema';

@Module({
  imports: [
    ChainsModule,
    MongooseModule.forFeature([{ name: ResultSnapshot.name, schema: ResultSnapshotSchema }]),
  ],
  controllers: [AnalysisController],
  providers: [AnalysisService],
  exports: [AnalysisService],
})
export class AnalysisModule {}
