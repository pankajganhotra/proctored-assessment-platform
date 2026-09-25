import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { QuestionType } from '../../../common/enums/question-type.enum';

@Schema()
export class QuestionOption {
  _id: Types.ObjectId;

  @Prop({ required: true, trim: true, maxlength: 1000 })
  text: string;
}

export const QuestionOptionSchema = SchemaFactory.createForClass(QuestionOption);

/**
 * Questions live in their own collection rather than embedded in the
 * assessment: they are edited individually, can grow large, and candidates
 * must never receive the answer key, which is excluded by default here.
 */
@Schema({ timestamps: true })
export class Question {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Assessment', required: true })
  assessment: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(QuestionType), required: true })
  type: QuestionType;

  @Prop({ required: true, trim: true, maxlength: 5000 })
  prompt: string;

  @Prop({ type: [QuestionOptionSchema], default: [] })
  options: QuestionOption[];

  @Prop({ type: [MongooseSchema.Types.ObjectId], default: [], select: false })
  correctOptionIds: Types.ObjectId[];

  /** Guidance for the reviewer of short answers. Never shown to candidates. */
  @Prop({ trim: true, maxlength: 5000, default: '', select: false })
  referenceAnswer: string;

  @Prop({ required: true, min: 0.5, max: 100 })
  marks: number;

  @Prop({ type: Number, min: 0, max: 100, default: 0 })
  negativeMarks: number;

  @Prop({ required: true, min: 0 })
  order: number;

  createdAt: Date;
  updatedAt: Date;
}

export type QuestionDocument = HydratedDocument<Question>;
export const QuestionSchema = SchemaFactory.createForClass(Question);

QuestionSchema.index({ assessment: 1, order: 1 });
