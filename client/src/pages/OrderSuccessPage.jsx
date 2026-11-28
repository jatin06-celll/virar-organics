import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Clock } from 'lucide-react';
import { getOrderByIdApi } from '../api/orders.js';
import { usePageTitle } from '../hooks/usePageTitle.js';
import { formatPaise } from '../utils/format.js';
import { Button, Card, EmptyState, Spinner, StatusBadge } from '../components/ui/index.js';

const POLL_TIMEOUT_MS = 60_000;
const POLL_INTERVAL_MS = 3_000;

export function OrderSuccessPage() {
  const { id } = useParams();
  usePageTitle('Order Confirmation');
  const [pollStart] = useState(() => Date.now());
  const [timedOut, setTimedOut] = useState(false);

  const orderQuery = useQuery({
    queryKey: ['order', id],
    queryFn: () => getOrderByIdApi(id),
    retry: (count, err) => err?.status !== 404 && count < 1,
    refetchIntervalInBackground: false,
    refetchInterval: (query) => {
      const order = query.state.data?.order;
      if (!order) return false;
      if (order.paymentMethod !== 'ONLINE' || order.status !== 'PENDING') {
        return false;
      }
      if (Date.now() - pollStart >= POLL_TIMEOUT_MS) {
        return false;
      }
      return POLL_INTERVAL_MS;
    },
  });

  const order = orderQuery.data?.order;
  const isPollingOnline = Boolean(
    order && order.paymentMethod === 'ONLINE' && order.status === 'PENDING' && !timedOut
  );

  useEffect(() => {
    if (!order || order.paymentMethod !== 'ONLINE' || order.status !== 'PENDING') {
      return undefined;
    }
    const remaining = Math.max(0, POLL_TIMEOUT_MS - (Date.now() - pollStart));
    const timer = setTimeout(() => setTimedOut(true), remaining);
    return () => clearTimeout(timer);
  }, [order, pollStart]);

  if (orderQuery.isLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  if (orderQuery.isError || !order) {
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

  if (isPollingOnline) {
    return (
      <div className="mx-auto max-w-md py-12">
        <Card className="space-y-4 p-6 text-center sm:p-8">
          <div className="mx-auto flex justify-center">
            <Spinner size="lg" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Confirming your payment...</h1>
          <p className="text-sm text-slate-600">
            Waiting for Stripe confirmation for order #{order.id.slice(0, 8).toUpperCase()}.
          </p>
        </Card>
      </div>
    );
  }

  if (order.paymentMethod === 'ONLINE' && order.status === 'PENDING' && timedOut) {
    return (
      <div className="mx-auto max-w-lg py-10">
        <Card className="space-y-4 p-6 text-center sm:p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-700">
            <Clock className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">Payment confirmation pending</h1>
          <p className="text-sm text-slate-600">
            We will confirm your payment automatically. Check My Orders in a minute.
          </p>
          <div className="pt-2">
            <Link to={`/orders/${order.id}`}>
              <Button>View order</Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl py-6">
      <Card className="space-y-5 p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <CheckCircle2 className="h-9 w-9 shrink-0 text-primary-600" />
          <div>
            <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Order placed!</h1>
            <p className="text-xs text-slate-500">
              Order #{order.id.slice(0, 8).toUpperCase()} ({order.id})
            </p>
          </div>
        </div>

        {order.refundRequired && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Our team will contact you about your refund.
          </p>
        )}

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
