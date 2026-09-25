import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDeferredValue, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { adminApi } from '../../api/endpoints';
import type { AdminAssignment, AssessmentDetail, AssignResult } from '../../api/types';
import { EmptyState, ErrorMessage, StatusBadge } from '../../components/Feedback';
import { Spinner } from '../../components/Spinner';
import { formatDateTime, formatMarks, SUBMIT_REASON_LABELS } from '../../utils/format';

export function CandidatesPanel({ assessment }: { assessment: AssessmentDetail }) {
  const assignments = useQuery({
    queryKey: ['assignments', assessment.id],
    queryFn: () => adminApi.listAssignments(assessment.id),
    // Keep the submissions view fresh while candidates are taking the assessment.
    refetchInterval: 15_000,
  });

  return (
    <div className="stack-lg">
      {assessment.status === 'published' && (
        <AssignForm assessmentId={assessment.id} assignedIds={new Set(assignments.data?.map((a) => a.candidate.id))} />
      )}
      {assessment.status === 'draft' && (
        <div className="alert alert-warning">Publish the assessment before assigning it to candidates.</div>
      )}

      <section className="card stack">
        <div className="card-header" style={{ marginBottom: 0 }}>
          <h2>Submissions</h2>
          {assignments.isFetching && <Spinner label="Refreshing" />}
        </div>
        <ErrorMessage error={assignments.error} />
        {assignments.data && assignments.data.length === 0 && (
          <EmptyState title="Not assigned to anyone yet" />
        )}
        {assignments.data && assignments.data.length > 0 && (
          <SubmissionsTable assessmentId={assessment.id} rows={assignments.data} maxViolations={assessment.proctoring.maxViolations} />
        )}
      </section>
    </div>
  );
}

function AssignForm({ assessmentId, assignedIds }: { assessmentId: string; assignedIds: Set<string> }) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dueAt, setDueAt] = useState('');
  const [result, setResult] = useState<AssignResult | null>(null);

  const candidates = useQuery({
    queryKey: ['candidates', deferredSearch],
    queryFn: () => adminApi.listCandidates(deferredSearch),
  });

  const assign = useMutation({
    mutationFn: () =>
      adminApi.assign(assessmentId, [...selected], dueAt ? new Date(dueAt).toISOString() : undefined),
    onSuccess: (res) => {
      setResult(res);
      setSelected(new Set());
      void queryClient.invalidateQueries({ queryKey: ['assignments', assessmentId] });
    },
  });

  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });

  const available = candidates.data?.filter((c) => !assignedIds.has(c.id)) ?? [];

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setResult(null);
    assign.mutate();
  };

  return (
    <form className="card stack" onSubmit={onSubmit}>
      <h2>Assign candidates</h2>
      <div className="grid-2">
        <label className="field">
          <span>Search candidates</span>
          <input type="search" placeholder="Name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <label className="field">
          <span>Deadline (optional)</span>
          <input type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
        </label>
      </div>

      <div className="table-wrap" style={{ maxHeight: 260, overflowY: 'auto' }}>
        {candidates.isLoading ? (
          <div style={{ padding: 16 }}>
            <Spinner />
          </div>
        ) : available.length === 0 ? (
          <p className="muted" style={{ padding: 16 }}>
            {candidates.data?.length ? 'Every matching candidate is already assigned.' : 'No candidates found.'}
          </p>
        ) : (
          <table>
            <tbody>
              {available.map((candidate) => (
                <tr key={candidate.id}>
                  <td style={{ width: 40 }}>
                    <input
                      type="checkbox"
                      aria-label={`Select ${candidate.name}`}
                      checked={selected.has(candidate.id)}
                      onChange={() => toggle(candidate.id)}
                    />
                  </td>
                  <td>
                    {candidate.name}
                    <span className="sub">{candidate.email}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <ErrorMessage error={assign.error} />
      {result && (
        <div className="alert alert-success">
          Assigned to {result.assigned} candidate{result.assigned === 1 ? '' : 's'}.
          {result.alreadyAssigned.length > 0 && ` ${result.alreadyAssigned.length} already had it.`}
          {result.invalidCandidateIds.length > 0 && ` ${result.invalidCandidateIds.length} could not be found.`}
        </div>
      )}
      <div className="row">
        <button type="submit" className="btn btn-primary" disabled={selected.size === 0 || assign.isPending}>
          {assign.isPending ? 'Assigning…' : `Assign ${selected.size || ''}`.trim()}
        </button>
      </div>
    </form>
  );
}

function AttemptStatus({ row }: { row: AdminAssignment }) {
  const attempt = row.attempt;
  if (!attempt) {
    const overdue = row.dueAt && new Date(row.dueAt) < new Date();
    return <StatusBadge tone={overdue ? 'danger' : 'neutral'}>{overdue ? 'Missed' : 'Not started'}</StatusBadge>;
  }
  if (attempt.status === 'in_progress') {
    return <StatusBadge tone="info">In progress</StatusBadge>;
  }
  return (
    <>
      <StatusBadge tone={attempt.submitReason === 'violation_limit' ? 'danger' : 'success'}>Submitted</StatusBadge>
      <span className="sub">{attempt.submitReason ? SUBMIT_REASON_LABELS[attempt.submitReason] : ''}</span>
    </>
  );
}

function SubmissionsTable({
  assessmentId,
  rows,
  maxViolations,
}: {
  assessmentId: string;
  rows: AdminAssignment[];
  maxViolations: number;
}) {
  const queryClient = useQueryClient();
  const revoke = useMutation({
    mutationFn: (assignmentId: string) => adminApi.revokeAssignment(assessmentId, assignmentId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['assignments', assessmentId] }),
  });

  return (
    <>
      <ErrorMessage error={revoke.error} />
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Candidate</th>
              <th>Status</th>
              <th>Score</th>
              <th>Violations</th>
              <th>Started / submitted</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>
                  {row.candidate.name}
                  <span className="sub">{row.candidate.email}</span>
                </td>
                <td>
                  <AttemptStatus row={row} />
                </td>
                <td>
                  {row.attempt?.score != null ? (
                    <>
                      <strong>{formatMarks(row.attempt.score)}</strong> / {formatMarks(row.attempt.maxScore ?? 0)}
                      {row.attempt.pendingReview > 0 && <span className="sub">{row.attempt.pendingReview} to review</span>}
                    </>
                  ) : (
                    '—'
                  )}
                </td>
                <td>
                  {row.attempt ? (
                    <StatusBadge tone={row.attempt.violationCount > 0 ? 'warning' : 'neutral'}>
                      {row.attempt.violationCount}
                      {maxViolations > 0 ? ` / ${maxViolations}` : ''}
                    </StatusBadge>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="small">
                  {row.attempt ? formatDateTime(row.attempt.startedAt) : `Due ${formatDateTime(row.dueAt)}`}
                  {row.attempt?.submittedAt && <span className="sub">{formatDateTime(row.attempt.submittedAt)}</span>}
                </td>
                <td style={{ textAlign: 'right' }}>
                  {row.attempt ? (
                    <Link to={`/admin/attempts/${row.attempt.id}`} className="btn btn-secondary btn-sm">
                      Review
                    </Link>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={revoke.isPending}
                      onClick={() => window.confirm(`Remove ${row.candidate.name} from this assessment?`) && revoke.mutate(row.id)}
                    >
                      Unassign
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
