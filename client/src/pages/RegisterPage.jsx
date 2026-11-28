import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../hooks/useAuth.js';
import { usePageTitle } from '../hooks/usePageTitle.js';
import { getDefaultRouteForRole } from '../utils/safeRedirect.js';
import { Button, Card, FormField, Input, Spinner } from '../components/ui/index.js';

const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
    email: z.string().trim().email('Enter a valid email address'),
    password: z.string().min(8, 'Password must be at least 8 characters').max(72),
    confirmPassword: z.string().min(1, 'Please confirm your password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export function RegisterPage() {
  usePageTitle('Sign up');
  const { user, loading, register: registerAccount } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: '', email: '', password: '', confirmPassword: '' },
  });

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  const nextParam = searchParams.get('next');
  if (user) {
    return <Navigate to={getDefaultRouteForRole(user.role, nextParam)} replace />;
  }

  async function onSubmit(values) {
    setServerError('');
    try {
      const createdUser = await registerAccount({
        name: values.name,
        email: values.email,
        password: values.password,
      });
      toast.success(`Account created! Welcome, ${createdUser.name}`);
      navigate(getDefaultRouteForRole(createdUser.role, nextParam), { replace: true });
    } catch (err) {
      if (err.code === 'EMAIL_TAKEN') {
        setServerError('Email already registered');
      } else {
        setServerError(err.message || 'Could not create account');
      }
    }
  }

  return (
    <div className="mx-auto max-w-md py-6">
      <Card className="p-6 sm:p-8">
        <h1 className="text-2xl font-bold text-slate-900">Create account</h1>
        <p className="mt-1 text-sm text-slate-600">
          Sign up to place orders and track your deliveries.
        </p>

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
          <FormField label="Full Name" htmlFor="reg-name" error={errors.name?.message} required>
            <Input
              id="reg-name"
              type="text"
              autoComplete="name"
              placeholder="Aarav Sharma"
              error={Boolean(errors.name)}
              {...register('name')}
            />
          </FormField>

          <FormField label="Email" htmlFor="reg-email" error={errors.email?.message} required>
            <Input
              id="reg-email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              error={Boolean(errors.email)}
              {...register('email')}
            />
          </FormField>

          <FormField
            label="Password"
            htmlFor="reg-password"
            error={errors.password?.message}
            hint="At least 8 characters"
            required
          >
            <div className="relative">
              <Input
                id="reg-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="••••••••"
                className="pr-11"
                error={Boolean(errors.password)}
                {...register('password')}
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </FormField>

          <FormField
            label="Confirm Password"
            htmlFor="reg-confirm"
            error={errors.confirmPassword?.message}
            required
          >
            <Input
              id="reg-confirm"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="••••••••"
              error={Boolean(errors.confirmPassword)}
              {...register('confirmPassword')}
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

          <Button type="submit" className="w-full" loading={isSubmitting}>
            Sign up
          </Button>
        </form>

        <p className="mt-5 text-center text-sm text-slate-600">
          Already have an account?{' '}
          <Link
            to={nextParam ? `/login?next=${encodeURIComponent(nextParam)}` : '/login'}
            className="font-medium text-primary-700 hover:underline"
          >
            Log in
          </Link>
        </p>
      </Card>
    </div>
  );
}
