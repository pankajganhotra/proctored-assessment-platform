import { Navigate, Outlet, useLocation } from 'react-router-dom';
import type { Role } from '../api/types';
import { FullPageSpinner } from '../components/Spinner';
import { useAuth } from './AuthContext';

export const homeFor = (role: Role) => (role === 'admin' ? '/admin' : '/candidate');

export function RequireRole({ role }: { role: Role }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <FullPageSpinner />;
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (user.role !== role) {
    return <Navigate to={homeFor(user.role)} replace />;
  }
  return <Outlet />;
}
