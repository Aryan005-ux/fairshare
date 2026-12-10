import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import toast from 'react-hot-toast';
import { Smartphone } from 'lucide-react';
import { authApi } from '../api/endpoints.js';
import { useAuth } from '../hooks/useAuth.js';
import { profileSchema } from '../lib/validation.js';
import { showRequestError } from '../lib/formErrors.js';
import { Input } from '../components/ui/Field.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/display.jsx';

export default function ProfilePage() {
  const { user, setUser } = useAuth();
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm({
    resolver: zodResolver(profileSchema),
    defaultValues: { name: user.name, upiId: user.upiId ?? '' },
  });

  async function onSubmit(values) {
    try {
      const { user: updated } = await authApi.updateProfile(values);
      setUser(updated);
      reset({ name: updated.name, upiId: updated.upiId ?? '' });
      toast.success('Profile saved');
    } catch (error) {
      showRequestError(error, setError, ['name', 'upiId']);
    }
  }

  return (
    <div className="mx-auto max-w-lg">
      <h1 className="text-2xl font-semibold text-slate-900">Your profile</h1>
      <Card className="mt-6 p-5 sm:p-6">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <Input label="Email" value={user.email} disabled readOnly />
          <Input label="Name" error={errors.name?.message} {...register('name')} />
          <Input
            label="UPI ID (optional)"
            placeholder="yourname@okhdfc"
            hint="Friends who owe you get a one-tap UPI payment link with the exact amount."
            error={errors.upiId?.message}
            {...register('upiId')}
          />
          <div className="flex justify-end">
            <Button type="submit" loading={isSubmitting} disabled={!isDirty}>
              Save changes
            </Button>
          </div>
        </form>
      </Card>
      {!user.upiId && (
        <p className="mt-4 flex items-start gap-2 text-sm text-slate-500">
          <Smartphone className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          Add a UPI ID so settling up with you takes one tap.
        </p>
      )}
    </div>
  );
}
