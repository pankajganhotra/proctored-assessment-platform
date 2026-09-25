import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

export function AppLayout() {
  const { user, logout } = useAuth();
  const home = user?.role === 'admin' ? '/admin' : '/candidate';

  return (
    <div className="app-shell">
      <header className="topbar">
        <Link to={home} className="brand">
          <span className="brand-mark" aria-hidden>
            ✓
          </span>
          Examly
        </Link>
        <nav className="topbar-nav">
          {user?.role === 'admin' && <NavLink to="/admin">Assessments</NavLink>}
          {user?.role === 'candidate' && <NavLink to="/candidate">My assessments</NavLink>}
        </nav>
        <div className="topbar-user">
          <span className="topbar-name">
            {user?.name}
            <small>{user?.role}</small>
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={logout}>
            Sign out
          </button>
        </div>
      </header>
      <main className="page">
        <Outlet />
      </main>
    </div>
  );
}
