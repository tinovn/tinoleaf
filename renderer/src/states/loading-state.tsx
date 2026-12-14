// Page skeleton while the schema loads; announced once to screen readers.
import { Skeleton } from "../tino-ui";
import { useText } from "../i18n";

export function LoadingState() {
  const t = useText();
  return (
    <div role="status" aria-label={t.loading} className="space-y-4">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
