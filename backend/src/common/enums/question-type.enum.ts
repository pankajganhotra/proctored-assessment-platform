export enum QuestionType {
  SingleChoice = 'single_choice',
  MultipleChoice = 'multiple_choice',
  ShortAnswer = 'short_answer',
}

export const OBJECTIVE_QUESTION_TYPES: ReadonlySet<QuestionType> = new Set([
  QuestionType.SingleChoice,
  QuestionType.MultipleChoice,
]);
