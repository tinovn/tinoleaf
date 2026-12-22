// `file_upload` field: drag-and-drop or button file picker posting each file to POST {path}/_uploads/{resource}/{field}
// as multipart/form-data (`file`). Pre-validates max_files and max_kb before sending, shows per-file uploading / done /
// error states, renders raster image thumbnails (same-origin URLs only, never SVG/PDF/external domains) or DuoIcon doc
// rows, supports keyboard up/down reordering when `multiple`, and reports in-flight uploads via `ctx.onPendingChange`.
import { ArrowDown, ArrowUp, Loader2, Upload, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type DragEvent, type FocusEvent } from "react";
import { Button, DuoIcon, IconButton, StatusBadge, cx, FOCUS_RING } from "../../tino-ui";
import { isApiError } from "../../api/errors";
import { useApi } from "../../api/queries";
import { useFormUploadTracker } from "../../form/upload-tracker";
import { formatNumber } from "../../format";
import { retryAfterText } from "../../i18n";
import { isSafeSameOriginUrl } from "../../router";
import type { FileItem, FileUploadField as FileUploadFieldNode, Locale } from "../../schema";
import { controlProps, type FieldProps } from "./field-props";
import { FieldShell } from "./field-shell";

const RASTER_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

const MIME_LABELS: Readonly<Record<string, readonly string[]>> = {
  "image/*": ["JPG", "PNG", "WebP", "GIF"],
  "image/jpeg": ["JPG"],
  "image/jpg": ["JPG"],
  ".jpg": ["JPG"],
  ".jpeg": ["JPG"],
  "image/png": ["PNG"],
  ".png": ["PNG"],
  "image/webp": ["WebP"],
  ".webp": ["WebP"],
  "image/gif": ["GIF"],
  ".gif": ["GIF"],
  "image/avif": ["AVIF"],
  ".avif": ["AVIF"],
  "application/pdf": ["PDF"],
  ".pdf": ["PDF"],
  "application/zip": ["ZIP"],
  "application/x-zip-compressed": ["ZIP"],
  ".zip": ["ZIP"],
  "text/csv": ["CSV"],
  ".csv": ["CSV"],
  "text/plain": ["TXT"],
  ".txt": ["TXT"],
  "application/json": ["JSON"],
  ".json": ["JSON"],
  "application/msword": ["DOC"],
  ".doc": ["DOC"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ["DOCX"],
  ".docx": ["DOCX"],
  "application/vnd.ms-excel": ["XLS"],
  ".xls": ["XLS"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ["XLSX"],
  ".xlsx": ["XLSX"],
  "application/vnd.ms-powerpoint": ["PPT"],
  ".ppt": ["PPT"],
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": ["PPTX"],
  ".pptx": ["PPTX"],
};

export function formatAcceptLabels(accept: readonly string[]): string {
  const seen = new Set<string>();
  const labels: string[] = [];
  const push = (label: string) => {
    if (!seen.has(label)) {
      seen.add(label);
      labels.push(label);
    }
  };
  for (const raw of accept) {
    const token = raw.trim().toLowerCase();
    if (!token || token === "*/*") continue;
    const mapped = MIME_LABELS[token];
    if (mapped) {
      for (const lbl of mapped) push(lbl);
    } else if (token.startsWith(".") && token.length > 1) {
      push(token.slice(1).toUpperCase());
    }
  }
  return labels.join(", ");
}

interface UploadTask {
  id: string;
  name: string;
  size: number;
  status: "uploading" | "error";
}

function isImagePreview(item: FileItem, fieldImage?: boolean): boolean {
  if (!isSafeSameOriginUrl(item.url)) return false;
  if (item.mime) return RASTER_IMAGE_MIMES.has(item.mime.toLowerCase());
  return Boolean(fieldImage);
}

function fallbackLabelOf(value: string): string {
  const parts = value.split("/");
  return parts[parts.length - 1] || value;
}

function formatSizeKb(kb: number, locale: Locale): string {
  if (kb >= 1024 && kb % 1024 === 0) {
    return `${formatNumber(kb / 1024, locale)} MB`;
  }
  return `${formatNumber(kb, locale)} KB`;
}

function formatFileBytes(bytes: number, locale: Locale): string {
  if (bytes < 1024) return `${formatNumber(bytes, locale)} B`;
  const kb = Math.ceil(bytes / 1024);
  if (kb >= 1024) {
    return `${formatNumber(bytes / (1024 * 1024), locale, 1)} MB`;
  }
  return `${formatNumber(kb, locale)} KB`;
}

export function FileUploadField({ field, value, onChange, onBlur, error, ids, ctx }: FieldProps<FileUploadFieldNode>) {
  const api = useApi();
  const uploadTracker = useFormUploadTracker();
  const inputRef = useRef<HTMLInputElement>(null);
  const seqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const onPendingChangeRef = useRef(ctx.onPendingChange);

  const isMultiple = Boolean(field.multiple);
  const maxFiles = isMultiple ? (field.max_files ?? 20) : 1;
  const maxBytes = field.max_kb * 1024;
  const maxSizeText = useMemo(() => formatSizeKb(field.max_kb, ctx.locale), [field.max_kb, ctx.locale]);

  const committedValues = useMemo<string[]>(() => {
    if (isMultiple) {
      return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && v.length > 0) : [];
    }
    return typeof value === "string" && value.length > 0 ? [value] : [];
  }, [isMultiple, value]);

  const valuesRef = useRef<string[]>(committedValues);

  const [uploadedMeta, setUploadedMeta] = useState<ReadonlyMap<string, FileItem>>(() => new Map());
  const [tasks, setTasks] = useState<readonly UploadTask[]>([]);
  const tasksRef = useRef<readonly UploadTask[]>(tasks);

  const [localError, setLocalError] = useState<string | undefined>(undefined);
  const [dragging, setDragging] = useState(false);

  const hasUploading = tasks.some((task) => task.status === "uploading");

  useEffect(() => {
    onPendingChangeRef.current = ctx.onPendingChange;
  }, [ctx.onPendingChange]);

  useEffect(() => {
    valuesRef.current = committedValues;
  }, [committedValues]);

  useEffect(() => {
    tasksRef.current = tasks;
  }, [tasks]);

  useEffect(() => {
    onPendingChangeRef.current?.(field.name, hasUploading);
  }, [field.name, hasUploading]);

  useEffect(() => {
    const controller = new AbortController();
    abortRef.current = controller;
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controller.abort();
      onPendingChangeRef.current?.(field.name, false);
    };
  }, [field.name]);

  const initialMeta = useMemo(() => {
    const map = new Map<string, FileItem>();
    for (const item of ctx.files?.[field.name] ?? []) {
      map.set(item.value, item);
    }
    return map;
  }, [ctx.files, field.name]);

  const resolvedItems = useMemo(
    () =>
      committedValues.map((storedValue) => {
        const meta = uploadedMeta.get(storedValue) ?? initialMeta.get(storedValue);
        const item: FileItem = meta ?? { value: storedValue, url: "", name: fallbackLabelOf(storedValue) };
        return {
          item,
          displayName: item.name?.trim() || fallbackLabelOf(item.value),
          newlyUploaded: uploadedMeta.has(storedValue),
        };
      }),
    [committedValues, initialMeta, uploadedMeta],
  );

  const displayedError = localError ?? error;

  const mapUploadError = (err: unknown): string | null => {
    if (isApiError(err, "user-changed")) return null;
    if (isApiError(err, "payload-too-large")) return err.detail ?? ctx.text.uploadFileTooLarge(maxSizeText);
    if (isApiError(err, "unsupported-media-type")) return err.detail ?? ctx.text.uploadUnsupportedType;
    if (isApiError(err, "validation")) {
      const messages = err.fieldErrors.file ?? Object.values(err.fieldErrors).flat();
      return messages.filter(Boolean).join(" ") || ctx.text.uploadFailed;
    }
    if (isApiError(err, "throttled")) return retryAfterText(ctx.text, err.retryAfter);
    if (isApiError(err, "forbidden")) return ctx.text.uploadForbidden;
    if (isApiError(err, "session-refreshed")) return ctx.text.sessionRefreshed;
    if (isApiError(err, "unauthenticated")) return ctx.text.sessionEnded;
    if (isApiError(err, "network")) return ctx.text.networkErrorText;
    return ctx.text.uploadFailed;
  };

  const handleFiles = async (picked: readonly File[]) => {
    if (field.disabled || picked.length === 0) return;
    setLocalError(undefined);

    const uploadingCount = tasksRef.current.filter((task) => task.status === "uploading").length;
    if (isMultiple) {
      if (valuesRef.current.length + uploadingCount + picked.length > maxFiles) {
        setLocalError(ctx.text.uploadMaxFiles(formatNumber(maxFiles, ctx.locale)));
        return;
      }
    } else if (picked.length > 1 || uploadingCount + picked.length > 1) {
      setLocalError(ctx.text.uploadMaxFiles(formatNumber(1, ctx.locale)));
      return;
    }

    const valid: File[] = [];
    let oversized = false;
    for (const file of picked) {
      if (file.size > maxBytes) {
        oversized = true;
      } else {
        valid.push(file);
      }
    }
    if (oversized) {
      setLocalError(ctx.text.uploadFileTooLarge(maxSizeText));
    }
    if (valid.length === 0) return;

    const queued = valid.map((file) => ({
      file,
      task: {
        id: `${++seqRef.current}`,
        name: file.name,
        size: file.size,
        status: "uploading" as const,
      },
    }));

    const nextQueuedTasks = [...tasksRef.current, ...queued.map((entry) => entry.task)];
    tasksRef.current = nextQueuedTasks;
    setTasks(nextQueuedTasks);

    for (const { file, task } of queued) {
      if (!mountedRef.current || abortRef.current?.signal.aborted) break;
      const taskController = new AbortController();
      const parentSignal = abortRef.current?.signal;
      const abortTask = () => taskController.abort();
      parentSignal?.addEventListener("abort", abortTask, { once: true });
      const endTrackedUpload = uploadTracker?.beginUpload(taskController);
      try {
        const uploaded = await api.uploadFile(
          ctx.resource,
          field.name,
          file,
          { record: ctx.recordKey },
          taskController.signal,
        );
        if (!mountedRef.current || taskController.signal.aborted) {
          setTasks((prev) => {
            const next = prev.filter((item) => item.id !== task.id);
            tasksRef.current = next;
            return next;
          });
          break;
        }
        setTasks((prev) => {
          const next = prev.filter((item) => item.id !== task.id);
          tasksRef.current = next;
          return next;
        });
        setUploadedMeta((prev) => {
          const next = new Map(prev);
          next.set(uploaded.value, uploaded);
          return next;
        });
        if (isMultiple) {
          const nextValues = [...valuesRef.current, uploaded.value];
          valuesRef.current = nextValues;
          onChange(nextValues);
        } else {
          valuesRef.current = [uploaded.value];
          onChange(uploaded.value);
        }
      } catch (err) {
        if (!mountedRef.current || taskController.signal.aborted) {
          if (mountedRef.current) {
            setTasks((prev) => {
              const next = prev.filter((item) => item.id !== task.id);
              tasksRef.current = next;
              return next;
            });
          }
          break;
        }
        const message = mapUploadError(err);
        if (message === null) {
          setTasks((prev) => {
            const next = prev.filter((item) => item.id !== task.id);
            tasksRef.current = next;
            return next;
          });
          break;
        }
        setTasks((prev) => {
          const next = prev.map((item) => (item.id === task.id ? { ...item, status: "error" as const } : item));
          tasksRef.current = next;
          return next;
        });
        setLocalError(message);
      } finally {
        parentSignal?.removeEventListener("abort", abortTask);
        endTrackedUpload?.();
      }
    }
  };

  const handleRemove = (index: number) => {
    if (field.disabled) return;
    setLocalError(undefined);
    if (isMultiple) {
      const next = committedValues.filter((_, i) => i !== index);
      valuesRef.current = next;
      onChange(next);
    } else {
      valuesRef.current = [];
      onChange(null);
    }
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    if (field.disabled || !isMultiple) return;
    const target = index + delta;
    if (target < 0 || target >= committedValues.length) return;
    const next = [...committedValues];
    const current = next[index]!;
    next[index] = next[target]!;
    next[target] = current;
    valuesRef.current = next;
    onChange(next);
  };

  const dismissFailedTask = (taskId: string) => {
    setTasks((prev) => {
      const next = prev.filter((item) => item.id !== taskId);
      if (!next.some((item) => item.status === "error")) {
        setLocalError(undefined);
      }
      return next;
    });
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!field.disabled) setDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setDragging(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (field.disabled) return;
    const dropped = Array.from(e.dataTransfer.files ?? []);
    if (dropped.length > 0) void handleFiles(dropped);
  };

  const handleContainerBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      onBlur();
    }
  };

  const chooseLabel = field.image ? ctx.text.uploadChooseImage : ctx.text.uploadChooseFile;
  const dropHint = field.image
    ? isMultiple
      ? ctx.text.uploadDropImagesHint
      : ctx.text.uploadDropImageHint
    : isMultiple
      ? ctx.text.uploadDropFilesHint
      : ctx.text.uploadDropFileHint;
  const acceptSummary = useMemo(() => formatAcceptLabels(field.accept), [field.accept]);
  const limitSummary = useMemo(() => {
    if (field.no_constraints_hint) return null;
    if (isMultiple) {
      const parts = [ctx.text.uploadConstraintMaxFiles(formatNumber(maxFiles, ctx.locale))];
      if (acceptSummary) parts.push(ctx.text.uploadConstraintFormats(acceptSummary));
      parts.push(ctx.text.uploadConstraintMaxEach(maxSizeText));
      return parts.join(" · ");
    }
    const parts: string[] = [];
    if (acceptSummary) parts.push(ctx.text.uploadConstraintFormats(acceptSummary));
    parts.push(ctx.text.uploadLimitSingle(maxSizeText));
    return parts.join(" · ");
  }, [acceptSummary, ctx.locale, ctx.text, field.no_constraints_hint, isMultiple, maxFiles, maxSizeText]);

  return (
    <FieldShell field={field} ids={ids} error={displayedError}>
      <div className="flex min-w-0 flex-col gap-3" onBlur={handleContainerBlur}>
        <div
          onDragEnter={handleDragOver}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={cx(
            "rounded-xl border border-dashed bg-panel-2 p-4 transition-colors",
            dragging
              ? "border-brand-ink bg-brand-50"
              : displayedError
                ? "border-bad-dot focus-within:border-brand-ink"
                : "border-line-2 focus-within:border-brand-ink hover:border-ink-4",
            field.disabled && "cursor-not-allowed opacity-75 hover:border-line-2",
          )}
        >
          <input
            ref={inputRef}
            {...controlProps(field, ids, displayedError)}
            type="file"
            accept={field.accept.join(",")}
            multiple={isMultiple}
            aria-invalid={Boolean(displayedError) || undefined}
            className="sr-only"
            onChange={(e) => {
              const picked = Array.from(e.target.files ?? []);
              e.target.value = "";
              if (picked.length > 0) void handleFiles(picked);
            }}
          />

          {!field.disabled ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-tile bg-panel text-ink-3 shadow-ctl">
                  <Upload aria-hidden="true" className="size-5" strokeWidth={2} />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink">{dropHint}</p>
                  {limitSummary !== null && <p className="text-xs text-ink-3 tabular-nums">{limitSummary}</p>}
                </div>
              </div>
              <Button kind="secondary" size="sm" onClick={() => inputRef.current?.click()}>
                {chooseLabel}
              </Button>
            </div>
          ) : resolvedItems.length === 0 ? (
            <p className="text-sm text-ink-3">{ctx.text.uploadEmptyReadOnly}</p>
          ) : null}

          {(resolvedItems.length > 0 || tasks.length > 0) && (
            <ul className={cx("flex flex-col gap-2", !field.disabled && "mt-3 border-t border-line pt-3")}>
              {resolvedItems.map(({ item, displayName, newlyUploaded }, index) => {
                const showImage = isImagePreview(item, field.image);
                return (
                  <li
                    key={`${item.value}-${index}`}
                    className="flex items-center gap-3 rounded-lg border border-line bg-panel p-2.5"
                  >
                    {showImage ? (
                      <img
                        src={item.url}
                        alt={displayName}
                        loading="lazy"
                        className="size-16 shrink-0 rounded-lg bg-panel-2 object-cover ring-1 ring-line"
                      />
                    ) : (
                      <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-panel-2 text-ink-2 ring-1 ring-line">
                        <DuoIcon name="doc" className="size-6" />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">{displayName}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2">
                        {item.size !== undefined && (
                          <span className="text-xs text-ink-3 tabular-nums">
                            {formatFileBytes(item.size, ctx.locale)}
                          </span>
                        )}
                        {newlyUploaded && <StatusBadge tone="ok">{ctx.text.uploadStatusDone}</StatusBadge>}
                      </div>
                    </div>
                    {!field.disabled && (
                      <div className="flex shrink-0 items-center gap-1">
                        {isMultiple && resolvedItems.length > 1 && (
                          <>
                            <button
                              type="button"
                              aria-label={ctx.text.uploadMoveUp(displayName)}
                              disabled={index === 0}
                              onClick={() => handleMove(index, -1)}
                              className={cx(
                                "grid size-8 place-items-center rounded-full text-ink-2 transition-colors hover:bg-panel-3 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40",
                                FOCUS_RING,
                              )}
                            >
                              <ArrowUp aria-hidden="true" className="size-4" strokeWidth={2} />
                            </button>
                            <button
                              type="button"
                              aria-label={ctx.text.uploadMoveDown(displayName)}
                              disabled={index === resolvedItems.length - 1}
                              onClick={() => handleMove(index, 1)}
                              className={cx(
                                "grid size-8 place-items-center rounded-full text-ink-2 transition-colors hover:bg-panel-3 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40",
                                FOCUS_RING,
                              )}
                            >
                              <ArrowDown aria-hidden="true" className="size-4" strokeWidth={2} />
                            </button>
                          </>
                        )}
                        <IconButton
                          label={ctx.text.uploadRemove(displayName)}
                          onClick={() => handleRemove(index)}
                          className="size-8! bg-panel! text-ink-2! shadow-ctl hover:text-bad!"
                        >
                          <X aria-hidden="true" className="size-4" strokeWidth={2} />
                        </IconButton>
                      </div>
                    )}
                  </li>
                );
              })}

              {tasks.map((task) => (
                <li
                  key={`task-${task.id}`}
                  className={cx(
                    "flex items-center gap-3 rounded-lg border p-2.5",
                    task.status === "error" ? "border-bad-dot bg-bad-bg" : "border-line bg-panel",
                  )}
                >
                  <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-panel-2 text-ink-2 ring-1 ring-line">
                    {task.status === "uploading" ? (
                      <Loader2 aria-hidden="true" className="size-5 animate-spin text-brand-ink" strokeWidth={2} />
                    ) : (
                      <DuoIcon name="doc" className="size-6 text-bad" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">{task.name}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2">
                      <span className="text-xs text-ink-3 tabular-nums">{formatFileBytes(task.size, ctx.locale)}</span>
                      {task.status === "uploading" ? (
                        <span className="text-xs font-medium text-brand-ink">{ctx.text.uploadStatusUploading}</span>
                      ) : (
                        <StatusBadge tone="bad">{ctx.text.uploadStatusError}</StatusBadge>
                      )}
                    </div>
                    {task.status === "uploading" && (
                      <span
                        role="progressbar"
                        aria-label={ctx.text.uploadProgressLabel(task.name)}
                        className="mt-1.5 block h-1.5 w-full overflow-hidden rounded-full bg-panel-3"
                      >
                        <i className="block h-full w-2/3 animate-pulse rounded-full bg-brand" />
                      </span>
                    )}
                  </div>
                  {task.status === "error" && (
                    <IconButton
                      label={ctx.text.uploadDismissError(task.name)}
                      onClick={() => dismissFailedTask(task.id)}
                      className="size-8! bg-panel! text-ink-2! shadow-ctl hover:text-ink!"
                    >
                      <X aria-hidden="true" className="size-4" strokeWidth={2} />
                    </IconButton>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </FieldShell>
  );
}
