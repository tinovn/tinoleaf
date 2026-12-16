// `multi_select` field: static choices (`MultiSelectField`) and remote relationship choices loaded from
// `_options/{resource}/{field}?q=&record=` (`MultiSelectRelationshipField`). Built on the same floating portal listbox
// pattern as Tino UI `Combobox`, with removable selected pills, accent-insensitive local filtering or IME-safe 300 ms
// debounced server search, and Backspace removal.
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronDown, Loader2, X } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import type { OptionsParams } from "../../api/client";
import { queryKeys, useApi } from "../../api/queries";
import { cx, fieldBox, FOCUS_RING, fold, useFloating } from "../../tino-ui";
import type { Choice, MultiSelectField as MultiSelectFieldNode } from "../../schema";
import { controlProps, type FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

interface MultiSelectControlProps extends FieldProps<MultiSelectFieldNode> {
  options: readonly Choice[];
  remote?: boolean;
  loading?: boolean;
  onQueryChange?: (query: string) => void;
}

const REMOTE_DEBOUNCE_MS = 300;

function MultiSelectControl({
  field,
  value,
  onChange,
  onBlur,
  error,
  ids,
  ctx,
  options,
  remote = false,
  loading = false,
  onQueryChange,
}: MultiSelectControlProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [pickedLabels, setPickedLabels] = useState<Readonly<Record<string, string>>>({});
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useFloating(open, boxRef, "bottom-start", true);
  const composingRef = useRef(false);
  const timerRef = useRef<number | undefined>(undefined);
  const pushQueryRef = useRef(onQueryChange);

  useEffect(() => {
    pushQueryRef.current = onQueryChange;
  }, [onQueryChange]);

  useEffect(() => {
    return () => {
      window.clearTimeout(timerRef.current);
    };
  }, []);

  const clearTimer = () => {
    window.clearTimeout(timerRef.current);
    timerRef.current = undefined;
  };

  const scheduleRemoteQuery = (next: string) => {
    if (!remote) return;
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      timerRef.current = undefined;
      pushQueryRef.current?.(next);
    }, REMOTE_DEBOUNCE_MS);
  };

  const searchable = remote || Boolean(field.searchable);
  const listId = `${ids.control}-list`;
  const selectedSet = new Set(value);
  const optionLabels = new Map(options.map((o) => [o.value, o.label]));
  const savedLabels = ctx.multiLabels?.[field.name];

  const labelOf = (val: string) => optionLabels.get(val) ?? pickedLabels[val] ?? savedLabels?.[val] ?? val;

  const foldedQuery = fold(query.trim());
  const shown = remote
    ? options
    : searchable && foldedQuery
      ? options.filter((o) => fold(o.label).includes(foldedQuery))
      : options;
  const at = Math.min(active, Math.max(0, shown.length - 1));

  const toggleOption = (opt: Choice | undefined) => {
    if (!opt || field.disabled) return;
    setPickedLabels((prev) => (prev[opt.value] === opt.label ? prev : { ...prev, [opt.value]: opt.label }));
    if (selectedSet.has(opt.value)) {
      onChange(value.filter((item) => item !== opt.value));
    } else {
      onChange([...value, opt.value]);
    }
  };

  const removeValue = (val: string, refocus = false) => {
    if (field.disabled) return;
    onChange(value.filter((item) => item !== val));
    if (refocus) inputRef.current?.focus();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (field.disabled) return;
    if (composingRef.current || e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      if (shown.length === 0) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((at + step + shown.length) % shown.length);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      toggleOption(shown[at]);
      return;
    }
    if (!searchable && e.key === " ") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      toggleOption(shown[at]);
      return;
    }
    if (e.key === "Escape") {
      if (open || query !== "") e.stopPropagation();
      if (open) {
        setOpen(false);
      } else if (query !== "") {
        clearTimer();
        setQuery("");
        pushQueryRef.current?.("");
      }
      return;
    }
    if (e.key === "Backspace" && query === "" && value.length > 0) {
      e.preventDefault();
      onChange(value.slice(0, -1));
    }
  };

  const handleBoxBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      clearTimer();
      setOpen(false);
      if (query !== "") {
        setQuery("");
        pushQueryRef.current?.("");
      }
      onBlur();
    }
  };

  const placeholder =
    value.length === 0
      ? (field.placeholder ?? (searchable ? ctx.text.multiSelectSearchPlaceholder : ctx.text.multiSelectPlaceholder))
      : searchable && open
        ? ctx.text.multiSelectSearchPlaceholder
        : undefined;

  return (
    <FieldShell field={field} ids={ids} error={error}>
      <div
        ref={boxRef}
        onBlur={handleBoxBlur}
        onClick={(e) => {
          if (field.disabled) return;
          if ((e.target as HTMLElement).closest("button")) return;
          inputRef.current?.focus();
          setOpen(true);
        }}
        className={cx(
          "relative flex min-h-[42px] w-full min-w-0 items-center gap-1.5 px-2.5 py-1.5",
          !searchable && !field.disabled && "cursor-pointer",
          fieldBox({ within: true, invalid: Boolean(error) }),
        )}
      >
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          {value.map((val) => {
            const label = labelOf(val);
            return (
              <span
                key={val}
                className={cx(
                  "inline-flex h-7 max-w-full items-center gap-1 rounded-full bg-panel-3 pl-2.5 text-[13px] font-medium text-ink",
                  field.disabled ? "pr-2.5" : "pr-1",
                )}
              >
                <span className="truncate">{label}</span>
                {!field.disabled && (
                  <button
                    type="button"
                    aria-label={ctx.text.removeItem(label)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => removeValue(val, true)}
                    className={cx(
                      "grid size-5 shrink-0 place-items-center rounded-full text-ink-3 transition-colors hover:bg-panel hover:text-ink",
                      FOCUS_RING,
                    )}
                  >
                    <X aria-hidden="true" className="size-3.5" strokeWidth={2.2} />
                  </button>
                )}
              </span>
            );
          })}
          <input
            ref={inputRef}
            {...controlProps(field, ids, error)}
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete={searchable ? "list" : "none"}
            aria-activedescendant={open && shown[at] ? `${listId}-${at}` : undefined}
            aria-invalid={Boolean(error) || undefined}
            readOnly={!searchable}
            autoComplete="off"
            value={searchable ? query : ""}
            placeholder={placeholder}
            onCompositionStart={() => {
              composingRef.current = true;
            }}
            onCompositionEnd={(e) => {
              composingRef.current = false;
              if (remote) scheduleRemoteQuery(e.currentTarget.value);
            }}
            onChange={(e) => {
              if (!searchable) return;
              const next = e.target.value;
              setQuery(next);
              setActive(0);
              setOpen(true);
              if (remote && !composingRef.current) {
                scheduleRemoteQuery(next);
              }
            }}
            onFocus={() => {
              if (!field.disabled) setOpen(true);
            }}
            onKeyDown={handleKeyDown}
            className={cx(
              "h-7 min-w-[96px] flex-1 border-0 bg-transparent px-1 text-sm text-ink placeholder:text-ink-3 focus:outline-hidden disabled:cursor-not-allowed",
              !searchable && !field.disabled && "cursor-pointer",
            )}
          />
        </div>
        {loading ? (
          <Loader2
            aria-hidden="true"
            className="mr-1 size-4 shrink-0 animate-spin text-ink-3 motion-reduce:animate-none"
            strokeWidth={2}
          />
        ) : (
          <ChevronDown
            aria-hidden="true"
            className={cx("mr-1 size-4 shrink-0", field.disabled ? "text-ink-3" : "text-ink-2")}
            strokeWidth={2}
          />
        )}
        {open &&
          !field.disabled &&
          createPortal(
            <div ref={listRef} className="z-90 max-h-[280px] overflow-y-auto rounded-2xl bg-panel p-1.5 text-ink shadow-pop">
              <div
                role="listbox"
                id={listId}
                aria-label={field.label}
                aria-multiselectable="true"
                aria-busy={loading || undefined}
              >
                {shown.map((opt, i) => {
                  const isSelected = selectedSet.has(opt.value);
                  return (
                    <div
                      key={opt.value}
                      id={`${listId}-${i}`}
                      role="option"
                      aria-selected={isSelected}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        toggleOption(opt);
                      }}
                      onMouseEnter={() => setActive(i)}
                      className={cx(
                        "flex h-10 cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 text-[13.5px]",
                        i === at && "bg-panel-3",
                        isSelected ? "font-[650]" : "font-medium",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cx(
                          "grid size-4 shrink-0 place-items-center rounded-[4px] ring-inset",
                          isSelected
                            ? "bg-brand-fill text-on-brand ring-1 ring-brand-ink"
                            : "bg-panel ring-[1.5px] ring-line-2",
                        )}
                      >
                        {isSelected && <Check className="size-3" strokeWidth={3} />}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{opt.label}</span>
                    </div>
                  );
                })}
              </div>
              {loading && shown.length === 0 && (
                <p role="status" className="flex items-center gap-2 px-2.5 py-2 text-[13px] text-ink-3">
                  <Loader2
                    aria-hidden="true"
                    className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none"
                    strokeWidth={2}
                  />
                  {ctx.text.loading}
                </p>
              )}
              {!loading && shown.length === 0 && (
                <p className="px-2.5 py-2 text-[13px] text-ink-3">{ctx.text.noOptionsFound}</p>
              )}
            </div>,
            document.body,
          )}
      </div>
    </FieldShell>
  );
}

/** Static `multi_select` field with inline options (no server queries). */
export function MultiSelectField(props: FieldProps<MultiSelectFieldNode>) {
  return <MultiSelectControl {...props} options={props.field.options ?? []} />;
}

/** Relationship `multi_select` field backed by server-side `_options/{resource}/{field}?q=&record=&action=`. */
export function MultiSelectRelationshipField(props: FieldProps<MultiSelectFieldNode>) {
  const { field, ctx } = props;
  const api = useApi();
  const [search, setSearch] = useState("");
  const trimmed = search.trim();
  const params: OptionsParams = { record: ctx.recordKey };
  if (trimmed) params.q = trimmed;
  if (ctx.actionName) params.action = ctx.actionName;
  const choices = useQuery({
    queryKey: queryKeys.options(ctx.resource, field.name, params),
    queryFn: ({ signal }) => api.options(ctx.resource, field.name, params, signal),
    staleTime: 60_000,
  });

  return (
    <MultiSelectControl
      {...props}
      remote
      options={choices.data?.data ?? []}
      loading={choices.isFetching}
      onQueryChange={setSearch}
    />
  );
}
