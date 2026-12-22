// Modal create/edit form for a `has_many` relation manager.
// Uses tino-ui Dialog (`closeOnBackdrop={false}`) rendered via portal, and stops `submit` propagation
// so saving a child record never submits or resets the parent edit form.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { Banner, Button, Dialog, FormGrid, Skeleton, cx, useLabels } from "../tino-ui";
import { isApiError } from "../api/errors";
import { useApi } from "../api/queries";
import { initialValues, useFormState, type FormBanner } from "../form/use-form-state";
import { LazyOverlay } from "../lazy/lazy-boundary";
import { formExtrasLoader } from "../lazy/loaders";
import { lowerFirst, retryAfterText, useLocale, useText, type Text } from "../i18n";
import { FieldNode, type FieldContext, type FieldIds } from "../nodes/fields";
import { UnsupportedNode } from "../nodes/unsupported-node";
import { useNotify } from "../notify/notify";
import { loginHref } from "../router";
import {
  isKnownField,
  type Field,
  type FieldValue,
  type Fieldset,
  type Form,
  type Page,
  type RecordData,
  type RelationManager,
  type Row,
  type Section,
  type SectionItem,
  type UnknownNode,
} from "../schema";
import { relationQueryKeys } from "./relation-section";

export type RelationFormMode =
  | { kind: "create" }
  | { kind: "edit"; row: Row };

export interface RelationFormDialogProps {
  page: Page;
  parentResource: string;
  parentKey: string;
  relation: RelationManager;
  mode: RelationFormMode | null;
  onClose: () => void;
}

const GRID_COLS_CLASS: Record<1 | 2 | 3 | 4, string> = {
  1: "grid grid-cols-1 gap-x-4 gap-y-4",
  2: "grid grid-cols-1 gap-x-4 gap-y-4 md:grid-cols-2",
  3: "grid grid-cols-1 gap-x-4 gap-y-4 md:grid-cols-3",
  4: "grid grid-cols-1 gap-x-4 gap-y-4 md:grid-cols-2 lg:grid-cols-4",
};

function isFieldset(item: SectionItem): item is Fieldset {
  return typeof item === "object" && item !== null && "type" in item && item.type === "fieldset";
}

function sectionItems(section: Section): SectionItem[] {
  if (section.items && section.items.length > 0) return section.items;
  return section.fields ?? [];
}

function collectSections(form: Form): Section[] {
  if (form.tabs && form.tabs.length > 0) {
    return form.tabs.flatMap((tab) => tab.sections);
  }
  return form.sections;
}

function collectKnownFields(sections: readonly Section[]): Field[] {
  const fields: Field[] = [];
  for (const section of sections) {
    for (const item of sectionItems(section)) {
      if (isFieldset(item)) {
        for (const f of item.fields) {
          if (isKnownField(f)) fields.push(f);
        }
      } else if (isKnownField(item)) {
        fields.push(item);
      }
    }
  }
  return fields;
}

function rowToRecord(row: Row, fields: readonly Field[]): RecordData {
  const data: Record<string, FieldValue> = {};
  for (const f of fields) {
    const val = row[f.name];
    if (val !== undefined) data[f.name] = val as FieldValue;
  }
  return {
    key: row._key,
    data,
    can: {
      update: Boolean(row._can.update),
      delete: Boolean(row._can.delete),
    },
    ...(row._version ? { version: row._version } : {}),
  };
}

function resolveColumns(formCols: number | undefined, sectionCols: number | undefined): 1 | 2 | 3 | 4 {
  const raw = sectionCols ?? formCols ?? 1;
  if (raw === 2 || raw === 3 || raw === 4) return raw;
  return 1;
}

function spanClass(field: Field, cols: 1 | 2 | 3 | 4): string | undefined {
  if (cols === 1) return undefined;
  const span = field.span;
  if (span === "full" || (!span && field.type === "repeater")) return "col-span-full";
  if (!span) return undefined;
  if (span === 2 && cols >= 2) return "md:col-span-2";
  if (span === 3 && cols >= 3) return cols === 4 ? "md:col-span-2 lg:col-span-3" : "md:col-span-3";
  if (span === 4 && cols >= 4) return "md:col-span-2 lg:col-span-4";
  return undefined;
}

