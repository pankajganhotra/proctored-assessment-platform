import { QuestionType } from '../../common/enums/question-type.enum';
import { CreateQuestionDto } from './dto/question.dto';
import { validateQuestionShape } from './question-rules';

const base = (overrides: Partial<CreateQuestionDto>): CreateQuestionDto => ({
  type: QuestionType.SingleChoice,
  prompt: 'Pick one',
  marks: 2,
  options: [
    { text: 'A', isCorrect: true },
    { text: 'B', isCorrect: false },
  ],
  ...overrides,
});

describe('validateQuestionShape', () => {
  it('accepts a well formed single choice question', () => {
    expect(validateQuestionShape(base({}))).toEqual([]);
  });

  it('requires exactly one correct option for single choice', () => {
    const dto = base({ options: [{ text: 'A', isCorrect: true }, { text: 'B', isCorrect: true }] });
    expect(validateQuestionShape(dto)).toContain('single choice questions need exactly one correct option');
  });

  it('requires at least one correct option for multiple choice', () => {
    const dto = base({
      type: QuestionType.MultipleChoice,
      options: [{ text: 'A', isCorrect: false }, { text: 'B', isCorrect: false }],
    });
    expect(validateQuestionShape(dto)).toContain('multiple choice questions need at least one correct option');
  });

  it('requires at least two options for choice questions', () => {
    expect(validateQuestionShape(base({ options: [{ text: 'A', isCorrect: true }] }))).toContain(
      'choice questions need at least 2 options',
    );
  });

  it('rejects duplicate option texts regardless of case', () => {
    const dto = base({ options: [{ text: 'Yes', isCorrect: true }, { text: 'yes', isCorrect: false }] });
    expect(validateQuestionShape(dto)).toContain('option texts must be unique');
  });

  it('rejects options on short answer questions', () => {
    expect(validateQuestionShape(base({ type: QuestionType.ShortAnswer }))).toContain(
      'short answer questions cannot have options',
    );
    expect(validateQuestionShape(base({ type: QuestionType.ShortAnswer, options: [] }))).toEqual([]);
  });

  it('rejects negative marks larger than the marks', () => {
    expect(validateQuestionShape(base({ negativeMarks: 3 }))).toContain('negativeMarks cannot exceed marks');
  });
});
