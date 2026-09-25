import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { adminApi } from '../../api/endpoints';
import type { AdminAttempt, AdminAttemptQuestion, ProctoringTimeline, QuestionOutcome } from '../../api/types';
import { ErrorMessage, StatusBadge } from '../../components/Feedback';
import { FullPageSpinner, Spinner } from '../../components/Spinner';
import {
  EVENT_LABELS,
  formatCountdown,
  formatDateTime,
  formatMarks,
  formatOffset,
  formatTime,
  plural,
  QUESTION_TYPE_LABELS,
  SUBMIT_REASON_LABELS,
} from '../../utils/format';

const OUTCOME_BADGES: Record<QuestionOutcome, { tone: 'success' | 'danger' | 'neutral' | 'warning' | 'info'; label: string }> = {
  correct: { tone: 'success', label: 'Correct' },
  incorrect: { tone: 'danger', label: 'Incorrect' },
  unanswered: { tone: 'neutral', label: 'Unanswered' },
  pending_review: { tone: 'warning', label: 'Needs review' },
  reviewed: { tone: 'info', label: 'Reviewed' },
};

export function AttemptReviewPage() {
  const { attemptId = '' } = useParams();
  const attempt = useQuery({
    queryKey: ['admin-attempt', attemptId],
    queryFn: () => adminApi.getAttempt(attemptId),
    refetchInterval: (query) => (query.state.data?.status === 'in_progress' ? 10_000 : false),
  });
  const timeline = useQuery({
    queryKey: ['admin-attempt-events', attemptId],
    queryFn: () => adminApi.getTimeline(attemptId),
    refetchInterval: () => (attempt.data?.status === 'in_progress' ? 10_000 : false),
  });

  if (attempt.isLoading) {
    return <FullPageSpinner />;
  }
  if (attempt.error || !attempt.data) {
    return <ErrorMessage error={attempt.error ?? new Error('Attempt not found')} />;
  }

  const data = attempt.data;
  const endedAt = data.submittedAt ?? null;
  const timeTaken = endedAt ? new Date(endedAt).getTime() - new Date(data.startedAt).getTime() : null;

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <Link to={`/admin/assessments/${data.assessment.id}`} className="breadcrumb">
            ← {data.assessment.title}
          </Link>
          <h1>{data.candidate.name}</h1>
          <p className="muted">{data.candidate.email}</p>
        </div>
        <div className="stack" style={{ alignItems: 'flex-end', gap: 6 }}>
          {data.status === 'in_progress' ? (
            <StatusBadge tone="info">In progress</StatusBadge>
          ) : (
            <StatusBadge tone={data.submitReason === 'violation_limit' ? 'danger' : 'success'}>
              {data.submitReason ? SUBMIT_REASON_LABELS[data.submitReason] : 'Submitted'}
            </StatusBadge>
          )}
          <span className="muted small">Started {formatDateTime(data.startedAt)}</span>
        </div>
      </div>

      <div className="stat-grid">
        <Stat label="Score" value={data.result ? `${formatMarks(data.result.score)} / ${formatMarks(data.result.maxScore)}` : '—'} />
        <Stat label="Correct" value={data.result?.correctCount ?? '—'} />
        <Stat label="Incorrect" value={data.result?.incorrectCount ?? '—'} />
        <Stat label="Unanswered" value={data.result?.unansweredCount ?? '—'} />
        <Stat label="To review" value={data.result?.pendingReviewCount ?? '—'} />
        <Stat
          label="Violations"
          value={`${data.violationCount}${data.assessment.maxViolations ? ` / ${data.assessment.maxViolations}` : ''}`}
        />
        <Stat label="Time taken" value={timeTaken != null ? formatCountdown(timeTaken) : '—'} />
      </div>

      <div className="stack-lg">
        <section className="stack">
          <h2>Answers</h2>
          {data.questions.map((question, index) => (
            <AnswerCard key={question.id} attempt={data} question={question} index={index} />
          ))}
        </section>

        <section className="card stack">
          <div className="card-header" style={{ marginBottom: 0 }}>
            <h2>Proctoring timeline</h2>
            {timeline.isFetching && <Spinner label="Refreshing" />}
          </div>
          <ErrorMessage error={timeline.error} />
          {timeline.data && <Timeline attempt={data} timeline={timeline.data} />}
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
    </div>
  );
}

