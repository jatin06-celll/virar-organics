import { Card, PageHeader } from '../../components/ui/index.js';
import { usePageTitle } from '../../hooks/usePageTitle.js';

export function AdminLeadsPage() {
  usePageTitle('Leads CRM');

  return (
    <div>
      <PageHeader
        title="Leads CRM"
        subtitle="Bulk order enquiries and follow-ups will be wired in Part F7."
      />
      <Card className="p-6 text-sm text-slate-600">
        Welcome to the Sales & Admin CRM workspace.
      </Card>
    </div>
  );
}
