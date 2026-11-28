import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, PackageCheck, ShieldCheck, Truck } from 'lucide-react';
import { getProductsApi } from '../api/products.js';
import { createPublicLeadApi } from '../api/leads.js';
import { useAuth } from '../hooks/useAuth.js';
import { usePageTitle } from '../hooks/usePageTitle.js';
import { indianPhoneSchema } from '../utils/validators.js';
import {
  Button,
  Card,
  FormField,
  Input,
  PageHeader,
  Select,
  Textarea,
} from '../components/ui/index.js';

const bulkEnquirySchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  phone: indianPhoneSchema,
  email: z.string().trim().email('Enter a valid email address'),
  productId: z.string().optional(),
  quantity: z.coerce
    .number({ invalid_type_error: 'Enter a valid quantity' })
    .int('Quantity must be a whole number')
    .min(1, 'Quantity must be at least 1')
    .max(100000, 'Quantity must be at most 100,000'),
  message: z.string().trim().max(1000, 'Message must be at most 1000 characters').optional(),
  website: z.string().optional(),
});

export function BulkEnquiryPage() {
  usePageTitle('Bulk Order Enquiry');
  const { user } = useAuth();
  const [submittedMessage, setSubmittedMessage] = useState('');
  const [serverError, setServerError] = useState('');

  const productsQuery = useQuery({
    queryKey: ['bulk-enquiry-products'],
    queryFn: () => getProductsApi({ pageSize: 50 }),
    staleTime: 5 * 60_000,
    retry: 0,
  });

  const products = productsQuery.data?.items || [];

  const {
    register,
    handleSubmit,
    watch,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(bulkEnquirySchema),
    defaultValues: {
      name: user?.name || '',
      phone: '',
      email: user?.email || '',
      productId: '',
      quantity: 25,
      message: '',
      website: '',
    },
  });

  // Prefill name and email once user session finishes loading.
  useEffect(() => {
    if (!user) return;
    reset((prev) => ({
      ...prev,
      name: prev.name || user.name || '',
      email: prev.email || user.email || '',
    }));
  }, [user, reset]);

  const messageValue = watch('message') || '';

  async function onSubmit(values) {
    setServerError('');
    try {
      const res = await createPublicLeadApi({
        name: values.name,
        phone: values.phone,
        email: values.email,
        ...(values.productId ? { productId: values.productId } : {}),
        quantity: values.quantity,
        message: values.message || '',
        website: values.website || '',
      });
      setSubmittedMessage(res.message || 'Thanks! Our team will contact you soon.');
    } catch (err) {
      if (err.status === 429 || err.code === 'RATE_LIMITED') {
        setServerError('Too many attempts, please try again in a few minutes');
        return;
      }

      if (err.code === 'VALIDATION_ERROR' && Array.isArray(err.details)) {
        for (const d of err.details) {
          if (d.field && ['name', 'phone', 'email', 'productId', 'quantity', 'message'].includes(d.field)) {
            setError(d.field, { message: d.message });
          }
        }
      }

      setServerError(err.message || 'Could not submit your enquiry. Please try again.');
    }
  }

  function handleResetAnother() {
    setSubmittedMessage('');
    setServerError('');
    reset({
      name: user?.name || '',
      phone: '',
      email: user?.email || '',
      productId: '',
      quantity: 25,
      message: '',
      website: '',
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Bulk Order Enquiry"
        subtitle="Wholesale pricing for cafes, organic stores, corporate hampers, and apartments."
      />

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-2">
          <Card className="space-y-4 p-5 sm:p-6">
            <h2 className="text-base font-semibold text-slate-900">Why order in bulk with us?</h2>
            <ul className="space-y-3 text-sm text-slate-600">
              <li className="flex items-start gap-2.5">
                <PackageCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary-600" />
                <span>Direct-from-farm pricing on 10 kg+ grains, pulses, and cold-pressed oils.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary-600" />
                <span>Fresh batch milling and lab-tested purity for every wholesale dispatch.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Truck className="mt-0.5 h-5 w-5 shrink-0 text-primary-600" />
                <span>Dedicated sales executive follow-up within 1 business day.</span>
              </li>
            </ul>
          </Card>
        </div>

        <div className="lg:col-span-3">
          {submittedMessage ? (
            <Card className="space-y-4 p-6 text-center sm:p-8">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary-50 text-primary-600">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <h2 className="text-xl font-bold text-slate-900">Enquiry received</h2>
              <p className="text-sm text-slate-600">{submittedMessage}</p>
              <Button variant="secondary" onClick={handleResetAnother}>
                Submit another enquiry
              </Button>
            </Card>
          ) : (
            <Card className="p-5 sm:p-6">
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
                {/* Hidden honeypot field for bots */}
                <input
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  className="pointer-events-none fixed -left-[9999px] h-0 w-0 opacity-0"
                  {...register('website')}
                />

                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label="Name" htmlFor="lead-name" error={errors.name?.message} required>
                    <Input id="lead-name" {...register('name')} error={Boolean(errors.name)} />
                  </FormField>

                  <FormField
                    label="Mobile Number"
                    htmlFor="lead-phone"
                    error={errors.phone?.message}
                    hint="10-digit Indian mobile"
                    required
                  >
                    <Input
                      id="lead-phone"
                      type="tel"
                      placeholder="9876543210"
                      {...register('phone')}
                      error={Boolean(errors.phone)}
                    />
                  </FormField>
                </div>

                <FormField label="Email" htmlFor="lead-email" error={errors.email?.message} required>
                  <Input
                    id="lead-email"
                    type="email"
                    {...register('email')}
                    error={Boolean(errors.email)}
                  />
                </FormField>

                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    label="Product"
                    htmlFor="lead-product"
                    error={errors.productId?.message}
                  >
                    <Select
                      id="lead-product"
                      {...register('productId')}
                      error={Boolean(errors.productId)}
                    >
                      <option value="">Not sure / multiple products</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </Select>
                  </FormField>

                  <FormField
                    label="Estimated Quantity (units/kg)"
                    htmlFor="lead-qty"
                    error={errors.quantity?.message}
                    required
                  >
                    <Input
                      id="lead-qty"
                      type="number"
                      min={1}
                      max={100000}
                      {...register('quantity')}
                      error={Boolean(errors.quantity)}
                    />
                  </FormField>
                </div>

                <FormField
                  label="Message (Optional)"
                  htmlFor="lead-message"
                  error={errors.message?.message}
                  hint={`${messageValue.length}/1000 characters`}
                >
                  <Textarea
                    id="lead-message"
                    rows={4}
                    maxLength={1000}
                    placeholder="Share pack sizes, delivery frequency, or questions..."
                    {...register('message')}
                    error={Boolean(errors.message)}
                  />
                </FormField>

                {serverError && (
                  <p
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
                  >
                    {serverError}
                  </p>
                )}

                <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
                  Submit enquiry
                </Button>
              </form>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
