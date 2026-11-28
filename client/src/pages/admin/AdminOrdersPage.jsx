import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  getAdminOrderByIdApi,
  getAdminOrdersApi,
  updateOrderStatusApi,
} from '../../api/admin.js';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Drawer,
  EmptyState,
  Input,
  PageHeader,
  Pagination,
  Skeleton,
  Spinner,
  StatusBadge,
  Table,
} from '../../components/ui/index.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { usePageTitle } from '../../hooks/usePageTitle.js';
import { cn } from '../../utils/cn.js';
import { formatDateTime, formatPaise } from '../../utils/format.js';

const STATUS_TABS = [
  { key: '', label: 'All' },
  { key: 'PENDING', label: 'Pending' },
  { key: 'PAID', label: 'Paid' },
  { key: 'SHIPPED', label: 'Shipped' },
  { key: 'DELIVERED', label: 'Delivered' },
  { key: 'CANCELLED', label: 'Cancelled' },
];

function getNextActions(order) {
  if (!order) return [];
  switch (order.status) {
    case 'PENDING':
      return [
        ...(order.paymentMethod === 'COD'
          ? [{ status: 'PAID', label: 'Mark as paid', variant: 'primary' }]
          : []),
        { status: 'CANCELLED', label: 'Cancel', variant: 'danger', requiresConfirm: true },
      ];
    case 'PAID':
      return [
        { status: 'SHIPPED', label: 'Mark shipped', variant: 'primary' },
        { status: 'CANCELLED', label: 'Cancel', variant: 'danger', requiresConfirm: true },
      ];
    case 'SHIPPED':
      return [
        { status: 'DELIVERED', label: 'Mark delivered', variant: 'primary' },
        { status: 'CANCELLED', label: 'Cancel', variant: 'danger', requiresConfirm: true },
      ];
    default:
      return [];
  }
}

