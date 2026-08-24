import { ArrowLeft, Compass } from 'lucide-react';
import { Link } from 'react-router-dom';

import { EmptyState } from '@/components/EmptyState';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';

/**
 * Route-level 404. Kept intentionally sparse — the AppShell provides sidebar
 * and topbar, so this is only the main-area fallback for unknown URLs.
 */
export default function NotFoundPage() {
  return (
    <>
      <PageHeader title="Page not found" description="The URL you followed doesn't exist in BM." />
      <EmptyState
        icon={<Compass className="h-6 w-6" />}
        title="We couldn't find that page"
        description="Check the URL or head back to the dashboard."
        action={
          <Button asChild>
            <Link to="/">
              <ArrowLeft className="h-4 w-4" />
              Back to dashboard
            </Link>
          </Button>
        }
      />
    </>
  );
}
