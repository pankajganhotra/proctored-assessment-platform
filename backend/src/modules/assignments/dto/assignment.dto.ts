import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsDate,
  IsMongoId,
  IsOptional,
  MinDate,
} from 'class-validator';
import { AssessmentStatus } from '../../assessments/schemas/assessment.schema';

export class CreateAssignmentsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ArrayUnique()
  @IsMongoId({ each: true })
  candidateIds: string[];

  /** ISO timestamp. Must be in the future. */
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  @MinDate(() => new Date(), { message: 'dueAt must be in the future' })
  dueAt?: Date;
}

export class CreateAssignmentsResultDto {
  assigned: number;
  /** Candidates that already had this assessment. */
  alreadyAssigned: string[];
  /** Ids that do not belong to a candidate account. */
  invalidCandidateIds: string[];
}

export class AttemptSummaryDto {
  id: string;
  status: string;
  startedAt: Date;
  expiresAt: Date;
  submittedAt: Date | null;
  submitReason: string | null;
  violationCount: number;
  score: number | null;
  maxScore: number | null;
  pendingReview: number;
}

export class AdminAssignmentDto {
  id: string;
  candidate: { id: string; name: string; email: string };
  dueAt: Date | null;
  createdAt: Date;
  attempt: AttemptSummaryDto | null;
}

export class CandidateAssignmentDto {
  id: string;
  dueAt: Date | null;
  assignedAt: Date;
  assessment: {
    id: string;
    title: string;
    description: string;
    instructions: string;
    durationMinutes: number;
    questionCount: number;
    totalMarks: number;
    status: AssessmentStatus;
    requireFullscreen: boolean;
    maxViolations: number;
    negativeMarking: boolean;
  };
  attempt: AttemptSummaryDto | null;
  /** Whether the candidate can start or resume right now. */
  canStart: boolean;
}
