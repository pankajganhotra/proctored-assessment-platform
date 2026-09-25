import type { CandidateQuestion } from '../../api/types';
import type { AnswerValue } from '../../features/attempt/autosave';
import { formatMarks, plural, QUESTION_TYPE_LABELS } from '../../utils/format';

const EMPTY: AnswerValue = { selectedOptionIds: [], text: '' };
// Clicks save almost immediately; typing waits for a pause.
const CHOICE_DEBOUNCE_MS = 150;
const TEXT_DEBOUNCE_MS = 800;

export function QuestionView({
  index,
  total,
  question,
  value = EMPTY,
  disabled,
  onChange,
}: {
  index: number;
  total: number;
  question: CandidateQuestion;
  value?: AnswerValue;
  disabled: boolean;
  onChange: (value: AnswerValue, debounceMs: number) => void;
}) {
  const selected = new Set(value.selectedOptionIds);

  const toggle = (optionId: string) => {
    if (question.type === 'single_choice') {
      onChange({ selectedOptionIds: [optionId], text: '' }, CHOICE_DEBOUNCE_MS);
      return;
    }
    const next = new Set(selected);
    if (next.has(optionId)) {
      next.delete(optionId);
    } else {
      next.add(optionId);
    }
    // Keep the author's option order regardless of click order.
    const ordered = question.options.map((o) => o.id).filter((id) => next.has(id));
    onChange({ selectedOptionIds: ordered, text: '' }, CHOICE_DEBOUNCE_MS);
  };

  return (
    <section className="card stack" aria-labelledby={`q-${question.id}`}>
      <div className="question-meta">
        <strong>
          Question {index + 1} of {total}
        </strong>
        <span>·</span>
        <span>{QUESTION_TYPE_LABELS[question.type]}</span>
        <span>·</span>
        <span>{plural(question.marks, 'mark')}</span>
        {question.negativeMarks > 0 && <span className="badge badge-warning">−{formatMarks(question.negativeMarks)} if wrong</span>}
      </div>
      <p id={`q-${question.id}`} className="question-prompt">
        {question.prompt}
      </p>

      {question.type === 'short_answer' ? (
        <label className="field">
          <span className="muted small">Your answer</span>
          <textarea
            rows={8}
            maxLength={10000}
            disabled={disabled}
            value={value.text}
            spellCheck
            onChange={(e) => onChange({ selectedOptionIds: [], text: e.target.value }, TEXT_DEBOUNCE_MS)}
          />
          <small className="muted">{value.text.length} / 10000</small>
        </label>
      ) : (
        <div className="choice-list" role={question.type === 'single_choice' ? 'radiogroup' : 'group'}>
          {question.type === 'multiple_choice' && <span className="muted small">Select all that apply.</span>}
          {question.options.map((option) => {
            const isSelected = selected.has(option.id);
            return (
              <label key={option.id} className={`choice ${isSelected ? 'selected' : ''}`}>
                <input
                  type={question.type === 'single_choice' ? 'radio' : 'checkbox'}
                  name={question.id}
                  checked={isSelected}
                  disabled={disabled}
                  onChange={() => toggle(option.id)}
                />
                <span>{option.text}</span>
              </label>
            );
          })}
          {question.type === 'single_choice' && selected.size > 0 && !disabled && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ alignSelf: 'flex-start' }}
              onClick={() => onChange(EMPTY, CHOICE_DEBOUNCE_MS)}
            >
              Clear selection
            </button>
          )}
        </div>
      )}
    </section>
  );
}
