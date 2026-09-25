import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { candidateApi } from '../../api/endpoints';
import { ErrorMessage } from '../../components/Feedback';
import { FullPageSpinner } from '../../components/Spinner';

export function StartAssessmentPage() {
  const { assignmentId = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [agreed, setAgreed] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const { data, isLoading, error: loadError } = useQuery({
    queryKey: ['candidate-assignments'],
    queryFn: candidateApi.listAssignments,
  });

  if (isLoading) {
    return <FullPageSpinner />;
  }
  const assignment = data?.find((a) => a.id === assignmentId);
  if (loadError || !assignment) {
    return <ErrorMessage error={loadError ?? new Error('Assessment not found')} />;
  }
  if (assignment.attempt) {
    return <Navigate to={`/candidate/attempts/${assignment.attempt.id}`} replace />;
  }

  const { assessment } = assignment;

  const start = async () => {
    setStarting(true);
    setError(null);
    // Fullscreen must be requested from the click itself, before any await.
    const fullscreen =
      assessment.requireFullscreen && document.fullscreenEnabled
        ? document.documentElement.requestFullscreen().catch(() => undefined)
        : Promise.resolve();
    try {
      await fullscreen;
      const attempt = await candidateApi.start(assignment.id);
      void queryClient.invalidateQueries({ queryKey: ['candidate-assignments'] });
      navigate(`/candidate/attempts/${attempt.id}`, { replace: true });
    } catch (err) {
      setError(err);
      setStarting(false);
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => undefined);
      }
    }
  };

  return (
    <div className="stack-lg" style={{ maxWidth: 720 }}>
      <div>
        <Link to="/candidate" className="breadcrumb">
          ← My assessments
        </Link>
        <h1>{assessment.title}</h1>
        {assessment.description && <p className="muted">{assessment.description}</p>}
      </div>

      <div className="stat-grid">
        <div className="stat">
          <div className="stat-label">Duration</div>
          <div className="stat-value">{assessment.durationMinutes} min</div>
        </div>
        <div className="stat">
          <div className="stat-label">Questions</div>
          <div className="stat-value">{assessment.questionCount}</div>
        </div>
        <div className="stat">
          <div className="stat-label">Total marks</div>
          <div className="stat-value">{assessment.totalMarks}</div>
        </div>
      </div>

      {assessment.instructions && (
        <section className="card stack">
          <h2>Instructions</h2>
          <p style={{ whiteSpace: 'pre-wrap' }}>{assessment.instructions}</p>
        </section>
      )}

      <section className="card stack">
        <h2>Before you begin</h2>
        <ul className="stack" style={{ margin: 0, paddingLeft: 20, gap: 6 }}>
          <li>The timer starts when you press Start and keeps running if you close the tab.</li>
          <li>Answers save automatically. If you refresh or lose connection you can resume where you left off.</li>
          <li>When time runs out your answers are submitted automatically.</li>
          {assessment.negativeMarking && <li>Wrong answers on choice questions lose marks. Unanswered questions do not.</li>}
          {assessment.requireFullscreen && <li>The assessment runs in fullscreen. Leaving fullscreen is recorded.</li>}
          <li>Switching tabs, copying, pasting and right-clicking may be recorded and shared with the recruiter.</li>
          {assessment.maxViolations > 0 && (
            <li>
              After <strong>{assessment.maxViolations}</strong> recorded violations your attempt is submitted automatically.
            </li>
          )}
        </ul>
        <label className="checkbox">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />I have read the
          instructions and I am ready to start.
        </label>
        <ErrorMessage error={error} />
        <button type="button" className="btn btn-primary" disabled={!agreed || starting} onClick={() => void start()}>
          {starting ? 'Starting…' : 'Start assessment'}
        </button>
      </section>
    </div>
  );
}
