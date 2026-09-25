import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import {
  ALL_PROCTORING_EVENT_TYPES,
  ProctoringEventType,
} from '../../../common/enums/proctoring-event-type.enum';

/**
 * One document per event. Kept out of the attempt document because the number
 * of events is unbounded and they are only needed for the admin timeline.
 */
@Schema({ versionKey: false })
export class ProctoringEvent {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Attempt', required: true })
  attempt: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Assessment', required: true })
  assessment: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  candidate: Types.ObjectId;

  @Prop({ type: String, enum: ALL_PROCTORING_EVENT_TYPES, required: true })
  type: ProctoringEventType;

  /** Client timestamp, clamped to the attempt window. */
  @Prop({ type: Date, required: true })
  occurredAt: Date;

  @Prop({ type: Date, required: true })
  receivedAt: Date;

  /** False when the assessment does not track this event type. */
  @Prop({ type: Boolean, required: true })
  countsAsViolation: boolean;

  @Prop({ type: String, maxlength: 500, default: '' })
  details: string;
}

export type ProctoringEventDocument = HydratedDocument<ProctoringEvent>;
export const ProctoringEventSchema = SchemaFactory.createForClass(ProctoringEvent);

ProctoringEventSchema.index({ attempt: 1, occurredAt: 1 });
