import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { getProductsApi } from '../api/products.js';
import { createOrderApi } from '../api/orders.js';
import { useCart } from '../hooks/useCart.js';
import { usePageTitle } from '../hooks/usePageTitle.js';
import { addressSchema } from '../utils/validators.js';
import { INDIAN_STATES } from '../constants/indianStates.js';
import { formatPaise } from '../utils/format.js';
import {
  Button,
  Card,
  EmptyState,
  FormField,
  Input,
  PageHeader,
  Select,
} from '../components/ui/index.js';

const LAST_ADDRESS_KEY = 'vo_last_address';

function loadLastAddress() {
  try {
    const raw = localStorage.getItem(LAST_ADDRESS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function CheckoutPage() {
  usePageTitle('Checkout');
  const navigate = useNavigate();
  const { items, setQty, removeItem, clearCart } = useCart();
  const [paymentMethod, setPaymentMethod] = useState('COD');
  const [outOfStockItems, setOutOfStockItems] = useState(null);
  const [serverError, setServerError] = useState('');

  const cartSignature = useMemo(
    () => items.map((i) => `${i.productId}:${i.qty}`).join(','),
    [items]
  );

  // Keep a single Idempotency-Key per checkout attempt so retries / double-clicks
  // return the same order; regenerate only when cart contents change or after success.
  const idempotencyKeyRef = useRef(crypto.randomUUID());
  const prevSigRef = useRef(cartSignature);
  useEffect(() => {
    if (prevSigRef.current !== cartSignature) {
      idempotencyKeyRef.current = crypto.randomUUID();
      prevSigRef.current = cartSignature;
      setOutOfStockItems(null);
    }
  }, [cartSignature]);

  const savedAddr = useMemo(loadLastAddress, []);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(addressSchema),
    defaultValues: {
      fullName: savedAddr?.fullName || '',
      phone: savedAddr?.phone || '',
      line1: savedAddr?.line1 || '',
      line2: savedAddr?.line2 || '',
      city: savedAddr?.city || '',
      state: savedAddr?.state || 'Maharashtra',
      pincode: savedAddr?.pincode || '',
    },
  });

  const ids = items.map((i) => i.productId);
  const productsQuery = useQuery({
    queryKey: ['checkout-products', ids.join(',')],
    queryFn: () => getProductsApi({ ids: ids.join(','), pageSize: 50 }),
    enabled: ids.length > 0,
  });

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-lg py-10">
        <EmptyState
          title="Your cart is empty"
          message="Add products to your cart before checking out."
          actionLabel="Browse products"
          onAction={() => navigate('/')}
        />
      </div>
    );
  }

  const productById = new Map((productsQuery.data?.items || []).map((p) => [p.id, p]));
  let estimatedTotalPaise = 0;
  for (const item of items) {
    const p = productById.get(item.productId);
    if (p) estimatedTotalPaise += p.pricePaise * item.qty;
  }

  function applyAvailableStock() {
    if (!outOfStockItems) return;
    for (const short of outOfStockItems) {
      if (short.available <= 0) {
        removeItem(short.productId);
      } else {
        setQty(short.productId, short.available);
      }
    }
    setOutOfStockItems(null);
    setServerError('');
    toast.success('Cart updated to available stock');
  }

  async function onSubmit(addressValues) {
    setServerError('');
    setOutOfStockItems(null);

    try {
      const data = await createOrderApi(
        {
          items: items.map((i) => ({ productId: i.productId, qty: i.qty })),
          address: addressValues,
          paymentMethod,
        },
        idempotencyKeyRef.current
      );

      try {
        localStorage.setItem(LAST_ADDRESS_KEY, JSON.stringify(addressValues));
      } catch {
        // Ignore storage errors
      }

      clearCart();
      idempotencyKeyRef.current = crypto.randomUUID();

      if (paymentMethod === 'ONLINE' && data.checkout?.url) {
        window.location.assign(data.checkout.url);
        return;
      }

      navigate(`/order-success/${data.order.id}`, { replace: true });
    } catch (err) {
      if (err.code === 'OUT_OF_STOCK' && Array.isArray(err.extra?.items)) {
        setOutOfStockItems(err.extra.items);
        setServerError('Some items in your cart do not have enough stock.');
        return;
      }

      if (err.code === 'VALIDATION_ERROR' && Array.isArray(err.details)) {
        for (const d of err.details) {
          const fieldName = d.field?.replace(/^address\./, '');
          if (fieldName && ['fullName', 'phone', 'line1', 'line2', 'city', 'state', 'pincode'].includes(fieldName)) {
            setError(fieldName, { message: d.message });
          }
        }
      }

      setServerError(err.message || 'Could not place order. Please try again.');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Checkout"
        subtitle="Enter your delivery address and choose a payment method."
      />

      <form onSubmit={handleSubmit(onSubmit)} className="grid gap-6 lg:grid-cols-3" noValidate>
        <div className="space-y-6 lg:col-span-2">
          <Card className="space-y-4 p-5 sm:p-6">
            <h2 className="text-lg font-semibold text-slate-900">Delivery Address</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Full Name" htmlFor="addr-name" error={errors.fullName?.message} required>
                <Input id="addr-name" {...register('fullName')} error={Boolean(errors.fullName)} />
              </FormField>

              <FormField
                label="Mobile Number"
                htmlFor="addr-phone"
                error={errors.phone?.message}
                hint="10-digit Indian mobile"
                required
              >
                <Input id="addr-phone" type="tel" {...register('phone')} error={Boolean(errors.phone)} />
              </FormField>

              <FormField
                label="Address Line 1"
                htmlFor="addr-line1"
                error={errors.line1?.message}
                className="sm:col-span-2"
                required
              >
                <Input id="addr-line1" {...register('line1')} error={Boolean(errors.line1)} />
              </FormField>

              <FormField
                label="Address Line 2 (Optional)"
                htmlFor="addr-line2"
                error={errors.line2?.message}
                className="sm:col-span-2"
              >
                <Input id="addr-line2" {...register('line2')} error={Boolean(errors.line2)} />
              </FormField>

              <FormField label="City" htmlFor="addr-city" error={errors.city?.message} required>
                <Input id="addr-city" {...register('city')} error={Boolean(errors.city)} />
              </FormField>

              <FormField label="State" htmlFor="addr-state" error={errors.state?.message} required>
                <Select id="addr-state" {...register('state')} error={Boolean(errors.state)}>
                  {INDIAN_STATES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </Select>
              </FormField>

              <FormField label="Pincode" htmlFor="addr-pincode" error={errors.pincode?.message} required>
                <Input
                  id="addr-pincode"
                  inputMode="numeric"
                  maxLength={6}
                  {...register('pincode')}
                  error={Boolean(errors.pincode)}
                />
              </FormField>
            </div>
          </Card>

          <Card className="space-y-3 p-5 sm:p-6">
            <h2 className="text-lg font-semibold text-slate-900">Payment Method</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-borderWarm p-4 has-[:checked]:border-primary-600 has-[:checked]:bg-primary-50/40">
                <input
                  type="radio"
                  name="paymentMethod"
                  value="COD"
                  checked={paymentMethod === 'COD'}
                  onChange={() => setPaymentMethod('COD')}
                  className="mt-1"
                />
                <div>
                  <span className="block text-sm font-semibold text-slate-900">Cash on Delivery</span>
                  <span className="text-xs text-slate-600">Pay cash when your order arrives.</span>
                </div>
              </label>

              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-borderWarm p-4 has-[:checked]:border-primary-600 has-[:checked]:bg-primary-50/40">
                <input
                  type="radio"
                  name="paymentMethod"
                  value="ONLINE"
                  checked={paymentMethod === 'ONLINE'}
                  onChange={() => setPaymentMethod('ONLINE')}
                  className="mt-1"
                />
                <div>
                  <span className="block text-sm font-semibold text-slate-900">
                    Pay online (Stripe)
                  </span>
                  <span className="text-xs text-slate-600">Cards, UPI & netbanking via Stripe Checkout.</span>
                </div>
              </label>
            </div>
          </Card>
        </div>

        <div>
          <Card className="sticky top-24 space-y-4 p-5">
            <h2 className="text-lg font-semibold text-slate-900">Order Summary</h2>
            <ul className="divide-y divide-borderWarm text-sm">
              {items.map((item) => {
                const p = productById.get(item.productId);
                return (
                  <li key={item.productId} className="flex justify-between gap-2 py-2">
                    <span className="text-slate-700">
                      {p ? p.name : 'Product'} × {item.qty}
                    </span>
                    <span className="font-medium text-slate-900 price-tabular">
                      {p ? formatPaise(p.pricePaise * item.qty) : '—'}
                    </span>
                  </li>
                );
              })}
            </ul>

            <div className="flex items-center justify-between border-t border-borderWarm pt-3 text-base font-bold text-slate-900">
              <span>Total</span>
              <span className="price-tabular">{formatPaise(estimatedTotalPaise)}</span>
            </div>

            {outOfStockItems && (
              <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <p className="font-semibold">Stock changed while checking out:</p>
                <ul className="list-disc pl-4">
                  {outOfStockItems.map((s) => (
                    <li key={s.productId}>
                      Only {s.available} left of {s.name} (requested {s.requested})
                    </li>
                  ))}
                </ul>
                <Button type="button" size="sm" variant="secondary" onClick={applyAvailableStock}>
                  Update my cart
                </Button>
              </div>
            )}

            {serverError && !outOfStockItems && (
              <p
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                {serverError}
              </p>
            )}

            <Button
              type="submit"
              size="lg"
              className="w-full"
              loading={isSubmitting}
            >
              {paymentMethod === 'ONLINE' ? 'Proceed to payment' : 'Place order'}
            </Button>
            <Link to="/cart" className="block text-center text-xs text-slate-500 hover:underline">
              ← Back to cart
            </Link>
          </Card>
        </div>
      </form>
    </div>
  );
}
