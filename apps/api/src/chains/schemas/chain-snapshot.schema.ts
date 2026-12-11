import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

@Schema({ _id: false })
export class ChainRowDoc {
  @Prop({ required: true }) strike!: number;
  @Prop({ required: true, enum: ['CE', 'PE'] }) type!: 'CE' | 'PE';
  @Prop({ required: true, min: 0 }) ltp!: number;
  @Prop({ required: true, min: 0 }) bid!: number;
  @Prop({ required: true, min: 0 }) ask!: number;
  @Prop({ required: true, min: 0 }) oi!: number;
}
const ChainRowSchema = SchemaFactory.createForClass(ChainRowDoc);

/**
 * One uploaded option chain snapshot. Stored in MongoDB because it is a
 * self-contained, read-mostly document (header + up to 2,000 rows) that is always
 * loaded whole; it has no relations that would benefit from SQL joins.
 */
@Schema({ collection: 'chain_snapshots', timestamps: { createdAt: true, updatedAt: false } })
export class ChainSnapshot {
  /** Owner: the Postgres users.id (UUID). */
  @Prop({ required: true, index: true }) userId!: string;
  @Prop({ required: true }) symbol!: string;
  /** 'YYYY-MM-DD'; the contract expires at 15:30 IST on this date. */
  @Prop({ required: true }) expiry!: string;
  @Prop({ required: true, min: 0 }) spot!: number;
  @Prop({ required: true, min: 1 }) lotSize!: number;
  /** Stored as a UTC instant; the form sends it with an explicit +05:30 offset. */
  @Prop({ required: true }) snapshotTime!: Date;
  @Prop() fileName?: string;
  @Prop({ type: [ChainRowSchema], required: true }) rows!: ChainRowDoc[];
  createdAt!: Date;
}

export type ChainSnapshotDocument = HydratedDocument<ChainSnapshot>;
export const ChainSnapshotSchema = SchemaFactory.createForClass(ChainSnapshot);
ChainSnapshotSchema.index({ userId: 1, createdAt: -1 });
