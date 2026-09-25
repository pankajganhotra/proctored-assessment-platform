import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

@Schema({ timestamps: true })
export class Assignment {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Assessment', required: true })
  assessment: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  candidate: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  assignedBy: Types.ObjectId;

  /** Optional hard deadline. Attempts cannot start after it and are cut off at it. */
  @Prop({ type: Date, default: null })
  dueAt: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

export type AssignmentDocument = HydratedDocument<Assignment>;
export const AssignmentSchema = SchemaFactory.createForClass(Assignment);

// One assignment per candidate per assessment; also backs the admin listing.
AssignmentSchema.index({ assessment: 1, candidate: 1 }, { unique: true });
AssignmentSchema.index({ candidate: 1, createdAt: -1 });
