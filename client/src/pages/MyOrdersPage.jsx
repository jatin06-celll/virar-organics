import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Package } from 'lucide-react';
import { getMyOrdersApi } from '../api/orders.js';
import { usePageTitle } from '../hooks/usePageTitle.js';
import { formatDateTime, formatPaise } from '../utils/format.js';
import {
  Card,
  EmptyState,
  PageHeader,
  Pagination,
  Skeleton,
  StatusBadge,
} from '../components/ui/index.js';

export function MyOrdersPage() {
  usePageTitle('My Orders');
  const navigate = useNavigate();
  const [page, setPage] = useState(1);

  const ordersQuery = useQuery({
    queryKey: ['my-orders', page],
    queryFn: () => getMyOrdersApi({ page, pageSize: 12 }),
  });

  const data = ordersQuery.data;
  const items = data?.items || [];

  return (
    <div className="space-y-6">
      <PageHeader title="My Orders" subtitle="Track your orders, payments, and deliveries." />

      {ordersQuery.isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i} className="p-4">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="mt-2 h-4 w-72" />
            </Card>
          ))}
        </div>
      ) : ordersQuery.isError ? (
        <EmptyState
          title="Could not load orders"
          message={ordersQuery.error?.message || 'Please try again.'}
          actionLabel="Try again"
          onAction={() => ordersQuery.refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No orders yet"
          message="You haven't placed any orders yet."
          actionLabel="Browse products"
          onAction={() => navigate('/')}
        />
      ) : (
        <>
          <div className="space-y-3">
            {items.map((order) => {
              const itemSummary = order.items.map((i) => `${i.name} × ${i.qty}`).join(', ');
              return (
                <Link key={order.id} to={`/orders/${order.id}`} className="block">
                  <Card className="p-4 transition-shadow hover:shadow-md sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900">
                            Order #{order.id.slice(0, 8).toUpperCase()}
                          </span>
                          <StatusBadge status={order.status} type="order" />
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                            {order.paymentMethod}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          Placed on {formatDateTime(order.createdAt)}
                        </p>
                      </div>

                      <p className="text-base font-bold text-slate-900 price-tabular">
                        {formatPaise(order.totalPaise)}
                      </p>
                    </div>
                    <p className="mt-2 line-clamp-1 text-sm text-slate-600">{itemSummary}</p>
                  </Card>
                </Link>
              );
            })}
          </div>

          <Pagination
            page={page}
            pageSize={data?.pageSize || 12}
            total={data?.total || 0}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}
