import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { adminApi } from '../../api/endpoints';
import type { AssessmentStatus } from '../../api/types';
import { AssessmentStatusBadge } from '../../components/AssessmentStatusBadge';
import { EmptyState, ErrorMessage } from '../../components/Feedback';
import { Spinner } from '../../components/Spinner';
import { formatDateTime, plural } from '../../utils/format';

const FILTERS: { label: string; value: AssessmentStatus | undefined }[] = [
  { label: 'All', value: undefined },
  { label: 'Drafts', value: 'draft' },
  { label: 'Published', value: 'published' },
  { label: 'Archived', value: 'archived' },
];

export function AssessmentsListPage() {
  const [status, setStatus] = useState<AssessmentStatus | undefined>();
  const [creating, setCreating] = useState(false);
  const { data, isLoading, error } = useQuery({
    queryKey: ['assessments', status ?? 'all'],
    queryFn: () => adminApi.listAssessments(status),
  });

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1>Assessments</h1>
          <p className="muted">Build assessments, publish them and assign them to candidates.</p>
        </div>
        {!creating && (
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            New assessment
          </button>
        )}
      </div>

      {creating && <NewAssessmentForm onCancel={() => setCreating(false)} />}

      <div className="tabs" role="tablist">
        {FILTERS.map((filter) => (
          <button
            key={filter.label}
            type="button"
            role="tab"
            className="tab"
            aria-selected={status === filter.value}
            onClick={() => setStatus(filter.value)}
          >
            {filter.label}
          </button>
        ))}
      </div>

      {isLoading && <Spinner />}
      <ErrorMessage error={error} />

      {data && data.length === 0 && (
        <EmptyState title="No assessments here yet">Create one to get started.</EmptyState>
      )}

      {data && data.length > 0 && (
        <div className="card-grid">
          {data.map((assessment) => (
            <Link key={assessment.id} to={`/admin/assessments/${assessment.id}`} className="card assessment-card">
              <div className="row-between">
                <AssessmentStatusBadge status={assessment.status} />
                <span className="muted small">Updated {formatDateTime(assessment.updatedAt)}</span>
              </div>
              <h3>{assessment.title}</h3>
              {assessment.description && <p className="muted small">{assessment.description}</p>}
              <div className="meta-list">
                <span>{plural(assessment.questionCount, 'question')}</span>
                <span>{plural(assessment.totalMarks, 'mark')}</span>
                <span>{assessment.durationMinutes} min</span>
                {assessment.negativeMarking && <span>Negative marking</span>}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function NewAssessmentForm({ onCancel }: { onCancel: () => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [durationMinutes, setDuration] = useState(30);

  const create = useMutation({
    mutationFn: () => adminApi.createAssessment({ title, durationMinutes }),
    onSuccess: (assessment) => {
      void queryClient.invalidateQueries({ queryKey: ['assessments'] });
      navigate(`/admin/assessments/${assessment.id}`);
    },
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate();
  };

  return (
    <form className="card stack" onSubmit={onSubmit}>
      <h2>New assessment</h2>
      <div className="grid-2">
        <label className="field">
          <span>Title</span>
          <input required minLength={3} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
        </label>
        <label className="field">
          <span>Duration (minutes)</span>
          <input
            type="number"
            required
            min={1}
            max={600}
            value={durationMinutes}
            onChange={(e) => setDuration(Number(e.target.value))}
          />
        </label>
      </div>
      <ErrorMessage error={create.error} />
      <div className="row">
        <button type="submit" className="btn btn-primary" disabled={create.isPending}>
          {create.isPending ? 'Creating…' : 'Create and add questions'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
