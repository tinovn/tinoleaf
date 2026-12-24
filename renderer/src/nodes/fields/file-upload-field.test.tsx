// Tests for FileUploadField: valid staged upload (mock fetch), non-image DuoIcon preview, pre-flight max_kb &
// max_files checks, server 413/415/422/429 error handling keeping existing files, remove, multiple keyboard reorder,
// disabled read-only state, and FormPage integration (Record.files preview + Save button held while uploading).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { createApiClient } from "../../api/client";
import { ApiContext, createQueryClient } from "../../api/queries";
import { createSessionGuard } from "../../api/session-guard";
import { FormPage } from "../../form/form-page";
import { TextProvider } from "../../i18n";
import { createRouter, RouterContext } from "../../router";
import type { FieldValue, FileItem, FileUploadField as FileUploadFieldNode, Page, RecordData } from "../../schema";
import { TinoUIProvider, ToastProvider } from "../../tino-ui";
import type { FieldContext } from "./field-props";
import { FileUploadField } from "./file-upload-field";
import { renderField } from "./test-helpers";

const fixturesDir = resolve(process.cwd(), "../schema/v1/fixtures");
const loadFixture = <T,>(name: string): T => JSON.parse(readFileSync(`${fixturesDir}/${name}.json`, "utf8")) as T;

const ME_BODY = { id: "1", name: "Minh Anh", email: "minhanh@example.com" };
const STAGED_ITEM = loadFixture<FileItem>("file-item.staged");
const UPLOAD_PAGE = loadFixture<Page>("page.shop-products-upload");
const PRODUCT_FILES_RECORD = loadFixture<RecordData>("record.shop-product-files");

const imageField: FileUploadFieldNode = {
  type: "file_upload",
  name: "image_path",
  label: "Ảnh đại diện",
  image: true,
  max_kb: 2048,
  accept: ["image/jpeg", "image/png", "image/webp", "image/gif"],
};

const docsField: FileUploadFieldNode = {
  type: "file_upload",
  name: "attachments",
  label: "Chứng từ đính kèm",
  multiple: true,
  max_files: 3,
  max_kb: 1024,
  accept: ["application/pdf", "image/jpeg", "image/png"],
};

function makeFile(name: string, bytes: number, type: string): File {
  return new File([new Uint8Array(bytes)], name, { type });
}

function setup(
  opts: {
    field?: FileUploadFieldNode;
    value?: FieldValue;
    error?: string;
    ctx?: Partial<FieldContext>;
  } = {},
  fetchHandler?: (url: string, init?: RequestInit) => Response | Promise<Response>,
) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith("/_me")) {
      return new Response(JSON.stringify(ME_BODY), { status: 200 });
    }
    if (fetchHandler) return fetchHandler(url, init);
    return new Response(JSON.stringify(STAGED_ITEM), { status: 200 });
  });

  const api = createApiClient({
    base: "/admin",
    guard: createSessionGuard({ reload: vi.fn(), toLogin: vi.fn() }),
    fetch: fetchMock as unknown as typeof globalThis.fetch,
    cookie: () => "XSRF-TOKEN=csrf-tok",
  });

  const wrapper = ({ children }: { children: ReactNode }) => (
    <ApiContext.Provider value={api}>
      <TinoUIProvider>{children}</TinoUIProvider>
    </ApiContext.Provider>
  );

  const result = renderField(FileUploadField, {
    field: opts.field ?? imageField,
    value: opts.value,
    error: opts.error,
    ctx: opts.ctx,
    wrapper,
  });

  return { ...result, calls, fetchMock };
}

