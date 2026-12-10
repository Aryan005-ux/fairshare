import { useRouteError } from 'react-router';
import { buttonClasses } from '../components/ui/buttonStyles.js';

/** Last-resort screen if a page throws while rendering, instead of a blank white page. */
export default function RouteErrorPage() {
  const error = useRouteError();
  console.error(error);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
      <h1 className="text-2xl font-semibold text-slate-900">Something went wrong</h1>
      <p className="mt-2 max-w-md text-sm text-slate-500">
        An unexpected error occurred. Reloading the page usually fixes it.
      </p>
      <a href="/" className={buttonClasses({ className: 'mt-6' })}>
        Back to dashboard
      </a>
    </div>
  );
}
