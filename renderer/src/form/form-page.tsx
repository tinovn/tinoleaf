// Create and edit pages drawn from `form`: optional page-level `PageTabs`, cards with 1–4 column static grids,
// explicit column spans, lightweight semantic `<fieldset>` groups, and `--cols-split` when `aside` sections exist.
// All tabs share one `useFormState` so switching tabs keeps typed values; validation errors jump to the first
// tab with an error, mark each invalid tab with a red count pill, and focus the first invalid field.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Trash2, Undo2 } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FocusEvent, type FormEvent, type ReactNode } from "react";
import {
  Banner,
  Button,
  Card,
  FormGrid,
  PageHeader,
  PageTabs,
  SaveBar,
  cx,
  pageTabPanelProps,
  useTinoLink,
  useToast,
} from "../tino-ui";
import { isApiError } from "../api/errors";
import { queryKeys, useApi } from "../api/queries";
import { ActionDialog, actionIcon } from "../actions/action-dialog";
import { ConfirmDelete, type DeleteTarget } from "../actions/confirm-delete";
import { LinkActionButton, linkActionUrl } from "../actions/link-action";
import { redirectHref } from "../actions/run-bulk-delete";
import { actionButtonKind, actionRunKey, useCustomActionRunner } from "../actions/run-custom-action";
import { retryAfterText, useLocale, useText, type Text } from "../i18n";
import { FieldNode, type FieldContext, type FieldIds } from "../nodes/fields";
import { UnsupportedNode } from "../nodes/unsupported-node";
import { useNotify } from "../notify/notify";
import { loginHref, pageHref, useRouter } from "../router";
import {
  isKnownField,
  type Field,
  type Fieldset,
  type Form,
  type Page,
  type RecordData,
  type ResourceMeta,
  type Section,
  type SectionItem,
  type UnknownNode,
} from "../schema";
import { ApiErrorView } from "../states/api-error-view";
import { LoadingState } from "../states/loading-state";
import { PageTrail } from "../pages/page-trail";
import { CONTEXT_CHANGED_EVENT, type ContextChangedDetail } from "../shell/context-picker";
import { TrashedBanner } from "../pages/trashed-banner";
import { RelationManagersSection } from "../relations/relation-section";
import { LazyOverlay } from "../lazy/lazy-boundary";
import { formExtrasLoader } from "../lazy/loaders";
import { snapshotVisibleForm } from "./repeater-utils";
import { FormUploadTrackerContext, useCreateUploadTracker } from "./upload-tracker";
import { initialValues, useFormState, type FormBanner } from "./use-form-state";
import { useUnsavedGuard } from "./use-unsaved-guard";

type GridCols = 1 | 2 | 3 | 4;

// Static Tailwind v4 class map (never build dynamic grid-cols-${n} strings).
const GRID_COLS_CLASS: Record<GridCols, string> = {
  1: "flex flex-col gap-4",
  2: "grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2 [&>*]:min-w-0",
  3: "grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0",
  4: "grid grid-cols-1 gap-x-5 gap-y-4 md:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0",
};

function formNeedsExtras(form: Form): boolean {
  const sections = form.tabs?.length ? [...form.sections, ...form.tabs.flatMap((tab) => tab.sections)] : form.sections;
  return sections.some((section) =>
    fieldsInSection(section).some((field) => field.type === "file_upload" || field.type === "repeater"),
  );
}

function findScrollParent(el: HTMLElement | null): HTMLElement | null {
  let cur = el?.parentElement ?? null;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    const overflowY = window.getComputedStyle(cur).overflowY;
    if (overflowY === "auto" || overflowY === "scroll") {
      return cur;
    }
    cur = cur.parentElement;
  }
  return null;
}

export function FormPage({ page, form }: { page: Page; form: Form }) {
  useEffect(() => {
    if (formNeedsExtras(form)) {
      void formExtrasLoader.load().catch(() => undefined);
    }
  }, [form]);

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

  const resource = page.page.resource;
  const key = page.page.record_key;
  if (!resource) return <FormHeader page={page} />;
  if (page.page.kind === "edit" && key !== undefined) {
    return (
      <EditForm
        key={`edit:${key}:${contextRevision}`}
        page={page}
        form={form}
        resource={resource}
        recordKey={key}
      />
    );
  }
  return <FormBody key={`create:${contextRevision}`} page={page} form={form} resource={resource} />;
}

