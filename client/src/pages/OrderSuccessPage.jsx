import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { getOrderByIdApi } from '../api/orders.js';
import { usePageTitle } from '../hooks/usePageTitle.js';
import { formatPaise } from '../utils/format.js';
import { Button, Card, EmptyState, Spinner, StatusBadge } from '../components/ui/index.js';

export function OrderSuccessPage() {
  const { id } = useParams();
  usePageTitle('Order Confirmed');

  const orderQuery = useQuery({
    queryKey: ['order', id],
    queryFn: () => getOrderByIdApi(id),
    retry: (count, err) => err?.status !== 404 && count < 1,
  });

  if (orderQuery.isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  if (orderQuery.isError || !orderQuery.data?.order) {
    return (
      <div className="mx-auto max-w-lg py-10">
        <EmptyState
          title="Order not found"
          message={orderQuery.error?.message || 'We could not find this order.'}
        />
        <div className="mt-4 text-center">
          <Link to="/" className="text-sm font-medium text-primary-700 hover:underline">
            Back to shop
          </Link>
        </div>
      </div>
    );
  }

  const { order } = orderQuery.data;

  return (
    <div className="mx-auto max-w-xl py-6">
      <Card className="space-y-5 p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <CheckCircle2 className="h-9 w-9 shrink-0 text-primary-600" />
          <div>
            <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Order placed!</h1>
            <p className="text-xs text-slate-500">Order ID: {order.id}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-canvas p-4">
          <div>
            <p className="text-xs text-slate-500">Status</p>
            <StatusBadge status={order.status} type="order" className="mt-1" />
          </div>
          <div className="text-right">
            <p className="text-xs text-slate-500">Total ({order.paymentMethod})</p>
            <p className="text-lg font-bold text-slate-900 price-tabular">
              {formatPaise(order.totalPaise)}
            </p>
          </div>
        </div>

        <ul className="divide-y divide-borderWarm text-sm">
          {order.items.map((item) => (
            <li key={item.productId} className="flex justify-between py-2">
              <span className="text-slate-700">
                {item.name} × {item.qty}
              </span>
              <span className="font-medium text-slate-900 price-tabular">
                {formatPaise(item.pricePaise * item.qty)}
              </span>
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap gap-3 pt-2">
          <Link to="/orders" className="flex-1">
            <Button className="w-full">View my orders</Button>
          </Link>
          <Link to="/" className="flex-1">
            <Button variant="secondary" className="w-full">
              Continue shopping
            </Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}
