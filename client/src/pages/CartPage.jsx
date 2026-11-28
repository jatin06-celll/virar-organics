import { useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ShoppingBag, Trash2 } from 'lucide-react';
import { getProductsApi } from '../api/products.js';
import { useCart } from '../hooks/useCart.js';
import { useAuth } from '../hooks/useAuth.js';
import { usePageTitle } from '../hooks/usePageTitle.js';
import { formatPaise } from '../utils/format.js';
import { ProductImage } from '../components/ProductImage.jsx';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  QuantityStepper,
  Skeleton,
} from '../components/ui/index.js';

export function CartPage() {
  usePageTitle('Shopping Cart');
  const navigate = useNavigate();
  const { user } = useAuth();
  const { items, seenPrices, setQty, removeItem } = useCart();

  const ids = items.map((i) => i.productId);
  const productsQuery = useQuery({
    queryKey: ['cart-products', ids.join(',')],
    queryFn: () => getProductsApi({ ids: ids.join(','), pageSize: 50 }),
    enabled: ids.length > 0,
    staleTime: 0,
  });

  const productById = useMemo(
    () => new Map((productsQuery.data?.items || []).map((p) => [p.id, p])),
    [productsQuery.data]
  );

  // Auto-reduce cart quantities that exceed live stock when stock > 0.
  useEffect(() => {
    if (!productsQuery.data) return;
    for (const item of items) {
      const p = productById.get(item.productId);
      if (p && p.isActive && p.stock > 0 && item.qty > p.stock) {
        setQty(item.productId, p.stock);
      }
    }
  }, [productsQuery.data, items, productById, setQty]);

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-lg py-10">
        <EmptyState
          icon={ShoppingBag}
          title="Your cart is empty"
          message="Add fresh organic staples from our store to get started."
          actionLabel="Browse products"
          onAction={() => navigate('/')}
        />
      </div>
    );
  }

  let totalPaise = 0;
  let hasBlockingIssue = false;

  const lines = items.map((item) => {
    const product = productById.get(item.productId);
    if (!productsQuery.isLoading && !productsQuery.isError && (!product || !product.isActive)) {
      hasBlockingIssue = true;
      return { ...item, unavailable: true };
    }
    if (product && (!product.inStock || product.stock <= 0)) {
      hasBlockingIssue = true;
      return { ...item, product, outOfStock: true };
    }

    const effectiveQty = product ? Math.min(item.qty, product.stock) : item.qty;
    const adjusted = Boolean(product && item.qty > product.stock);
    const prevSeenPrice = seenPrices[item.productId];
    const priceChanged = Boolean(
      product && prevSeenPrice !== undefined && prevSeenPrice !== product.pricePaise
    );

    if (product) {
      totalPaise += product.pricePaise * effectiveQty;
    }

    return {
      ...item,
      product,
      effectiveQty,
      adjusted,
      priceChanged,
      prevSeenPrice,
    };
  });

  const isStaff = user?.role === 'ADMIN' || user?.role === 'SALES';

  return (
    <div className="space-y-6">
      <PageHeader title="Your Cart" subtitle={`${items.length} item line(s)`} />

      {productsQuery.isError && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <span>{productsQuery.error?.message || 'Could not refresh cart prices and stock.'}</span>
          <Button variant="secondary" size="sm" onClick={() => productsQuery.refetch()}>
            Try again
          </Button>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          {productsQuery.isLoading
            ? items.map((i) => (
                <Card key={i.productId} className="flex items-center gap-4 p-4">
                  <Skeleton className="h-20 w-20 shrink-0" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-1/2" />
                    <Skeleton className="h-4 w-1/4" />
                  </div>
                </Card>
              ))
            : lines.map((line) => (
                <Card key={line.productId} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                  <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-canvas">
                    <ProductImage
                      src={line.product?.imageUrl}
                      alt={line.product?.name || 'Unavailable product'}
                      className="h-full w-full"
                    />
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    {line.unavailable ? (
                      <>
                        <p className="font-semibold text-slate-900">Product unavailable</p>
                        <Badge variant="danger">No longer available — remove to continue</Badge>
                      </>
                    ) : (
                      <>
                        <Link
                          to={`/products/${line.productId}`}
                          className="font-semibold text-slate-900 hover:text-primary-700 hover:underline"
                        >
                          {line.product?.name}
                        </Link>
                        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
                          <span className="price-tabular">{formatPaise(line.product?.pricePaise)}</span>
                          {line.priceChanged && (
                            <Badge variant="accent">
                              Price changed (was {formatPaise(line.prevSeenPrice)})
                            </Badge>
                          )}
                          {line.outOfStock && <Badge variant="danger">Out of stock</Badge>}
                          {line.adjusted && (
                            <Badge variant="accent">
                              Only {line.product.stock} left — adjusted
                            </Badge>
                          )}
                        </div>
                      </>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    {!line.unavailable && !line.outOfStock && line.product && (
                      <QuantityStepper
                        value={line.effectiveQty}
                        min={1}
                        max={Math.min(99, line.product.stock)}
                        onChange={(nextQty) => setQty(line.productId, nextQty)}
                      />
                    )}
                    {line.product && !line.unavailable && !line.outOfStock && (
                      <span className="min-w-[5rem] text-right font-semibold text-slate-900 price-tabular">
                        {formatPaise(line.product.pricePaise * line.effectiveQty)}
                      </span>
                    )}
                    <button
                      type="button"
                      aria-label={`Remove ${line.product?.name || 'item'}`}
                      onClick={() => removeItem(line.productId)}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </Card>
              ))}
        </div>

        <div>
          <Card className="sticky top-24 space-y-4 p-5">
            <h2 className="text-lg font-semibold text-slate-900">Order Summary</h2>
            <div className="flex items-center justify-between border-t border-borderWarm pt-3 text-base font-bold text-slate-900">
              <span>Estimated Total</span>
              <span className="price-tabular">{formatPaise(totalPaise)}</span>
            </div>

            {hasBlockingIssue && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>Remove unavailable or out-of-stock items before checking out.</span>
              </div>
            )}

            {isStaff ? (
              <p className="rounded-lg border border-borderWarm bg-canvas p-3 text-center text-sm font-medium text-slate-700">
                Staff accounts cannot place orders
              </p>
            ) : (
              <Button
                className="w-full"
                size="lg"
                disabled={productsQuery.isLoading || productsQuery.isError || hasBlockingIssue}
                onClick={() => navigate('/checkout')}
              >
                Proceed to checkout
              </Button>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
