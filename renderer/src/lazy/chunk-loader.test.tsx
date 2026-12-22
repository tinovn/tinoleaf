// Unit tests for createLazyLoader, LazySection, and on-demand English locale switching:
// - Automatic 1x retry on transient failure before surfacing error state.
// - Post-upgrade 404 chunk failure shows error Banner with "Thử lại" and "Tải lại trang" without blanking the page
//   or losing text typed in sibling inputs.
// - Offline -> online recovery works on the next load attempt.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TextProvider } from "../i18n";
import { ensureLocaleLoaded, setEnLocaleLoaderForTests } from "../i18n/registry";
import { fixture, renderPanel } from "../test-utils/render-panel";
import { TextInput, TinoUIProvider } from "../tino-ui";
import {
  createLazyLoader,
  setChunkRetryDelayForTests,
  setPageReloaderForTests,
} from "./chunk-loader";
import { LazySection } from "./lazy-boundary";

beforeEach(() => {
  setChunkRetryDelayForTests(0);
});

afterEach(async () => {
  setChunkRetryDelayForTests(null);
  setPageReloaderForTests(null);
  setEnLocaleLoaderForTests(null);
  await ensureLocaleLoaded("en");
});

function deferred<T>() {
  let resolve!: (val: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("createLazyLoader", () => {
  it("retries once automatically on transient failure, caches the loaded module, and deduplicates concurrent loads", async () => {
    let calls = 0;
    const loader = createLazyLoader(async () => {
      calls += 1;
      if (calls === 1) throw new TypeError("Failed to fetch dynamically imported module");
      return { answer: 42 };
    });

    expect(loader.peek()).toBeUndefined();
    const [a, b] = await Promise.all([loader.load(), loader.load()]);
    expect(calls).toBe(2);
    expect(a).toEqual({ answer: 42 });
    expect(b).toBe(a);
    expect(loader.peek()).toEqual({ answer: 42 });

    await loader.load();
    expect(calls).toBe(2);
  });

  it("resets in-flight state after both attempts fail so a later click succeeds when connectivity returns", async () => {
    let online = false;
    let calls = 0;
    const loader = createLazyLoader(async () => {
      calls += 1;
      if (!online) throw new TypeError("Network offline");
      return { ready: true };
    });

    await expect(loader.load()).rejects.toThrow("Network offline");
    expect(calls).toBe(2);
    expect(loader.peek()).toBeUndefined();

    online = true;
    await expect(loader.load()).resolves.toEqual({ ready: true });
    expect(calls).toBe(3);
  });
});

describe("LazySection", () => {
  it("shows loading state, renders 404 upgrade error with Reload Page without losing typed input, and recovers on Retry", async () => {
    const user = userEvent.setup();
    const reloads = vi.fn();
    setPageReloaderForTests(reloads);

    const firstTry = deferred<{ label: string }>();
    let phase: "pending" | "fail" | "ok" = "pending";
    let calls = 0;

    const loader = createLazyLoader(() => {
      calls += 1;
      if (phase === "pending") return firstTry.promise;
      if (phase === "fail") return Promise.reject(new TypeError("HTTP 404 chunk missing"));
      return Promise.resolve({ label: "Biểu đồ doanh thu đã tải" });
    });

    function Harness() {
      const [note, setNote] = useState("");
      return (
        <TextProvider locale="vi">
          <TinoUIProvider>
            <label>
              Ghi chú đang gõ
              <TextInput value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            <LazySection
              loader={loader}
              fallback={<div role="status">Đang tải biểu đồ</div>}
              render={(mod) => <div>{mod.label}</div>}
            />
          </TinoUIProvider>
        </TextProvider>
      );
    }

    render(<Harness />);
    expect(screen.getByRole("status").textContent).toBe("Đang tải biểu đồ");

    const input = screen.getByLabelText("Ghi chú đang gõ") as HTMLInputElement;
    await user.type(input, "Bản nháp quan trọng không được mất");

    phase = "fail";
    firstTry.reject(new TypeError("HTTP 404 chunk missing"));

    const alert = await screen.findByRole("alert");
    expect(calls).toBe(2);
    expect(within(alert).getByText("Không tải được thành phần giao diện")).toBeTruthy();
    expect(input.value).toBe("Bản nháp quan trọng không được mất");

    await user.click(within(alert).getByRole("button", { name: "Tải lại trang" }));
    expect(reloads).toHaveBeenCalledTimes(1);

    phase = "ok";
    await user.click(within(alert).getByRole("button", { name: "Thử lại" }));
    expect(await screen.findByText("Biểu đồ doanh thu đã tải")).toBeTruthy();
    expect(input.value).toBe("Bản nháp quan trọng không được mất");
  });
});

describe("on-demand English locale chunk failure and recovery", () => {
  it("keeps current Vietnamese UI and typed text when English chunk fails, offers Reload Page toast, and switches once online", async () => {
    const user = userEvent.setup();
    const reloads = vi.fn();
    setPageReloaderForTests(reloads);

    let online = false;
    const customEnLoader = createLazyLoader(async () => {
      if (!online) throw new TypeError("HTTP 404 locale-en missing");
      return import("./locale-en");
    });
    setEnLocaleLoaderForTests(customEnLoader);

    renderPanel("/admin/login", [], fixture("boot.shop") as never);
    const emailInput = (await screen.findByLabelText("Email")) as HTMLInputElement;
    await user.type(emailInput, "minhanh@example.com");

    await user.click(screen.getByRole("tab", { name: "English" }));
    const toastAlert = await screen.findByRole("alert");
    expect(within(toastAlert).getByText("Không tải được thành phần giao diện")).toBeTruthy();
    expect(emailInput.value).toBe("minhanh@example.com");

    await user.click(within(toastAlert).getByRole("button", { name: "Tải lại trang" }));
    expect(reloads).toHaveBeenCalledTimes(1);

    online = true;
    await user.click(screen.getByRole("tab", { name: "English" }));
    expect(await screen.findByRole("button", { name: "Sign in" })).toBeTruthy();
    expect(emailInput.value).toBe("minhanh@example.com");
  });
});
