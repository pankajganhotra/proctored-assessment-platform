import { Types } from 'mongoose';
import { AttemptSummaryDto } from '../assignments/dto/assignment.dto';
import { Answer, Attempt } from './schemas/attempt.schema';

/** Attempt as returned by lean queries, where the answers map is a plain object. */
export type AttemptRecord = Omit<Attempt, 'answers'> & {
  _id: Types.ObjectId;
  answers?: Record<string, Answer>;
};

export function toAttemptSummary(attempt: AttemptRecord): AttemptSummaryDto {
  return {
    id: attempt._id.toString(),
    status: attempt.status,
    startedAt: attempt.startedAt,
    expiresAt: attempt.expiresAt,
    submittedAt: attempt.submittedAt,
    submitReason: attempt.submitReason,
    violationCount: attempt.violationCount,
    score: attempt.result?.score ?? null,
    maxScore: attempt.result?.maxScore ?? null,
    pendingReview: attempt.result?.pendingReviewCount ?? 0,
  };
}
