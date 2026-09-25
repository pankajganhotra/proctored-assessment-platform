import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { candidateApi } from '../../api/endpoints';
import type { CandidateAssignment } from '../../api/types';
import { EmptyState, ErrorMessage, StatusBadge } from '../../components/Feedback';
import { Spinner } from '../../components/Spinner';
import { formatDateTime, formatMarks, plural } from '../../utils/format';

function describe(assignment: CandidateAssignment) {
  const { attempt, canStart } = assignment;
  if (attempt?.status === 'submitted') {
    return { tone: 'success' as const, label: 'Submitted' };
  }
  if (attempt?.status === 'in_progress') {
    return canStart ? { tone: 'info' as const, label: 'In progress' } : { tone: 'warning' as const, label: 'Closing…' };
  }
  if (canStart) {
    return { tone: 'neutral' as const, label: 'Not started' };
  }
  return { tone: 'danger' as const, label: assignment.dueAt ? 'Deadline passed' : 'Unavailable' };
}

export function CandidateDashboardPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['candidate-assignments'],
    queryFn: candidateApi.listAssignments,
  });

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1>My assessments</h1>
          <p className="muted">Assessments assigned to you. Each can be attempted once.</p>
        </div>
      </div>

      {isLoading && <Spinner />}
      <ErrorMessage error={error} />
      {data && data.length === 0 && (
        <EmptyState title="Nothing assigned yet">You will see assessments here once a recruiter assigns them.</EmptyState>
      )}

      {data && data.length > 0 && (
        <div className="card-grid">
          {data.map((assignment) => {
            const status = describe(assignment);
            const { assessment, attempt } = assignment;
            return (
              <article key={assignment.id} className="card assessment-card">
                <div className="row-between">
                  <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
                  {assignment.dueAt && <span className="muted small">Due {formatDateTime(assignment.dueAt)}</span>}
                </div>
                <h3>{assessment.title}</h3>
                {assessment.description && <p className="muted small">{assessment.description}</p>}
                <div className="meta-list">
                  <span>{assessment.durationMinutes} min</span>
                  <span>{plural(assessment.questionCount, 'question')}</span>
                  <span>{plural(assessment.totalMarks, 'mark')}</span>
                </div>
                {attempt?.status === 'submitted' && attempt.score != null && (
                  <p>
                    Score <strong>{formatMarks(attempt.score)}</strong> / {formatMarks(attempt.maxScore ?? 0)}
                    {attempt.pendingReview > 0 && <span className="muted small"> · {attempt.pendingReview} awaiting review</span>}
                  </p>
                )}
                <div style={{ marginTop: 'auto' }}>
                  {attempt?.status === 'submitted' ? (
                    <Link to={`/candidate/attempts/${attempt.id}`} className="btn btn-secondary btn-block">
                      View result
                    </Link>
                  ) : attempt?.status === 'in_progress' && assignment.canStart ? (
                    <Link to={`/candidate/attempts/${attempt.id}`} className="btn btn-primary btn-block">
                      Resume
                    </Link>
                  ) : assignment.canStart ? (
                    <Link to={`/candidate/assignments/${assignment.id}`} className="btn btn-primary btn-block">
                      Start
                    </Link>
                  ) : attempt ? (
                    <Link to={`/candidate/attempts/${attempt.id}`} className="btn btn-secondary btn-block">
                      View
                    </Link>
                  ) : (
                    <button type="button" className="btn btn-secondary btn-block" disabled>
                      Not available
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
