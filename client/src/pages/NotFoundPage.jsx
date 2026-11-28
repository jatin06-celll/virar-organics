import { Link } from 'react-router-dom';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { usePageTitle } from '../hooks/usePageTitle.js';

export function NotFoundPage() {
  usePageTitle('Page Not Found');

  return (
    <div className="mx-auto max-w-lg py-12">
      <EmptyState
        title="404 — Page not found"
        message="The page you are looking for does not exist or has been moved."
      />
      <div className="mt-4 text-center">
        <Link
          to="/"
          className="inline-flex min-h-[40px] items-center rounded-lg bg-primary-600 px-4 text-sm font-medium text-white hover:bg-primary-700"
        >
          Back to Home
        </Link>
      </div>
    </div>
  );
}