describe("FileUploadField", () => {
  it("uploads a valid image via multipart FormData, shows preview img, and sets staged value", async () => {
    const user = userEvent.setup();
    const { onChange, calls } = setup();

    expect(screen.getByRole("button", { name: "Chọn ảnh" })).toBeTruthy();
    const input = screen.getByLabelText("Ảnh đại diện") as HTMLInputElement;
    expect(input.accept).toBe("image/jpeg,image/png,image/webp,image/gif");

    const file = makeFile("banh-kem-dau.webp", 4096, "image/webp");
    await user.upload(input, file);

    await waitFor(() => expect(onChange).toHaveBeenCalledWith(STAGED_ITEM.value));
    const uploadCall = calls.find((c) => c.url === "/admin/_uploads/products/image_path");
    expect(uploadCall?.init?.method).toBe("POST");
    expect(uploadCall?.init?.body).toBeInstanceOf(FormData);
    expect((uploadCall?.init?.body as FormData).get("file")).toBe(file);
    expect((uploadCall?.init?.headers as Record<string, string>)["X-XSRF-TOKEN"]).toBe("csrf-tok");

    const preview = screen.getByRole("img", { name: "banh-kem-dau.webp" }) as HTMLImageElement;
    expect(preview.getAttribute("src")).toBe("/admin/_uploads/0193c8f2a1b2c3d4e5f6");
    expect(preview.getAttribute("loading")).toBe("lazy");
    expect(screen.getByText("Đã tải lên")).toBeTruthy();
  });

  it("renders non-image file with DuoIcon, name, and size without img/object/embed/iframe", async () => {
    const user = userEvent.setup();
    const pdfItem: FileItem = {
      value: "upload:pdf-1",
      url: "/admin/_uploads/pdf-1",
      name: "hoa-don-10482.pdf",
      mime: "application/pdf",
      size: 24576,
    };
    const { container } = setup({ field: docsField }, () => new Response(JSON.stringify(pdfItem), { status: 200 }));

    expect(screen.getByRole("button", { name: "Chọn tệp" })).toBeTruthy();
    const input = screen.getByLabelText("Chứng từ đính kèm") as HTMLInputElement;
    await user.upload(input, makeFile("hoa-don-10482.pdf", 24576, "application/pdf"));

    expect(await screen.findByText("hoa-don-10482.pdf")).toBeTruthy();
    expect(screen.getByText("24 KB")).toBeTruthy();
    expect(container.querySelectorAll("img, object, embed, iframe").length).toBe(0);
  });

  it("rejects files exceeding max_kb before sending any request", async () => {
    const user = userEvent.setup();
    const { calls, onChange } = setup({ field: { ...imageField, max_kb: 10 } });

    const input = screen.getByLabelText("Ảnh đại diện") as HTMLInputElement;
    await user.upload(input, makeFile("qua-lon.png", 10 * 1024 + 1, "image/png"));

    expect(screen.getByText("Tệp vượt quá dung lượng tối đa 10 KB.")).toBeTruthy();
    expect(calls).toHaveLength(0);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("rejects selections exceeding max_files (single and multiple) without calling fetch", async () => {
    const { calls, onChange, unmount } = setup({ field: imageField });
    const dropzone = screen.getByText("Kéo thả ảnh vào đây hoặc bấm để chọn").closest("div")!.parentElement!.parentElement!;

    fireEvent.drop(dropzone, {
      dataTransfer: {
        files: [makeFile("a.png", 512, "image/png"), makeFile("b.png", 512, "image/png")],
      },
    });
    expect(screen.getByText("Chỉ được tải tối đa 1 tệp.")).toBeTruthy();
    expect(calls).toHaveLength(0);
    expect(onChange).not.toHaveBeenCalled();
    unmount();

    const multi = setup({
      field: { ...docsField, max_files: 2 },
      value: ["orders/a.pdf", "orders/b.pdf"],
      ctx: {
        files: {
          attachments: [
            { value: "orders/a.pdf", url: "/admin/_files/orders/1/attachments?index=0", name: "a.pdf", mime: "application/pdf", size: 1000 },
            { value: "orders/b.pdf", url: "/admin/_files/orders/1/attachments?index=1", name: "b.pdf", mime: "application/pdf", size: 1000 },
          ],
        },
      },
    });

    const input = screen.getByLabelText("Chứng từ đính kèm") as HTMLInputElement;
    fireEvent.change(input, { target: { files: [makeFile("c.pdf", 500, "application/pdf")] } });
    expect(screen.getByText("Chỉ được tải tối đa 2 tệp.")).toBeTruthy();
    expect(multi.calls).toHaveLength(0);
  });

  it("handles 415, 413, 422, and 429 server errors without losing already uploaded files", async () => {
    const user = userEvent.setup();
    const responses: Response[] = [
      new Response(JSON.stringify({ message: "Không chấp nhận tệp SVG." }), { status: 415 }),
      new Response(JSON.stringify({ message: "Tệp vượt quá giới hạn máy chủ." }), { status: 413 }),
      new Response(JSON.stringify({ message: "Invalid", errors: { file: ["Tệp bị hỏng, không đọc được."] } }), { status: 422 }),
      new Response(JSON.stringify({ message: "Too Many Requests" }), { status: 429, headers: { "Retry-After": "30" } }),
    ];

    const existing: FileItem = {
      value: "orders/existing.pdf",
      url: "/admin/_files/orders/1/attachments?index=0",
      name: "existing.pdf",
      mime: "application/pdf",
      size: 2048,
    };

    const { onChange } = setup(
      {
        field: docsField,
        value: [existing.value],
        ctx: { files: { attachments: [existing] } },
      },
      () => responses.shift()!,
    );

    const input = screen.getByLabelText("Chứng từ đính kèm") as HTMLInputElement;

    // 415
    await user.upload(input, makeFile("evil.png", 256, "image/png"));
    expect(await screen.findByText("Không chấp nhận tệp SVG.")).toBeTruthy();
    expect(screen.getByText("existing.pdf")).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();

    // 413
    await user.upload(input, makeFile("big.pdf", 256, "application/pdf"));
    expect(await screen.findByText("Tệp vượt quá giới hạn máy chủ.")).toBeTruthy();
    expect(screen.getByText("existing.pdf")).toBeTruthy();

    // 422
    await user.upload(input, makeFile("bad.pdf", 256, "application/pdf"));
    expect(await screen.findByText("Tệp bị hỏng, không đọc được.")).toBeTruthy();

    // 429
    await user.upload(input, makeFile("rate.pdf", 256, "application/pdf"));
    expect(await screen.findByText("Thử lại sau 30 giây.")).toBeTruthy();
    expect(screen.getByText("existing.pdf")).toBeTruthy();
  });

  it("removes a single file setting value to null, and reorders multiple files with keyboard buttons", async () => {
    const user = userEvent.setup();
    const existingSingle = PRODUCT_FILES_RECORD.files!.image_path![0]!;
    const single = setup({
      field: imageField,
      value: existingSingle.value,
      ctx: { files: PRODUCT_FILES_RECORD.files },
    });

    expect(screen.getByRole("img", { name: "banh-kem-dau.webp" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Xóa banh-kem-dau.webp" }));
    expect(single.onChange).toHaveBeenLastCalledWith(null);
    expect(screen.queryByRole("img", { name: "banh-kem-dau.webp" })).toBeNull();
    single.unmount();

    const files: FileItem[] = [
      { value: "orders/1.pdf", url: "/admin/_files/orders/1/attachments?index=0", name: "mot.pdf", mime: "application/pdf", size: 1024 },
      { value: "orders/2.pdf", url: "/admin/_files/orders/1/attachments?index=1", name: "hai.pdf", mime: "application/pdf", size: 2048 },
      { value: "orders/3.pdf", url: "/admin/_files/orders/1/attachments?index=2", name: "ba.pdf", mime: "application/pdf", size: 3072 },
    ];
    const multi = setup({
      field: docsField,
      value: files.map((f) => f.value),
      ctx: { files: { attachments: files } },
    });

    const upFirst = screen.getByRole("button", { name: "Đưa mot.pdf lên trên" }) as HTMLButtonElement;
    const downLast = screen.getByRole("button", { name: "Đưa ba.pdf xuống dưới" }) as HTMLButtonElement;
    expect(upFirst.disabled).toBe(true);
    expect(downLast.disabled).toBe(true);

    const upSecond = screen.getByRole("button", { name: "Đưa hai.pdf lên trên" });
    upSecond.focus();
    await user.keyboard("{Enter}");
    expect(multi.onChange).toHaveBeenLastCalledWith(["orders/2.pdf", "orders/1.pdf", "orders/3.pdf"]);

    await user.click(screen.getByRole("button", { name: "Xóa mot.pdf" }));
    expect(multi.onChange).toHaveBeenLastCalledWith(["orders/2.pdf", "orders/3.pdf"]);
  });

  it("renders disabled field as view-only with no pick, remove, or reorder controls", () => {
    const existing = PRODUCT_FILES_RECORD.files!.image_path![0]!;
    setup({
      field: { ...imageField, disabled: true },
      value: existing.value,
      ctx: { files: PRODUCT_FILES_RECORD.files },
    });

    expect(screen.getByRole("img", { name: "banh-kem-dau.webp" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Chọn ảnh" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Xóa/ })).toBeNull();
  });

  it("locks FormPage Save button while an upload is in flight, sends ?record= on edit, and submits staged value", async () => {
    const user = userEvent.setup();
    let resolveUpload!: (res: Response) => void;
    const uploadDeferred = new Promise<Response>((res) => {
      resolveUpload = res;
    });
    let uploadUrl: string | null = null;
    let patchedBody: unknown = null;

    const api = createApiClient({
      base: "/admin",
      guard: createSessionGuard({ reload: vi.fn(), toLogin: vi.fn() }),
      fetch: vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url === "/admin/_me") return new Response(JSON.stringify(ME_BODY), { status: 200 });
        if (url === "/admin/_records/products/1" && (!init?.method || init.method === "GET")) {
          return new Response(JSON.stringify(PRODUCT_FILES_RECORD), { status: 200 });
        }
        if (url === "/admin/_uploads/products/image_path?record=1" && init?.method === "POST") {
          uploadUrl = url;
          return uploadDeferred;
        }
        if (url === "/admin/_records/products/1" && init?.method === "PATCH") {
          patchedBody = JSON.parse(String(init.body));
          return new Response(JSON.stringify({ key: "1" }), { status: 200 });
        }
        return new Response(JSON.stringify({ message: "Not found" }), { status: 404 });
      }) as unknown as typeof globalThis.fetch,
      cookie: () => "XSRF-TOKEN=tok",
    });

    render(
      <QueryClientProvider client={createQueryClient()}>
        <ApiContext.Provider value={api}>
          <RouterContext.Provider value={createRouter()}>
            <TextProvider locale="vi">
              <TinoUIProvider>
                <ToastProvider>
                  <FormPage page={UPLOAD_PAGE} form={UPLOAD_PAGE.form!} />
                </ToastProvider>
              </TinoUIProvider>
            </TextProvider>
          </RouterContext.Provider>
        </ApiContext.Provider>
      </QueryClientProvider>,
    );

    // Existing image from Record.files renders immediately on edit page.
    expect(await screen.findByRole("img", { name: "banh-kem-dau.webp" })).toBeTruthy();

    const input = screen.getByLabelText("Ảnh đại diện") as HTMLInputElement;
    const nextFile = makeFile("moi.webp", 2048, "image/webp");
    fireEvent.change(input, { target: { files: [nextFile] } });

    // While upload is in flight, progress bar shows and Save button is disabled.
    expect(await screen.findByRole("progressbar", { name: "Đang tải tệp moi.webp" })).toBeTruthy();
    const saveBtn = screen.getByRole("button", { name: "Lưu" }) as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);
    expect(screen.getByText("Đang tải tệp lên, vui lòng chờ trước khi lưu.")).toBeTruthy();

    // Resolve upload -> Save unlocks, ?record=1 was sent, and PATCH sends the staged upload value.
    resolveUpload(new Response(JSON.stringify(STAGED_ITEM), { status: 200 }));
    await waitFor(() => expect(saveBtn.disabled).toBe(false));
    expect(uploadUrl).toBe("/admin/_uploads/products/image_path?record=1");

    await user.click(saveBtn);
    await waitFor(() => expect(patchedBody).toEqual({ image_path: STAGED_ITEM.value }));
  });

  it("renders automatic constraints summary from multiple, max_files, accept, and max_kb unless no_constraints_hint is true", () => {
    const single = setup({ field: imageField });
    expect(screen.getByText("Định dạng: JPG, PNG, WebP, GIF · Tối đa 2 MB")).toBeTruthy();
    single.unmount();

    const multi = setup({
      field: {
        ...docsField,
        max_files: 5,
        max_kb: 5120,
        accept: [
          "application/pdf",
          ".docx",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          ".pptx",
          "application/zip",
        ],
      },
    });
    expect(screen.getByText("Tối đa 5 tệp · Định dạng: PDF, DOCX, XLSX, PPTX, ZIP · Tối đa 5 MB mỗi tệp")).toBeTruthy();
    multi.unmount();

    setup({ field: { ...imageField, no_constraints_hint: true } });
    expect(screen.queryByText(/Định dạng:/)).toBeNull();
    expect(screen.queryByText(/Tối đa 2 MB/)).toBeNull();
  });
});
