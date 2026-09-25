import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { adminApi } from '../../api/endpoints';
import { AssessmentStatusBadge } from '../../components/AssessmentStatusBadge';
import { ErrorMessage } from '../../components/Feedback';
import { FullPageSpinner } from '../../components/Spinner';
import { plural } from '../../utils/format';
import { AssessmentSettingsForm } from './AssessmentSettingsForm';
import { CandidatesPanel } from './CandidatesPanel';
import { QuestionsSection } from './QuestionsSection';

type Tab = 'setup' | 'candidates';

export function AssessmentPage() {
  const { assessmentId = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab | null>(null);

  const { data: assessment, isLoading, error } = useQuery({
    queryKey: ['assessment', assessmentId],
    queryFn: () => adminApi.getAssessment(assessmentId),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['assessment', assessmentId] });
    void queryClient.invalidateQueries({ queryKey: ['assessments'] });
  };

  const publish = useMutation({ mutationFn: () => adminApi.publishAssessment(assessmentId), onSuccess: refresh });
  const archive = useMutation({ mutationFn: () => adminApi.archiveAssessment(assessmentId), onSuccess: refresh });
  const remove = useMutation({
    mutationFn: () => adminApi.deleteAssessment(assessmentId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['assessments'] });
      navigate('/admin');
    },
  });

  if (isLoading) {
    return <FullPageSpinner />;
  }
  if (error || !assessment) {
    return <ErrorMessage error={error ?? new Error('Assessment not found')} />;
  }

  const isDraft = assessment.status === 'draft';
  const activeTab: Tab = tab ?? (isDraft ? 'setup' : 'candidates');

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <Link to="/admin" className="breadcrumb">
            ← Assessments
          </Link>
          <div className="row">
            <h1>{assessment.title}</h1>
            <AssessmentStatusBadge status={assessment.status} />
          </div>
          <div className="meta-list" style={{ marginTop: 6 }}>
            <span>{plural(assessment.questionCount, 'question')}</span>
            <span>{plural(assessment.totalMarks, 'mark')}</span>
            <span>{assessment.durationMinutes} min</span>
          </div>
        </div>
        <div className="actions">
          {isDraft && (
            <>
              <button
                type="button"
                className="btn btn-danger"
                disabled={remove.isPending}
                onClick={() => window.confirm('Delete this draft and its questions?') && remove.mutate()}
              >
                Delete draft
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={publish.isPending || assessment.questionCount === 0}
                title={assessment.questionCount === 0 ? 'Add a question first' : undefined}
                onClick={() =>
                  window.confirm('Publishing locks questions and settings. Continue?') && publish.mutate()
                }
              >
                Publish
              </button>
            </>
          )}
          {assessment.status === 'published' && (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={archive.isPending}
              onClick={() =>
                window.confirm('Archived assessments cannot be started by candidates. Continue?') && archive.mutate()
              }
            >
              Archive
            </button>
          )}
        </div>
      </div>

      <ErrorMessage error={publish.error ?? archive.error ?? remove.error} />

      {!isDraft && (
        <div className="alert alert-info">
          This assessment is {assessment.status}. Questions and settings are locked so every candidate is scored the
          same way.
        </div>
      )}

      <div className="tabs" role="tablist">
        <button type="button" role="tab" className="tab" aria-selected={activeTab === 'setup'} onClick={() => setTab('setup')}>
          Questions & settings
        </button>
        <button
          type="button"
          role="tab"
          className="tab"
          aria-selected={activeTab === 'candidates'}
          onClick={() => setTab('candidates')}
        >
          Candidates & submissions
        </button>
      </div>

      {activeTab === 'setup' ? (
        <div className="stack-lg">
          <AssessmentSettingsForm assessment={assessment} readOnly={!isDraft} onSaved={refresh} />
          <QuestionsSection assessment={assessment} readOnly={!isDraft} onChanged={refresh} />
        </div>
      ) : (
        <CandidatesPanel assessment={assessment} />
      )}
    </div>
  );
}
