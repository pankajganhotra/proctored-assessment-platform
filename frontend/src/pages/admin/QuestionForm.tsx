import { useState, type FormEvent } from 'react';
import type { AdminQuestion, QuestionInput, QuestionType } from '../../api/types';
import { ErrorMessage } from '../../components/Feedback';
import { QUESTION_TYPE_LABELS } from '../../utils/format';

interface OptionDraft {
  key: number;
  text: string;
  isCorrect: boolean;
}

let nextKey = 1;
const blankOption = (): OptionDraft => ({ key: nextKey++, text: '', isCorrect: false });

export function QuestionForm({
  initial,
  negativeMarking,
  submitting,
  error,
  onSubmit,
  onCancel,
}: {
  initial?: AdminQuestion;
  negativeMarking: boolean;
  submitting: boolean;
  error: unknown;
  onSubmit: (input: QuestionInput) => void;
  onCancel: () => void;
}) {
  const [type, setType] = useState<QuestionType>(initial?.type ?? 'single_choice');
  const [prompt, setPrompt] = useState(initial?.prompt ?? '');
  const [marks, setMarks] = useState(initial?.marks ?? 1);
  const [negativeMarks, setNegativeMarks] = useState(initial?.negativeMarks ?? 0);
  const [referenceAnswer, setReferenceAnswer] = useState(initial?.referenceAnswer ?? '');
  const [options, setOptions] = useState<OptionDraft[]>(() =>
    initial?.options.length
      ? initial.options.map((o) => ({ key: nextKey++, text: o.text, isCorrect: o.isCorrect }))
      : [blankOption(), blankOption()],
  );
  const [localError, setLocalError] = useState<string | null>(null);

  const isChoice = type !== 'short_answer';

  const updateOption = (key: number, patch: Partial<OptionDraft>) =>
    setOptions((list) =>
      list.map((o) => {
        if (o.key === key) {
          return { ...o, ...patch };
        }
        // Single choice: marking one option correct clears the others.
        if (patch.isCorrect && type === 'single_choice') {
          return { ...o, isCorrect: false };
        }
        return o;
      }),
    );

  const changeType = (next: QuestionType) => {
    setType(next);
    if (next === 'single_choice') {
      let seen = false;
      setOptions((list) =>
        list.map((o) => {
          const keep = o.isCorrect && !seen;
          seen ||= o.isCorrect;
          return { ...o, isCorrect: keep };
        }),
      );
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setLocalError(null);
    if (isChoice) {
      const filled = options.filter((o) => o.text.trim());
      if (filled.length < 2) {
        return setLocalError('Add at least two options.');
      }
      if (!filled.some((o) => o.isCorrect)) {
        return setLocalError('Mark the correct option.');
      }
      if (negativeMarks > marks) {
        return setLocalError('Negative marks cannot exceed marks.');
      }
    }
    onSubmit({
      type,
      prompt,
      marks,
      negativeMarks: isChoice ? negativeMarks : 0,
      referenceAnswer: isChoice ? undefined : referenceAnswer,
      options: isChoice
        ? options.filter((o) => o.text.trim()).map((o) => ({ text: o.text.trim(), isCorrect: o.isCorrect }))
        : [],
    });
  };

  return (
    <form className="question-card stack" onSubmit={handleSubmit}>
      <div className="grid-2">
        <label className="field">
          <span>Type</span>
          <select value={type} onChange={(e) => changeType(e.target.value as QuestionType)}>
            {Object.entries(QUESTION_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className="grid-2">
          <label className="field">
            <span>Marks</span>
            <input type="number" min={0.5} max={100} step={0.5} required value={marks} onChange={(e) => setMarks(Number(e.target.value))} />
          </label>
          {isChoice && (
            <label className="field">
              <span>Negative marks</span>
              <input
                type="number"
                min={0}
                max={100}
                step={0.25}
                value={negativeMarks}
                onChange={(e) => setNegativeMarks(Number(e.target.value))}
                title={negativeMarking ? undefined : 'Only applied when negative marking is enabled'}
              />
            </label>
          )}
        </div>
      </div>

      <label className="field">
        <span>Question</span>
        <textarea required maxLength={5000} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
      </label>

      {isChoice ? (
        <div className="stack">
          <span className="muted small">
            {type === 'single_choice' ? 'Select the one correct option.' : 'Tick every correct option. Candidates must match exactly.'}
          </span>
          {options.map((option, index) => (
            <div key={option.key} className="option-editor">
              <input
                type={type === 'single_choice' ? 'radio' : 'checkbox'}
                name="correct"
                aria-label={`Option ${index + 1} is correct`}
                checked={option.isCorrect}
                onChange={(e) => updateOption(option.key, { isCorrect: e.target.checked })}
              />
              <input
                placeholder={`Option ${index + 1}`}
                maxLength={1000}
                value={option.text}
                onChange={(e) => updateOption(option.key, { text: e.target.value })}
              />
              <button
                type="button"
                className="btn btn-ghost btn-sm icon-btn"
                aria-label={`Remove option ${index + 1}`}
                disabled={options.length <= 2}
                onClick={() => setOptions((list) => list.filter((o) => o.key !== option.key))}
              >
                ✕
              </button>
            </div>
          ))}
          {options.length < 10 && (
            <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setOptions((l) => [...l, blankOption()])}>
              + Add option
            </button>
          )}
        </div>
      ) : (
        <label className="field">
          <span>Reference answer (for graders, never shown to candidates)</span>
          <textarea maxLength={5000} value={referenceAnswer} onChange={(e) => setReferenceAnswer(e.target.value)} />
        </label>
      )}

      {localError && <div className="alert alert-error">{localError}</div>}
      <ErrorMessage error={error} />

      <div className="row">
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Saving…' : initial ? 'Save question' : 'Add question'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
