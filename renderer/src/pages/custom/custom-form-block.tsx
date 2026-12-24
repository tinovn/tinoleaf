// Standalone typed form block (`CustomPageFormBlock`) on a `kind = "custom"` page:
// - Loads initial values via `GET _pages/{page}/_forms/{block}`.
// - Reuses `useFormState` (full `PUT` payload), `FieldNode`, sections, fieldsets, and optional `PageTabs`.
// - When `block.can_save === false`, disables every control, omits the Save button, and shows the view-only note.
// - When `block.can_save === true`, submits `PUT _pages/{page}/_forms/{block}`, maps 422 field errors, and fires toasts.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Undo2 } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  Banner,
  Button,
  Card,
  FormGrid,
  PageTabs,
  SaveBar,
  Skeleton,
  cx,
  pageTabPanelProps,
} from "../../tino-ui";
import { redirectHref } from "../../actions/run-bulk-delete";
import { isApiError } from "../../api/errors";
import { queryKeys, useApi } from "../../api/queries";
import { snapshotVisibleForm } from "../../form/repeater-utils";
import { FormUploadTrackerContext, useCreateUploadTracker } from "../../form/upload-tracker";
import { initialValues, useFormState, type FormBanner } from "../../form/use-form-state";
import { useUnsavedGuard } from "../../form/use-unsaved-guard";
import { retryAfterText, useLocale, useText, type Text } from "../../i18n";
import { FieldNode, type FieldContext, type FieldIds } from "../../nodes/fields";
import { UnsupportedNode } from "../../nodes/unsupported-node";
import { useNotify } from "../../notify/notify";
import { loginHref, useRouter } from "../../router";
import {
  isKnownField,
  type CustomPageFormBlock,
  type Field,
  type Fieldset,
  type Page,
  type RecordData,
  type Section,
  type SectionItem,
  type UnknownNode,
} from "../../schema";
import { ApiErrorView } from "../../states/api-error-view";
import { CONTEXT_CHANGED_EVENT, type ContextChangedDetail } from "../../shell/context-picker";

type GridCols = 1 | 2 | 3 | 4;

const GRID_COLS_CLASS: Record<GridCols, string> = {
  1: "flex flex-col gap-4",
  2: "grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2 [&>*]:min-w-0",
  3: "grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0",
  4: "grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0",
};

export interface CustomFormBlockProps {
  page: Page;
  pageId: string;
  block: CustomPageFormBlock;
}

