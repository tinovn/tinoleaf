"use client";
// Synced Rust / Go / PHP stack switcher for Home and Docs, sharing localStorage key `tinoleaf:stack`:
// keyboard accessible (role="tablist"/"tab"/"tabpanel", arrow keys, Home/End), SSR-safe (defaults to Rust).
import { PageTabs, pageTabPanelProps } from "@tino/ui";
import { useId, useSyncExternalStore, type ReactNode } from "react";
import { siteText } from "../content/site-text";
import { useSiteEnv } from "../env";

export type ServerStack = "rust" | "go" | "php";

const STACK_KEY = "tinoleaf:stack";
const STACK_EVENT = "tinoleaf:stack";
let currentStack: ServerStack | null = null;

function parseStack(raw: string | null): ServerStack | null {
  if (raw === "rust" || raw === "go" || raw === "php") return raw;
  return null;
}

function readStack(): ServerStack {
  if (typeof window === "undefined") return "rust";
  if (currentStack !== null) return currentStack;
  try {
    const stored = parseStack(window.localStorage.getItem(STACK_KEY));
    if (stored) {
      currentStack = stored;
      return stored;
    }
  } catch {
    // Storage blocked by the browser: keep the choice in memory only.
  }
  currentStack = "rust";
  return currentStack;
}

function readServerStack(): ServerStack {
  return "rust";
}

export function writeStack(next: ServerStack): void {
  if (currentStack === next) return;
  currentStack = next;
  try {
    window.localStorage.setItem(STACK_KEY, next);
  } catch {
    // Not kept across visits when storage is blocked.
  }
  window.dispatchEvent(new Event(STACK_EVENT));
}

function subscribeStack(onChange: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== STACK_KEY) return;
    currentStack = parseStack(e.newValue) ?? "rust";
    onChange();
  };
  window.addEventListener(STACK_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(STACK_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function useServerStack(): [ServerStack, (next: ServerStack) => void] {
  const stack = useSyncExternalStore(subscribeStack, readStack, readServerStack);
  return [stack, writeStack];
}

export function StackTabs({ rust, go, php }: { rust: ReactNode; go: ReactNode; php?: ReactNode }) {
  const [stack, setStack] = useServerStack();
  const { lang } = useSiteEnv();
  const s = siteText(lang);
  const idPrefix = useId();
  const effectiveStack: ServerStack = !php && stack === "php" ? "rust" : stack;
  const tabs: Array<{ value: ServerStack; label: string }> = [
    { value: "rust", label: "Rust" },
    { value: "go", label: "Go" },
    ...(php ? [{ value: "php" as const, label: "PHP" }] : []),
  ];
  return (
    <div className="min-w-0">
      <PageTabs
        value={effectiveStack}
        onChange={setStack}
        label={s.stackGroup}
        idPrefix={idPrefix}
        surface="panel"
        className="mb-3!"
        tabs={tabs}
      />
      <div
        {...pageTabPanelProps(idPrefix, "rust")}
        hidden={effectiveStack !== "rust"}
        className={effectiveStack === "rust" ? "flex min-w-0 flex-col gap-4" : "hidden"}
      >
        {rust}
      </div>
      <div
        {...pageTabPanelProps(idPrefix, "go")}
        hidden={effectiveStack !== "go"}
        className={effectiveStack === "go" ? "flex min-w-0 flex-col gap-4" : "hidden"}
      >
        {go}
      </div>
      {php && (
        <div
          {...pageTabPanelProps(idPrefix, "php")}
          hidden={effectiveStack !== "php"}
          className={effectiveStack === "php" ? "flex min-w-0 flex-col gap-4" : "hidden"}
        >
          {php}
        </div>
      )}
    </div>
  );
}
