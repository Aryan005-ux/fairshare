import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import toast from 'react-hot-toast';
import { QrCode, X } from 'lucide-react';
import { authApi } from '../../api/endpoints.js';
import { useAuth } from '../../hooks/useAuth.js';
import { upiIdField } from '../../lib/validation.js';
import { showRequestError } from '../../lib/formErrors.js';
import { Input } from '../ui/Field.jsx';
import { Button } from '../ui/Button.jsx';
import { Card } from '../ui/display.jsx';

const schema = z.object({
  upiId: upiIdField.refine((value) => value !== '', 'Enter your UPI ID, like name@okhdfc'),
});

const dismissKey = (userId) => `fairshare:upi-prompt-dismissed:${userId}`;

/**
 * Shown after login to people who haven't added a UPI ID, so friends who owe them get a
 * QR code to pay. "Not now" hides it on this device; the Profile page can still add one.
 */
export function UpiPrompt() {
  const { user, setUser } = useAuth();
  const [dismissed, setDismissed] = useState(
    () => localStorage.getItem(dismissKey(user._id)) === '1',
  );
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema), defaultValues: { upiId: '' } });

  if (user.upiId || dismissed) return null;

  function dismiss() {
    localStorage.setItem(dismissKey(user._id), '1');
    setDismissed(true);
  }

  async function onSubmit({ upiId }) {
    try {
      const { user: updated } = await authApi.updateProfile({ upiId });
      setUser(updated);
      toast.success('UPI ID saved. Friends can now pay you by QR code.');
    } catch (error) {
      showRequestError(error, setError, ['upiId']);
    }
  }

  return (
    <section aria-labelledby="upi-prompt-heading">
      <Card className="relative border-brand-200 bg-brand-50/50 p-4 sm:p-5">
        <button
          type="button"
          onClick={dismiss}
          aria-label="Not now"
          className="absolute right-3 top-3 rounded-lg p-1 text-slate-400 hover:bg-white hover:text-slate-600"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
        <h2
          id="upi-prompt-heading"
          className="flex items-center gap-2 pr-8 text-sm font-semibold text-brand-900"
        >
          <QrCode className="h-4 w-4" aria-hidden="true" />
          Add your UPI ID so friends can pay you back
        </h2>
        <p className="mt-1 text-xs text-brand-800">
          When someone owes you, FairShare shows them a QR code with your UPI ID and the exact
          amount.
        </p>
        <form
          onSubmit={handleSubmit(onSubmit)}
          className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-start"
          noValidate
        >
          <div className="flex-1">
            <Input
              label="Your UPI ID"
              placeholder="yourname@okhdfc"
              autoComplete="off"
              error={errors.upiId?.message}
              {...register('upiId')}
            />
          </div>
          <div className="flex gap-2 sm:mt-6">
            <Button type="submit" loading={isSubmitting}>
              Save UPI ID
            </Button>
            <Button variant="secondary" onClick={dismiss}>
              Not now
            </Button>
          </div>
        </form>
      </Card>
    </section>
  );
}
