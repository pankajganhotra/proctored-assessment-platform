import { QuestionType } from '../../common/enums/question-type.enum';
import { QuestionOutcome } from './schemas/attempt.schema';
import { calculateScore, ScorableQuestion } from './scoring';

const single: ScorableQuestion = {
  id: 'q1',
  type: QuestionType.SingleChoice,
  marks: 2,
  negativeMarks: 1,
  correctOptionIds: ['a'],
};
const multiple: ScorableQuestion = {
  id: 'q2',
  type: QuestionType.MultipleChoice,
  marks: 3,
  negativeMarks: 1.5,
  correctOptionIds: ['x', 'z'],
};
const shortAnswer: ScorableQuestion = {
  id: 'q3',
  type: QuestionType.ShortAnswer,
  marks: 5,
  negativeMarks: 0,
  correctOptionIds: [],
};

const choice = (...ids: string[]) => ({ selectedOptionIds: ids, text: '' });
const text = (value: string) => ({ selectedOptionIds: [], text: value });

describe('calculateScore', () => {
  it('awards full marks for exact matches', () => {
    const result = calculateScore([single, multiple], { q1: choice('a'), q2: choice('z', 'x') }, { negativeMarking: false });

    expect(result.score).toBe(5);
    expect(result.maxScore).toBe(5);
    expect(result.correctCount).toBe(2);
  });

  it('treats a partial multiple choice selection as wrong', () => {
    const result = calculateScore([multiple], { q2: choice('x') }, { negativeMarking: false });

    expect(result.questions[0].outcome).toBe(QuestionOutcome.Incorrect);
    expect(result.score).toBe(0);
  });

  it('treats extra selections on multiple choice as wrong', () => {
    const result = calculateScore([multiple], { q2: choice('x', 'y', 'z') }, { negativeMarking: false });

    expect(result.questions[0].outcome).toBe(QuestionOutcome.Incorrect);
  });

  it('applies negative marks to wrong answers only when enabled', () => {
    const answers = { q1: choice('b'), q2: choice('x', 'z') };

    expect(calculateScore([single, multiple], answers, { negativeMarking: false }).score).toBe(3);
    expect(calculateScore([single, multiple], answers, { negativeMarking: true }).score).toBe(2);
  });

  it('never penalises unanswered questions', () => {
    const result = calculateScore([single, multiple], { q1: choice() }, { negativeMarking: true });

    expect(result.unansweredCount).toBe(2);
    expect(result.score).toBe(0);
  });

  it('does not let the total go below zero', () => {
    const result = calculateScore([single, multiple], { q1: choice('b'), q2: choice('y') }, { negativeMarking: true });

    expect(result.questions.map((q) => q.awarded)).toEqual([-1, -1.5]);
    expect(result.score).toBe(0);
  });

  it('leaves answered short answers pending review', () => {
    const result = calculateScore([shortAnswer], { q3: text('closures capture scope') }, { negativeMarking: true });

    expect(result.pendingReviewCount).toBe(1);
    expect(result.questions[0].outcome).toBe(QuestionOutcome.PendingReview);
    expect(result.score).toBe(0);
  });

  it('counts blank short answers as unanswered', () => {
    const result = calculateScore([shortAnswer], { q3: text('   ') }, { negativeMarking: false });

    expect(result.questions[0].outcome).toBe(QuestionOutcome.Unanswered);
    expect(result.pendingReviewCount).toBe(0);
  });

  it('includes manual reviews and clamps them to the question marks', () => {
    const reviews = new Map([['q3', { awarded: 9, feedback: 'great' }]]);
    const result = calculateScore([single, shortAnswer], { q1: choice('a'), q3: text('answer') }, { negativeMarking: false, reviews });

    expect(result.questions[1]).toMatchObject({ outcome: QuestionOutcome.Reviewed, awarded: 5, feedback: 'great' });
    expect(result.score).toBe(7);
    expect(result.pendingReviewCount).toBe(0);
  });

  it('rounds fractional marks to two decimals', () => {
    const q = { ...single, marks: 0.1 };
    const q2 = { ...single, id: 'q2', marks: 0.2 };
    const result = calculateScore([q, q2], { q1: choice('a'), q2: choice('a') }, { negativeMarking: false });

    expect(result.score).toBe(0.3);
  });
});
