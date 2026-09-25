import { QuestionType } from '../../common/enums/question-type.enum';
import { QuestionOutcome } from './schemas/attempt.schema';

export interface ScorableQuestion {
  id: string;
  type: QuestionType;
  marks: number;
  negativeMarks: number;
  correctOptionIds: string[];
}

export interface ScorableAnswer {
  selectedOptionIds: string[];
  text: string;
}

export interface ManualReview {
  awarded: number;
  feedback: string;
}

export interface ScoredQuestion {
  questionId: string;
  outcome: QuestionOutcome;
  awarded: number;
  maxMarks: number;
  feedback: string;
}

export interface ScoreSummary {
  score: number;
  maxScore: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  pendingReviewCount: number;
  questions: ScoredQuestion[];
}

export interface ScoringOptions {
  negativeMarking: boolean;
  /** Manual grades for short answers, keyed by question id. */
  reviews?: ReadonlyMap<string, ManualReview>;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

function sameSelection(selected: string[], correct: string[]): boolean {
  const chosen = new Set(selected);
  return chosen.size === correct.length && correct.every((id) => chosen.has(id));
}

/**
 * Scores an attempt.
 *
 * - Objective questions are all-or-nothing: the selected options must match
 *   the answer key exactly. Partial selections on multiple choice count as wrong.
 * - A wrong objective answer loses `negativeMarks` only when negative marking is
 *   enabled. Unanswered questions never lose marks.
 * - Short answers are left for manual review unless a review exists or the
 *   answer is blank.
 * - The total never drops below zero.
 */
export function calculateScore(
  questions: ScorableQuestion[],
  answers: Readonly<Record<string, ScorableAnswer | undefined>>,
  options: ScoringOptions,
): ScoreSummary {
  const scored = questions.map((question): ScoredQuestion => {
    const answer = answers[question.id];
    const base = { questionId: question.id, maxMarks: question.marks, feedback: '' };

    if (question.type === QuestionType.ShortAnswer) {
      const text = answer?.text.trim() ?? '';
      if (!text) {
        return { ...base, outcome: QuestionOutcome.Unanswered, awarded: 0 };
      }
      const review = options.reviews?.get(question.id);
      if (review) {
        return {
          ...base,
          outcome: QuestionOutcome.Reviewed,
          awarded: round2(Math.min(Math.max(review.awarded, 0), question.marks)),
          feedback: review.feedback,
        };
      }
      return { ...base, outcome: QuestionOutcome.PendingReview, awarded: 0 };
    }

    const selected = answer?.selectedOptionIds ?? [];
    if (selected.length === 0) {
      return { ...base, outcome: QuestionOutcome.Unanswered, awarded: 0 };
    }
    if (sameSelection(selected, question.correctOptionIds)) {
      return { ...base, outcome: QuestionOutcome.Correct, awarded: question.marks };
    }
    const penalty = options.negativeMarking ? question.negativeMarks : 0;
    return { ...base, outcome: QuestionOutcome.Incorrect, awarded: round2(-penalty) };
  });

  const count = (outcome: QuestionOutcome) => scored.filter((q) => q.outcome === outcome).length;
  const rawTotal = scored.reduce((sum, q) => sum + q.awarded, 0);

  return {
    score: Math.max(0, round2(rawTotal)),
    maxScore: round2(questions.reduce((sum, q) => sum + q.marks, 0)),
    correctCount: count(QuestionOutcome.Correct),
    incorrectCount: count(QuestionOutcome.Incorrect),
    unansweredCount: count(QuestionOutcome.Unanswered),
    pendingReviewCount: count(QuestionOutcome.PendingReview),
    questions: scored,
  };
}
