import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export enum AttemptStatus {
  InProgress = 'in_progress',
  Submitted = 'submitted',
}

export enum SubmitReason {
  Manual = 'manual',
  TimerExpired = 'timer_expired',
  ViolationLimit = 'violation_limit',
}

export enum QuestionOutcome {
  Correct = 'correct',
  Incorrect = 'incorrect',
  Unanswered = 'unanswered',
  PendingReview = 'pending_review',
  Reviewed = 'reviewed',
}

@Schema({ _id: false })
export class Answer {
  @Prop({ type: [MongooseSchema.Types.ObjectId], default: [] })
  selectedOptionIds: Types.ObjectId[];

  @Prop({ type: String, maxlength: 10000, default: '' })
  text: string;

  /**
   * Client-side sequence number. Saves can arrive out of order on a flaky
   * network; a save only applies if its sequence is newer than the stored one.
   */
  @Prop({ type: Number, required: true, min: 0 })
  seq: number;

  @Prop({ type: Date, required: true })
  savedAt: Date;
}

export const AnswerSchema = SchemaFactory.createForClass(Answer);

@Schema({ _id: false })
export class QuestionResult {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  question: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(QuestionOutcome), required: true })
  outcome: QuestionOutcome;

  @Prop({ type: Number, required: true })
  awarded: number;

  @Prop({ type: Number, required: true })
  maxMarks: number;

  @Prop({ type: String, maxlength: 2000, default: '' })
  feedback: string;
}

export const QuestionResultSchema = SchemaFactory.createForClass(QuestionResult);

@Schema({ _id: false })
export class AttemptResult {
  /** Total after negative marking, never below zero. */
  @Prop({ type: Number, required: true })
  score: number;

  @Prop({ type: Number, required: true })
  maxScore: number;

  @Prop({ type: Number, required: true })
  correctCount: number;

  @Prop({ type: Number, required: true })
  incorrectCount: number;

  @Prop({ type: Number, required: true })
  unansweredCount: number;

  /** Short answers that still need a manual grade. */
  @Prop({ type: Number, required: true })
  pendingReviewCount: number;

  @Prop({ type: [QuestionResultSchema], default: [] })
  questions: QuestionResult[];
}

export const AttemptResultSchema = SchemaFactory.createForClass(AttemptResult);

@Schema({ timestamps: true })
export class Attempt {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Assignment', required: true })
  assignment: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Assessment', required: true })
  assessment: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  candidate: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(AttemptStatus), default: AttemptStatus.InProgress })
  status: AttemptStatus;

  @Prop({ type: Date, required: true })
  startedAt: Date;

  /** Authoritative deadline computed by the server when the attempt starts. */
  @Prop({ type: Date, required: true })
  expiresAt: Date;

  @Prop({ type: Date, default: null })
  submittedAt: Date | null;

  @Prop({ type: String, enum: [...Object.values(SubmitReason), null], default: null })
  submitReason: SubmitReason | null;

  /** Keyed by question id so a single answer can be written atomically with $set. */
  @Prop({ type: Map, of: AnswerSchema, default: {} })
  answers: Map<string, Answer>;

  @Prop({ type: Number, default: 0 })
  violationCount: number;

  @Prop({ type: AttemptResultSchema, default: null })
  result: AttemptResult | null;

  createdAt: Date;
  updatedAt: Date;
}

export type AttemptDocument = HydratedDocument<Attempt>;
export const AttemptSchema = SchemaFactory.createForClass(Attempt);

// A candidate gets exactly one attempt per assignment; this makes "start" safe to retry.
AttemptSchema.index({ assignment: 1 }, { unique: true });
AttemptSchema.index({ assessment: 1, status: 1 });
AttemptSchema.index({ candidate: 1, status: 1 });
// Used by the expiry sweeper.
AttemptSchema.index({ status: 1, expiresAt: 1 });
