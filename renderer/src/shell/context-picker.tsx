// Working-context picker for Topbar.left (schema v1.13): loads `GET {endpoint}` once when the panel frame
// opens, hides silently when fewer than 2 choices are returned, hides with one `console.warn` when the config
// or response is invalid, and sends `PUT {endpoint}` (`{ value }`, XSRF-protected) on selection change.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { TopbarPicker, useToast, type PickerOption } from "../tino-ui";
import { isApiError } from "../api/errors";
import { queryKeys, useApi } from "../api/queries";
import { retryAfterText, useText } from "../i18n";
import { isSafeLinkUrl, pageHref, pageIdOf, parseRoute, useRouter, type Route } from "../router";
import type { ContextChoices, ContextOption, ContextPickerRef } from "../schema";

const ALL_VALUE = "";
const ORIGIN = "http://tinoleaf.invalid";
const MAX_OPTIONS = 500;

export const CONTEXT_CHANGED_EVENT = "tinoleaf:context-changed";

export interface ContextChangedDetail {
  panelId: string;
  endpoint: string;
  value: string | null;
}

const charCount = (value: string): number => Array.from(value).length;

function isValidString(value: unknown, min: number, max: number): value is string {
  if (typeof value !== "string") return false;
  const len = charCount(value);
  return len >= min && len <= max;
}

function isValidPickerRef(picker: ContextPickerRef): boolean {
  return isValidString(picker.label, 1, 40) && picker.label.trim().length > 0 && isSafeLinkUrl(picker.endpoint);
}

/** Validates an untrusted `GET {endpoint}` payload against the schema 1.13 `ContextChoices` contract. */
export function parseContextChoices(raw: unknown): ContextChoices | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  let allLabel: string | undefined;
  if (obj.all_label !== undefined) {
    if (!isValidString(obj.all_label, 1, 60)) return null;
    allLabel = obj.all_label;
  }

  if (!Array.isArray(obj.options) || obj.options.length > MAX_OPTIONS) return null;
  const seen = new Set<string>();
  const options: ContextOption[] = [];
  for (const item of obj.options) {
    if (typeof item !== "object" || item === null || Array.isArray(item)) return null;
    const entry = item as Record<string, unknown>;
    if (!isValidString(entry.value, 1, 64) || seen.has(entry.value)) return null;
    if (!isValidString(entry.label, 1, 120)) return null;
    if (entry.note !== undefined && !isValidString(entry.note, 1, 120)) return null;
    seen.add(entry.value);
    options.push({
      value: entry.value,
      label: entry.label,
      ...(entry.note !== undefined ? { note: entry.note } : {}),
    });
  }

  let value: string | null;
  if (obj.value === null) {
    if (allLabel === undefined) return null;
    value = null;
  } else if (isValidString(obj.value, 1, 64) && seen.has(obj.value)) {
    value = obj.value;
  } else {
    return null;
  }

  return {
    value,
    ...(allLabel !== undefined ? { all_label: allLabel } : {}),
    options,
  };
}

function isOpenPageQuery(key: readonly unknown[], route: Route, pageId: string): boolean {
  if (key[0] === "schema" && key[1] === pageId) return true;
  if (route.name === "list" && key[0] === "rows" && key[1] === route.resource) return true;
  if (route.name === "view" && key[0] === "infolist" && key[1] === route.resource && key[2] === route.key) {
    return true;
  }
  if (route.name === "edit" && key[0] === "record" && key[1] === route.resource && key[2] === route.key) {
    return true;
  }
  return false;
}

export interface ContextPickerProps {
  panelId: string;
  base: string;
  picker: ContextPickerRef;
}

