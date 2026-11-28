import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Minus, Plus, Pencil, Power, PowerOff, Search, SlidersHorizontal } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  adjustProductStockApi,
  createProductApi,
  deleteProductApi,
  getAdminCategoriesApi,
  getAdminProductsApi,
  updateProductApi,
} from '../../api/admin.js';
import { ProductImage } from '../../components/ProductImage.jsx';
import { ProductFormModal } from '../../components/admin/ProductFormModal.jsx';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  PageHeader,
  Pagination,
  Select,
  Skeleton,
  Table,
} from '../../components/ui/index.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { usePageTitle } from '../../hooks/usePageTitle.js';
import { formatPaise } from '../../utils/format.js';

function StockAdjustPopover({ product, isPending, onAdjust, onClose }) {
  const [deltaInput, setDeltaInput] = useState('');
  const [localError, setLocalError] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    const parsed = Number(deltaInput);
    if (!Number.isInteger(parsed) || parsed === 0) {
      setLocalError('Enter a non-zero whole number');
      return;
    }
    setLocalError('');
    onAdjust(product.id, parsed, () => {
      setDeltaInput('');
      onClose();
    });
  };

  return (
    <div
      className="absolute right-0 top-full z-20 mt-1 w-56 rounded-xl border border-borderWarm bg-white p-3 shadow-lg"
      role="dialog"
      aria-label={`Adjust stock for ${product.name}`}
    >
      <form onSubmit={handleSubmit} className="space-y-2">
        <label className="block text-xs font-medium text-slate-700">
          Stock delta (+/-)
        </label>
        <Input
          type="number"
          step="1"
          placeholder="e.g. 10 or -2"
          value={deltaInput}
          onChange={(e) => {
            setDeltaInput(e.target.value);
            if (localError) setLocalError('');
          }}
          disabled={isPending}
          aria-label="Stock delta"
        />
        {localError && <p className="text-xs font-medium text-red-600">{localError}</p>}
        <div className="flex justify-end gap-1.5 pt-1">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button type="submit" size="sm" loading={isPending}>
            Apply
          </Button>
        </div>
      </form>
    </div>
  );
}

