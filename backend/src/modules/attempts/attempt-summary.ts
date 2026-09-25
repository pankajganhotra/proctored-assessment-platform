import { Types } from 'mongoose';
import { AttemptSummaryDto } from '../assignments/dto/assignment.dto';
import { Attempt } from './schemas/attempt.schema';

export type AttemptRecord = Attempt & { _id: Types.ObjectId };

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
