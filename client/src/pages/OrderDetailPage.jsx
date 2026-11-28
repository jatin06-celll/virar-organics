import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, CreditCard, XCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import { cancelOrderApi, getOrderByIdApi, payOrderApi } from '../api/orders.js';
import { usePageTitle } from '../hooks/usePageTitle.js';
import { formatDateTime, formatPaise } from '../utils/format.js';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  PageHeader,
  Spinner,
  StatusBadge,
} from '../components/ui/index.js';
import { cn } from '../utils/cn.js';

const TIMELINE_STEPS = ['PENDING', 'PAID', 'SHIPPED', 'DELIVERED'];

function formatRemaining(ms) {
  if (ms <= 0) return '00:00';
  const totalSec = Math.floor(ms / 1000);
  const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

export function OrderDetailPage() {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [expiredError, setExpiredError] = useState(false);

  const orderQuery = useQuery({
    queryKey: ['order', id],
    queryFn: () => getOrderByIdApi(id),
    retry: (count, err) => err?.status !== 404 && count < 1,
  });

  const order = orderQuery.data?.order;
  usePageTitle(order ? `Order #${order.id.slice(0, 8).toUpperCase()}` : 'Order Details');

  const isPendingOnline = order?.paymentMethod === 'ONLINE' && order?.status === 'PENDING';
  const expiresAtMs = order?.expiresAt ? new Date(order.expiresAt).getTime() : null;

  useEffect(() => {
    if (!isPendingOnline || !expiresAtMs) return undefined;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isPendingOnline, expiresAtMs]);

  const payMutation = useMutation({
    mutationFn: () => payOrderApi(id),
    onSuccess: (data) => {
      if (data.checkout?.url) {
        window.location.assign(data.checkout.url);
      }
    },
    onError: (err) => {
      if (err.code === 'ORDER_EXPIRED') {
        setExpiredError(true);
        queryClient.invalidateQueries({ queryKey: ['order', id] });
        toast.error('This order expired');
      } else {
        toast.error(err.message || 'Could not start payment');
      }
    },
  });

  const cancelMutation = useMutation({
    mutationFn: () => cancelOrderApi(id),
    onSuccess: () => {
      setCancelOpen(false);
      queryClient.invalidateQueries({ queryKey: ['order', id] });
      queryClient.invalidateQueries({ queryKey: ['my-orders'] });
      toast.success('Order cancelled and stock released');
    },
    onError: (err) => {
      toast.error(err.message || 'Could not cancel order');
    },
  });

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
          message={
            orderQuery.error?.status === 404
              ? 'This order does not exist or belongs to another account.'
              : orderQuery.error?.message || 'Could not load order.'
          }
        />
        <div className="mt-4 text-center">
          <Link to="/orders" className="text-sm font-medium text-primary-700 hover:underline">
            ← Back to My Orders
          </Link>
        </div>
      </div>
    );
  }

  const isExpired = expiredError || Boolean(isPendingOnline && expiresAtMs && nowMs >= expiresAtMs);
  const currentStepIdx = TIMELINE_STEPS.indexOf(order.status);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Order #${order.id.slice(0, 8).toUpperCase()}`}
        subtitle={`Placed on ${formatDateTime(order.createdAt)}`}
        actions={
          <Link to="/orders" className="text-sm font-medium text-primary-700 hover:underline">
            ← All Orders
          </Link>
        }
      />

      {order.refundRequired && (
        <Card className="border-amber-200 bg-amber-50 p-4 text-sm font-medium text-amber-900">
          Our team will contact you about your refund.
        </Card>
      )}

      {isPendingOnline && !isExpired && (
        <Card className="flex flex-col justify-between gap-4 border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5 text-sm text-amber-900">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-semibold">Payment not completed. You can try again below.</p>
              {expiresAtMs && (
                <p className="text-xs">
                  Payment window closes in{' '}
                  <span className="font-semibold price-tabular">
                    {formatRemaining(expiresAtMs - nowMs)}
                  </span>
                </p>
              )}
            </div>
          </div>
          <Button
            onClick={() => payMutation.mutate()}
            loading={payMutation.isPending}
            disabled={payMutation.isPending}
          >
            <CreditCard className="h-4 w-4" />
            Pay now
          </Button>
        </Card>
      )}

      {isPendingOnline && isExpired && (
        <Card className="border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">
          This order expired.
        </Card>
      )}

      {/* Status Timeline */}
      <Card className="p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">Order Status</h2>
          <StatusBadge status={order.status} type="order" />
        </div>

        {order.status === 'CANCELLED' ? (
          <div className="flex items-center gap-2 text-sm font-medium text-red-700">
            <XCircle className="h-5 w-5" />
            <span>This order was cancelled.</span>
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-2">
            {TIMELINE_STEPS.map((step, idx) => {
              const reached = currentStepIdx >= idx;
              return (
                <div key={step} className="flex flex-col items-center text-center">
                  <div
                    className={cn(
                      'flex h-8 w-8 items-center justify-center rounded-full border text-xs font-semibold',
                      reached
                        ? 'border-primary-600 bg-primary-600 text-white'
                        : 'border-borderWarm bg-canvas text-slate-400'
                    )}
                  >
                    {reached ? <CheckCircle2 className="h-4 w-4" /> : idx + 1}
                  </div>
                  <span
                    className={cn(
                      'mt-1.5 text-xs font-medium',
                      reached ? 'text-slate-900' : 'text-slate-400'
                    )}
                  >
                    {step}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <h2 className="mb-3 text-base font-semibold text-slate-900">Items</h2>
          <ul className="divide-y divide-borderWarm text-sm">
            {order.items.map((item) => (
              <li key={item.productId} className="flex justify-between gap-3 py-2.5">
                <div>
                  <p className="font-medium text-slate-900">{item.name}</p>
                  <p className="text-xs text-slate-500">
                    {formatPaise(item.pricePaise)} × {item.qty}
                  </p>
                </div>
                <span className="font-semibold text-slate-900 price-tabular">
                  {formatPaise(item.pricePaise * item.qty)}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex justify-between border-t border-borderWarm pt-3 text-base font-bold text-slate-900">
            <span>Total</span>
            <span className="price-tabular">{formatPaise(order.totalPaise)}</span>
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="space-y-2 p-5 text-sm">
            <h2 className="text-base font-semibold text-slate-900">Delivery & Payment</h2>
            <p className="font-medium text-slate-800">{order.address.fullName}</p>
            <p className="text-slate-600">{order.address.phone}</p>
            <p className="text-slate-600">
              {order.address.line1}
              {order.address.line2 ? `, ${order.address.line2}` : ''}
            </p>
            <p className="text-slate-600">
              {order.address.city}, {order.address.state} – {order.address.pincode}
            </p>
            <div className="border-t border-borderWarm pt-2 text-xs text-slate-600">
              <p>Payment Method: {order.paymentMethod}</p>
              {order.paidAt && <p>Paid at: {formatDateTime(order.paidAt)}</p>}
            </div>
          </Card>

          {order.status === 'PENDING' && (
            <Button
              variant="danger"
              className="w-full"
              onClick={() => setCancelOpen(true)}
            >
              Cancel order
            </Button>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={() => cancelMutation.mutate()}
        loading={cancelMutation.isPending}
        title="Cancel this order?"
        message="Cancelling will release the reserved stock back to the store."
        confirmLabel="Yes, cancel order"
      />
    </div>
  );
}
