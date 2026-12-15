"use client";
// Synced Rust / Go stack switcher for Home and Docs, sharing localStorage key `tinoleaf:stack`:
// keyboard accessible (role="tablist"/"tab"/"tabpanel", arrow keys, Home/End), SSR-safe (defaults to Rust).
import { PageTabs, Segmented, pageTabPanelProps } from "@tino/ui";
import { useId, useSyncExternalStore, type ReactNode } from "react";
import { siteText } from "../content/site-text";
import { useSiteEnv } from "../env";

export type ServerStack = "rust" | "go";

const STACK_KEY = "tinoleaf:stack";
const STACK_EVENT = "tinoleaf:stack";
let currentStack: ServerStack | null = null;

function readStack(): ServerStack {
  if (typeof window === "undefined") return "rust";
  if (currentStack !== null) return currentStack;
  try {
    const stored = window.localStorage.getItem(STACK_KEY);
    if (stored === "go" || stored === "rust") {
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

function writeStack(next: ServerStack): void {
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
    currentStack = e.newValue === "go" ? "go" : "rust";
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

/** Compact Rust | Go segmented toggle synced with Docs StackTabs via `tinoleaf:stack`. */
export function StackSwitch({ className, label }: { className?: string; label?: string }) {
  const [stack, setStack] = useServerStack();
  const { lang } = useSiteEnv();
  const s = siteText(lang);
  return (
    <Segmented
      label={label ?? s.stackGroup}
      value={stack}
      onChange={setStack}
      options={[
        ["rust", "Rust"],
        ["go", "Go"],
      ]}
      className={className}
    />
  );
}

export function StackTabs({ rust, go }: { rust: ReactNode; go: ReactNode }) {
  const [stack, setStack] = useServerStack();
  const { lang } = useSiteEnv();
  const s = siteText(lang);
  const idPrefix = useId();
  return (
    <div className="min-w-0">
      <PageTabs
        value={stack}
        onChange={setStack}
        label={s.stackGroup}
        idPrefix={idPrefix}
        surface="panel"
        className="mb-3!"
        tabs={[
          { value: "rust", label: "Rust" },
          { value: "go", label: "Go" },
        ]}
      />
      <div
        {...pageTabPanelProps(idPrefix, "rust")}
        hidden={stack !== "rust"}
        className={stack === "rust" ? "flex min-w-0 flex-col gap-4" : "hidden"}
      >
        {rust}
      </div>
      <div
        {...pageTabPanelProps(idPrefix, "go")}
        hidden={stack !== "go"}
        className={stack === "go" ? "flex min-w-0 flex-col gap-4" : "hidden"}
      >
        {go}
      </div>
    </div>
  );
}
