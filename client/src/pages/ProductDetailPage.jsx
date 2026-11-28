import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, ShoppingBag } from 'lucide-react';
import toast from 'react-hot-toast';
import { getProductByIdApi } from '../api/products.js';
import { usePageTitle } from '../hooks/usePageTitle.js';
import { useCart } from '../hooks/useCart.js';
import { formatPaise } from '../utils/format.js';
import { ProductImage } from '../components/ProductImage.jsx';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  QuantityStepper,
  Skeleton,
} from '../components/ui/index.js';

export function ProductDetailPage() {
  const { id } = useParams();
  const { addItem } = useCart();
  const [qty, setQty] = useState(1);

  const productQuery = useQuery({
    queryKey: ['product', id],
    queryFn: () => getProductByIdApi(id),
    retry: (failureCount, err) => err?.status !== 404 && failureCount < 1,
  });

  const product = productQuery.data?.product;
  usePageTitle(product?.name || 'Product');

  if (productQuery.isLoading) {
    return (
      <div className="grid gap-8 md:grid-cols-2">
        <Skeleton className="aspect-square w-full rounded-xl" />
        <div className="space-y-4">
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-8 w-3/4" />
          <Skeleton className="h-6 w-1/4" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    );
  }

  if (productQuery.isError) {
    if (productQuery.error?.status === 404) {
      return (
        <div className="mx-auto max-w-lg py-10">
          <EmptyState
            title="Product not found"
            message="This product may have been removed or is no longer available."
          />
          <div className="mt-4 text-center">
            <Link
              to="/"
              className="inline-flex min-h-[40px] items-center rounded-lg bg-primary-600 px-4 text-sm font-medium text-white hover:bg-primary-700"
            >
              Browse all products
            </Link>
          </div>
        </div>
      );
    }

    return (
      <EmptyState
        title="Could not load product"
        message={productQuery.error?.message || 'Something went wrong.'}
        actionLabel="Try again"
        onAction={() => productQuery.refetch()}
      />
    );
  }

  if (!product) return null;

  const outOfStock = !product.inStock || product.stock <= 0;
  const maxQty = Math.min(99, Math.max(1, product.stock));
  const safeQty = Math.min(qty, maxQty);

  function handleAddToCart() {
    if (outOfStock) return;
    addItem(product, safeQty);
    toast.success(`Added ${safeQty} × ${product.name} to cart`);
  }

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-sm text-slate-600">
        <Link to="/" className="hover:text-primary-700 hover:underline">
          Shop
        </Link>
        {product.category && (
          <>
            <ChevronRight className="h-4 w-4 text-slate-400" />
            <Link
              to={`/?category=${product.category.id}`}
              className="hover:text-primary-700 hover:underline"
            >
              {product.category.name}
            </Link>
          </>
        )}
        <ChevronRight className="h-4 w-4 text-slate-400" />
        <span className="font-medium text-slate-900">{product.name}</span>
      </nav>

      <Card className="grid gap-6 p-4 sm:p-6 md:grid-cols-2 md:gap-8">
        <div className="aspect-square overflow-hidden rounded-xl bg-canvas">
          <ProductImage
            src={product.imageUrl}
            alt={product.name}
            className="h-full w-full"
          />
        </div>

        <div className="flex flex-col">
          {product.category && (
            <Link
              to={`/?category=${product.category.id}`}
              className="w-fit text-xs font-semibold uppercase tracking-wide text-primary-700 hover:underline"
            >
              {product.category.name}
            </Link>
          )}

          <h1 className="mt-2 text-2xl font-bold text-slate-900 sm:text-3xl">{product.name}</h1>

          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span className="text-2xl font-bold text-slate-900 price-tabular">
              {formatPaise(product.pricePaise)}
            </span>
            {outOfStock ? (
              <Badge variant="danger">Out of stock</Badge>
            ) : product.stock <= 5 ? (
              <Badge variant="accent">Only {product.stock} left</Badge>
            ) : (
              <Badge variant="primary">In stock ({product.stock} available)</Badge>
            )}
          </div>

          <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-slate-600 sm:text-base">
            {product.description || 'Certified organic pantry staple from Virar Organics.'}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-borderWarm pt-6">
            <QuantityStepper
              value={safeQty}
              min={1}
              max={maxQty}
              disabled={outOfStock}
              onChange={setQty}
            />
            <Button
              size="lg"
              disabled={outOfStock}
              onClick={handleAddToCart}
              className="flex-1 sm:flex-none"
            >
              <ShoppingBag className="h-4 w-4" />
              {outOfStock ? 'Out of stock' : 'Add to cart'}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
