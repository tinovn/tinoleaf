// Create and edit pages drawn from `form` (design: showcase tinoleaf product-edit). Sections are cards of field rows;
// `aside` sections go to the right column from 1024 px, one column below. Save: create → POST then the new record's
// edit page with "Đã tạo …"; edit → PATCH, stay with "Đã lưu thay đổi". Delete (edit page) → confirm → list.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Trash2 } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Banner, Breadcrumbs, Button, Card, PageHeader, SaveBar, useTinoLink } from "../tino-ui";
import { isApiError } from "../api/errors";
import { queryKeys, useApi } from "../api/queries";
import { ConfirmDelete, type DeleteTarget } from "../actions/confirm-delete";
import { retryAfterText, useLocale, useText, type Text } from "../i18n";
import { FieldNode, type FieldContext, type FieldIds } from "../nodes/fields";
import { UnsupportedNode } from "../nodes/unsupported-node";
import { useNotify } from "../notify/notify";
import { loginHref, pageHref, useRouter } from "../router";
import { isKnownField, type Field, type Form, type Page, type RecordData, type ResourceMeta, type UnknownNode } from "../schema";
import { ApiErrorView } from "../states/api-error-view";
import { LoadingState } from "../states/loading-state";
import { initialValues, useFormState, type FormBanner } from "./use-form-state";

export function FormPage({ page, form }: { page: Page; form: Form }) {
  const resource = page.page.resource;
  const key = page.page.record_key;
  if (!resource) return <FormHeader page={page} />;
  if (page.page.kind === "edit" && key !== undefined) {
    return <EditForm page={page} form={form} resource={resource} recordKey={key} />;
  }
  return <FormBody page={page} form={form} resource={resource} />;
}

function EditForm({ page, form, resource, recordKey }: { page: Page; form: Form; resource: ResourceMeta; recordKey: string }) {
  const api = useApi();
  // The form starts only from a copy fetched after the page opened: a cached one may predate someone else's change,
  // which saving would then undo. Once drawn, a failed background refetch leaves the form (and the typing) alone.
  const [openedAt] = useState(() => Date.now());
  const record = useQuery({
    queryKey: queryKeys.record(resource.slug, recordKey),
    queryFn: () => api.record(resource.slug, recordKey),
    refetchOnMount: "always",
  });
  if (record.data === undefined || record.dataUpdatedAt < openedAt) {
    return (
      <>
        <FormHeader page={page} />
        {record.isError && !record.isFetching ? (
          <ApiErrorView error={record.error} onRetry={() => void record.refetch()} />
        ) : (
          <LoadingState />
        )}
      </>
    );
  }
  return <FormBody key={recordKey} page={page} form={form} resource={resource} record={record.data} />;
}

function FormHeader({ page, actions }: { page: Page; actions?: ReactNode }) {
  const resource = page.page.resource;
  return (
    <>
      {resource && (
        <Breadcrumbs
          className="mb-3"
          items={[[resource.label, pageHref(page.panel.path, resource.slug)], [page.page.title]]}
        />
      )}
      <PageHeader title={page.page.title} actions={actions} />
    </>
  );
}

function bannerText(banner: FormBanner, t: Text): { title: string; text?: string } {
  if (banner.kind === "invalid") return { title: t.formInvalid, text: banner.other.join(" ") || undefined };
  const err = banner.error;
  if (isApiError(err, "forbidden")) return { title: t.formForbidden };
  if (isApiError(err, "session-refreshed")) return { title: t.sessionRefreshed };
  if (isApiError(err, "unauthenticated")) return { title: t.sessionEnded, text: t.sessionEndedText };
  if (isApiError(err, "not-found")) return { title: t.notFoundText };
  if (isApiError(err, "throttled")) return { title: t.formFailed, text: retryAfterText(t, err.retryAfter) };
  if (isApiError(err, "network")) return { title: t.networkErrorText };
  return { title: t.formFailed };
}

interface FormBodyProps {
  page: Page;
  form: Form;
  resource: ResourceMeta;
  record?: RecordData;
}