function bannerText(banner: FormBanner, t: Text): { title: string; text?: string } {
  if (banner.kind === "invalid") return { title: t.formInvalid, text: banner.other.join(" ") || undefined };
  const err = banner.error;
  if (isApiError(err, "forbidden")) return { title: t.formForbidden };
  if (isApiError(err, "session-refreshed")) return { title: t.sessionRefreshed };
  if (isApiError(err, "unauthenticated")) return { title: t.sessionEnded, text: t.actionSessionEndedText };
  if (isApiError(err, "not-found")) return { title: t.notFoundText };
  if (isApiError(err, "conflict")) return { title: t.formFailed, text: err.detail };
  if (isApiError(err, "throttled")) return { title: t.formFailed, text: retryAfterText(t, err.retryAfter) };
  if (isApiError(err, "network")) return { title: t.networkErrorText };
  return { title: t.formFailed };
}

export function RelationFormDialog({
  page,
  parentResource,
  parentKey,
  relation,
  mode,
  onClose,
}: RelationFormDialogProps) {
  const form = relation.form;
  if (!mode || !form) return null;
  const dialogKey = mode.kind === "create" ? "create" : `edit:${mode.row._key}`;
  return (
    <RelationFormDialogLoader
      key={dialogKey}
      page={page}
      parentResource={parentResource}
      parentKey={parentKey}
      relation={relation}
      form={form}
      mode={mode}
      onClose={onClose}
    />
  );
}

function RelationFormDialogLoader({
  page,
  parentResource,
  parentKey,
  relation,
  form,
  mode,
  onClose,
}: Omit<RelationFormDialogProps, "mode"> & { form: Form; mode: RelationFormMode }) {
  const api = useApi();
  const t = useText();
  const labels = useLabels();
  const locale = useLocale();
  const sections = useMemo(() => collectSections(form), [form]);
  const fields = useMemo(() => collectKnownFields(sections), [sections]);
  const hasExtraFields = useMemo(
    () => fields.some((f) => f.type === "file_upload" || f.type === "repeater"),
    [fields],
  );
  useEffect(() => {
    if (hasExtraFields) {
      void formExtrasLoader.load().catch(() => undefined);
    }
  }, [hasExtraFields]);
  const singular = lowerFirst(relation.resource.singular_label, locale);
  const title = mode.kind === "create" ? t.formCreate(singular) : t.relationEditTitle(singular);

  const editRow = mode.kind === "edit" ? mode.row : undefined;
  const needsRemoteRecord = Boolean(
    editRow && fields.some((f) => f.type === "file_upload" || f.type === "repeater" || !(f.name in editRow)),
  );

  const remoteRecord = useQuery({
    queryKey: ["relation-edit-record", relation.resource.slug, editRow?._key],
    queryFn: () => api.record(relation.resource.slug, editRow!._key),
    enabled: needsRemoteRecord,
    retry: false,
  });

  if (needsRemoteRecord && remoteRecord.isPending) {
    return (
      <Dialog open onClose={onClose} closeOnBackdrop={false} title={title} className="max-w-[560px]!">
        <div className="space-y-3 py-1" aria-busy="true" aria-label={t.loading}>
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-10 w-full" />
        </div>
      </Dialog>
    );
  }

  if (needsRemoteRecord && remoteRecord.isError) {
    return (
      <Dialog
        open
        onClose={onClose}
        closeOnBackdrop={false}
        title={title}
        className="max-w-[560px]!"
        footer={
          <>
            <Button kind="secondary" onClick={onClose}>
              {t.formCancel}
            </Button>
            <Button kind="primary" onClick={() => void remoteRecord.refetch()}>
              {labels.retry}
            </Button>
          </>
        }
      >
        <Banner tone="bad" role="alert" title={t.relationEditLoadFailed} />
      </Dialog>
    );
  }

  const record =
    mode.kind === "edit" ? (needsRemoteRecord ? remoteRecord.data : rowToRecord(mode.row, fields)) : undefined;

  return (
    <RelationFormDialogBody
      page={page}
      parentResource={parentResource}
      parentKey={parentKey}
      relation={relation}
      form={form}
      sections={sections}
      fields={fields}
      mode={mode}
      record={record}
      title={title}
      onClose={onClose}
    />
  );
}

