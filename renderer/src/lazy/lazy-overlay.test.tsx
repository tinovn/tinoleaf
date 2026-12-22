// Unit tests for LazyOverlay (Dialog and Drawer):
// - Rapid double-click while loading never opens two overlays or triggers duplicate loads.
// - Focus moves inside immediately on open, transitions into the loaded Dialog/Drawer, and returns to the trigger
//   button on close.
// - Offline failure during first click recovers cleanly when closed and clicked again once connectivity returns.
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TextProvider } from "../i18n";
import { Button, Dialog, Drawer, TextInput, TinoUIProvider } from "../tino-ui";
import { createLazyLoader, setChunkRetryDelayForTests } from "./chunk-loader";
import { LazyOverlay } from "./lazy-boundary";

beforeEach(() => {
  setChunkRetryDelayForTests(0);
});

afterEach(() => {
  setChunkRetryDelayForTests(null);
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

describe("LazyOverlay (Dialog and Drawer)", () => {
  it("prevents duplicate dialogs on rapid double-click, focuses inside on open, and returns focus to trigger on close", async () => {
    const user = userEvent.setup();
    const pendingLoad = deferred<{ RealDialog: (props: { open: boolean; onClose: () => void }) => ReactElement }>();
    let calls = 0;

    const loader = createLazyLoader(() => {
      calls += 1;
      return pendingLoad.promise;
    });

    function RealDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
      return (
        <Dialog
          open={open}
          onClose={onClose}
          title="Hộp thoại nhập dữ liệu"
          footer={<Button onClick={onClose}>Xong</Button>}
        >
          <label>
            Tên tệp
            <TextInput />
          </label>
        </Dialog>
      );
    }

    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <TextProvider locale="vi">
          <TinoUIProvider>
            <Button onClick={() => setOpen(true)}>Mở hộp thoại</Button>
            <LazyOverlay
              open={open}
              onClose={() => setOpen(false)}
              kind="dialog"
              title="Hộp thoại nhập dữ liệu"
              loader={loader}
              render={({ RealDialog: Loaded }) => <Loaded open={open} onClose={() => setOpen(false)} />}
            />
          </TinoUIProvider>
        </TextProvider>
      );
    }

    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Mở hộp thoại" });

    // Rapid double-click on the trigger before paint: only 1 load call, 1 dialog in DOM, focus trapped inside.
    trigger.focus();
    act(() => {
      trigger.click();
      trigger.click();
    });
    expect(calls).toBe(1);
    const loadingDialogs = screen.getAllByRole("dialog", { name: "Hộp thoại nhập dữ liệu" });
    expect(loadingDialogs).toHaveLength(1);
    expect(within(loadingDialogs[0]!).getByRole("status").getAttribute("aria-busy")).toBe("true");
    expect(loadingDialogs[0]!.contains(document.activeElement)).toBe(true);

    // Resolve chunk: real Dialog replaces loading shell, single dialog remains, focus moves inside real Dialog.
    await act(async () => {
      pendingLoad.resolve({ RealDialog });
    });
    const input = await screen.findByLabelText("Tên tệp");
    expect(screen.getAllByRole("dialog", { name: "Hộp thoại nhập dữ liệu" })).toHaveLength(1);
    const realDialog = screen.getByRole("dialog", { name: "Hộp thoại nhập dữ liệu" });
    await waitFor(() => expect(realDialog.contains(document.activeElement)).toBe(true));
    expect(input).toBeTruthy();

    // Pressing Escape closes the real Dialog and restores focus back to the original trigger button!
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it("recovers a lazy Drawer when offline during first click and online on second click, preserving focus restoration", async () => {
    const user = userEvent.setup();
    let online = false;
    const loader = createLazyLoader(async () => {
      if (!online) throw new TypeError("ERR_INTERNET_DISCONNECTED");
      return {
        RealDrawer: ({ open, onClose }: { open: boolean; onClose: () => void }) => (
          <Drawer open={open} onClose={onClose} title="Ngăn tuỳ chỉnh">
            <Button onClick={onClose}>Áp dụng</Button>
          </Drawer>
        ),
      };
    });

    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <TextProvider locale="vi">
          <TinoUIProvider>
            <Button onClick={() => setOpen(true)}>Mở ngăn kéo</Button>
            <LazyOverlay
              open={open}
              onClose={() => setOpen(false)}
              kind="drawer"
              title="Ngăn tuỳ chỉnh"
              loader={loader}
              render={({ RealDrawer }) => <RealDrawer open={open} onClose={() => setOpen(false)} />}
            />
          </TinoUIProvider>
        </TextProvider>
      );
    }

    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Mở ngăn kéo" });

    // 1. Offline click -> shows error banner inside Drawer with Reload & Retry buttons.
    await user.click(trigger);
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByRole("button", { name: "Tải lại trang" })).toBeTruthy();

    // Close Drawer with Escape -> focus returns to trigger button.
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(trigger);

    // 2. Network comes back online -> clicking trigger button again loads and opens the real Drawer!
    online = true;
    await user.click(trigger);
    const applyBtn = await screen.findByRole("button", { name: "Áp dụng" });
    expect(screen.getByRole("dialog", { name: "Ngăn tuỳ chỉnh" }).contains(document.activeElement)).toBe(true);

    await user.click(applyBtn);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });
});
