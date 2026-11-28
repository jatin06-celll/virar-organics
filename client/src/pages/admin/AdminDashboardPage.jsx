import { Card, PageHeader } from '../../components/ui/index.js';
import { usePageTitle } from '../../hooks/usePageTitle.js';

export function AdminDashboardPage() {
  usePageTitle('Admin Dashboard');

  return (
    <div>
      <PageHeader
        title="Admin Dashboard"
        subtitle="Overview metrics and management will be wired in Part F6."
      />
      <Card className="p-6 text-sm text-slate-600">
        Welcome to the Admin Console.
      </Card>
    </div>
  );
}
