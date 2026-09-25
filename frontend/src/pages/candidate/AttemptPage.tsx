import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { candidateApi } from '../../api/endpoints';
import type { CandidateAttempt, ProctoringEventType } from '../../api/types';
import { ErrorMessage } from '../../components/Feedback';
import { FullPageSpinner } from '../../components/Spinner';
import { AutosaveQueue, localDraftStorage, type AnswerValue, type SaveStatus } from '../../features/attempt/autosave';
import { clockOffset, remainingMs, timerTone } from '../../features/attempt/clock';
import { EventBatcher } from '../../features/attempt/event-batcher';
import { useProctoring } from '../../features/attempt/useProctoring';
import { EVENT_LABELS, formatCountdown } from '../../utils/format';
import { QuestionView } from './QuestionView';
import { ResultView } from './ResultView';

export function AttemptPage() {
  const { attemptId = '' } = useParams();
  const requestStartedAt = useRef(0);
  const [offsetMs, setOffsetMs] = useState(0);

  const query = useQuery({
    queryKey: ['attempt', attemptId],
    queryFn: async () => {
      requestStartedAt.current = Date.now();
      const attempt = await candidateApi.getAttempt(attemptId);
      setOffsetMs(clockOffset(attempt.serverTime, requestStartedAt.current, Date.now()));
      return attempt;
    },
    refetchOnWindowFocus: false,
    staleTime: Infinity,
  });

  if (query.isLoading) {
    return <FullPageSpinner />;
  }
  if (query.error || !query.data) {
    return (
      <div className="full-page-center">
        <div className="stack center">
          <ErrorMessage error={query.error ?? new Error('Attempt not found')} />
          <Link to="/candidate" className="btn btn-secondary">
            Back to my assessments
          </Link>
        </div>
      </div>
    );
  }

  if (query.data.status === 'submitted') {
    return <ResultView attempt={query.data} />;
  }

  return <AttemptRunner key={query.data.id} attempt={query.data} initialOffsetMs={offsetMs} />;
}

interface Toast {
  id: number;
  message: string;
  tone: 'default' | 'warning';
}

