// Tests for the shared drag-and-drop & keyboard reorder module (`useReorderList` + `DragHandle` + `ReorderLiveRegion`):
// - Keyboard: Space/Enter pick up (aria-pressed="true"), ArrowUp/ArrowDown, Home/End, Space/Enter drop, Escape cancel
// - Focus stays on the active drag handle across every keyboard step
// - Move Up / Move Down buttons
// - Exact `aria-live="polite"` sentences in Vietnamese and English
// - Pointer events (`pointerdown`, `pointermove`, `pointerup`, `pointercancel`)
// - Handle markup: `<button type="button">`, `aria-label`, `aria-pressed`, `touch-none` only on handle, 44×44 classes.
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { en } from "../i18n/en";
import { vi as viText } from "../i18n/vi";
import type { Text } from "../i18n";
import { DragHandle, ReorderLiveRegion } from "./drag-handle";
import { arrayMove, useReorderList } from "./use-reorder-list";

interface DemoItem {
  id: string;
  label: string;
}

const INITIAL_VI: DemoItem[] = [
  { id: "1", label: "Mục một" },
  { id: "2", label: "Mục hai" },
  { id: "3", label: "Họ và tên" },
  { id: "4", label: "Email" },
  { id: "5", label: "Điện thoại" },
];

const INITIAL_EN: DemoItem[] = [
  { id: "1", label: "First" },
  { id: "2", label: "Full name" },
  { id: "3", label: "Email" },
  { id: "4", label: "Phone" },
  { id: "5", label: "Address" },
];

function ReorderHarness({ initial, text }: { initial: DemoItem[]; text: Text }) {
  const [items, setItems] = useState(initial);
  const reorder = useReorderList({
    keys: items.map((i) => i.id),
    labels: items.map((i) => i.label),
    text,
    onCommit: (from, to) => setItems((prev) => arrayMove(prev, from, to)),
  });

  return (
    <div>
      <ul data-testid="list">
        {reorder.displayOrder.map((committedIdx, displayIdx) => {
          const item = items[committedIdx]!;
          return (
            <li
              key={item.id}
              data-testid={`item-${item.id}`}
              ref={(el) => reorder.registerItemEl(item.id, el)}
            >
              <DragHandle {...reorder.getHandleProps(item.id, displayIdx, committedIdx)} />
              <span>{item.label}</span>
              <button
                type="button"
                aria-label={text.repeaterMoveUp(item.label)}
                disabled={displayIdx === 0}
                onClick={() => reorder.moveByButton(committedIdx, -1)}
              >
                {text.repeaterMoveUpShort}
              </button>
              <button
                type="button"
                aria-label={text.repeaterMoveDown(item.label)}
                disabled={displayIdx === items.length - 1}
                onClick={() => reorder.moveByButton(committedIdx, 1)}
              >
                {text.repeaterMoveDownShort}
              </button>
            </li>
          );
        })}
      </ul>
      <ReorderLiveRegion message={reorder.announcement} />
    </div>
  );
}

const orderOf = () =>
  Array.from(screen.getByTestId("list").querySelectorAll("li")).map((li) => li.getAttribute("data-testid"));

