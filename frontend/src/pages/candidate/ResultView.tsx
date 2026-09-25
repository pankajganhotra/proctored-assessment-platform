import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import type { CandidateAttempt } from '../../api/types';
import { exitFullscreenQuietly } from '../../features/attempt/useProctoring';
import { formatDateTime, formatMarks, SUBMIT_REASON_LABELS } from '../../utils/format';

export function ResultView({ attempt }: { attempt: CandidateAttempt }) {
  useEffect(() => {
    void exitFullscreenQuietly();
    try {
      localStorage.removeItem(`examly.drafts.${attempt.id}`);
    } catch {
      // Nothing to clean up.
    }
  }, [attempt.id]);

  const result = attempt.result;
  const reason = attempt.submitReason;

  return (
    <div className="auth-page">
      <div className="auth-card" style={{ maxWidth: 520 }}>
        <div className="result-hero">
          <span className={`badge ${reason === 'violation_limit' ? 'badge-danger' : 'badge-success'}`}>
            {reason ? SUBMIT_REASON_LABELS[reason] : 'Submitted'}
          </span>
          <h1>{attempt.assessment.title}</h1>
          <p className="muted small">Submitted {formatDateTime(attempt.submittedAt)}</p>
          {result ? (
            <div className="score-ring">
              {formatMarks(result.score)}
              <small> / {formatMarks(result.maxScore)}</small>
            </div>
          ) : (
            <p className="muted">Your score is being calculated.</p>
          )}
        </div>

        {result && (
          <div className="stat-grid">
            <div className="stat">
              <div className="stat-label">Correct</div>
              <div className="stat-value">{result.correctCount}</div>
            </div>
            <div className="stat">
              <div className="stat-label">Incorrect</div>
              <div className="stat-value">{result.incorrectCount}</div>
            </div>
            <div className="stat">
              <div className="stat-label">Unanswered</div>
              <div className="stat-value">{result.unansweredCount}</div>
            </div>
          </div>
        )}

        {result && result.pendingReviewCount > 0 && (
          <div className="alert alert-info">
            {result.pendingReviewCount} written answer{result.pendingReviewCount === 1 ? ' is' : 's are'} waiting for
            review. The score above covers the auto-graded questions and any reviewed answers.
          </div>
        )}
        {reason === 'violation_limit' && (
          <div className="alert alert-warning">
            This attempt was closed because the proctoring violation limit was reached.
          </div>
        )}

        <Link to="/candidate" className="btn btn-primary btn-block">
          Back to my assessments
        </Link>
      </div>
    </div>
  );
}
