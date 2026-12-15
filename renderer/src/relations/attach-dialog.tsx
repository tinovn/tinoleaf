// Modal attach dialog for a `belongs_to_many` relation manager.
// Searches available (unattached) related records via `_attach-options?q=` using tino-ui Combobox,
// keeps `closeOnBackdrop={false}`, and stops `submit` propagation so the parent form is never touched.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useMemo, useRef, useState, type FormEvent } from "react";
import { Banner, Button, Combobox, Dialog, useLabels, type ComboboxOption } from "../tino-ui";
import { isApiError } from "../api/errors";
import { useApi } from "../api/queries";
import { lowerFirst, retryAfterText, useLocale, useText, type Text } from "../i18n";
import { useNotify } from "../notify/notify";
import { loginHref } from "../router";
import type { Page, RelationManager } from "../schema";
import { relationQueryKeys } from "./relation-section";

export interface AttachDialogProps {
  page: Page;
  parentResource: string;
  parentKey: string;
  relation: RelationManager;
  open: boolean;
  onClose: () => void;
}

function attachBannerText(err: unknown, t: Text): { title: string; text?: string } {
  if (isApiError(err, "forbidden")) return { title: t.relationAttachForbidden };
  if (isApiError(err, "session-refreshed")) return { title: t.sessionRefreshed };
  if (isApiError(err, "unauthenticated")) return { title: t.sessionEnded, text: t.actionSessionEndedText };
  if (isApiError(err, "not-found")) return { title: t.notFoundText };
  if (isApiError(err, "conflict")) return { title: t.relationAttachFailed, text: err.detail };
  if (isApiError(err, "throttled")) return { title: t.relationAttachFailed, text: retryAfterText(t, err.retryAfter) };
  if (isApiError(err, "network")) return { title: t.networkErrorText };
  return { title: t.relationAttachFailed, text: t.serverErrorText };
}

export function AttachDialog({
  page,
  parentResource,
  parentKey,
  relation,
  open,
  onClose,
}: AttachDialogProps) {
  if (!open) return null;
  return (
    <AttachDialogBody
      page={page}
      parentResource={parentResource}
      parentKey={parentKey}
      relation={relation}
      onClose={onClose}
    />
  );
}

function AttachDialogBody({
  page,
  parentResource,
  parentKey,
  relation,
  onClose,
}: Omit<AttachDialogProps, "open">) {
  const t = useText();
  const labels = useLabels();
  const locale = useLocale();
  const api = useApi();
  const queryClient = useQueryClient();
  const notify = useNotify();
  const formId = useId();
  const formElementId = `${formId}-attach-form`;
  const comboId = `${formId}-attach-select`;
  const errorId = `${formId}-attach-error`;
  const singular = lowerFirst(relation.resource.singular_label, locale);

  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | undefined>(undefined);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);

  const optionsQuery = useQuery({
    queryKey: relationQueryKeys.attachOptions(parentResource, parentKey, relation.name, query),
    queryFn: ({ signal }) =>
      api.relationAttachOptions(parentResource, parentKey, relation.name, { q: query }, signal),
  });

  const options: ComboboxOption[] = useMemo(
    () => (optionsQuery.data?.data ?? []).map((choice) => ({ value: choice.value, label: choice.label })),
    [optionsQuery.data],
  );

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (inFlight.current) return;
    if (!selectedId) {
      setFieldError(t.relationAttachRequired(singular));
      document.getElementById(comboId)?.focus();
      return;
    }
    inFlight.current = true;
    setSubmitting(true);
    setFieldError(undefined);
    setSubmitError(null);
    try {
      const result = await api.relationAttach(parentResource, parentKey, relation.name, selectedId);
      notify(result.notification);
      await queryClient.invalidateQueries({
        queryKey: relationQueryKeys.all(parentResource, parentKey, relation.name),
      });
      await queryClient.invalidateQueries({
        queryKey: relationQueryKeys.attachOptionsPrefix(parentResource, parentKey, relation.name),
      });
      onClose();
    } catch (err) {
      if (isApiError(err, "validation")) {
        const idErr = err.fieldErrors?.id?.[0];
        if (idErr) {
          setFieldError(idErr);
        } else {
          const firstMsg = Object.values(err.fieldErrors ?? {}).flat()[0];
          setFieldError(firstMsg ?? t.relationAttachFailed);
        }
      } else {
        setSubmitError(err);
      }
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  };

  const banner = submitError ? attachBannerText(submitError, t) : null;

  return (
    <Dialog
      open
      onClose={() => {
        if (!submitting) onClose();
      }}
      closeOnBackdrop={false}
      title={t.relationAttach(singular)}
      footer={
        <>
          <Button kind="secondary" disabled={submitting} onClick={onClose}>
            {t.formCancel}
          </Button>
          <Button kind="primary" type="submit" form={formElementId} disabled={submitting}>
            {t.relationAttachConfirm}
          </Button>
        </>
      }
    >
      <form id={formElementId} noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {banner && (
          <Banner
            tone="bad"
            role="alert"
            title={banner.title}
            text={banner.text}
            action={
              isApiError(submitError, "unauthenticated") ? (
                <a
                  href={loginHref(page.panel.path)}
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
        {optionsQuery.isError && (
          <Banner
            tone="bad"
            role="alert"
            title={t.relationAttachOptionsFailed}
            action={
              <Button kind="secondary" size="sm" onClick={() => void optionsQuery.refetch()}>
                {labels.retry}
              </Button>
            }
          />
        )}
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={comboId} className="text-[13.5px] font-semibold text-ink">
            {t.relationAttachLabel(singular)}
            <span aria-hidden="true" className="ml-0.5 text-bad">
              *
            </span>
          </label>
          <Combobox
            id={comboId}
            value={selectedId}
            onChange={(val) => {
              setSelectedId(val);
              setFieldError(undefined);
            }}
            options={options}
            placeholder={t.relationAttachPlaceholder(singular)}
            onQueryChange={setQuery}
            delay={300}
            loading={optionsQuery.isPending || optionsQuery.isFetching}
            invalid={Boolean(fieldError)}
            disabled={submitting}
            aria-describedby={fieldError ? errorId : undefined}
          />
          {fieldError ? (
            <p id={errorId} role="alert" className="text-[12.5px] font-medium text-bad">
              {fieldError}
            </p>
          ) : (
            !optionsQuery.isPending &&
            !optionsQuery.isFetching &&
            !optionsQuery.isError &&
            options.length === 0 && (
              <p className="text-[12.5px] text-ink-3">{t.relationAttachEmpty}</p>
            )
          )}
        </div>
      </form>
    </Dialog>
  );
}
