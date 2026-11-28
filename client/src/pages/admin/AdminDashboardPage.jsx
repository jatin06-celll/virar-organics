import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, ArrowRight, IndianRupee, RefreshCw, ShoppingBag, Users } from 'lucide-react';
import { getDashboardApi } from '../../api/admin.js';
import { Button, Card, PageHeader, Skeleton } from '../../components/ui/index.js';
import { usePageTitle } from '../../hooks/usePageTitle.js';
import { formatPaise } from '../../utils/format.js';

export function AdminDashboardPage() {
  usePageTitle('Admin Dashboard');

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['admin', 'dashboard'],
    queryFn: getDashboardApi,
  });

  const stats = [
    {
      label: 'Orders today',
      value: data ? String(data.ordersToday ?? 0) : '0',
      to: '/admin/orders',
      linkLabel: 'View orders',
      icon: ShoppingBag,
      accent: 'bg-primary-50 text-primary-700',
    },
    {
      label: 'Revenue this month',
      value: data ? formatPaise(data.revenueThisMonthPaise ?? 0) : formatPaise(0),
      to: '/admin/orders',
      linkLabel: 'View orders',
      icon: IndianRupee,
      accent: 'bg-emerald-50 text-emerald-700',
    },
    {
      label: 'New leads',
      value: data ? String(data.newLeads ?? 0) : '0',
      to: '/admin/leads',
      linkLabel: 'View leads',
      icon: Users,
      accent: 'bg-accent-100 text-accent-700',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin Dashboard"
        subtitle="Today's orders, monthly revenue, and incoming bulk enquiries."
      />

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3" aria-label="Loading dashboard metrics">
          {[0, 1, 2].map((idx) => (
            <Card key={idx} className="p-5">
              <div className="flex items-start justify-between">
                <div className="space-y-2">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-8 w-24" />
                </div>
                <Skeleton className="h-10 w-10 rounded-lg" />
              </div>
              <Skeleton className="mt-4 h-4 w-24" />
            </Card>
          ))}
        </div>
      ) : isError ? (
        <Card className="p-6">
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600">
                <AlertCircle className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Failed to load dashboard metrics
                </h2>
                <p className="mt-0.5 text-sm text-slate-600">
                  {error?.message || 'Unable to fetch admin dashboard data.'}
                </p>
              </div>
            </div>
            <Button variant="secondary" onClick={() => refetch()} loading={isFetching}>
              <RefreshCw className="h-4 w-4" />
              Retry
            </Button>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {stats.map((stat) => {
            const Icon = stat.icon;
            return (
              <Link
                key={stat.label}
                to={stat.to}
                className="group block rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500"
              >
                <Card className="h-full p-5 transition-shadow group-hover:shadow-md">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-slate-600">{stat.label}</p>
                      <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
                        {stat.value}
                      </p>
                    </div>
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${stat.accent}`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                  </div>
                  <div className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-primary-700 group-hover:underline">
                    <span>{stat.linkLabel}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
