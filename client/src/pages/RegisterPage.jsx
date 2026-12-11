import { Link } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import toast from 'react-hot-toast';
import { useAuth } from '../hooks/useAuth.js';
import { registerSchema } from '../lib/validation.js';
import { showRequestError } from '../lib/formErrors.js';
import { Input } from '../components/ui/Field.jsx';
import { Button } from '../components/ui/Button.jsx';

export default function RegisterPage() {
  const { register: registerAccount } = useAuth();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: '', email: '', password: '', upiId: '' },
  });

  async function onSubmit(values) {
    try {
      // PublicOnlyRoute moves the new user on to the dashboard (see LoginPage, BUG-008).
      const user = await registerAccount(values);
      toast.success(`Welcome, ${user.name.split(' ')[0]}!`);
    } catch (error) {
      if (error.status === 409) {
        setError('email', { type: 'server', message: error.message });
      } else {
        showRequestError(error, setError, ['name', 'email', 'password', 'upiId']);
      }
    }
  }

  return (
    <>
      <h1 className="text-2xl font-semibold text-slate-900">Create your account</h1>
      <p className="mt-1 text-sm text-slate-500">Start splitting expenses in under a minute.</p>

      <form onSubmit={handleSubmit(onSubmit)} className="mt-8 space-y-4" noValidate>
        <Input
          label="Name"
          autoComplete="name"
          error={errors.name?.message}
          {...register('name')}
        />
        <Input
          label="Email"
          type="email"
          autoComplete="email"
          hint="Friends add you to groups using this email."
          error={errors.email?.message}
          {...register('email')}
        />
        <Input
          label="Password"
          type="password"
          autoComplete="new-password"
          hint="At least 8 characters."
          error={errors.password?.message}
          {...register('password')}
        />
        <Input
          label="UPI ID (optional)"
          placeholder="yourname@okhdfc"
          autoComplete="off"
          hint="Friends who owe you get a QR code to pay you. You can add it later in Profile."
          error={errors.upiId?.message}
          {...register('upiId')}
        />
        <Button type="submit" className="w-full" loading={isSubmitting}>
          Create account
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-slate-500">
        Already have an account?{' '}
        <Link to="/login" className="font-medium text-brand-700 hover:underline">
          Log in
        </Link>
      </p>
    </>
  );
}