export function ContextPicker({ panelId, base, picker }: ContextPickerProps) {
  const t = useText();
  const api = useApi();
  const router = useRouter();
  const queryClient = useQueryClient();
  const toast = useToast();
  const warnedRef = useRef<string | null>(null);
  const switchingRef = useRef(false);

  const validConfig = isValidPickerRef(picker);
  const choiceKey = queryKeys.contextChoices(panelId, picker.endpoint);
  const choicesQuery = useQuery({
    queryKey: choiceKey,
    queryFn: ({ signal }) => api.contextChoices(picker.endpoint, signal),
    enabled: validConfig,
    staleTime: Infinity,
  });

  const parsed = choicesQuery.data !== undefined ? parseContextChoices(choicesQuery.data) : undefined;
  const warnMessage = !validConfig
    ? `invalid context_picker configuration for panel "${panelId}"`
    : choicesQuery.isError
      ? `failed to load context_picker choices from ${picker.endpoint}`
      : choicesQuery.data !== undefined && parsed === null
        ? `invalid ContextChoices payload from ${picker.endpoint}`
        : null;

  useEffect(() => {
    if (!warnMessage) return;
    const key = `${panelId}:${picker.endpoint}:${warnMessage}`;
    if (warnedRef.current === key) return;
    warnedRef.current = key;
    console.warn(`[tinoleaf] ${warnMessage}`);
  }, [panelId, picker.endpoint, warnMessage]);

  if (!validConfig || choicesQuery.isPending || choicesQuery.isError || !parsed) return null;

  const pickerOptions: PickerOption[] = [
    ...(parsed.all_label !== undefined ? [{ value: ALL_VALUE, label: parsed.all_label }] : []),
    ...parsed.options.map((opt) => ({
      value: opt.value,
      label: opt.label,
      ...(opt.note !== undefined ? { note: opt.note } : {}),
    })),
  ];
  if (pickerOptions.length < 2) return null;

  const selectedOption = parsed.value === null ? undefined : parsed.options.find((opt) => opt.value === parsed.value);
  const title = parsed.value === null ? parsed.all_label! : selectedOption!.label;
  const note = selectedOption?.note;
  const currentWire = parsed.value === null ? ALL_VALUE : parsed.value;

  const handleChange = (nextWire: string) => {
    if (nextWire === currentWire || switchingRef.current) return;
    const nextValue = nextWire === ALL_VALUE ? null : nextWire;
    router.requestLeave(router.current(), async (commitLeave) => {
      if (switchingRef.current) return;
      switchingRef.current = true;
      try {
        await api.setContextChoice(picker.endpoint, nextValue);
        queryClient.setQueryData<ContextChoices>(choiceKey, { ...parsed, value: nextValue });
        window.dispatchEvent(
          new CustomEvent<ContextChangedDetail>(CONTEXT_CHANGED_EVENT, {
            detail: { panelId, endpoint: picker.endpoint, value: nextValue },
          }),
        );
        await queryClient.invalidateQueries({
          predicate: (query) => !(query.queryKey[0] === panelId && query.queryKey[1] === "context-choices"),
        });
        const currentPathname = new URL(router.current(), ORIGIN).pathname;
        const latestRoute = parseRoute(currentPathname, base);
        const latestPageId = pageIdOf(latestRoute);
        if (latestPageId !== null && latestPageId !== "") {
          const activePageQueries = queryClient.getQueryCache().findAll({
            type: "active",
            predicate: (query) => isOpenPageQuery(query.queryKey, latestRoute, latestPageId),
          });
          const deniedOrMissing = activePageQueries.some(
            (query) =>
              query.state.status === "error" &&
              (isApiError(query.state.error, "forbidden") || isApiError(query.state.error, "not-found")),
          );
          if (deniedOrMissing) {
            commitLeave(() => router.navigate(pageHref(base, ""), { replace: true }));
          }
        }
      } catch (err) {
        if (isApiError(err, "unauthenticated") || isApiError(err, "user-changed")) return;
        const text = isApiError(err, "validation")
          ? t.contextSwitchInvalid
          : isApiError(err, "session-refreshed")
            ? t.sessionRefreshed
            : isApiError(err, "throttled")
              ? retryAfterText(t, err.retryAfter)
              : isApiError(err, "network")
                ? t.networkErrorText
                : isApiError(err, "forbidden")
                  ? t.forbiddenText
                  : t.serverErrorText;
        toast({ tone: "bad", title: t.contextSwitchFailed, text, duration: 0 });
      } finally {
        switchingRef.current = false;
      }
    });
  };

  return (
    <TopbarPicker
      label={picker.label}
      icon="blocks"
      title={title}
      note={note}
      value={currentWire}
      options={pickerOptions}
      onChange={handleChange}
    />
  );
}
