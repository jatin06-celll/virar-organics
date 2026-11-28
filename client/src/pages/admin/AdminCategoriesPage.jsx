import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  createCategoryApi,
  deleteCategoryApi,
  getAdminCategoriesApi,
  updateCategoryApi,
} from '../../api/admin.js';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  PageHeader,
  Skeleton,
} from '../../components/ui/index.js';
import { usePageTitle } from '../../hooks/usePageTitle.js';

export function AdminCategoriesPage() {
  usePageTitle('Admin Categories');
  const queryClient = useQueryClient();

  const [newName, setNewName] = useState('');
  const [addError, setAddError] = useState('');

  const [editingId, setEditingId] = useState(null);
  const [editingName, setEditingName] = useState('');
  const [editError, setEditError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteErrorBanner, setDeleteErrorBanner] = useState('');

  const categoriesQuery = useQuery({
    queryKey: ['admin', 'categories'],
    queryFn: getAdminCategoriesApi,
  });

  const invalidateCategories = () => {
    queryClient.invalidateQueries({ queryKey: ['admin', 'categories'] });
    queryClient.invalidateQueries({ queryKey: ['categories'] });
  };

  const createMutation = useMutation({
    mutationFn: (name) => createCategoryApi({ name }),
    onSuccess: () => {
      toast.success('Category added');
      setNewName('');
      setAddError('');
      invalidateCategories();
    },
    onError: (err) => {
      const msg = err?.message || 'Failed to add category';
      setAddError(msg);
      toast.error(msg);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, name }) => updateCategoryApi(id, { name }),
    onSuccess: () => {
      toast.success('Category renamed');
      setEditingId(null);
      setEditingName('');
      setEditError('');
      invalidateCategories();
    },
    onError: (err) => {
      const msg = err?.message || 'Failed to rename category';
      setEditError(msg);
      toast.error(msg);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => deleteCategoryApi(id),
    onSuccess: () => {
      toast.success('Category deleted');
      setDeleteTarget(null);
      setDeleteErrorBanner('');
      invalidateCategories();
    },
    onError: (err) => {
      setDeleteTarget(null);
      const msg =
        err?.status === 409
          ? 'Cannot delete category: category still has products.'
          : err?.message || 'Failed to delete category';
      setDeleteErrorBanner(msg);
      toast.error(msg);
    },
  });

  const handleAddSubmit = (e) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (trimmed.length < 2 || trimmed.length > 50) {
      setAddError('Category name must be 2–50 characters');
      return;
    }
    setAddError('');
    createMutation.mutate(trimmed);
  };

  const handleRenameSubmit = (e, id) => {
    e.preventDefault();
    const trimmed = editingName.trim();
    if (trimmed.length < 2 || trimmed.length > 50) {
      setEditError('Category name must be 2–50 characters');
      return;
    }
    setEditError('');
    updateMutation.mutate({ id, name: trimmed });
  };

  const categories = categoriesQuery.data?.items ?? [];

  return (
    <div className="max-w-3xl space-y-5">
      <PageHeader
        title="Categories"
        subtitle="Organize your catalog into clear product categories."
      />

      <Card className="p-4">
        <form onSubmit={handleAddSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <div className="flex-1">
            <Input
              aria-label="New category name"
              placeholder="New category name (e.g. Cold-Pressed Oils)"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                if (addError) setAddError('');
              }}
              error={addError}
              disabled={createMutation.isPending}
            />
            {addError && (
              <p className="mt-1 text-xs font-medium text-red-600" role="alert">
                {addError}
              </p>
            )}
          </div>
          <Button type="submit" loading={createMutation.isPending}>
            <Plus className="h-4 w-4" />
            Add category
          </Button>
        </form>
      </Card>

      {deleteErrorBanner && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <span>{deleteErrorBanner}</span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setDeleteErrorBanner('')}
            className="text-red-600 hover:text-red-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {categoriesQuery.isLoading ? (
        <Card className="space-y-3 p-4" aria-label="Loading categories">
          {[0, 1, 2].map((idx) => (
            <Skeleton key={idx} className="h-12 w-full" />
          ))}
        </Card>
      ) : categoriesQuery.isError ? (
        <Card className="p-6 text-center">
          <p className="text-sm text-red-600">
            {categoriesQuery.error?.message || 'Failed to load categories.'}
          </p>
          <Button variant="secondary" className="mt-3" onClick={() => categoriesQuery.refetch()}>
            Try again
          </Button>
        </Card>
      ) : categories.length === 0 ? (
        <EmptyState
          title="No categories yet"
          message="Add your first category above to start organizing products."
        />
      ) : (
        <Card className="divide-y divide-borderWarm">
          {categories.map((cat) => {
            const isEditing = editingId === cat.id;

            return (
              <div
                key={cat.id}
                className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                {isEditing ? (
                  <form
                    onSubmit={(e) => handleRenameSubmit(e, cat.id)}
                    className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center"
                  >
                    <div className="flex-1">
                      <Input
                        aria-label={`Rename ${cat.name}`}
                        value={editingName}
                        onChange={(e) => {
                          setEditingName(e.target.value);
                          if (editError) setEditError('');
                        }}
                        error={editError}
                        disabled={updateMutation.isPending}
                      />
                      {editError && (
                        <p className="mt-1 text-xs font-medium text-red-600" role="alert">
                          {editError}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button type="submit" size="sm" loading={updateMutation.isPending}>
                        <Check className="h-4 w-4" />
                        Save
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={updateMutation.isPending}
                        onClick={() => {
                          setEditingId(null);
                          setEditingName('');
                          setEditError('');
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </form>
                ) : (
                  <>
                    <span className="font-medium text-slate-900">{cat.name}</span>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setEditingId(cat.id);
                          setEditingName(cat.name);
                          setEditError('');
                          setDeleteErrorBanner('');
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Rename
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={deleteMutation.isPending}
                        onClick={() => {
                          setDeleteErrorBanner('');
                          setDeleteTarget(cat);
                        }}
                        className="text-red-600 hover:bg-red-50 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </Button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </Card>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        title={`Delete category "${deleteTarget?.name ?? ''}"?`}
        message="Categories that still have products cannot be deleted."
        confirmLabel="Delete"
        loading={deleteMutation.isPending}
      />
    </div>
  );
}