function AttemptRunner({ attempt, initialOffsetMs }: { attempt: CandidateAttempt; initialOffsetMs: number }) {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const questions = attempt.questions;
  const proctoring = attempt.assessment.proctoring;

  const offsetRef = useRef(initialOffsetMs);
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>(() =>
    Object.fromEntries(
      Object.entries(attempt.answers).map(([id, a]) => [id, { selectedOptionIds: a.selectedOptionIds, text: a.text }]),
    ),
  );
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [violations, setViolations] = useState(attempt.violationCount);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [msLeft, setMsLeft] = useState(() => remainingMs(attempt.expiresAt, initialOffsetMs));
  const closedRef = useRef(false);

  const current = Math.min(Math.max(Number(searchParams.get('q') ?? 1) - 1, 0), questions.length - 1);
  const goTo = (index: number) => setSearchParams({ q: String(index + 1) }, { replace: true });

  const showToast = useCallback((message: string, tone: Toast['tone'] = 'default') => {
    const id = Date.now() + Math.random();
    setToasts((list) => [...list.slice(-2), { id, message, tone }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 4000);
  }, []);

  /** The server closed the attempt (time up, violation limit, or already submitted elsewhere). */
  const reloadClosedAttempt = useCallback(() => {
    if (closedRef.current) {
      return;
    }
    closedRef.current = true;
    void queryClient.invalidateQueries({ queryKey: ['attempt', attempt.id] });
    void queryClient.invalidateQueries({ queryKey: ['candidate-assignments'] });
  }, [attempt.id, queryClient]);

  const syncClock = useCallback((serverTime: string) => {
    // Response latency makes this slightly noisy; smooth it rather than jump.
    const sample = new Date(serverTime).getTime() - Date.now();
    offsetRef.current = offsetRef.current * 0.7 + sample * 0.3;
  }, []);

  const autosaveRef = useRef<AutosaveQueue | null>(null);
  const eventsRef = useRef<EventBatcher | null>(null);

  // Queues are created per mount (not memoised) so a remount in development
  // does not reuse an instance that the previous cleanup already closed.
  useEffect(() => {
    const autosave = new AutosaveQueue({
      send: (questionId, answer, seq) => candidateApi.saveAnswer(attempt.id, questionId, { ...answer, seq }),
      onStatus: setSaveStatus,
      onClosed: reloadClosedAttempt,
      onServerTime: syncClock,
      storage: localDraftStorage(attempt.id),
      initialSeq: Math.max(0, ...Object.values(attempt.answers).map((a) => a.seq)),
    });
    const events = new EventBatcher({
      send: (batch) => candidateApi.recordEvents(attempt.id, batch),
      onResponse: (response) => {
        setViolations(response.violationCount);
        syncClock(response.serverTime);
        if (response.attemptSubmitted) {
          reloadClosedAttempt();
        }
      },
      onClosed: reloadClosedAttempt,
    });
    autosaveRef.current = autosave;
    eventsRef.current = events;

    // Merge edits that were typed but not saved before a refresh, then resend them.
    const newer = Object.entries(autosave.recoveredDrafts()).filter(
      ([id, draft]) => draft.seq > (attempt.answers[id]?.seq ?? -1),
    );
    if (newer.length > 0) {
      setAnswers((current) => ({ ...current, ...Object.fromEntries(newer.map(([id, d]) => [id, d.answer])) }));
    }
    autosave.resume();

    return () => {
      autosave.close();
      events.close();
    };
  }, [attempt.id, attempt.answers, reloadClosedAttempt, syncClock]);

  const onProctoringEvent = useCallback(
    (type: ProctoringEventType) => {
      if (eventsRef.current?.record(type)) {
        const limit = proctoring.maxViolations;
        const next = violations + 1;
        const suffix = limit > 0 ? ` (${Math.min(next, limit)} of ${limit})` : '';
        showToast(`${EVENT_LABELS[type]} recorded${suffix}`, 'warning');
      }
    },
    [proctoring.maxViolations, showToast, violations],
  );

  const { isFullscreen, requestFullscreen } = useProctoring({
    enabled: true,
    trackedEvents: proctoring.trackedEvents,
    onEvent: onProctoringEvent,
  });

  const submitInFlight = useRef(false);
  const submit = useCallback(async () => {
    if (closedRef.current || submitInFlight.current) {
      return;
    }
    submitInFlight.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await autosaveRef.current?.flushAll();
      await eventsRef.current?.flush();
      await candidateApi.submit(attempt.id);
      reloadClosedAttempt();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        reloadClosedAttempt();
      } else {
        setSubmitError(error);
        setSubmitting(false);
      }
    } finally {
      submitInFlight.current = false;
    }
  }, [attempt.id, reloadClosedAttempt]);

  // Server-synced countdown. Submits automatically at zero.
  useEffect(() => {
    const tick = () => {
      const left = remainingMs(attempt.expiresAt, offsetRef.current);
      setMsLeft(left);
      if (left <= 0) {
        void submit();
      }
    };
    tick();
    const handle = setInterval(tick, 250);
    return () => clearInterval(handle);
  }, [attempt.expiresAt, submit]);

  // Warn before closing the tab while saves are still pending.
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (autosaveRef.current?.hasUnsaved()) {
        event.preventDefault();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  const changeAnswer = (questionId: string, value: AnswerValue, debounceMs: number) => {
    setAnswers((current) => ({ ...current, [questionId]: value }));
    autosaveRef.current?.update(questionId, value, debounceMs);
  };

  const isAnswered = (id: string) => {
    const a = answers[id];
    return !!a && (a.selectedOptionIds.length > 0 || a.text.trim().length > 0);
  };
  const answeredCount = questions.filter((q) => isAnswered(q.id)).length;
  const question = questions[current];
  const tone = timerTone(msLeft);
  // Some mobile browsers have no Fullscreen API; the requirement cannot be enforced there.
  const fullscreenSupported = document.fullscreenEnabled === true;
  const timeUp = msLeft <= 0;

  return (
    <div className="attempt-shell">
      <header className="attempt-header">
        <div className="attempt-title">
          <h1>{attempt.assessment.title}</h1>
          <span className="muted small">
            {answeredCount} of {questions.length} answered
          </span>
        </div>
        <SaveIndicator status={saveStatus} />
        {proctoring.trackedEvents.length > 0 && (
          <span className={`badge ${violations > 0 ? 'badge-warning' : 'badge-neutral'}`} title="Proctoring violations">
            Violations {violations}
            {proctoring.maxViolations > 0 ? ` / ${proctoring.maxViolations}` : ''}
          </span>
        )}
        <div className={`timer ${tone === 'normal' ? '' : tone}`} role="timer" aria-live="off" aria-label="Time remaining">
          {formatCountdown(msLeft)}
        </div>
        <button type="button" className="btn btn-primary" disabled={submitting} onClick={() => setConfirming(true)}>
          Submit
        </button>
      </header>

      <div className="attempt-body">
        <aside className="question-nav" aria-label="Questions">
          <div className="question-nav-grid">
            {questions.map((q, index) => (
              <button
                key={q.id}
                type="button"
                className={`qnav-btn ${isAnswered(q.id) ? 'answered' : ''} ${index === current ? 'current' : ''}`}
                aria-current={index === current ? 'step' : undefined}
                aria-label={`Question ${index + 1}${isAnswered(q.id) ? ', answered' : ''}`}
                onClick={() => goTo(index)}
              >
                {index + 1}
              </button>
            ))}
          </div>
          <div className="legend">
            <span>
              <i className="answered" />
              Answered
            </span>
            <span>
              <i />
              Not answered
            </span>
          </div>
        </aside>

        <main className="question-pane">
          {question && (
            <QuestionView
              key={question.id}
              index={current}
              total={questions.length}
              question={question}
              value={answers[question.id]}
              disabled={submitting || timeUp}
              onChange={(value, debounceMs) => changeAnswer(question.id, value, debounceMs)}
            />
          )}
          <div className="question-footer">
            <button type="button" className="btn btn-secondary" disabled={current === 0} onClick={() => goTo(current - 1)}>
              ← Previous
            </button>
            {current < questions.length - 1 ? (
              <button type="button" className="btn btn-secondary" onClick={() => goTo(current + 1)}>
                Next →
              </button>
            ) : (
              <button type="button" className="btn btn-primary" disabled={submitting} onClick={() => setConfirming(true)}>
                Review & submit
              </button>
            )}
          </div>
        </main>
      </div>

      {confirming && !timeUp && (
        <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="submit-title">
          <div className="card">
            <h2 id="submit-title">Submit your answers?</h2>
            <p className="muted">
              You answered {answeredCount} of {questions.length} questions.
              {answeredCount < questions.length && ' Unanswered questions score zero.'} You cannot change answers after
              submitting.
            </p>
            <ErrorMessage error={submitError} />
            <div className="row">
              <button type="button" className="btn btn-secondary" disabled={submitting} onClick={() => setConfirming(false)}>
                Keep working
              </button>
              <button type="button" className="btn btn-primary" disabled={submitting} onClick={() => void submit()}>
                {submitting ? 'Submitting…' : 'Submit now'}
              </button>
            </div>
          </div>
        </div>
      )}

      {timeUp && (
        <div className="overlay" role="alertdialog" aria-modal="true">
          <div className="card">
            <h2>Time is up</h2>
            <p className="muted">Saving your answers and submitting…</p>
            <ErrorMessage error={submitError} />
            {submitError !== null && (
              <button type="button" className="btn btn-primary" onClick={() => void submit()}>
                Retry
              </button>
            )}
          </div>
        </div>
      )}

      {proctoring.requireFullscreen && fullscreenSupported && !isFullscreen && !timeUp && !submitting && (
        <div className="overlay" role="alertdialog" aria-modal="true" aria-labelledby="fs-title">
          <div className="card">
            <h2 id="fs-title">Fullscreen required</h2>
            <p className="muted">
              This assessment runs in fullscreen. Leaving fullscreen is recorded. Your timer keeps running.
            </p>
            <button type="button" className="btn btn-primary" onClick={() => void requestFullscreen()}>
              Return to fullscreen
            </button>
          </div>
        </div>
      )}

      <div className="toast-stack" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast ${toast.tone === 'warning' ? 'warning' : ''}`}>
            {toast.message}
          </div>
        ))}
      </div>
    </div>
  );
}

function SaveIndicator({ status }: { status: SaveStatus }) {
  const labels: Record<SaveStatus, string> = {
    idle: 'All changes saved',
    pending: 'Unsaved changes…',
    saving: 'Saving…',
    saved: 'All changes saved',
    offline: 'Offline, retrying…',
    error: 'Could not save, retrying…',
  };
  const isError = status === 'offline' || status === 'error';
  return (
    <span className={`save-status ${isError ? 'error' : ''}`} aria-live="polite">
      {labels[status]}
    </span>
  );
}