export function AdminProductsPage() {
  usePageTitle('Admin Products');
  const queryClient = useQueryClient();

  const [searchInput, setSearchInput] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [deactivateTarget, setDeactivateTarget] = useState(null);
  const [openPopoverId, setOpenPopoverId] = useState(null);

  const debouncedSearch = useDebounce(searchInput.trim(), 400);

  const categoriesQuery = useQuery({
    queryKey: ['admin', 'categories'],
    queryFn: getAdminCategoriesApi,
  });

  const productsQuery = useQuery({
    queryKey: ['admin', 'products', { search: debouncedSearch, categoryId, page }],
    queryFn: () =>
      getAdminProductsApi({
        search: debouncedSearch || undefined,
        categoryId: categoryId || undefined,
        page,
        pageSize: 12,
      }),
    placeholderData: keepPreviousData,
  });

  const invalidateProducts = () => {
    queryClient.invalidateQueries({ queryKey: ['admin', 'products'] });
    queryClient.invalidateQueries({ queryKey: ['products'] });
  };

  const createMutation = useMutation({
    mutationFn: (payload) => createProductApi(payload),
    onSuccess: () => {
      toast.success('Product created');
      setModalOpen(false);
      setEditingProduct(null);
      invalidateProducts();
    },
    onError: (err) => {
      toast.error(err?.message || 'Failed to create product');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }) => updateProductApi(id, payload),
    onSuccess: () => {
      toast.success('Product updated');
      setModalOpen(false);
      setEditingProduct(null);
      invalidateProducts();
    },
    onError: (err) => {
      toast.error(err?.message || 'Failed to update product');
    },
  });

  const stockMutation = useMutation({
    mutationFn: ({ id, delta }) => adjustProductStockApi(id, delta),
    onSuccess: () => {
      toast.success('Stock updated');
      invalidateProducts();
    },
    onError: (err) => {
      if (err?.status === 409) {
        toast.error('Stock cannot go below 0');
      } else {
        toast.error(err?.message || 'Failed to update stock');
      }
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: (id) => deleteProductApi(id),
    onSuccess: () => {
      toast.success('Product deactivated');
      setDeactivateTarget(null);
      invalidateProducts();
    },
    onError: (err) => {
      toast.error(err?.message || 'Failed to deactivate product');
    },
  });

  const reactivateMutation = useMutation({
    mutationFn: (id) => updateProductApi(id, { isActive: true }),
    onSuccess: () => {
      toast.success('Product reactivated');
      invalidateProducts();
    },
    onError: (err) => {
      toast.error(err?.message || 'Failed to reactivate product');
    },
  });

  const handleStockAdjust = (id, delta, onSuccessCb) => {
    stockMutation.mutate(
      { id, delta },
      {
        onSuccess: () => {
          onSuccessCb?.();
        },
      }
    );
  };

  const handleModalSubmit = async (payload) => {
    if (editingProduct) {
      await updateMutation.mutateAsync({ id: editingProduct.id, payload });
    } else {
      await createMutation.mutateAsync(payload);
    }
  };

  const categories = categoriesQuery.data?.items ?? [];
  const data = productsQuery.data;
  const products = data?.items ?? [];
  const total = data?.total ?? 0;
  const pageSize = data?.pageSize ?? 12;

  const isFormPending = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Products"
        subtitle="Manage catalog listings, pricing, active status, and inventory."
        actions={
          <Button
            onClick={() => {
              setEditingProduct(null);
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Add product
          </Button>
        }
      />

      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              aria-label="Search products"
              placeholder="Search products by name..."
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <div className="w-full sm:w-56">
            <Select
              aria-label="Filter by category"
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </Card>

      {productsQuery.isLoading ? (
        <Card className="space-y-3 p-4" aria-label="Loading products">
          {[0, 1, 2, 3].map((idx) => (
            <Skeleton key={idx} className="h-14 w-full" />
          ))}
        </Card>
      ) : productsQuery.isError ? (
        <Card className="p-6 text-center">
          <p className="text-sm text-red-600">
            {productsQuery.error?.message || 'Failed to load products.'}
          </p>
          <Button variant="secondary" className="mt-3" onClick={() => productsQuery.refetch()}>
            Try again
          </Button>
        </Card>
      ) : products.length === 0 ? (
        <EmptyState
          title="No products found"
          message="Try clearing your filters or add your first product."
          actionLabel={searchInput || categoryId ? 'Clear filters' : 'Add product'}
          onAction={() => {
            if (searchInput || categoryId) {
              setSearchInput('');
              setCategoryId('');
              setPage(1);
            } else {
              setEditingProduct(null);
              setModalOpen(true);
            }
          }}
        />
      ) : (
        <>
          <Table>
            <thead className="border-b border-borderWarm bg-slate-50/70 text-xs font-semibold uppercase tracking-wide text-slate-600">
              <tr>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Price</th>
                <th className="px-4 py-3">Stock</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borderWarm">
              {products.map((product) => {
                const stock = product.stock ?? 0;
                const stockMutating =
                  stockMutation.isPending && stockMutation.variables?.id === product.id;

                return (
                  <tr key={product.id} className={!product.isActive ? 'bg-slate-50/60' : undefined}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <ProductImage
                          src={product.imageUrl}
                          alt={product.name}
                          className="h-11 w-11 shrink-0 rounded-lg border border-borderWarm"
                        />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900">{product.name}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{product.category?.name || '—'}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {formatPaise(product.pricePaise)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="relative flex flex-wrap items-center gap-1.5">
                        {stock === 0 ? (
                          <Badge variant="danger">Out of stock (0)</Badge>
                        ) : stock <= 5 ? (
                          <Badge variant="accent">Low ({stock})</Badge>
                        ) : (
                          <span className="font-medium text-slate-800">{stock}</span>
                        )}

                        <div className="ml-1 inline-flex items-center gap-1">
                          <Button
                            variant="secondary"
                            size="sm"
                            aria-label={`Decrease stock for ${product.name}`}
                            disabled={stockMutating}
                            onClick={() => handleStockAdjust(product.id, -1)}
                            className="min-h-[32px] px-2"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            aria-label={`Increase stock for ${product.name}`}
                            disabled={stockMutating}
                            onClick={() => handleStockAdjust(product.id, 1)}
                            className="min-h-[32px] px-2"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={stockMutating}
                            onClick={() =>
                              setOpenPopoverId((prev) => (prev === product.id ? null : product.id))
                            }
                            className="min-h-[32px] px-2 text-xs"
                          >
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                            Adjust stock
                          </Button>
                        </div>

                        {openPopoverId === product.id && (
                          <StockAdjustPopover
                            product={product}
                            isPending={stockMutating}
                            onAdjust={handleStockAdjust}
                            onClose={() => setOpenPopoverId(null)}
                          />
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {product.isActive ? (
                        <Badge variant="primary">Active</Badge>
                      ) : (
                        <Badge variant="neutral">Inactive</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setEditingProduct(product);
                            setModalOpen(true);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                        {product.isActive ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={deactivateMutation.isPending}
                            onClick={() => setDeactivateTarget(product)}
                            className="text-red-600 hover:bg-red-50 hover:text-red-700"
                          >
                            <PowerOff className="h-3.5 w-3.5" />
                            Deactivate
                          </Button>
                        ) : (
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={
                              reactivateMutation.isPending &&
                              reactivateMutation.variables === product.id
                            }
                            onClick={() => reactivateMutation.mutate(product.id)}
                          >
                            <Power className="h-3.5 w-3.5" />
                            Reactivate
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>

          <Pagination page={page} pageSize={pageSize} total={total} onPageChange={setPage} />
        </>
      )}

      <ProductFormModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setEditingProduct(null);
        }}
        product={editingProduct}
        categories={categories}
        onSubmit={handleModalSubmit}
        isPending={isFormPending}
      />

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        onConfirm={() => deactivateTarget && deactivateMutation.mutate(deactivateTarget.id)}
        title={`Deactivate ${deactivateTarget?.name ?? 'product'}?`}
        message="The product will be hidden from the store; old orders are not affected"
        confirmLabel="Deactivate"
        loading={deactivateMutation.isPending}
      />
    </div>
  );
}
