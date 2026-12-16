// Server-computed `select` field (`options_from_server: true`): combobox built on Tino UI primitives
// (`fieldBox`, `useFloating`, `FOCUS_RING`) backed by `POST {path}/_options/{resource}/{field_path}`.
// Fetches on first open, on 250 ms IME-safe debounced search, on `depends_on` change, or on mount when a
// saved edit value needs its label resolved (showing the raw value until choices arrive).
import { ChevronDown, Loader2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { cx, fieldBox, FOCUS_RING, useFloating } from "../../tino-ui";
import type { Choice, SelectField as SelectFieldNode } from "../../schema";
import { controlProps, type FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";
import {
  buildOptionsRequest,
  DEPENDENT_DEBOUNCE_MS,
  readDependencyValues,
  resolveDependentFieldPath,
  useDependentOptions,
} from "./use-dependent-options";

interface DependentSelectControlProps extends FieldProps<SelectFieldNode> {
  options: readonly Choice[];
  loading?: boolean;
  loadError?: boolean;
  resetRevision?: number;
  savedLabel?: string;
  onOpenChange?: (open: boolean) => void;
  onQueryChange: (query: string) => void;
  onPickedChange?: (choice: Choice | null) => void;
}

function DependentSelectControl({
  field,
  value,
  onChange,
  onBlur,
  error,
  ids,
  ctx,
  options,
  loading = false,
  loadError = false,
  resetRevision = 0,
  savedLabel,
  onOpenChange,
  onQueryChange,
  onPickedChange,
}: DependentSelectControlProps) {
  const [open, setOpenState] = useState(false);
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [picked, setPicked] = useState<Choice | null>(null);
  const [seenReset, setSeenReset] = useState(resetRevision);

  if (seenReset !== resetRevision) {
    setSeenReset(resetRevision);
    setPicked(null);
    setQuery(null);
    setActive(0);
  }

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

  const setOpen = (next: boolean) => {
    if (next && field.disabled) return;
    setOpenState(next);
    onOpenChange?.(next);
  };

  const scheduleQuery = (next: string) => {
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      timerRef.current = undefined;
      pushQueryRef.current(next);
    }, DEPENDENT_DEBOUNCE_MS);
  };

  const current = value === null || value === "" ? null : String(value);
  const listId = `${ids.control}-list`;
  const at = Math.min(active, Math.max(0, options.length - 1));
  const optionLabels = new Map(options.map((o) => [o.value, o.label]));
  const displayLabel =
    current === null
      ? ""
      : (optionLabels.get(current) ?? (picked?.value === current ? picked.label : undefined) ?? savedLabel ?? current);

  const pick = (opt: Choice | undefined) => {
    if (!opt || field.disabled) return;
    clearTimer();
    setPicked(opt);
    onPickedChange?.(opt);
    setQuery(null);
    pushQueryRef.current("");
    onChange(opt.value);
    setOpen(false);
  };

  const clearSelection = () => {
    if (field.disabled) return;
    clearTimer();
    setPicked(null);
    onPickedChange?.(null);
    setQuery(null);
    pushQueryRef.current("");
    onChange(null);
    inputRef.current?.focus();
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
      if (options.length === 0) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((at + step + options.length) % options.length);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      pick(options[at]);
      return;
    }
    if (e.key === "Escape") {
      if (open || query !== null) e.stopPropagation();
      if (open) {
        setOpen(false);
      } else if (query !== null) {
        clearTimer();
        setQuery(null);
        pushQueryRef.current("");
      }
    }
  };

  const handleBoxBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      clearTimer();
      setOpen(false);
      if (query !== null) {
        setQuery(null);
        pushQueryRef.current("");
      }
      onBlur();
    }
  };

  const showClear = !field.required && !field.disabled && current !== null && query === null;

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
          "relative flex h-[42px] w-full min-w-0 items-center",
          fieldBox({ within: true, invalid: Boolean(error) }),
        )}
      >
        <input
          ref={inputRef}
          {...controlProps(field, ids, error)}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && options[at] ? `${listId}-${at}` : undefined}
          aria-invalid={Boolean(error) || undefined}
          autoComplete="off"
          value={query ?? displayLabel}
          placeholder={field.placeholder ?? ctx.text.selectPlaceholder}
          onCompositionStart={() => {
            composingRef.current = true;
          }}
          onCompositionEnd={(e) => {
            composingRef.current = false;
            scheduleQuery(e.currentTarget.value);
          }}
          onChange={(e) => {
            const next = e.target.value;
            setQuery(next);
            setActive(0);
            setOpen(true);
            if (!composingRef.current) {
              scheduleQuery(next);
            }
          }}
          onFocus={() => {
            if (!field.disabled) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className="h-[38px] min-w-0 flex-1 border-0 bg-transparent pl-3.5 text-sm text-ink placeholder:text-ink-3 focus:outline-hidden disabled:cursor-not-allowed"
        />
        {showClear && (
          <button
            type="button"
            aria-label={ctx.text.clearSelection}
            onMouseDown={(e) => e.preventDefault()}
            onClick={clearSelection}
            className={cx(
              "mr-1 grid size-8 shrink-0 place-items-center rounded-tile text-ink-3 transition-colors hover:bg-panel-3 hover:text-ink",
              FOCUS_RING,
            )}
          >
            <X aria-hidden="true" className="size-3.5" strokeWidth={2} />
          </button>
        )}
        {loading ? (
          <Loader2
            aria-hidden="true"
            className="mr-3.5 size-4 shrink-0 animate-spin text-ink-3 motion-reduce:animate-none"
            strokeWidth={2}
          />
        ) : (
          <ChevronDown
            aria-hidden="true"
            className={cx("mr-3.5 size-4 shrink-0", field.disabled ? "text-ink-3" : "text-ink-2")}
            strokeWidth={2}
          />
        )}
        {open &&
          !field.disabled &&
          createPortal(
            <div ref={listRef} className="z-90 max-h-[280px] overflow-y-auto rounded-2xl bg-panel p-1.5 text-ink shadow-pop">
              <div role="listbox" id={listId} aria-label={field.label} aria-busy={loading || undefined}>
                {options.map((opt, i) => (
                  <div
                    key={opt.value}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={opt.value === current}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pick(opt);
                    }}
                    onMouseEnter={() => setActive(i)}
                    className={cx(
                      "flex h-10 cursor-pointer items-center gap-2 rounded-[10px] px-2.5 text-[13.5px]",
                      i === at && "bg-panel-3",
                      opt.value === current ? "font-[650]" : "font-medium",
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate">{opt.label}</span>
                  </div>
                ))}
              </div>
              {loading && options.length === 0 && (
                <p role="status" className="flex items-center gap-2 px-2.5 py-2 text-[13px] text-ink-3">
                  <Loader2
                    aria-hidden="true"
                    className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none"
                    strokeWidth={2}
                  />
                  {ctx.text.loading}
                </p>
              )}
              {!loading && loadError && (
                <p role="alert" className="px-2.5 py-2 text-[13px] text-bad">
                  {ctx.text.dependentOptionsLoadFailed}
                </p>
              )}
              {!loading && !loadError && options.length === 0 && (
                <p className="px-2.5 py-2 text-[13px] text-ink-3">{ctx.text.dependentOptionsEmpty}</p>
              )}
            </div>,
            document.body,
          )}
      </div>
    </FieldShell>
  );
}

