// A page drawn from `_schema?page=<id>`: loading, error, cluster redirect, or the page of its kind (wrapped in
// ClusterLayout when `page.cluster` is a side column).
import { useEffect } from "react";
import { useSchema } from "../api/queries";
import { FormPage } from "../form/form-page";
import { pageHref, useRouter } from "../router";
import type { Page } from "../schema";
import { ClusterLayout } from "../shell/cluster-nav";
import { ApiErrorView, NotFoundState } from "../states/api-error-view";
import { LoadingState } from "../states/loading-state";
import { CustomPageView } from "./custom/custom-page";
import { DashboardPage } from "./dashboard-page";
import { ListPage } from "./list/list-page";
import { ViewPage } from "./view-page";
import { LazySection } from "../lazy/lazy-boundary";
import { accountViewsLoader } from "../lazy/loaders";

function ClusterRedirect({ page }: { page: Page }) {
  const router = useRouter();
  const firstPage = page.cluster?.sections.find((s) => s.items.length > 0)?.items[0]?.page;
  useEffect(() => {
    if (firstPage === undefined) return;
    const target = pageHref(page.panel.path, firstPage);
    if (target !== router.current()) {
      router.navigate(target, { replace: true });
    }
  }, [firstPage, page.panel.path, router]);
  if (firstPage === undefined) return <NotFoundState />;
  return <LoadingState />;
}

function renderPage(page: Page, pageId: string) {
  if (page.page.kind === "dashboard") return <DashboardPage page={page} />;
  if (page.page.kind === "custom") return <CustomPageView page={page} pageId={pageId} />;
  if (page.page.kind === "list" && page.table) return <ListPage page={page} table={page.table} />;
  if (page.page.kind === "view" && page.infolist) return <ViewPage page={page} infolist={page.infolist} />;
  if (page.page.kind === "profile" && page.profile) {
    const profile = page.profile;
    return (
      <LazySection
        loader={accountViewsLoader}
        fallback={<LoadingState />}
        render={({ ProfilePage }) => <ProfilePage page={page} profile={profile} />}
      />
    );
  }
  if ((page.page.kind === "create" || page.page.kind === "edit") && page.form) return <FormPage page={page} form={page.form} />;
  return <h1 className="text-2xl font-[750] tracking-[-0.02em]">{page.page.title}</h1>;
}

export function SchemaPage({ pageId }: { pageId: string }) {
  const schema = useSchema(pageId);
  if (schema.isPending) return <LoadingState />;
  // A failed background refetch keeps the page on screen (an open form keeps what was typed).
  if (schema.data === undefined) return <ApiErrorView error={schema.error} onRetry={() => void schema.refetch()} />;
  const page = schema.data;
  if (page.page.kind === "cluster") return <ClusterRedirect page={page} />;
  const content = renderPage(page, pageId);
  // A cluster drawn as tabs has its row in the shell (ClusterTabs).
  if (page.cluster && page.cluster.layout !== "tabs") {
    return (
      <ClusterLayout
        cluster={page.cluster}
        base={page.panel.path}
        currentPage={page.page.resource?.slug || pageId}
        currentTitle={page.page.title}
      >
        {content}
      </ClusterLayout>
    );
  }
  return content;
}
