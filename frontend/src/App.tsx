import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthContext';
import { homeFor, RequireRole } from './auth/RequireRole';
import { AppLayout } from './components/Layout';
import { FullPageSpinner } from './components/Spinner';
import { AssessmentPage } from './pages/admin/AssessmentPage';
import { AssessmentsListPage } from './pages/admin/AssessmentsListPage';
import { AttemptReviewPage } from './pages/admin/AttemptReviewPage';
import { AttemptPage } from './pages/candidate/AttemptPage';
import { CandidateDashboardPage } from './pages/candidate/CandidateDashboardPage';
import { StartAssessmentPage } from './pages/candidate/StartAssessmentPage';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { RegisterPage } from './pages/RegisterPage';

function RootRedirect() {
  const { user, loading } = useAuth();
  if (loading) {
    return <FullPageSpinner />;
  }
  return <Navigate to={user ? homeFor(user.role) : '/login'} replace />;
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      <Route element={<RequireRole role="admin" />}>
        <Route element={<AppLayout />}>
          <Route path="/admin" element={<AssessmentsListPage />} />
          <Route path="/admin/assessments/:assessmentId" element={<AssessmentPage />} />
          <Route path="/admin/attempts/:attemptId" element={<AttemptReviewPage />} />
        </Route>
      </Route>

      <Route element={<RequireRole role="candidate" />}>
        <Route element={<AppLayout />}>
          <Route path="/candidate" element={<CandidateDashboardPage />} />
          <Route path="/candidate/assignments/:assignmentId" element={<StartAssessmentPage />} />
        </Route>
        {/* The attempt runs without the app chrome to keep the candidate focused. */}
        <Route path="/candidate/attempts/:attemptId" element={<AttemptPage />} />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
