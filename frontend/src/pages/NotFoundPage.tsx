import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="full-page-center stack center">
      <h1>Page not found</h1>
      <Link to="/" className="btn btn-secondary">
        Go home
      </Link>
    </div>
  );
}
