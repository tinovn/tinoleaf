// Breadcrumbs of a record page. On a phone the page title below already names the record, so only the way back stays.
import { BackLink, Breadcrumbs, useLabels } from "../tino-ui";
import { pageHref } from "../router";
import type { Page } from "../schema";
import { clusterBreadcrumb } from "../shell/cluster-nav";
import { useWideScreen } from "../use-wide-screen";

export function PageTrail({ page }: { page: Page }) {
  const labels = useLabels();
  const wide = useWideScreen();
  const resource = page.page.resource;
  if (!resource) return null;
  const listHref = pageHref(page.panel.path, resource.slug);
  if (!wide) {
    return (
      <nav aria-label={labels.breadcrumbs} className="mb-1.5">
        <BackLink href={listHref} className="-ml-1 h-10">
          {resource.label}
        </BackLink>
      </nav>
    );
  }
  return <Breadcrumbs className="mb-3" items={[...clusterBreadcrumb(page), [resource.label, listHref], [page.page.title]]} />;
}