function ServerDependentSelectField(props: FieldProps<SelectFieldNode>) {
  const { field, value, onChange, ctx } = props;
  const [picked, setPicked] = useState<{ choice: Choice; deps: string } | null>(null);
  const depValues = useMemo(
    () => readDependencyValues(field.depends_on, ctx.scopeValues),
    [field.depends_on, ctx.scopeValues],
  );
  const depsSignature = useMemo(() => JSON.stringify(depValues), [depValues]);
  const activePicked = picked && picked.deps === depsSignature ? picked.choice : null;
  const current = value === null || value === "" ? null : String(value);
  const savedLabel = ctx.repeaterItemIndex ? undefined : ctx.labels[field.name];
  const hasUnresolvedValue =
    current !== null && savedLabel === undefined && activePicked?.value !== current;

  const state = useDependentOptions({
    fieldName: field.name,
    dependsOn: field.depends_on,
    ctx,
    hasUnresolvedValue,
    onDependenciesChanged: () => {
      if (value !== null && value !== "") onChange(null);
    },
  });

  return (
    <DependentSelectControl
      {...props}
      options={state.options}
      loading={state.loading}
      loadError={state.error}
      resetRevision={state.resetRevision}
      savedLabel={savedLabel}
      onOpenChange={state.setOpen}
      onQueryChange={state.setSearch}
      onPickedChange={(choice) => setPicked(choice ? { choice, deps: depsSignature } : null)}
    />
  );
}

function OfflineDependentSelectField(props: FieldProps<SelectFieldNode>) {
  const { field, value, onChange, ctx } = props;
  const [search, setSearch] = useState("");
  const [resetRevision, setResetRevision] = useState(0);
  const depValues = useMemo(
    () => readDependencyValues(field.depends_on, ctx.scopeValues),
    [field.depends_on, ctx.scopeValues],
  );
  const depsSignature = useMemo(() => JSON.stringify(depValues), [depValues]);
  const [prevDeps, setPrevDeps] = useState(depsSignature);
  if (prevDeps !== depsSignature) {
    setPrevDeps(depsSignature);
    setSearch("");
    setResetRevision((n) => n + 1);
  }
  const onChangeRef = useRef(onChange);
  const valueRef = useRef(value);
  useEffect(() => {
    onChangeRef.current = onChange;
    valueRef.current = value;
  }, [onChange, value]);
  useEffect(() => {
    if (resetRevision === 0) return;
    if (valueRef.current !== null && valueRef.current !== "") {
      onChangeRef.current(null);
    }
  }, [resetRevision]);

  const fieldPath = resolveDependentFieldPath(field.name, ctx);
  const request = buildOptionsRequest(ctx, search);
  const options = ctx.resolveServerOptions!(fieldPath, request);
  const savedLabel = ctx.repeaterItemIndex ? undefined : ctx.labels[field.name];

  return (
    <DependentSelectControl
      {...props}
      options={options}
      resetRevision={resetRevision}
      savedLabel={savedLabel}
      onQueryChange={setSearch}
    />
  );
}

/** Server-computed `select` field (`options_from_server: true`), with offline showcase support. */
export function DependentSelectField(props: FieldProps<SelectFieldNode>) {
  if (props.ctx.resolveServerOptions) {
    return <OfflineDependentSelectField {...props} />;
  }
  return <ServerDependentSelectField {...props} />;
}
