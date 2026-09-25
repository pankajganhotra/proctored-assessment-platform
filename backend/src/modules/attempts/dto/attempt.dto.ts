import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ProctoringEventType } from '../../../common/enums/proctoring-event-type.enum';
import { QuestionType } from '../../../common/enums/question-type.enum';
import { AssessmentStatus } from '../../assessments/schemas/assessment.schema';
import { AttemptStatus, QuestionOutcome, SubmitReason } from '../schemas/attempt.schema';

export class SaveAnswerDto {
  /** For choice questions. At most one id for single choice. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ArrayUnique()
  @IsMongoId({ each: true })
  selectedOptionIds?: string[];

  /** For short answer questions. */
  @IsOptional()
  @IsString()
  @MaxLength(10000)
  text?: string;

  /**
   * Monotonically increasing per question on the client. Lets the server drop
   * a save that arrives after a newer one.
   */
  @IsInt()
  @Min(0)
  seq: number;
}

export class SaveAnswerResponseDto {
  questionId: string;
  /** False when a newer save for this question was already stored. */
  applied: boolean;
  seq: number;
  savedAt: Date;
  serverTime: Date;
  expiresAt: Date;
}

export class GradeAnswerDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  awarded: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  feedback?: string;
}

export class CandidateQuestionDto {
  id: string;
  type: QuestionType;
  prompt: string;
  options: { id: string; text: string }[];
  marks: number;
  negativeMarks: number;
}

export class CandidateAnswerDto {
  selectedOptionIds: string[];
  text: string;
  seq: number;
  savedAt: Date;
}

export class ResultSummaryDto {
  score: number;
  maxScore: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  pendingReviewCount: number;
}

export class CandidateAttemptDto {
  id: string;
  assignmentId: string;
  status: AttemptStatus;
  startedAt: Date;
  expiresAt: Date;
  submittedAt: Date | null;
  submitReason: SubmitReason | null;
  /** Server clock at response time; the client derives its clock offset from it. */
  serverTime: Date;
  violationCount: number;
  assessment: {
    id: string;
    title: string;
    instructions: string;
    durationMinutes: number;
    negativeMarking: boolean;
    status: AssessmentStatus;
    proctoring: {
      trackedEvents: ProctoringEventType[];
      maxViolations: number;
      requireFullscreen: boolean;
    };
  };
  /** Empty once the attempt is submitted. */
  questions: CandidateQuestionDto[];
  answers: Record<string, CandidateAnswerDto>;
  result: ResultSummaryDto | null;
}

export class AdminAttemptQuestionDto {
  id: string;
  type: QuestionType;
  prompt: string;
  options: { id: string; text: string; isCorrect: boolean }[];
  marks: number;
  negativeMarks: number;
  referenceAnswer: string;
  answer: { selectedOptionIds: string[]; text: string; savedAt: Date } | null;
  outcome: QuestionOutcome | null;
  awarded: number | null;
  feedback: string;
}

export class AdminAttemptDto {
  id: string;
  status: AttemptStatus;
  startedAt: Date;
  expiresAt: Date;
  submittedAt: Date | null;
  submitReason: SubmitReason | null;
  violationCount: number;
  candidate: { id: string; name: string; email: string };
  assessment: {
    id: string;
    title: string;
    durationMinutes: number;
    negativeMarking: boolean;
    maxViolations: number;
  };
  result: ResultSummaryDto | null;
  questions: AdminAttemptQuestionDto[];
}
