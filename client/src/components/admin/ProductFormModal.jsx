import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Button, FormField, Input, Modal, Select, Textarea } from '../ui/index.js';
import { ProductImage } from '../ProductImage.jsx';
import { rupeesToPaise } from '../../utils/validators.js';

function isValidHttpUrl(val) {
  if (!val) return true;
  if (val.startsWith('/images/')) return true;
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const baseProductSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(120, 'Name must be at most 120 characters'),
  description: z
    .string()
    .trim()
    .max(2000, 'Description must be at most 2000 characters')
    .default(''),
  priceRupees: z
    .string()
    .trim()
    .refine((v) => /^\d+(?:\.\d{1,2})?$/.test(v), 'Enter a valid price (e.g. 12.50)')
    .refine((v) => {
      const paise = rupeesToPaise(v);
      return paise >= 1 && paise <= 10_000_000;
    }, 'Price must be greater than ₹0 and at most ₹1,00,000'),
  categoryId: z.string().min(1, 'Please select a category'),
  imageUrl: z
    .string()
    .trim()
    .refine(isValidHttpUrl, 'Image URL must start with http:// or https://')
    .default(''),
});

const createProductSchema = baseProductSchema.extend({
  stock: z.coerce
    .number({ invalid_type_error: 'Stock must be a whole number' })
    .int('Stock must be a whole number')
    .min(0, 'Stock cannot be negative')
    .max(1_000_000, 'Stock is too large'),
});

export function ProductFormModal({
  open,
  onClose,
  product,
  categories = [],
  onSubmit,
  isPending = false,
}) {
  const isEdit = Boolean(product);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    setError,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(isEdit ? baseProductSchema : createProductSchema),
    defaultValues: {
      name: '',
      description: '',
      priceRupees: '',
      categoryId: '',
      imageUrl: '',
      stock: 0,
    },
  });

  useEffect(() => {
    if (!open) return;
    if (product) {
      reset({
        name: product.name ?? '',
        description: product.description ?? '',
        priceRupees:
          typeof product.pricePaise === 'number'
            ? (product.pricePaise / 100).toFixed(2)
            : '',
        categoryId: product.category?.id ?? '',
        imageUrl: product.imageUrl ?? '',
      });
    } else {
      reset({
        name: '',
        description: '',
        priceRupees: '',
        categoryId: categories[0]?.id ?? '',
        imageUrl: '',
        stock: 0,
      });
    }
  }, [open, product, categories, reset]);

  const watchedImageUrl = watch('imageUrl')?.trim() || '';

  const handleFormSubmit = async (values) => {
    const payload = {
      name: values.name.trim(),
      description: values.description?.trim() ?? '',
      pricePaise: rupeesToPaise(values.priceRupees),
      categoryId: values.categoryId,
      imageUrl: values.imageUrl?.trim() ?? '',
    };

    if (!isEdit) {
      payload.stock = Number(values.stock);
    }

    try {
      await onSubmit(payload);
    } catch (err) {
      if (Array.isArray(err?.details)) {
        for (const detail of err.details) {
          const field = detail.field === 'pricePaise' ? 'priceRupees' : detail.field;
          if (field && ['name', 'description', 'priceRupees', 'categoryId', 'imageUrl', 'stock'].includes(field)) {
            setError(field, { type: 'server', message: detail.message });
          }
        }
      }
    }
  };

  return (
    <Modal
      open={open}
      onClose={isPending ? undefined : onClose}
      title={isEdit ? 'Edit Product' : 'Add Product'}
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-4" noValidate>
        <FormField label="Product Name" htmlFor="prod-name" error={errors.name?.message} required>
          <Input
            id="prod-name"
            placeholder="Organic Moong Dal (1 kg)"
            error={errors.name?.message}
            disabled={isPending}
            {...register('name')}
          />
        </FormField>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField
            label="Price (₹)"
            htmlFor="prod-price"
            error={errors.priceRupees?.message}
            hint="Enter amount in rupees, e.g. 120.50"
            required
          >
            <Input
              id="prod-price"
              type="text"
              inputMode="decimal"
              placeholder="120.50"
              error={errors.priceRupees?.message}
              disabled={isPending}
              {...register('priceRupees')}
            />
          </FormField>

          <FormField label="Category" htmlFor="prod-category" error={errors.categoryId?.message} required>
            <Select
              id="prod-category"
              error={errors.categoryId?.message}
              disabled={isPending}
              {...register('categoryId')}
            >
              <option value="">Select category</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </Select>
          </FormField>
        </div>

        {!isEdit && (
          <FormField
            label="Initial Stock"
            htmlFor="prod-stock"
            error={errors.stock?.message}
            required
          >
            <Input
              id="prod-stock"
              type="number"
              min="0"
              step="1"
              error={errors.stock?.message}
              disabled={isPending}
              {...register('stock')}
            />
          </FormField>
        )}

        <FormField
          label="Image URL"
          htmlFor="prod-image"
          error={errors.imageUrl?.message}
          hint="Optional http(s) image link"
        >
          <div className="flex items-start gap-3">
            <div className="flex-1">
              <Input
                id="prod-image"
                type="url"
                placeholder="https://example.com/product.jpg"
                error={errors.imageUrl?.message}
                disabled={isPending}
                {...register('imageUrl')}
              />
            </div>
            <ProductImage
              key={watchedImageUrl || 'empty'}
              src={isValidHttpUrl(watchedImageUrl) ? watchedImageUrl : ''}
              alt="Product preview"
              className="h-14 w-14 shrink-0 rounded-lg border border-borderWarm"
            />
          </div>
        </FormField>

        <FormField
          label="Description"
          htmlFor="prod-description"
          error={errors.description?.message}
        >
          <Textarea
            id="prod-description"
            rows={3}
            placeholder="Describe pack size, origin, and farming practices..."
            error={errors.description?.message}
            disabled={isPending}
            {...register('description')}
          />
        </FormField>

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button type="submit" loading={isPending}>
            {isEdit ? 'Save changes' : 'Create product'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
