import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import { getCategoriesApi, getProductsApi } from '../api/products.js';
import { useDebounce } from '../hooks/useDebounce.js';
import { usePageTitle } from '../hooks/usePageTitle.js';
import { ProductCard } from '../components/ProductCard.jsx';
import { Button, Card, EmptyState, Pagination, Skeleton } from '../components/ui/index.js';
import { cn } from '../utils/cn.js';

const PAGE_SIZE = 12;

export function HomePage() {
  usePageTitle('Organic Pantry Staples');
  const [searchParams, setSearchParams] = useSearchParams();

  const urlSearch = searchParams.get('search') || '';
  const urlCategory = searchParams.get('category') || '';
  const rawPage = Number.parseInt(searchParams.get('page') || '1', 10);
  const urlPage = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;

  const [searchInput, setSearchInput] = useState(urlSearch);
  const localTypedRef = useRef(false);
  const debouncedSearch = useDebounce(searchInput.trim().slice(0, 100), 400);

  // Sync local input when navbar search or browser back/forward changes URL `search`.
  useEffect(() => {
    if (!localTypedRef.current) {
      setSearchInput(urlSearch);
    }
  }, [urlSearch]);

  // Push debounced search into URL query string and reset to page 1.
  useEffect(() => {
    if (!localTypedRef.current) return;
    localTypedRef.current = false;
    if (debouncedSearch === urlSearch) return;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (debouncedSearch) {
        next.set('search', debouncedSearch);
      } else {
        next.delete('search');
      }
      next.delete('page');
      return next;
    }, { replace: true });
  }, [debouncedSearch, urlSearch, setSearchParams]);

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: getCategoriesApi,
    staleTime: 5 * 60_000,
  });

  const categories = categoriesQuery.data?.items || [];

  // If URL references a category that was deleted, fall back to all products.
  const activeCategoryId =
    categories.length === 0 || categories.some((c) => c.id === urlCategory) ? urlCategory : '';

  const productsQuery = useQuery({
    queryKey: [
      'products',
      { search: urlSearch, categoryId: activeCategoryId, page: urlPage, pageSize: PAGE_SIZE },
    ],
    queryFn: () =>
      getProductsApi({
        ...(urlSearch ? { search: urlSearch } : {}),
        ...(activeCategoryId ? { categoryId: activeCategoryId } : {}),
        page: urlPage,
        pageSize: PAGE_SIZE,
      }),
    placeholderData: keepPreviousData,
  });

  const productsData = productsQuery.data;
  const items = productsData?.items || [];
  const total = productsData?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // If URL page is beyond the last available page, return to page 1.
  useEffect(() => {
    if (productsData && total > 0 && urlPage > totalPages) {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete('page');
        return next;
      }, { replace: true });
    }
  }, [productsData, total, urlPage, totalPages, setSearchParams]);

  function selectCategory(categoryId) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (categoryId) {
        next.set('category', categoryId);
      } else {
        next.delete('category');
      }
      next.delete('page');
      return next;
    });
  }

  function handlePageChange(newPage) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (newPage <= 1) {
        next.delete('page');
      } else {
        next.set('page', String(newPage));
      }
      return next;
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function clearFilters() {
    setSearchInput('');
    setSearchParams({});
  }

  const hasFilters = Boolean(urlSearch || activeCategoryId);

  return (
    <div className="space-y-6">
      {/* Compact Hero */}
      <section className="rounded-xl border border-borderWarm bg-white px-5 py-6 shadow-card sm:px-8 sm:py-7">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="max-w-xl">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Pure organic staples from Virar farms
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 sm:text-base">
              Stone-ground flours, wood-pressed oils, and raw honey delivered fresh to your kitchen.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <a
              href="#catalog"
              className="inline-flex min-h-[40px] items-center justify-center rounded-lg bg-primary-600 px-4 text-sm font-medium text-white hover:bg-primary-700"
            >
              Shop now
            </a>
            <Link
              to="/bulk-enquiry"
              className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-borderWarm bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              Bulk order enquiry
            </Link>
          </div>
        </div>
      </section>

      {/* Catalog Controls */}
      <section id="catalog" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchInput}
              maxLength={100}
              onChange={(e) => {
                localTypedRef.current = true;
                setSearchInput(e.target.value);
              }}
              placeholder="Search products..."
              aria-label="Filter products by keyword"
              className="h-10 w-full rounded-lg border border-borderWarm bg-white pl-9 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-primary-500"
            />
            {searchInput && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  localTypedRef.current = true;
                  setSearchInput('');
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {!productsQuery.isLoading && !productsQuery.isError && (
            <p className="text-sm text-slate-600">
              {total === 0
                ? '0 products'
                : `Showing ${(urlPage - 1) * PAGE_SIZE + 1}–${Math.min(
                    urlPage * PAGE_SIZE,
                    total
                  )} of ${total} products`}
            </p>
          )}
        </div>

        {/* Category Chips */}
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Product categories">
          <button
            type="button"
            onClick={() => selectCategory('')}
            className={cn(
              'min-h-[40px] rounded-full px-4 text-sm font-medium transition-colors',
              !activeCategoryId
                ? 'bg-primary-600 text-white'
                : 'border border-borderWarm bg-white text-slate-700 hover:bg-slate-50'
            )}
          >
            All
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => selectCategory(cat.id)}
              className={cn(
                'min-h-[40px] rounded-full px-4 text-sm font-medium transition-colors',
                activeCategoryId === cat.id
                  ? 'bg-primary-600 text-white'
                  : 'border border-borderWarm bg-white text-slate-700 hover:bg-slate-50'
              )}
            >
              {cat.name}
            </button>
          ))}
        </div>

        {/* Product Grid */}
        {productsQuery.isLoading ? (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <Card key={idx} className="overflow-hidden p-3.5">
                <Skeleton className="aspect-square w-full" />
                <Skeleton className="mt-3 h-4 w-3/4" />
                <Skeleton className="mt-2 h-4 w-1/3" />
                <Skeleton className="mt-3 h-10 w-full" />
              </Card>
            ))}
          </div>
        ) : productsQuery.isError ? (
          <EmptyState
            title="Could not load products"
            message={productsQuery.error?.message || 'Please check your connection and try again.'}
            actionLabel="Try again"
            onAction={() => productsQuery.refetch()}
          />
        ) : items.length === 0 ? (
          <EmptyState
            title="No products found"
            message={
              hasFilters
                ? 'Try clearing your search or choosing another category.'
                : 'No products are currently available.'
            }
            actionLabel={hasFilters ? 'Clear filters' : undefined}
            onAction={hasFilters ? clearFilters : undefined}
          />
        ) : (
          <>
            <div
              className={cn(
                'grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4',
                productsQuery.isPlaceholderData && 'opacity-90 transition-opacity'
              )}
            >
              {items.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>

            <Pagination
              page={urlPage}
              pageSize={PAGE_SIZE}
              total={total}
              onPageChange={handlePageChange}
            />
          </>
        )}
      </section>
    </div>
  );
}
