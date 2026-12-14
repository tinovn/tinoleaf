// List page, P1 version: the rows of `_rows/{resource}` as plain text under the column labels. P2 replaces it
// with DataTable in server mode (search, filters, sort, pages, selection).
import { useQuery } from "@tanstack/react-query";
import { queryKeys, useApi } from "../../api/queries";
import { ApiErrorView } from "../../states/api-error-view";
import { LoadingState } from "../../states/loading-state";
import type { Page, Scalar, Table } from "../../schema";

const text = (value: Scalar | undefined) => (value === null || value === undefined ? "" : String(value));

export function ListPage({ page, table }: { page: Page; table: Table }) {
  const api = useApi();
  const resource = page.page.resource?.slug ?? "";
  const rows = useQuery({
    queryKey: queryKeys.rows(resource, {}),
    queryFn: () => api.rows(resource),
    enabled: resource !== "",
  });

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-[750] tracking-[-0.02em]">{page.page.title}</h1>
      {rows.isPending ? (
        <LoadingState />
      ) : rows.isError ? (
        <ApiErrorView error={rows.error} onRetry={() => void rows.refetch()} />
      ) : (
        <div className="overflow-x-auto rounded-card border border-line bg-panel">
          <table className="w-full text-left text-sm">
            <thead className="text-[12.5px] text-ink-3">
              <tr>
                {table.columns.map((column) => (
                  <th key={column.name} scope="col" className="px-4 py-2.5 font-semibold">
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.data.data.map((row) => (
                <tr key={row._key} className="border-t border-line">
                  {table.columns.map((column) => (
                    <td key={column.name} className="px-4 py-2.5">
                      {text(row[column.name] as Scalar | undefined)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
