// A page drawn from `_schema?page=<id>`: loading, error, or the page of its kind. Dashboard, create and edit
// get their real bodies in P3–P4; until then they show their title.
import { useSchema } from "../api/queries";
import { ApiErrorView } from "../states/api-error-view";
import { LoadingState } from "../states/loading-state";
import { FormPage } from "../form/form-page";
import { ListPage } from "./list/list-page";

export function SchemaPage({ pageId }: { pageId: string }) {
  const schema = useSchema(pageId);
  if (schema.isPending) return <LoadingState />;
  if (schema.isError) return <ApiErrorView error={schema.error} onRetry={() => void schema.refetch()} />;
  const page = schema.data;
  if (page.page.kind === "list" && page.table) return <ListPage page={page} table={page.table} />;
  if ((page.page.kind === "create" || page.page.kind === "edit") && page.form) return <FormPage page={page} form={page.form} />;
  return <h1 className="text-2xl font-[750] tracking-[-0.02em]">{page.page.title}</h1>;
}
