import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import {
  ALL_PROCTORING_EVENT_TYPES,
  ProctoringEventType,
} from '../../../common/enums/proctoring-event-type.enum';

export enum AssessmentStatus {
  Draft = 'draft',
  Published = 'published',
  Archived = 'archived',
}

@Schema({ _id: false })
export class ProctoringSettings {
  /** Events the candidate client reports and that count as violations. */
  @Prop({ type: [String], enum: ALL_PROCTORING_EVENT_TYPES, default: ALL_PROCTORING_EVENT_TYPES })
  trackedEvents: ProctoringEventType[];

  /** Number of violations after which the attempt is closed. 0 disables the limit. */
  @Prop({ type: Number, min: 0, max: 100, default: 0 })
  maxViolations: number;

  @Prop({ type: Boolean, default: true })
  requireFullscreen: boolean;
}

export const ProctoringSettingsSchema = SchemaFactory.createForClass(ProctoringSettings);

@Schema({ timestamps: true })
export class Assessment {
  @Prop({ required: true, trim: true, maxlength: 200 })
  title: string;

  @Prop({ trim: true, maxlength: 2000, default: '' })
  description: string;

  @Prop({ trim: true, maxlength: 5000, default: '' })
  instructions: string;

  @Prop({ required: true, min: 1, max: 600 })
  durationMinutes: number;

  @Prop({
    type: String,
    enum: Object.values(AssessmentStatus),
    default: AssessmentStatus.Draft,
  })
  status: AssessmentStatus;

  /** When enabled, wrong objective answers subtract the question's negativeMarks. */
  @Prop({ type: Boolean, default: false })
  negativeMarking: boolean;

  @Prop({ type: ProctoringSettingsSchema, default: () => ({}) })
  proctoring: ProctoringSettings;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  createdBy: Types.ObjectId;

  // Denormalised from the questions collection so listings do not need a join.
  @Prop({ type: Number, default: 0 })
  questionCount: number;

  @Prop({ type: Number, default: 0 })
  totalMarks: number;

  @Prop({ type: Date, default: null })
  publishedAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export type AssessmentDocument = HydratedDocument<Assessment>;
export const AssessmentSchema = SchemaFactory.createForClass(Assessment);

AssessmentSchema.index({ createdBy: 1, status: 1, updatedAt: -1 });