function RelationFormDialogBody({
  page,
  parentResource,
  parentKey,
  relation,
  form,
  sections,
  fields,
  mode,
  record,
  title,
  onClose,
}: {
  page: Page;
  parentResource: string;
  parentKey: string;
  relation: RelationManager;
  form: Form;
  sections: readonly Section[];
  fields: readonly Field[];
  mode: RelationFormMode;
  record?: RecordData;
  title: string;
  onClose: () => void;
}) {
  const t = useText();
  const locale = useLocale();
  const api = useApi();
  const queryClient = useQueryClient();
  const notify = useNotify();
  const formId = useId();
  const formElementId = `${formId}-form`;
  const singular = lowerFirst(relation.resource.singular_label, locale);
  const { path, timezone } = page.panel;
  const submittingRef = useRef(false);

  const idsOf = useCallback(
    (name: string): FieldIds => ({
      control: `${formId}-c-${name}`,
      hint: `${formId}-h-${name}`,
      error: `${formId}-e-${name}`,
    }),
    [formId],
  );

  const focusControl = useCallback(
    (name: string) => {
      const ids = idsOf(name);
      const control = document.getElementById(ids.control);
      if (control) {
        if (
          control instanceof HTMLInputElement ||
          control instanceof HTMLSelectElement ||
          control instanceof HTMLTextAreaElement ||
          control instanceof HTMLButtonElement
        ) {
          if (!control.disabled) control.focus();
        } else {
          const focusable = control.querySelector<HTMLElement>(
            'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex="0"]',
          );
          if (focusable) focusable.focus();
          else control.focus();
        }
      } else {
        requestAnimationFrame(() => document.getElementById(ids.error)?.scrollIntoView({ block: "center" }));
      }
    },
    [idsOf],
  );

  const [pendingFocus, setPendingFocus] = useState<{ path: string; seq: number } | null>(null);
  const lastFocusedSeqRef = useRef(0);
  const focusField = useCallback((fieldPath: string) => {
    setPendingFocus((prev) => ({ path: fieldPath, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  useEffect(() => {
    if (!pendingFocus || pendingFocus.seq === lastFocusedSeqRef.current) return;
    lastFocusedSeqRef.current = pendingFocus.seq;
    focusControl(pendingFocus.path);
  }, [pendingFocus, focusControl]);

  const [initial] = useState(() => initialValues(fields, record));
  const state = useFormState(fields, initial, locale, focusField, mode.kind === "edit", record);
  const [pendingFields, setPendingFields] = useState<ReadonlySet<string>>(() => new Set());
  const handlePendingChange = useCallback((name: string, pending: boolean) => {
    setPendingFields((prev) => {
      if (pending === prev.has(name)) return prev;
      const next = new Set(prev);
      if (pending) next.add(name);
      else next.delete(name);
      return next;
    });
  }, []);
  const hasPendingUploads = pendingFields.size > 0;

  useEffect(() => {
    if (!state.dirty && !hasPendingUploads) {
      return;
    }
    return api.holdPage();
  }, [api, state.dirty, hasPendingUploads]);

  const ctx: FieldContext = {
    locale,
    timezone,
    text: t,
    resource: relation.resource.slug,
    recordKey: record?.key,
    labels: state.labels,
    multiLabels: state.multiLabels,
    files: record?.files,
    onPendingChange: handlePendingChange,
    repeater: {
      errorOf: state.errorOf,
      hasErrorUnder: state.hasErrorUnder,
      onBlurPath: state.blur,
      idsOfPath: idsOf,
      errorRevision: state.errorRevision,
    },
  };

  const finishRelationSave = async () => {
    notify({
      status: "success",
      title: mode.kind === "create" ? t.created(singular) : t.saved,
    });
    await queryClient.invalidateQueries({
      queryKey: relationQueryKeys.all(parentResource, parentKey, relation.name),
    });
    onClose();
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (submittingRef.current || hasPendingUploads) return;
    submittingRef.current = true;
    try {
      const saved = await state.submit((input) =>
        mode.kind === "create"
          ? api.relationCreate(parentResource, parentKey, relation.name, input)
          : api.relationUpdate(parentResource, parentKey, relation.name, mode.row._key, input),
      );
      if (!saved) return;
      await finishRelationSave();
    } finally {
      submittingRef.current = false;
    }
  };

  const handleOverwriteConflict = async () => {
    if (mode.kind !== "edit" || submittingRef.current || hasPendingUploads) return;
    submittingRef.current = true;
    try {
      const saved = await state.overwriteConflict((input) =>
        api.relationUpdate(parentResource, parentKey, relation.name, mode.row._key, input),
      );
      if (saved) await finishRelationSave();
    } finally {
      submittingRef.current = false;
    }
  };

  const renderField = (item: Field | UnknownNode, key: string, cols: 1 | 2 | 3 | 4) => {
    if (!isKnownField(item)) {
      return (
        <div key={key} className="col-span-full">
          <UnsupportedNode type={String(item.type)} where="field" />
        </div>
      );
    }
    if (!state.isVisible(item.name)) return null;
    return (
      <div key={key} className={cx("min-w-0", spanClass(item, cols))}>
        <FieldNode
          field={item}
          value={state.values[item.name] ?? null}
          onChange={(next) => state.setValue(item.name, next)}
          onBlur={() => state.blur(item.name)}
          error={state.errorOf(item.name)}
          disabled={state.isDisabled(item.name)}
          ids={idsOf(item.name)}
          ctx={ctx}
        />
      </div>
    );
  };

  const banner = state.banner ? bannerText(state.banner, t) : null;
  const submitLabel = mode.kind === "create" ? t.formCreate(singular) : t.formSave;

  return (
    <Dialog
      open
      onClose={() => {
        if (!state.submitting) onClose();
      }}
      closeOnBackdrop={false}
      title={title}
      className="max-w-[560px]!"
      footer={
        <>
          <Button kind="secondary" disabled={state.submitting || hasPendingUploads} onClick={onClose}>
            {t.formCancel}
          </Button>
          <Button
            kind="primary"
            type="submit"
            form={formElementId}
            disabled={state.submitting || hasPendingUploads}
            title={hasPendingUploads ? t.uploadWaitingSave : undefined}
          >
            {submitLabel}
          </Button>
        </>
      }
    >
      <form id={formElementId} noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {state.conflict && !state.conflictDialogOpen && (
          <Banner
            tone="warn"
            role="alert"
            title={t.conflictTitle}
            text={t.conflictBanner}
            action={
              <Button kind="secondary" size="sm" onClick={state.openConflictDialog}>
                {t.conflictReviewAction}
              </Button>
            }
          />
        )}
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
        {sections.map((section, sIdx) => {
          const cols = resolveColumns(form.columns, section.columns);
          const items = sectionItems(section)
            .map((item, i) => {
              if (isFieldset(item)) {
                const fsCols = resolveColumns(cols, item.columns);
                const fsNodes = item.fields
                  .map((f, fi) => renderField(f, `${sIdx}-fs-${i}-${fi}`, fsCols))
                  .filter((node) => node !== null);
                if (fsNodes.length === 0) return null;
                return (
                  <fieldset
                    key={`${sIdx}-fs-${i}`}
                    className="col-span-full min-w-0 rounded-xl border border-line bg-panel-2/40 p-4"
                  >
                    <legend className="px-1 text-xs font-semibold tracking-[0.04em] text-ink-2 uppercase">
                      {item.title}
                    </legend>
                    {fsCols === 2 ? (
                      <FormGrid>{fsNodes}</FormGrid>
                    ) : (
                      <div className={GRID_COLS_CLASS[fsCols]}>{fsNodes}</div>
                    )}
                  </fieldset>
                );
              }
              return renderField(item, `${sIdx}-f-${i}`, cols);
            })
            .filter((node) => node !== null);
          if (items.length === 0) return null;
          return (
            <div key={sIdx} className="space-y-3">
              {section.title && sections.length > 1 && (
                <div>
                  <h3 className="text-sm font-semibold text-ink">{section.title}</h3>
                  {section.description && <p className="mt-0.5 text-xs text-ink-3">{section.description}</p>}
                </div>
              )}
              {cols === 2 ? <FormGrid>{items}</FormGrid> : <div className={GRID_COLS_CLASS[cols]}>{items}</div>}
            </div>
          );
        })}
      </form>
      <LazyOverlay
        open={state.conflictDialogOpen && state.conflict !== null}
        onClose={() => {
          if (!state.submitting) state.dismissConflictDialog();
        }}
        kind="dialog"
        closeOnBackdrop={false}
        dialogClassName="max-w-[720px]!"
        title={t.conflictTitle}
        loader={formExtrasLoader}
        render={({ ConflictDialog }) => (
          <ConflictDialog
            open={state.conflictDialogOpen}
            fields={fields}
            baselineValues={state.baseline}
            userValues={state.values}
            userLabels={state.labels}
            userMultiLabels={state.multiLabels}
            conflict={state.conflict}
            locale={locale}
            timezone={timezone}
            submitting={state.submitting}
            onBackToForm={state.dismissConflictDialog}
            onReloadServer={state.reloadFromConflict}
            onOverwriteMine={() => void handleOverwriteConflict()}
          />
        )}
      />
    </Dialog>
  );
}
