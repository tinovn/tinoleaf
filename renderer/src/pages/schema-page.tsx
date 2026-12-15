// A page drawn from `_schema?page=<id>`: loading, error, or the page of its kind.
import { useSchema } from "../api/queries";
import { ApiErrorView } from "../states/api-error-view";
import { LoadingState } from "../states/loading-state";
import { FormPage } from "../form/form-page";
import { DashboardPage } from "./dashboard-page";
import { ListPage } from "./list/list-page";
import { ProfilePage } from "./profile/profile-page";
import { ViewPage } from "./view-page";

export function SchemaPage({ pageId }: { pageId: string }) {
  const schema = useSchema(pageId);
  if (schema.isPending) return <LoadingState />;
  // A failed background refetch keeps the page on screen (an open form keeps what was typed).
  if (schema.data === undefined) return <ApiErrorView error={schema.error} onRetry={() => void schema.refetch()} />;
  const page = schema.data;
  if (page.page.kind === "dashboard") return <DashboardPage page={page} />;
  if (page.page.kind === "list" && page.table) return <ListPage page={page} table={page.table} />;
  if (page.page.kind === "view" && page.infolist) return <ViewPage page={page} infolist={page.infolist} />;
  if (page.page.kind === "profile" && page.profile) return <ProfilePage page={page} profile={page.profile} />;
  if ((page.page.kind === "create" || page.page.kind === "edit") && page.form) return <FormPage page={page} form={page.form} />;
  return <h1 className="text-2xl font-[750] tracking-[-0.02em]">{page.page.title}</h1>;
}
