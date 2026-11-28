import { Link } from 'react-router-dom';
import { Card } from '../components/ui/Card.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { usePageTitle } from '../hooks/usePageTitle.js';

export function HomePage() {
  usePageTitle('Organic Pantry Staples');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Virar Organics"
        subtitle="Fresh, unpolished, farm-direct organic staples delivered from Virar."
      />
      <Card className="p-6">
        <p className="text-sm text-slate-600">
          Storefront catalog, cart, checkout, and admin CRM will be wired in the upcoming parts.
        </p>
        {import.meta.env.DEV && (
          <p className="mt-3 text-sm">
            <Link to="/_styleguide" className="font-medium text-primary-700 hover:underline">
              Open dev UI Styleguide →
            </Link>
          </p>
        )}
      </Card>
    </div>
  );
}