function AnswerCard({ attempt, question, index }: { attempt: AdminAttempt; question: AdminAttemptQuestion; index: number }) {
  const chosen = new Set(question.answer?.selectedOptionIds ?? []);
  const outcome = question.outcome ? OUTCOME_BADGES[question.outcome] : null;

  return (
    <article className="question-card">
      <div className="row-between">
        <div className="question-meta">
          <strong>Q{index + 1}</strong>
          <span>{QUESTION_TYPE_LABELS[question.type]}</span>
          <span>{plural(question.marks, 'mark')}</span>
        </div>
        <div className="row">
          {outcome && <StatusBadge tone={outcome.tone}>{outcome.label}</StatusBadge>}
          {question.awarded != null && (
            <strong>
              {question.awarded > 0 ? '+' : ''}
              {formatMarks(question.awarded)}
            </strong>
          )}
        </div>
      </div>
      <p className="prompt">{question.prompt}</p>

      {question.type === 'short_answer' ? (
        <div className="stack">
          <div className="alert alert-info" style={{ whiteSpace: 'pre-wrap' }}>
            {question.answer?.text.trim() ? question.answer.text : <em>No answer</em>}
          </div>
          {question.referenceAnswer && <p className="muted small">Reference: {question.referenceAnswer}</p>}
          {question.feedback && <p className="small">Feedback: {question.feedback}</p>}
          {attempt.status === 'submitted' && question.answer?.text.trim() && (
            <GradeForm attemptId={attempt.id} question={question} />
          )}
        </div>
      ) : (
        <ul className="option-list">
          {question.options.map((option) => (
            <li
              key={option.id}
              className={[option.isCorrect ? 'correct' : '', chosen.has(option.id) ? 'chosen' : ''].join(' ').trim() || undefined}
            >
              {chosen.has(option.id) ? '●' : '○'} {option.text}
              {option.isCorrect && <span className="muted small">(correct)</span>}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

function GradeForm({ attemptId, question }: { attemptId: string; question: AdminAttemptQuestion }) {
  const queryClient = useQueryClient();
  const [awarded, setAwarded] = useState(question.outcome === 'reviewed' ? (question.awarded ?? 0) : 0);
  const [feedback, setFeedback] = useState(question.feedback);

  const grade = useMutation({
    mutationFn: () => adminApi.gradeAnswer(attemptId, question.id, awarded, feedback),
    onSuccess: (updated) => {
      queryClient.setQueryData(['admin-attempt', attemptId], updated);
      void queryClient.invalidateQueries({ queryKey: ['assignments'] });
    },
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    grade.mutate();
  };

  return (
    <form className="row" onSubmit={onSubmit} style={{ alignItems: 'flex-end' }}>
      <label className="field" style={{ width: 120 }}>
        <span>Marks (max {formatMarks(question.marks)})</span>
        <input type="number" min={0} max={question.marks} step={0.25} value={awarded} onChange={(e) => setAwarded(Number(e.target.value))} />
      </label>
      <label className="field" style={{ flex: 1, minWidth: 200 }}>
        <span>Feedback</span>
        <input maxLength={2000} value={feedback} onChange={(e) => setFeedback(e.target.value)} />
      </label>
      <button type="submit" className="btn btn-primary" disabled={grade.isPending}>
        {question.outcome === 'reviewed' ? 'Update grade' : 'Save grade'}
      </button>
      <ErrorMessage error={grade.error} />
    </form>
  );
}

function Timeline({ attempt, timeline }: { attempt: AdminAttempt; timeline: ProctoringTimeline }) {
  const counts = Object.entries(timeline.countsByType);
  return (
    <div className="stack">
      {counts.length > 0 ? (
        <div className="row">
          {counts.map(([type, count]) => (
            <StatusBadge key={type} tone="warning">
              {EVENT_LABELS[type as keyof typeof EVENT_LABELS]}: {count}
            </StatusBadge>
          ))}
        </div>
      ) : (
        <p className="muted">No proctoring events were recorded.</p>
      )}
      <ol className="timeline">
        <li className="milestone">
          <div>
            <strong>Started</strong>
          </div>
          <div className="when">{formatTime(attempt.startedAt)} · +00:00</div>
        </li>
        {timeline.events.map((event) => (
          <li key={event.id} className={event.countsAsViolation ? 'violation' : undefined}>
            <div>
              <strong>{EVENT_LABELS[event.type]}</strong>
              {!event.countsAsViolation && <span className="muted small"> (not counted)</span>}
              {event.details && <span className="muted small"> · {event.details}</span>}
            </div>
            <div className="when">
              {formatTime(event.occurredAt)} · {formatOffset(attempt.startedAt, event.occurredAt)}
            </div>
          </li>
        ))}
        {attempt.submittedAt && (
          <li className="milestone">
            <div>
              <strong>{attempt.submitReason ? SUBMIT_REASON_LABELS[attempt.submitReason] : 'Submitted'}</strong>
            </div>
            <div className="when">
              {formatTime(attempt.submittedAt)} · {formatOffset(attempt.startedAt, attempt.submittedAt)}
            </div>
          </li>
        )}
      </ol>
    </div>
  );
}