function FormBody({ page, form, resource, record }: FormBodyProps) {
  const t = useText();
  const api = useApi();
  const queryClient = useQueryClient();
  const notify = useNotify();
  const { navigate } = useTinoLink();
  const router = useRouter();
  const locale = useLocale();
  const { timezone, path } = page.panel;
  const formId = useId();

  const fields = useMemo(
    () => form.sections.flatMap((s) => s.fields).filter((f): f is Field => isKnownField(f)),
    [form],
  );
  const idsOf = useCallback(
    (name: string): FieldIds => {
      const i = fields.findIndex((f) => f.name === name);
      return { control: `${formId}c${i}`, hint: `${formId}h${i}`, error: `${formId}e${i}` };
    },
    [fields, formId],
  );
  const focusField = useCallback(
    (name: string) => {
      const ids = idsOf(name);
      const control = document.getElementById(ids.control);
      if (control) control.focus();
      // Controls without an id (switch): bring the error into view once it is drawn.
      else requestAnimationFrame(() => document.getElementById(ids.error)?.scrollIntoView({ block: "center" }));
    },
    [idsOf],
  );
  const [initial] = useState(() => initialValues(fields, record));
  const state = useFormState(fields, initial, locale, focusField, Boolean(record));
  // Unsaved input keeps the page on a 401 (the banner then says to sign in again in another tab). It stays unsaved
  // while a save is on its way, until the server took it.
  useEffect(() => (state.dirty ? api.holdPage() : undefined), [api, state.dirty]);
  const ctx: FieldContext = {
    locale,
    timezone,
    text: t,
    resource: resource.slug,
    recordKey: record?.key,
    labels: record?.labels ?? {},
  };

  const listHref = pageHref(path, resource.slug);
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (record) {
      const saved = await state.submit((input) => api.update(resource.slug, record.key, input));
      if (!saved) return;
      notify({ status: "success", title: t.saved });
      void queryClient.invalidateQueries({ queryKey: queryKeys.rowsOf(resource.slug) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.record(resource.slug, record.key) });
      // The edit page title is the record's name: it may have changed.
      void queryClient.invalidateQueries({ queryKey: queryKeys.schema(`${resource.slug}/${record.key}/edit`) });
    } else {
      const saved = await state.submit((input) => api.create(resource.slug, input));
      if (!saved) return;
      notify({ status: "success", title: t.created(resource.singular_label) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.rowsOf(resource.slug) });
      navigate(pageHref(path, `${resource.slug}/${saved.key}/edit`));
    }
  };

  const [deleting, setDeleting] = useState<DeleteTarget | null>(null);
  const canDelete = Boolean(record && page.page.can.delete && record.can.delete);
  const deleteButton = canDelete ? (
    <Button
      kind="secondary"
      icon={<Trash2 aria-hidden="true" className="size-[18px]" strokeWidth={2} />}
      onClick={() => record && setDeleting({ kind: "one", key: record.key, name: page.page.title })}
    >
      {t.delete}
    </Button>
  ) : undefined;

  const main = form.sections.filter((s) => !s.aside);
  const side = form.sections.filter((s) => s.aside);
  // SaveBar closes the last card in reading order: the right column on wide screens (as in the design), the end
  // of the page once the columns stack (≤ 1100 px), so no field sits below the save button.
  const last = side.at(-1) ?? main.at(-1);
  const banner = state.banner ? bannerText(state.banner, t) : null;

  const saveBar = (
    <SaveBar note={state.dirty ? t.formUnsaved : undefined}>
      {record ? (
        <Button kind="secondary" disabled={!state.dirty || state.submitting} onClick={state.reset}>
          {t.formCancel}
        </Button>
      ) : (
        <Button kind="secondary" onClick={() => navigate(listHref)}>
          {t.formCancel}
        </Button>
      )}
      <Button
        type="submit"
        disabled={state.submitting}
        icon={<Check aria-hidden="true" className="size-[18px]" strokeWidth={2.2} />}
      >
        {record ? t.formSave : t.formCreate(resource.singular_label)}
      </Button>
    </SaveBar>
  );

  const card = (section: Form["sections"][number], i: number) => (
    <Card key={i} title={section.title} sub={section.description} flush>
      <div className="px-5 pb-2 max-sm:px-4">
        {(section.fields as ReadonlyArray<Field | UnknownNode>).map((field, j) =>
          isKnownField(field) ? (
            <FieldNode
              key={field.name}
              field={field}
              value={state.values[field.name] ?? null}
              onChange={(value) => state.setValue(field.name, value)}
              onBlur={() => state.blur(field.name)}
              error={state.errorOf(field.name)}
              ids={idsOf(field.name)}
              ctx={ctx}
            />
          ) : (
            <UnsupportedNode key={`unknown-${j}`} type={String(field.type)} where="field" />
          ),
        )}
      </div>
      {section === last && saveBar}
    </Card>
  );

  return (
    <>
      <FormHeader page={page} actions={deleteButton} />
      <form noValidate aria-label={page.page.title} onSubmit={(e) => void onSubmit(e)} className="space-y-4">
        {banner && (
          <Banner
            tone="bad"
            role="alert"
            title={banner.title}
            text={banner.text}
            action={
              state.banner?.kind === "error" && isApiError(state.banner.error, "unauthenticated") ? (
                <a
                  href={loginHref(path)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-semibold text-brand-ink underline underline-offset-2"
                >
                  {t.sessionEndedSignIn}
                </a>
              ) : undefined
            }
          />
        )}
        <div className={side.length ? "grid grid-cols-(--cols-split) items-start gap-6" : "max-w-[880px]"}>
          <div className="min-w-0 space-y-6">{main.map(card)}</div>
          {side.length > 0 && <div className="min-w-0 space-y-6">{side.map(card)}</div>}
        </div>
      </form>
      <ConfirmDelete
        resource={resource.slug}
        singular={resource.singular_label}
        locale={locale}
        target={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={() => router.navigate(listHref, { replace: true })}
      />
    </>
  );
}
