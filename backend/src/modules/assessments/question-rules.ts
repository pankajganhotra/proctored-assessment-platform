import { OBJECTIVE_QUESTION_TYPES, QuestionType } from '../../common/enums/question-type.enum';
import { CreateQuestionDto } from './dto/question.dto';

const MIN_OPTIONS = 2;

/**
 * Cross-field rules that class-validator cannot express on its own.
 * Returns a list of problems; an empty list means the question is valid.
 */
export function validateQuestionShape(dto: CreateQuestionDto): string[] {
  const problems: string[] = [];
  const options = dto.options ?? [];
  const correctCount = options.filter((o) => o.isCorrect).length;

  if (OBJECTIVE_QUESTION_TYPES.has(dto.type)) {
    if (options.length < MIN_OPTIONS) {
      problems.push(`choice questions need at least ${MIN_OPTIONS} options`);
    }
    const distinct = new Set(options.map((o) => o.text.toLowerCase()));
    if (distinct.size !== options.length) {
      problems.push('option texts must be unique');
    }
    if (dto.type === QuestionType.SingleChoice && correctCount !== 1) {
      problems.push('single choice questions need exactly one correct option');
    }
    if (dto.type === QuestionType.MultipleChoice && correctCount < 1) {
      problems.push('multiple choice questions need at least one correct option');
    }
  } else if (options.length > 0) {
    problems.push('short answer questions cannot have options');
  }

  if ((dto.negativeMarks ?? 0) > dto.marks) {
    problems.push('negativeMarks cannot exceed marks');
  }

  return problems;
}
