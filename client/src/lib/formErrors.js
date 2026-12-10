import toast from 'react-hot-toast';

/**
 * Shows a failed request's error to the user. Server validation errors such as
 * { path: 'body.email', message } are attached to the matching form field;
 * anything else becomes a toast.
 *
 * @param {Error} error            ApiRequestError from the API client
 * @param {Function} [setError]    react-hook-form setError
 * @param {string[]} [fieldNames]  form fields that can receive server errors
 */
export function showRequestError(error, setError, fieldNames = []) {
  if (setError && error.code === 'VALIDATION_ERROR' && Array.isArray(error.details)) {
    let attached = false;
    for (const { path, message } of error.details) {
      const field = path.replace(/^body\./, '');
      if (fieldNames.includes(field)) {
        setError(field, { type: 'server', message });
        attached = true;
      }
    }
    if (attached) return;
  }
  toast.error(error.message);
}