function EditForm({ page, form, resource, recordKey }: { page: Page; form: Form; resource: ResourceMeta; recordKey: string }) {
  const api = useApi();
  // The form starts only from a copy fetched after the page opened: a cached one may predate someone else's change,
  // which saving would then undo. Once drawn, a failed background refetch leaves the form (and the typing) alone.
  const [openedAt] = useState(() => Date.now());
  const [actionRevision, setActionRevision] = useState(0);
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
          <ApiErrorView
            error={record.error}
            onRetry={() => void record.refetch()}
            home={pageHref(page.panel.path, "")}
          />
        ) : (
          <LoadingState />
        )}
      </>
    );
  }
  return (
    <FormBody
      key={`${recordKey}:${actionRevision}`}
      page={page}
      form={form}
      resource={resource}
      record={record.data}
      onActionCompleted={() => {
        void record.refetch().then((next) => {
          if (next.data) setActionRevision((n) => n + 1);
        });
      }}
    />
  );
}

function FormHeader({ page, actions }: { page: Page; actions?: ReactNode }) {
  return (
    <>
      <PageTrail page={page} />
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

/** Fields that take the full row inside a multi-column form grid unless an explicit numeric span is set. */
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

interface FormBodyProps {
  page: Page;
  form: Form;
  resource: ResourceMeta;
  record?: RecordData;
  onActionCompleted?: () => void;
}

function FormBody({ page, form, resource, record, onActionCompleted }: FormBodyProps) {
  const t = useText();
  const api = useApi();
  const queryClient = useQueryClient();
  const notify = useNotify();
  const toast = useToast();
  const { Link, navigate } = useTinoLink();
  const router = useRouter();
  const locale = useLocale();
  const { timezone, path } = page.panel;
  const formId = useId();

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
        // Controls without an id (switch): bring the error into view once it is drawn.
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
    if (!pendingFocus || pendingFocus.seq === lastFocusedSeqRef.current) {
      return;
    }
    const topField = pendingFocus.path.split(".")[0] ?? pendingFocus.path;
    const targetTab = tabOfField.get(topField);
    if (targetTab && targetTab !== resolvedTab) {
      return;
    }
    lastFocusedSeqRef.current = pendingFocus.seq;
    focusControl(pendingFocus.path);
  }, [pendingFocus, resolvedTab, tabOfField, focusControl]);

  const [initial] = useState(() => initialValues(fields, record));
  const state = useFormState(fields, initial, locale, focusField, Boolean(record), record);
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
    abortAllUploads: uploadTracker.abortAllUploads,
    onSessionRecovered: state.clearUnauthenticatedBanner,
    onSessionVerifyError: state.reportError,
  });

  const [createResetCount, setCreateResetCount] = useState(0);
  const [saveMode, setSaveMode] = useState<"default" | "another">("default");
  const submitLockRef = useRef(false);

  const [footerEl, setFooterEl] = useState<HTMLDivElement | null>(null);
  const floatingBarRef = useRef<HTMLDivElement | null>(null);
  const [isFooterVisible, setIsFooterVisible] = useState(true);
  const [isVirtualKeyboardOpen, setIsVirtualKeyboardOpen] = useState(() => {
    if (typeof window === "undefined" || !window.visualViewport) return false;
    return window.innerWidth <= 768 && window.innerHeight - window.visualViewport.height > 120;
  });

  useEffect(() => {
    if (!footerEl || form.no_floating_save_bar || typeof IntersectionObserver === "undefined") {
      return;
    }
    const scrollRoot = findScrollParent(footerEl);
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (entry) setIsFooterVisible(entry.isIntersecting);
      },
      { root: scrollRoot, threshold: 0.1 },
    );
    observer.observe(footerEl);
    return () => observer.disconnect();
  }, [footerEl, form.no_floating_save_bar]);

  useEffect(() => {
    if (form.no_floating_save_bar || typeof window === "undefined" || !window.visualViewport) {
      return;
    }
    const vv = window.visualViewport;
    const checkViewport = () => {
      const keyboardHeight = window.innerHeight - vv.height;
      setIsVirtualKeyboardOpen(window.innerWidth <= 768 && keyboardHeight > 120);
    };
    vv.addEventListener("resize", checkViewport);
    return () => vv.removeEventListener("resize", checkViewport);
  }, [form.no_floating_save_bar]);

  const formValues = useMemo(() => snapshotVisibleForm(fields, state.values), [fields, state.values]);

  const ctx: FieldContext = {
    locale,
    timezone,
    text: t,
    resource: resource.slug,
    recordKey: record?.key,
    labels: state.labels,
    multiLabels: state.multiLabels,
    files: record?.files,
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

  const notifyUpdated = useCallback(() => {
    if (!record) return;
    notify({ status: "success", title: t.saved });
    void queryClient.invalidateQueries({ queryKey: queryKeys.rowsOf(resource.slug) });
    void queryClient.invalidateQueries({ queryKey: queryKeys.record(resource.slug, record.key) });
    // The edit page title is the record's name: it may have changed.
    void queryClient.invalidateQueries({ queryKey: queryKeys.schema(`${resource.slug}/${record.key}/edit`) });
  }, [notify, queryClient, record, resource.slug, t.saved]);

  const listHref = pageHref(path, resource.slug);
  // A record in the trash is read here, not edited: the server refuses the write until it is restored.
  const locked = Boolean(record && page.page.trashed);
  const showCreateAnother = !record && Boolean(form.create_another) && Boolean(page.page.can.create);

  const runSubmit = async (mode: "default" | "another") => {
    if (locked || submitLockRef.current || hasPendingUploads || guard.isSaveBlocked) return;
    submitLockRef.current = true;
    setSaveMode(mode);
    try {
      if (!(await guard.verifySessionBeforeSave())) return;
      if (record) {
        const saved = await state.submit((input) => api.update(resource.slug, record.key, input));
        if (!saved) return;
        notifyUpdated();
      } else {
        const saved = await state.submit((input) => api.create(resource.slug, input));
        if (!saved) return;
        void queryClient.invalidateQueries({ queryKey: queryKeys.rowsOf(resource.slug) });
        const editHref = pageHref(path, `${resource.slug}/${saved.key}/edit`);
        if (mode === "another") {
          setCreateResetCount((n) => n + 1);
          const firstField = state.resetForCreateAnother();
          toast({
            tone: "ok",
            title: t.formCreatedAnother(resource.singular_label),
            action: (
              <Link
                href={editHref}
                className="text-[13px] font-semibold text-brand-ink underline underline-offset-2 hover:text-ink"
              >
                {t.formOpenCreatedRecord}
              </Link>
            ),
          });
          if (firstField) focusField(firstField);
        } else {
          notify({ status: "success", title: t.created(resource.singular_label) });
          guard.bypassLeaveGuard();
          navigate(editHref);
        }
      }
    } finally {
      submitLockRef.current = false;
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runSubmit("default");
  };

  const handleOverwriteConflict = async () => {
    if (!record || hasPendingUploads || guard.isSaveBlocked) return;
    if (!(await guard.verifySessionBeforeSave())) return;
    const saved = await state.overwriteConflict((input) => api.update(resource.slug, record.key, input));
    if (saved) notifyUpdated();
  };

  const [deleting, setDeleting] = useState<DeleteTarget | null>(null);
  const custom = useCustomActionRunner({
    resource: resource.slug,
    panelPath: path,
    onCompleted: (target, result) => {
      if (redirectHref(path, result.redirect)) {
        guard.bypassLeaveGuard();
        return;
      }
      if (record && target.kind === "row" && target.key === record.key && result.fill_form !== undefined) {
        state.applyFillForm(result.fill_form);
        return;
      }
      onActionCompleted?.();
    },
  });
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
  // On a record in the trash links still work; the server refuses to run anything else.
  const customActions = (record ? (page.actions ?? []) : []).filter((a) => (a.link ? linkActionUrl(a, a.url) : !locked));
  const primaryAction = customActions.find((a) => a.color === "success");
  const secondaryCustomActions = customActions.filter((a) => a !== primaryAction);
  const renderCustomAction = (action: (typeof customActions)[number], allowPrimary: boolean) => {
    if (!record) return null;
    if (action.link) {
      return (
        <LinkActionButton
          key={action.name}
          action={action}
          url={action.url}
          kind={actionButtonKind(action.color, "secondary", allowPrimary)}
        />
      );
    }
    const target = {
      kind: "row" as const,
      key: record.key,
      name: page.page.title,
      expectedVersion: state.loadedVersion,
    };
    return (
      <Button
        key={action.name}
        kind={actionButtonKind(action.color, "secondary", allowPrimary)}
        icon={actionIcon(action.icon, "md")}
        disabled={custom.runningKey === actionRunKey(action.name, target)}
        onClick={() => custom.trigger(action, target)}
      >
        {action.label}
      </Button>
    );
  };
  const headerActions =
    deleteButton || customActions.length > 0 ? (
      <>
        {deleteButton}
        {secondaryCustomActions.map((a) => renderCustomAction(a, false))}
        {primaryAction && renderCustomAction(primaryAction, true)}
      </>
    ) : undefined;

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
  const indexedVisible = activeSections
    .map((section, idx) => ({ section, idx }))
    .filter(({ section }) => sectionItemsOf(section).some(isItemVisible));

  const main = indexedVisible.filter(({ section }) => !section.aside);
  const side = indexedVisible.filter(({ section }) => section.aside);
  const formHasAside = activeSections.some((s) => s.aside);
  const hasSplit = main.length > 0 && side.length > 0;
  const flat = hasSplit ? [] : main.length > 0 ? main : side;
  // SaveBar closes the last card in reading order: the right column on wide screens (as in the design), the end
  // of the page once the columns stack (≤ 1100 px), so no field sits below the save button.
  const last = (hasSplit ? side : flat).at(-1)?.section;
  const suppressDuplicateUnauthBanner =
    guard.hasSessionBanner &&
    state.banner?.kind === "error" &&
    isApiError(state.banner.error, "unauthenticated");
  const banner = state.banner && !suppressDuplicateUnauthBanner ? bannerText(state.banner, t) : null;

  const effectiveFooterVisible =
    !footerEl || form.no_floating_save_bar || typeof IntersectionObserver === "undefined"
      ? true
      : isFooterVisible;
  const effectiveKeyboardOpen = form.no_floating_save_bar ? false : isVirtualKeyboardOpen;
  const saveDisabled = state.submitting || hasPendingUploads || guard.isSaveBlocked;
  const showFloatingSaveBar =
    !form.no_floating_save_bar &&
    (state.dirty || hasPendingUploads) &&
    !effectiveFooterVisible &&
    !effectiveKeyboardOpen &&
    !guard.isSaveBlocked;

  const renderSaveBar = (variant: "footer" | "floating") => (
    <SaveBar
      variant={variant}
      className={variant === "floating" ? "mt-4" : undefined}
      note={hasPendingUploads ? t.uploadWaitingSave : state.dirty ? t.formUnsaved : undefined}
    >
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
      {record ? (
        <Button kind="secondary" disabled={!state.dirty || saveDisabled} onClick={state.reset}>
          {t.formCancel}
        </Button>
      ) : (
        <Button kind="secondary" disabled={state.submitting} onClick={() => navigate(listHref)}>
          {t.formCancel}
        </Button>
      )}
      {showCreateAnother && (
        <Button
          kind="secondary"
          disabled={saveDisabled}
          title={hasPendingUploads ? t.uploadWaitingSave : undefined}
          onClick={() => void runSubmit("another")}
        >
          {t.formSaveAndCreateAnother}
        </Button>
      )}
      <Button
        type="submit"
        disabled={saveDisabled}
        title={hasPendingUploads ? t.uploadWaitingSave : undefined}
        aria-busy={(saveMode === "default" && state.submitting) || undefined}
        icon={<Check aria-hidden="true" className="size-[18px]" strokeWidth={2.2} />}
      >
        {record ? t.formSave : t.formCreate(resource.singular_label)}
      </Button>
    </SaveBar>
  );

  const footerSaveBar = (
    <div
      ref={setFooterEl}
      data-save-bar="footer"
      inert={showFloatingSaveBar || undefined}
      aria-hidden={showFloatingSaveBar || undefined}
    >
      {renderSaveBar("footer")}
    </div>
  );

  const handleFormFocusCapture = (e: FocusEvent<HTMLFormElement>) => {
    if (!showFloatingSaveBar || !floatingBarRef.current) return;
    const barEl = floatingBarRef.current.querySelector<HTMLElement>('[data-save-bar="floating"]');
    if (!barEl) return;
    const target = e.target;
    if (!(target instanceof HTMLElement)) return;
    if (barEl.contains(target)) return;
    const barRect = barEl.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    if (barRect.height > 0 && targetRect.bottom > barRect.top - 12) {
      const scroller = findScrollParent(barEl) ?? window;
      scroller.scrollBy({ top: targetRect.bottom - barRect.top + 24 });
    }
  };

  const renderField = (field: Field | UnknownNode, key: string, gridCols: GridCols) => {
    if (isKnownField(field) && !state.isVisible(field.name)) return null;
    const fieldInstanceKey =
      isKnownField(field) && field.type === "file_upload" && createResetCount > 0
        ? `${key}:${createResetCount}`
        : key;
    const node = isKnownField(field) ? (
      <FieldNode
        key={fieldInstanceKey}
        field={field}
        value={state.values[field.name] ?? null}
        onChange={(value) => state.setValue(field.name, value)}
        onBlur={() => state.blur(field.name)}
        error={state.errorOf(field.name)}
        disabled={locked || state.isDisabled(field.name)}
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

  const card = (section: Section, i: number, stretch = false) => {
    const hasHeader = Boolean(section.title || section.description);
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
    const bodyPad = cx(
      "flex-1 px-5 pb-5 max-sm:px-4 max-sm:pb-4",
      section.aside && hasSplit && "@container",
      !hasHeader && "pt-5 max-sm:pt-4",
    );
    let bodyContent: ReactNode;
    if (sectionCols === 1) {
      bodyContent = <div className="flex flex-col gap-4">{items}</div>;
    } else if (sectionCols === 2 && section.aside && hasSplit) {
      bodyContent = <div className="grid grid-cols-1 gap-x-5 gap-y-4 @[520px]:grid-cols-2 [&>*]:min-w-0">{items}</div>;
    } else if (sectionCols === 2) {
      bodyContent = <FormGrid>{items}</FormGrid>;
    } else {
      bodyContent = <div className={GRID_COLS_CLASS[sectionCols]}>{items}</div>;
    }
    return (
      <Card
        key={i}
        title={section.title}
        sub={section.description}
        flush
        className={stretch ? "flex-1" : undefined}
      >
        <div className="flex h-full flex-col">
          <div className={bodyPad}>{bodyContent}</div>
          {section === last && !locked && footerSaveBar}
        </div>
      </Card>
    );
  };

  const sectionsLayout =
    indexedVisible.length === 0 ? (
      !locked && <Card flush>{footerSaveBar}</Card>
    ) : formHasAside ? (
      <div className={hasSplit ? "grid grid-cols-(--cols-split) items-stretch gap-5" : "min-w-0"}>
        {main.length > 0 && (
          <div key="main" className="flex min-w-0 flex-col gap-5">
            {main.map(({ section, idx }, i) => card(section, idx, i === main.length - 1))}
          </div>
        )}
        {side.length > 0 && (
          <div key="side" className="flex min-w-0 flex-col gap-5">
            {side.map(({ section, idx }, i) => card(section, idx, i === side.length - 1))}
          </div>
        )}
      </div>
    ) : (
      <div
        className={
          flat.length > 1 ? "grid grid-cols-1 items-stretch gap-5 wide:grid-cols-2 [&>*]:min-w-0" : "min-w-0"
        }
      >
        {flat.map(({ section, idx }, i) => {
          const isOddTrailing = flat.length > 1 && flat.length % 2 === 1 && i === flat.length - 1;
          return (
            <div
              key={idx}
              className={cx("min-w-0", flat.length > 1 && "flex flex-col", isOddTrailing && "col-span-full")}
            >
              {card(section, idx, flat.length > 1)}
            </div>
          );
        })}
      </div>
    );

  const tabsPrefix = `${formId}-tabs`;

  return (
    <FormUploadTrackerContext.Provider value={uploadTracker}>
      <FormHeader page={page} actions={headerActions} />
      <TrashedBanner page={page} canRestore={record?.can.restore} onRestored={onActionCompleted} text={t.trashedFormText} />
      {hasTabs && (
        <PageTabs
          label={t.formTabsLabel}
          idPrefix={tabsPrefix}
          value={resolvedTab}
          onChange={setActiveTab}
          tabs={tabItems}
        />
      )}
      <form
        noValidate
        aria-label={page.page.title}
        onSubmit={onSubmit}
        onFocusCapture={handleFormFocusCapture}
        className={cx(
          "space-y-4",
          showFloatingSaveBar && "[&_button]:scroll-mb-28 [&_input]:scroll-mb-28 [&_select]:scroll-mb-28 [&_textarea]:scroll-mb-28",
        )}
      >
        {guard.sessionBanner}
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
        {hasTabs ? (
          <div {...pageTabPanelProps(tabsPrefix, resolvedTab)}>{sectionsLayout}</div>
        ) : (
          sectionsLayout
        )}
        {showFloatingSaveBar && (
          <div ref={floatingBarRef} className="contents">
            {renderSaveBar("floating")}
          </div>
        )}
      </form>
      {record && <RelationManagersSection page={page} />}
      <ConfirmDelete
        resource={resource.slug}
        singular={resource.singular_label}
        locale={locale}
        target={deleting}
        onClose={() => setDeleting(null)}
        onDeleted={() => {
          guard.bypassLeaveGuard();
          router.navigate(listHref, { replace: true });
        }}
      />
      {guard.leaveDialog}
      <ActionDialog
        resource={resource.slug}
        panelPath={path}
        timezone={timezone}
        state={custom.dialog}
        onClose={custom.closeDialog}
        onCompleted={custom.handleDialogCompleted}
      />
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
    </FormUploadTrackerContext.Provider>
  );
}
