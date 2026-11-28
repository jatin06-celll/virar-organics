import { Link, Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.js';
import { Card } from './ui/Card.jsx';
import { Spinner } from './ui/Spinner.jsx';

export function ProtectedRoute({ roles = [], children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center" aria-label="Checking session">
        <Spinner size="lg" />
      </div>
    );
  }

  if (!user) {
    const nextPath = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/login?next=${nextPath}`} replace />;
  }

  if (roles.length > 0 && !roles.includes(user.role)) {
    return (
      <div className="mx-auto max-w-md py-12">
        <Card className="p-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-semibold text-slate-900">You do not have access</h1>
          <p className="mt-1 text-sm text-slate-600">
            Your account ({user.role}) does not have permission to view this page.
          </p>
          <Link
            to="/"
            className="mt-5 inline-flex min-h-[40px] items-center rounded-lg bg-primary-600 px-4 text-sm font-medium text-white hover:bg-primary-700"
          >
            Back to Home
          </Link>
        </Card>
      </div>
    );
  }

  return children;
}