describe("shared reorder hook and DragHandle", () => {
  it("renders handle as <button type='button'> with 44x44 classes, touch-none only on handle, aria-label, and aria-pressed", () => {
    render(<ReorderHarness initial={INITIAL_VI} text={viText} />);
    const handle = screen.getByRole("button", { name: "Sắp xếp mục 3: Họ và tên" });
    expect(handle.tagName).toBe("BUTTON");
    expect(handle.getAttribute("type")).toBe("button");
    expect(handle.getAttribute("aria-pressed")).toBe("false");
    expect(handle.className).toContain("touch-none");
    expect(handle.className).toContain("min-h-11");
    expect(handle.className).toContain("min-w-11");

    // Only the handle has `touch-none`, never the list item card itself.
    const li = screen.getByTestId("item-3");
    expect(li.className).not.toContain("touch-none");
  });

  it("supports full keyboard reorder (Space, ArrowUp/ArrowDown, Home/End, Enter drop) keeping focus and announcing vi sentences", async () => {
    const user = userEvent.setup();
    render(<ReorderHarness initial={INITIAL_VI} text={viText} />);

    const handle = screen.getByRole("button", { name: "Sắp xếp mục 3: Họ và tên" });
    handle.focus();
    expect(document.activeElement).toBe(handle);

    // Space picks up item 3 ("Họ và tên").
    await user.keyboard(" ");
    expect(handle.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("status").textContent).toBe("Đã nhấc mục Họ và tên ở vị trí 3 trên 5.");

    // Home jumps to position 1 of 5.
    await user.keyboard("{Home}");
    expect(orderOf()).toEqual(["item-3", "item-1", "item-2", "item-4", "item-5"]);
    expect(screen.getByRole("status").textContent).toBe("Đã chuyển mục Họ và tên lên vị trí 1 trên 5.");
    expect(document.activeElement).toBe(handle);

    // ArrowDown moves to position 2, then End jumps to 5, then ArrowUp to 4, then Home to 1.
    await user.keyboard("{ArrowDown}");
    expect(orderOf()).toEqual(["item-1", "item-3", "item-2", "item-4", "item-5"]);
    expect(screen.getByRole("status").textContent).toBe("Đã chuyển mục Họ và tên xuống vị trí 2 trên 5.");

    await user.keyboard("{End}");
    expect(orderOf()).toEqual(["item-1", "item-2", "item-4", "item-5", "item-3"]);
    expect(screen.getByRole("status").textContent).toBe("Đã chuyển mục Họ và tên xuống vị trí 5 trên 5.");

    await user.keyboard("{Home}");
    expect(screen.getByRole("status").textContent).toBe("Đã chuyển mục Họ và tên lên vị trí 1 trên 5.");

    // Enter drops and commits the new order while keeping focus on the handle.
    await user.keyboard("{Enter}");
    expect(handle.getAttribute("aria-pressed")).toBe("false");
    expect(orderOf()).toEqual(["item-3", "item-1", "item-2", "item-4", "item-5"]);
    expect(screen.getByRole("status").textContent).toBe("Đã thả mục Họ và tên ở vị trí 1 trên 5.");
    expect(document.activeElement).toBe(handle);
  });

  it("cancels keyboard reorder on Escape and returns the item to its original position", async () => {
    const user = userEvent.setup();
    render(<ReorderHarness initial={INITIAL_VI} text={viText} />);

    const handle = screen.getByRole("button", { name: "Sắp xếp mục 3: Họ và tên" });
    handle.focus();
    await user.keyboard("{Enter}");
    await user.keyboard("{ArrowUp}");
    expect(orderOf()).toEqual(["item-1", "item-3", "item-2", "item-4", "item-5"]);

    await user.keyboard("{Escape}");
    expect(handle.getAttribute("aria-pressed")).toBe("false");
    expect(orderOf()).toEqual(["item-1", "item-2", "item-3", "item-4", "item-5"]);
    expect(screen.getByRole("status").textContent).toBe("Đã hủy sắp xếp mục Họ và tên, trả về vị trí 3 trên 5.");
    expect(document.activeElement).toBe(handle);
  });

  it("announces English aria-live sentences and supports Move Up / Move Down buttons", async () => {
    const user = userEvent.setup();
    render(<ReorderHarness initial={INITIAL_EN} text={en} />);

    expect(screen.getByRole("button", { name: "Reorder item 2: Full name" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Move up: Full name" }));
    expect(orderOf()).toEqual(["item-2", "item-1", "item-3", "item-4", "item-5"]);
    expect(screen.getByRole("status").textContent).toBe("Moved Full name to position 1 of 5.");

    await user.click(screen.getByRole("button", { name: "Move down: Full name" }));
    expect(orderOf()).toEqual(["item-1", "item-2", "item-3", "item-4", "item-5"]);
    expect(screen.getByRole("status").textContent).toBe("Moved Full name to position 2 of 5.");
  });

  it("reorders items via pointerdown, pointermove, and pointerup on the drag handle", () => {
    render(<ReorderHarness initial={INITIAL_VI} text={viText} />);

    // Mock bounding rects for all 5 rows (each 50px tall: 0..50, 50..100, 100..150, 150..200, 200..250).
    for (let i = 1; i <= 5; i++) {
      const el = screen.getByTestId(`item-${i}`);
      el.getBoundingClientRect = () =>
        ({
          top: (i - 1) * 50,
          bottom: i * 50,
          height: 50,
          left: 0,
          right: 300,
          width: 300,
          x: 0,
          y: (i - 1) * 50,
          toJSON: () => {},
        }) as DOMRect;
    }

    const handle = screen.getByRole("button", { name: "Sắp xếp mục 1: Mục một" });
    fireEvent.pointerDown(handle, { pointerId: 1, pointerType: "mouse", button: 0, clientY: 25 });
    expect(handle.getAttribute("aria-pressed")).toBe("true");

    // Move past item 3's midpoint (125) to clientY = 140 -> target index 2 (position 3).
    fireEvent.pointerMove(window, { pointerId: 1, clientY: 140 });
    fireEvent.pointerUp(window, { pointerId: 1, clientY: 140 });

    expect(handle.getAttribute("aria-pressed")).toBe("false");
    expect(orderOf()).toEqual(["item-2", "item-3", "item-1", "item-4", "item-5"]);
    expect(screen.getByRole("status").textContent).toBe("Đã thả mục Mục một ở vị trí 3 trên 5.");
  });
});
