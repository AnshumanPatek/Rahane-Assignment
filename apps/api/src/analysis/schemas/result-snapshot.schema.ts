import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Schema as MongooseSchema } from 'mongoose';
import type { AnalysisResponse } from '../analysis.types';

@Schema({ _id: false })
export class StoredExplanation {
  @Prop({ required: true }) provider!: string;
  @Prop({ required: true }) text!: string;
  @Prop({ type: [String], default: [] }) warnings!: string[];
  @Prop({ required: true }) createdAt!: Date;
}
const StoredExplanationSchema = SchemaFactory.createForClass(StoredExplanation);

/**
 * A computed analysis, frozen as it was shown to the user. The "Explain" button reads
 * from this snapshot, so the LLM only ever sees numbers the engine actually produced.
 */
@Schema({ collection: 'result_snapshots', timestamps: { createdAt: true, updatedAt: false } })
export class ResultSnapshot {
  @Prop({ required: true, index: true }) userId!: string;
  @Prop({ required: true, index: true }) chainId!: string;
  @Prop() strategyId?: string;
  /** The full rounded API response (legs, Greeks, payoff, curves, inputs). */
  @Prop({ type: MongooseSchema.Types.Mixed, required: true }) result!: AnalysisResponse;
  /** Cached explanation, so repeated clicks do not call the LLM again. */
  @Prop({ type: StoredExplanationSchema }) explanation?: StoredExplanation;
  createdAt!: Date;
}

export type ResultSnapshotDocument = HydratedDocument<ResultSnapshot>;
export const ResultSnapshotSchema = SchemaFactory.createForClass(ResultSnapshot);
ResultSnapshotSchema.index({ userId: 1, createdAt: -1 });