export function AdminOrdersPage() {
  usePageTitle('Admin Orders');
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);

  const debouncedSearch = useDebounce(searchInput.trim(), 400);

  const ordersQuery = useQuery({
    queryKey: ['admin', 'orders', { status: statusFilter, search: debouncedSearch, page }],
    queryFn: () =>
      getAdminOrdersApi({
        status: statusFilter || undefined,
        search: debouncedSearch || undefined,
        page,
        pageSize: 12,
      }),
    placeholderData: keepPreviousData,
  });

  const orderDetailQuery = useQuery({
    queryKey: ['admin', 'order', selectedOrderId],
    queryFn: () => getAdminOrderByIdApi(selectedOrderId),
    enabled: Boolean(selectedOrderId),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }) => updateOrderStatusApi(id, status),
    onSuccess: (data, variables) => {
      setCancelConfirmOpen(false);
      if (data?.order) {
        queryClient.setQueryData(['admin', 'order', variables.id], { order: data.order });
      }
      queryClient.invalidateQueries({ queryKey: ['admin', 'orders'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'order', variables.id] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['admin', 'products'] });

      if (variables.status === 'CANCELLED') {
        toast.success('Order cancelled, stock returned');
      } else {
        toast.success(`Order marked as ${variables.status.toLowerCase()}`);
      }
    },
    onError: (err, variables) => {
      setCancelConfirmOpen(false);
      if (
        err?.status === 409 ||
        err?.code === 'INVALID_TRANSITION' ||
        err?.code === 'CONFLICT'
      ) {
        toast.error('This order was changed by someone else');
        queryClient.invalidateQueries({ queryKey: ['admin', 'orders'] });
        queryClient.invalidateQueries({ queryKey: ['admin', 'order', variables.id] });
      } else {
        toast.error(err?.message || 'Failed to update order status');
      }
    },
  });

  const orders = ordersQuery.data?.items ?? [];
  const total = ordersQuery.data?.total ?? 0;
  const pageSize = ordersQuery.data?.pageSize ?? 12;

  const listRowOrder = orders.find((o) => o.id === selectedOrderId) || null;
  const activeOrder = orderDetailQuery.data?.order || listRowOrder;
  const nextActions = getNextActions(activeOrder);

  const paymentRefs = activeOrder
    ? [
        activeOrder.razorpayOrderId && `Razorpay Order: ${activeOrder.razorpayOrderId}`,
        activeOrder.razorpayPaymentId && `Razorpay Payment: ${activeOrder.razorpayPaymentId}`,
        activeOrder.stripeSessionId && `Stripe Session: ${activeOrder.stripeSessionId}`,
        activeOrder.stripePaymentIntentId && `Stripe Intent: ${activeOrder.stripePaymentIntentId}`,
      ].filter(Boolean)
    : [];

  const activeTabLabel = STATUS_TABS.find((t) => t.key === statusFilter)?.label || 'All';

  return (
    <div className="space-y-5">
      <PageHeader
        title="Orders"
        subtitle="Review customer orders, inspect payment details, and advance fulfilment status."
      />

      <Card className="space-y-4 p-4">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Order status filter">
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key || 'ALL'}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setStatusFilter(tab.key);
                  setPage(1);
                }}
                className={cn(
                  'min-h-[36px] rounded-lg px-3 text-sm font-medium transition-colors',
                  active
                    ? 'bg-primary-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            aria-label="Search orders"
            placeholder="Search by order ID, customer name, or email..."
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              setPage(1);
            }}
            className="pl-9"
          />
        </div>
      </Card>

      {ordersQuery.isLoading ? (
        <Card className="space-y-3 p-4" aria-label="Loading orders">
          {[0, 1, 2, 3].map((idx) => (
            <Skeleton key={idx} className="h-14 w-full" />
          ))}
        </Card>
      ) : ordersQuery.isError ? (
        <Card className="p-6 text-center">
          <p className="text-sm text-red-600">
            {ordersQuery.error?.message || 'Failed to load orders.'}
          </p>
          <Button variant="secondary" className="mt-3" onClick={() => ordersQuery.refetch()}>
            Try again
          </Button>
        </Card>
      ) : orders.length === 0 ? (
        <EmptyState
          title={
            statusFilter
              ? `No ${activeTabLabel.toLowerCase()} orders`
              : 'No orders found'
          }
          message={
            searchInput || statusFilter
              ? 'Try clearing your search or switching to another status tab.'
              : 'Customer orders will appear here once placed.'
          }
          actionLabel={searchInput || statusFilter ? 'Clear filters' : undefined}
          onAction={
            searchInput || statusFilter
              ? () => {
                  setSearchInput('');
                  setStatusFilter('');
                  setPage(1);
                }
              : undefined
          }
        />
      ) : (
        <>
          <Table>
            <thead className="border-b border-borderWarm bg-slate-50/70 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3">Order</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Payment</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borderWarm">
              {orders.map((order) => (
                <tr
                  key={order.id}
                  onClick={() => setSelectedOrderId(order.id)}
                  className="cursor-pointer transition-colors hover:bg-primary-50/40"
                >
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                    #{order.id.slice(0, 8).toUpperCase()}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {formatDateTime(order.createdAt)}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{order.customer?.name || '—'}</p>
                    <p className="text-xs text-slate-500">{order.customer?.email || '—'}</p>
                  </td>
                  <td className="px-4 py-3 text-xs font-medium text-slate-700">
                    {order.paymentMethod}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900 price-tabular">
                    {formatPaise(order.totalPaise)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={order.status} />
                      {order.refundRequired && <Badge variant="danger">Refund needed</Badge>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>

          <Pagination page={page} pageSize={pageSize} total={total} onPageChange={setPage} />
        </>
      )}

      <Drawer
        open={Boolean(selectedOrderId)}
        onClose={() => {
          if (!statusMutation.isPending) {
            setSelectedOrderId(null);
          }
        }}
        title={
          activeOrder
            ? `Order #${activeOrder.id.slice(0, 8).toUpperCase()}`
            : 'Order Details'
        }
        side="right"
        widthClass="w-full max-w-lg"
      >
        {orderDetailQuery.isLoading && !activeOrder ? (
          <div className="flex min-h-[200px] items-center justify-center">
            <Spinner />
          </div>
        ) : !activeOrder ? (
          <p className="text-sm text-red-600">Could not load order details.</p>
        ) : (
          <div className="space-y-5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-borderWarm pb-3">
              <div>
                <p className="font-mono text-xs text-slate-500">{activeOrder.id}</p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <StatusBadge status={activeOrder.status} />
                {activeOrder.refundRequired && <Badge variant="danger">Refund needed</Badge>}
              </div>
            </div>

            {nextActions.length > 0 && (
              <div className="rounded-xl border border-borderWarm bg-slate-50/80 p-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Update status
                </p>
                <div className="flex flex-wrap gap-2">
                  {nextActions.map((action) => (
                    <Button
                      key={action.status}
                      variant={action.variant}
                      size="sm"
                      disabled={statusMutation.isPending}
                      loading={
                        statusMutation.isPending &&
                        statusMutation.variables?.status === action.status
                      }
                      onClick={() => {
                        if (action.requiresConfirm) {
                          setCancelConfirmOpen(true);
                        } else {
                          statusMutation.mutate({ id: activeOrder.id, status: action.status });
                        }
                      }}
                    >
                      {action.label}
                    </Button>
                  ))}
                </div>
              </div>
            )}

            <section className="space-y-1">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Customer
              </h3>
              <p className="font-medium text-slate-900">{activeOrder.customer?.name || '—'}</p>
              <p className="text-slate-600">{activeOrder.customer?.email || '—'}</p>
            </section>

            {activeOrder.address && (
              <section className="space-y-1">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Delivery Address
                </h3>
                <p className="font-medium text-slate-900">{activeOrder.address.fullName}</p>
                <p className="text-slate-600">{activeOrder.address.phone}</p>
                <p className="text-slate-600">
                  {activeOrder.address.line1}
                  {activeOrder.address.line2 ? `, ${activeOrder.address.line2}` : ''}
                </p>
                <p className="text-slate-600">
                  {activeOrder.address.city}, {activeOrder.address.state} –{' '}
                  {activeOrder.address.pincode}
                </p>
              </section>
            )}

            <section className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Items
              </h3>
              <div className="divide-y divide-borderWarm rounded-xl border border-borderWarm">
                {(activeOrder.items || []).map((item) => (
                  <div
                    key={item.productId}
                    className="flex items-center justify-between gap-3 px-3 py-2.5"
                  >
                    <div>
                      <p className="font-medium text-slate-900">{item.name}</p>
                      <p className="text-xs text-slate-500">
                        {formatPaise(item.pricePaise)} × {item.qty}
                      </p>
                    </div>
                    <p className="font-medium text-slate-900 price-tabular">
                      {formatPaise(item.pricePaise * item.qty)}
                    </p>
                  </div>
                ))}
                <div className="flex items-center justify-between bg-slate-50/80 px-3 py-2.5 font-semibold text-slate-900">
                  <span>Total</span>
                  <span className="price-tabular">{formatPaise(activeOrder.totalPaise)}</span>
                </div>
              </div>
            </section>

            <section className="space-y-1">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Payment & Timestamps
              </h3>
              <p className="text-slate-700">
                <span className="font-medium">Method:</span> {activeOrder.paymentMethod}
              </p>
              {paymentRefs.map((refLine) => (
                <p key={refLine} className="font-mono text-xs text-slate-600">
                  {refLine}
                </p>
              ))}
              <p className="text-slate-700">
                <span className="font-medium">Created:</span>{' '}
                {formatDateTime(activeOrder.createdAt)}
              </p>
              {activeOrder.paidAt && (
                <p className="text-slate-700">
                  <span className="font-medium">Paid:</span> {formatDateTime(activeOrder.paidAt)}
                </p>
              )}
              {activeOrder.expiresAt && (
                <p className="text-slate-700">
                  <span className="font-medium">Expires:</span>{' '}
                  {formatDateTime(activeOrder.expiresAt)}
                </p>
              )}
            </section>
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={cancelConfirmOpen}
        onClose={() => setCancelConfirmOpen(false)}
        onConfirm={() =>
          activeOrder &&
          statusMutation.mutate({ id: activeOrder.id, status: 'CANCELLED' })
        }
        title="Cancel this order?"
        message="Cancelling will return the stock for all items to inventory."
        confirmLabel="Confirm cancel"
        loading={statusMutation.isPending}
      />
    </div>
  );
}
