import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { adminApi } from '../../api/endpoints';
import type { AdminQuestion, AssessmentDetail, QuestionInput } from '../../api/types';
import { EmptyState, ErrorMessage, StatusBadge } from '../../components/Feedback';
import { formatMarks, plural, QUESTION_TYPE_LABELS } from '../../utils/format';
import { QuestionForm } from './QuestionForm';

type Editing = { mode: 'new' } | { mode: 'edit'; questionId: string } | null;

export function QuestionsSection({
  assessment,
  readOnly,
  onChanged,
}: {
  assessment: AssessmentDetail;
  readOnly: boolean;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState<Editing>(null);
  const done = () => {
    setEditing(null);
    onChanged();
  };

  const add = useMutation({
    mutationFn: (input: QuestionInput) => adminApi.addQuestion(assessment.id, input),
    onSuccess: done,
  });
  const replace = useMutation({
    mutationFn: ({ id, input }: { id: string; input: QuestionInput }) => adminApi.replaceQuestion(assessment.id, id, input),
    onSuccess: done,
  });
  const remove = useMutation({
    mutationFn: (id: string) => adminApi.deleteQuestion(assessment.id, id),
    onSuccess: onChanged,
  });
  const reorder = useMutation({
    mutationFn: (ids: string[]) => adminApi.reorderQuestions(assessment.id, ids),
    onSuccess: onChanged,
  });

  const move = (index: number, delta: number) => {
    const ids = assessment.questions.map((q) => q.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(index + delta, 0, moved);
    reorder.mutate(ids);
  };

  return (
    <section className="card stack">
      <div className="card-header" style={{ marginBottom: 0 }}>
        <h2>Questions</h2>
        {!readOnly && editing?.mode !== 'new' && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing({ mode: 'new' })}>
            + Add question
          </button>
        )}
      </div>

      <ErrorMessage error={remove.error ?? reorder.error} />

      {assessment.questions.length === 0 && editing?.mode !== 'new' && (
        <EmptyState title="No questions yet">Single choice, multiple choice and short answer are supported.</EmptyState>
      )}

      {assessment.questions.map((question, index) =>
        editing?.mode === 'edit' && editing.questionId === question.id ? (
          <QuestionForm
            key={question.id}
            initial={question}
            negativeMarking={assessment.negativeMarking}
            submitting={replace.isPending}
            error={replace.error}
            onSubmit={(input) => replace.mutate({ id: question.id, input })}
            onCancel={() => setEditing(null)}
          />
        ) : (
          <QuestionPreview
            key={question.id}
            index={index}
            question={question}
            negativeMarking={assessment.negativeMarking}
            actions={
              !readOnly && (
                <div className="row">
                  <button type="button" className="btn btn-ghost btn-sm icon-btn" aria-label="Move up" disabled={index === 0 || reorder.isPending} onClick={() => move(index, -1)}>
                    ↑
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm icon-btn"
                    aria-label="Move down"
                    disabled={index === assessment.questions.length - 1 || reorder.isPending}
                    onClick={() => move(index, 1)}
                  >
                    ↓
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing({ mode: 'edit', questionId: question.id })}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    disabled={remove.isPending}
                    onClick={() => window.confirm('Delete this question?') && remove.mutate(question.id)}
                  >
                    Delete
                  </button>
                </div>
              )
            }
          />
        ),
      )}

      {editing?.mode === 'new' && (
        <QuestionForm
          negativeMarking={assessment.negativeMarking}
          submitting={add.isPending}
          error={add.error}
          onSubmit={(input) => add.mutate(input)}
          onCancel={() => setEditing(null)}
        />
      )}
    </section>
  );
}

function QuestionPreview({
  index,
  question,
  negativeMarking,
  actions,
}: {
  index: number;
  question: AdminQuestion;
  negativeMarking: boolean;
  actions: React.ReactNode;
}) {
  return (
    <article className="question-card">
      <div className="row-between">
        <div className="question-meta">
          <strong>Q{index + 1}</strong>
          <StatusBadge tone="info">{QUESTION_TYPE_LABELS[question.type]}</StatusBadge>
          <span>{plural(question.marks, 'mark')}</span>
          {negativeMarking && question.negativeMarks > 0 && <span>−{formatMarks(question.negativeMarks)} if wrong</span>}
        </div>
        {actions}
      </div>
      <p className="prompt">{question.prompt}</p>
      {question.options.length > 0 && (
        <ul className="option-list">
          {question.options.map((option) => (
            <li key={option.id} className={option.isCorrect ? 'correct' : undefined}>
              {option.isCorrect ? '✓' : '○'} {option.text}
            </li>
          ))}
        </ul>
      )}
      {question.type === 'short_answer' && question.referenceAnswer && (
        <p className="muted small">Reference: {question.referenceAnswer}</p>
      )}
    </article>
  );
}
