import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { TextProvider } from "../i18n";
import { UnsupportedNode } from "./unsupported-node";

it("draws a grey box with the type and warns once in the console", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  render(
    <TextProvider locale="vi">
      <UnsupportedNode type="chart" where="widget" />
    </TextProvider>,
  );
  expect(screen.getByText('Loại "chart" chưa được hỗ trợ')).toBeTruthy();
  expect(warn).toHaveBeenCalledWith('Tinoleaf: unsupported widget type "chart" skipped');
});

it("server text stays text", () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const { container } = render(<UnsupportedNode type="<img src=x onerror=alert(1)>" where="column" />);
  expect(container.querySelector("img")).toBeNull();
});
