import { Card, PageHeader } from '../../components/ui/index.js';
import { usePageTitle } from '../../hooks/usePageTitle.js';

export function AdminOrdersPage() {
  usePageTitle('Admin Orders');

  return (
    <div>
      <PageHeader
        title="Orders"
        subtitle="Order management and status updates will be wired in Part F7."
      />
      <Card className="p-6 text-sm text-slate-600">
        Admin Orders management coming in Part F7.
      </Card>
    </div>
  );
}