function formBannerText(banner: FormBanner, t: Text): { title: string; text?: string } {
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

function isFieldset(item: SectionItem | UnknownNode): item is Fieldset {
  return (
    typeof item === "object" &&
    item !== null &&
    item.type === "fieldset" &&
    Array.isArray((item as Partial<Fieldset>).fields)
  );
}

function sectionItemsOf(section: Section): ReadonlyArray<SectionItem | UnknownNode> {
  const rawFields = section.fields as ReadonlyArray<SectionItem | UnknownNode>;
  const rawItems = (section.items ?? []) as ReadonlyArray<SectionItem | UnknownNode>;
  if (rawItems.length === 0) return rawFields;
  if (rawFields.length === 0) return rawItems;
  return [...rawFields, ...rawItems];
}

function fieldsInSection(section: Section): Field[] {
  const out: Field[] = [];
  for (const item of sectionItemsOf(section)) {
    if (isFieldset(item)) {
      for (const field of item.fields as ReadonlyArray<Field | UnknownNode>) {
        if (isKnownField(field)) out.push(field);
      }
    } else if (isKnownField(item)) {
      out.push(item);
    }
  }
  return out;
}

function isFullField(field: Field | UnknownNode): boolean {
  if (!isKnownField(field)) return true;
  if (field.span === "full") return true;
  if (typeof field.span === "number") return false;
  return (
    field.type === "textarea" ||
    field.type === "json" ||
    field.type === "toggle" ||
    field.type === "checkbox_list" ||
    field.type === "tags" ||
    field.type === "file_upload" ||
    field.type === "repeater" ||
    (field.type === "radio" && Boolean(field.cards)) ||
    (field.type === "text" && field.input === "url")
  );
}

function resolveGridCols(
  explicitCols: GridCols | undefined,
  fallbackCols: GridCols | undefined,
  items: ReadonlyArray<SectionItem | UnknownNode>,
): GridCols {
  if (explicitCols !== undefined) return explicitCols;
  if (fallbackCols === 1) return 1;
  if (fallbackCols === 3 || fallbackCols === 4) return fallbackCols;
  const nonFullFields = items.filter((item) => !isFieldset(item) && !isFullField(item)).length;
  return nonFullFields >= 2 ? 2 : 1;
}

function spanClassOf(field: Field | UnknownNode, gridCols: GridCols): string | undefined {
  if (gridCols === 1) return undefined;
  if (isFullField(field)) return "col-span-full min-w-0";
  if (!isKnownField(field) || typeof field.span !== "number") return undefined;
  const span = Math.min(Math.max(field.span, 1), gridCols);
  if (span === 1) return undefined;
  if (span >= gridCols) return "col-span-full min-w-0";
  if (span === 2) return "md:col-span-2 lg:col-span-2 min-w-0";
  if (span === 3) return "md:col-span-2 lg:col-span-3 min-w-0";
  return "col-span-full min-w-0";
}

export function CustomFormBlock({ page, pageId, block }: CustomFormBlockProps) {
  const pickerEndpoint = page.panel.context_picker?.endpoint;
  const [contextRevision, setContextRevision] = useState(0);
  useEffect(() => {
    if (!pickerEndpoint) return;
    const onContextChanged = (event: Event) => {
      const detail = (event as CustomEvent<ContextChangedDetail>).detail;
      if (detail?.endpoint === pickerEndpoint) {
        setContextRevision((n) => n + 1);
      }
    };
    window.addEventListener(CONTEXT_CHANGED_EVENT, onContextChanged);
    return () => window.removeEventListener(CONTEXT_CHANGED_EVENT, onContextChanged);
  }, [pickerEndpoint]);

  return (
    <CustomFormBlockLoader
      key={`${pageId}:${block.id}:${contextRevision}`}
      page={page}
      pageId={pageId}
      block={block}
    />
  );
}

function CustomFormBlockLoader({ page, pageId, block }: CustomFormBlockProps) {
  const api = useApi();
  const t = useText();
  const [openedAt] = useState(() => Date.now());
  const record = useQuery({
    queryKey: queryKeys.customPageForm(pageId, block.id),
    queryFn: ({ signal }) => api.customPageForm(pageId, block.id, signal),
    refetchOnMount: "always",
  });

  if (record.data === undefined || record.dataUpdatedAt < openedAt) {
    return (
      <Card title={block.title} sub={block.description}>
        {record.isError && !record.isFetching ? (
          <ApiErrorView error={record.error} onRetry={() => void record.refetch()} />
        ) : (
          <div role="status" aria-label={t.loading} className="space-y-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        )}
      </Card>
    );
  }

  return (
    <CustomFormBlockInner
      key={`${pageId}:${block.id}`}
      page={page}
      pageId={pageId}
      block={block}
      record={record.data}
    />
  );
}

function CustomFormBlockInner({
  page,
  pageId,
  block,
  record,
}: CustomFormBlockProps & { record: RecordData }) {
  const t = useText();
  const locale = useLocale();
  const api = useApi();
  const queryClient = useQueryClient();
  const notify = useNotify();
  const router = useRouter();
  const { path, timezone } = page.panel;
  const formId = useId();
  const { form, can_save: canSave } = block;

  const tabs = useMemo(() => form.tabs ?? [], [form.tabs]);
  const hasTabs = tabs.length > 0;
  const [activeTab, setActiveTab] = useState<string>(() => tabs[0]?.id ?? "");
  const resolvedTab = useMemo(
    () => (tabs.some((tab) => tab.id === activeTab) ? activeTab : (tabs[0]?.id ?? "")),
    [tabs, activeTab],
  );

  const fields = useMemo(() => {
    const sections = hasTabs ? [...form.sections, ...tabs.flatMap((tab) => tab.sections)] : form.sections;
    return sections.flatMap(fieldsInSection);
  }, [form.sections, hasTabs, tabs]);

  const tabOfField = useMemo(() => {
    const map = new Map<string, string>();
    for (const tab of tabs) {
      for (const section of tab.sections) {
        for (const field of fieldsInSection(section)) {
          map.set(field.name, tab.id);
        }
      }
    }
    return map;
  }, [tabs]);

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
  const focusField = useCallback(
    (fieldPath: string) => {
      const topField = fieldPath.split(".")[0] ?? fieldPath;
      const targetTab = tabOfField.get(topField);
      if (targetTab && targetTab !== resolvedTab) {
        setActiveTab(targetTab);
      }
      setPendingFocus((prev) => ({ path: fieldPath, seq: (prev?.seq ?? 0) + 1 }));
    },
    [resolvedTab, tabOfField],
  );

  useEffect(() => {
    if (!pendingFocus || pendingFocus.seq === lastFocusedSeqRef.current) return;
    const topField = pendingFocus.path.split(".")[0] ?? pendingFocus.path;
    const targetTab = tabOfField.get(topField);
    if (targetTab && targetTab !== resolvedTab) return;
    lastFocusedSeqRef.current = pendingFocus.seq;
    focusControl(pendingFocus.path);
  }, [pendingFocus, resolvedTab, tabOfField, focusControl]);

  const [initial] = useState(() => initialValues(fields, record));
  // `editing = false` sends the full visible payload on PUT while still tracking baseline/dirty/reset.
  const state = useFormState(fields, initial, locale, focusField, false);
  const uploadTracker = useCreateUploadTracker();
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
  const pendingUploadCount =
    uploadTracker.pendingUploads + (pendingFields.size > 0 && uploadTracker.pendingUploads === 0 ? pendingFields.size : 0);
  const hasPendingUploads = pendingUploadCount > 0;

  const guard = useUnsavedGuard({
    panel: page.panel,
    dirty: state.dirty,
    pendingUploads: pendingUploadCount,
    noUnsavedWarning: Boolean(form.no_unsaved_warning),
    enabled: canSave,
    abortAllUploads: uploadTracker.abortAllUploads,
    onSessionRecovered: state.clearUnauthenticatedBanner,
    onSessionVerifyError: state.reportError,
  });

  const formValues = useMemo(() => snapshotVisibleForm(fields, state.values), [fields, state.values]);

  const ctx: FieldContext = {
    locale,
    timezone,
    text: t,
    resource: pageId,
    recordKey: record.key,
    customPage: { page: pageId, block: block.id },
    labels: record.labels ?? {},
    multiLabels: record.multi_labels ?? {},
    files: record.files,
    formValues,
    scopeValues: state.effectiveValues,
    onPendingChange: handlePendingChange,
    repeater: {
      errorOf: state.errorOf,
      hasErrorUnder: state.hasErrorUnder,
      onBlurPath: state.blur,
      idsOfPath: idsOf,
      errorRevision: state.errorRevision,
    },
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSave || hasPendingUploads || guard.isSaveBlocked) return;
    if (!(await guard.verifySessionBeforeSave())) return;
    const result = await state.submit((input) => api.saveCustomPageForm(pageId, block.id, input));
    if (!result) return;
    notify(result.notification);
    if (result.fill_form !== undefined) {
      state.applyFillForm(result.fill_form);
    }
    void queryClient.invalidateQueries({ queryKey: queryKeys.customPageForm(pageId, block.id) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.customPageTables(pageId) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.widgets() });
    void queryClient.invalidateQueries({ queryKey: queryKeys.schemas() });
    const href = redirectHref(path, result.redirect);
    if (href) {
      guard.bypassLeaveGuard();
      router.navigate(href);
    }
  };

  const activeSections = useMemo(() => {
    if (!hasTabs) return form.sections;
    const found = tabs.find((tab) => tab.id === resolvedTab) ?? tabs[0];
    return found ? found.sections : form.sections;
  }, [form.sections, hasTabs, resolvedTab, tabs]);

  const tabItems = tabs.map((tab) => {
    const tabFields = tab.sections.flatMap(fieldsInSection);
    const errorCount = tabFields.reduce(
      (count, f) => count + (state.isVisible(f.name) && state.hasErrorUnder(f.name) ? 1 : 0),
      0,
    );
    return {
      value: tab.id,
      label: tab.label,
      count: errorCount > 0 ? t.tabErrorCount(errorCount) : undefined,
      countTone: errorCount > 0 ? ("bad" as const) : undefined,
    };
  });

  const isItemVisible = (item: SectionItem | UnknownNode): boolean => {
    if (isFieldset(item)) {
      return (item.fields as ReadonlyArray<Field | UnknownNode>).some(
        (field) => !isKnownField(field) || state.isVisible(field.name),
      );
    }
    return !isKnownField(item) || state.isVisible(item.name);
  };
  const visibleSections = activeSections.filter((section) => sectionItemsOf(section).some(isItemVisible));

  const renderField = (field: Field | UnknownNode, key: string, gridCols: GridCols) => {
    if (isKnownField(field) && !state.isVisible(field.name)) return null;
    const node = isKnownField(field) ? (
      <FieldNode
        key={key}
        field={field}
        value={state.values[field.name] ?? null}
        onChange={(value) => state.setValue(field.name, value)}
        onBlur={() => state.blur(field.name)}
        error={canSave ? state.errorOf(field.name) : undefined}
        disabled={!canSave || state.isDisabled(field.name)}
        ids={idsOf(field.name)}
        ctx={ctx}
      />
    ) : (
      <UnsupportedNode key={key} type={String(field.type)} where="field" />
    );
    const spanClass = spanClassOf(field, gridCols);
    if (!spanClass) return node;
    if (spanClass === "col-span-full min-w-0" && gridCols === 2) {
      return <FormGrid.Full key={key}>{node}</FormGrid.Full>;
    }
    return (
      <div key={key} className={spanClass}>
        {node}
      </div>
    );
  };

  const renderFieldset = (fieldset: Fieldset, key: string, parentCols: GridCols) => {
    const fsFields = fieldset.fields as ReadonlyArray<Field | UnknownNode>;
    const visibleFields = fsFields.filter((field) => !isKnownField(field) || state.isVisible(field.name));
    if (visibleFields.length === 0) return null;
    const fsCols = resolveGridCols(fieldset.columns, parentCols, fsFields);
    const children = visibleFields.map((field, k) =>
      renderField(field, isKnownField(field) ? field.name : `${key}-unknown-${k}`, fsCols),
    );
    return (
      <fieldset
        key={key}
        className="col-span-full min-w-0 rounded-tile border border-line bg-panel-2/50 p-4"
      >
        <legend className="px-1.5 text-[13px] font-semibold text-ink-2">{fieldset.title}</legend>
        <div className={cx("mt-2", GRID_COLS_CLASS[fsCols])}>{children}</div>
      </fieldset>
    );
  };

  const renderSectionGroup = (section: Section, i: number) => {
    const rawItems = sectionItemsOf(section);
    const sectionCols = resolveGridCols(section.columns, form.columns, rawItems);
    const items = rawItems
      .map((item, j) => {
        if (isFieldset(item)) {
          return renderFieldset(item, `fieldset-${i}-${j}`, sectionCols);
        }
        const key = isKnownField(item) ? item.name : `unknown-${j}`;
        return renderField(item, key, sectionCols);
      })
      .filter((node) => node !== null);

    let gridBody: ReactNode;
    if (sectionCols === 1) {
      gridBody = <div className="flex flex-col gap-4">{items}</div>;
    } else if (sectionCols === 2) {
      gridBody = <FormGrid>{items}</FormGrid>;
    } else {
      gridBody = <div className={GRID_COLS_CLASS[sectionCols]}>{items}</div>;
    }

    const showSectionHeader =
      Boolean(section.title || section.description) &&
      (visibleSections.length > 1 || section.title !== block.title || Boolean(section.description));

    return (
      <div key={i} className={cx(i > 0 && "border-t border-line pt-4")}>
        {showSectionHeader && (
          <div className="mb-3">
            {section.title && <h4 className="text-sm font-semibold text-ink">{section.title}</h4>}
            {section.description && <p className="mt-0.5 text-[13px] text-ink-3">{section.description}</p>}
          </div>
        )}
        {gridBody}
      </div>
    );
  };

  const suppressDuplicateUnauthBanner =
    guard.hasSessionBanner &&
    state.banner?.kind === "error" &&
    isApiError(state.banner.error, "unauthenticated");
  const banner = state.banner && !suppressDuplicateUnauthBanner ? formBannerText(state.banner, t) : null;
  const submitLabel = block.submit_label ?? t.customPageSave;
  const tabsPrefix = `${formId}-tabs`;
  const saveDisabled = state.submitting || hasPendingUploads || guard.isSaveBlocked;

  return (
    <FormUploadTrackerContext.Provider value={uploadTracker}>
      <Card title={block.title} sub={block.description} flush>
        <form noValidate aria-label={block.title} onSubmit={(e) => void onSubmit(e)} className="flex h-full flex-col">
          <div className="flex-1 space-y-4 px-5 py-5 max-sm:px-4 max-sm:py-4">
            {guard.sessionBanner}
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
            {hasTabs && (
              <PageTabs
                label={t.formTabsLabel}
                idPrefix={tabsPrefix}
                value={resolvedTab}
                onChange={setActiveTab}
                tabs={tabItems}
                surface="panel"
              />
            )}
            {hasTabs ? (
              <div {...pageTabPanelProps(tabsPrefix, resolvedTab)} className="space-y-4">
                {visibleSections.map((section, i) => renderSectionGroup(section, i))}
              </div>
            ) : (
              <div className="space-y-4">
                {visibleSections.map((section, i) => renderSectionGroup(section, i))}
              </div>
            )}
          </div>
          {canSave ? (
            <SaveBar note={hasPendingUploads ? t.uploadWaitingSave : state.dirty ? t.formUnsaved : undefined}>
              {state.canUndo && (
                <Button
                  kind="secondary"
                  disabled={saveDisabled}
                  icon={<Undo2 aria-hidden="true" className="size-[18px]" strokeWidth={2} />}
                  onClick={state.undo}
                >
                  {t.formUndo}
                </Button>
              )}
              <Button kind="secondary" disabled={!state.dirty || saveDisabled} onClick={state.reset}>
                {t.formCancel}
              </Button>
              <Button
                type="submit"
                disabled={saveDisabled}
                title={hasPendingUploads ? t.uploadWaitingSave : undefined}
                icon={<Check aria-hidden="true" className="size-[18px]" strokeWidth={2.2} />}
              >
                {submitLabel}
              </Button>
            </SaveBar>
          ) : (
            <div className="border-t border-line bg-panel-2/60 px-5 py-3 text-[13px] text-ink-3 max-sm:px-4">
              {t.customPageReadOnly}
            </div>
          )}
        </form>
      </Card>
      {guard.leaveDialog}
    </FormUploadTrackerContext.Provider>
  );
}
