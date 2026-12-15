// Text of Home and of the Docs frame (cut to what 0.1.0 does; Rust and Go represented equally).
import type { Hue } from "@tino/ui";
import type { Lang } from "../i18n";
import { GO_INSTALL, INSTALL } from "./docs-data";

export const DEMO_RUST_URL = "/rust/admin";
export const DEMO_GO_URL = "/go/admin";
export const DEMO_EMAIL = "admin@example.com";
export const DEMO_PASSWORD = "tinoleaf-demo-2026";

const vi = {
  navDocs: "Tài liệu",
  navQuick: "Bắt đầu nhanh",
  menu: "Menu",
  start: "Bắt đầu",
  langGroup: "Ngôn ngữ",
  themeToggle: "Đổi giao diện sáng hoặc tối",
  badge: "Bản đầu tiên",
  h1: "Trang quản trị cho Laravel for Rust và Laravel Go",
  sub: "Khai báo resource, form, bảng và widget bằng mã Rust hoặc Go có kiểm tra kiểu. Tinoleaf vẽ chúng thành cùng một panel React với Tailwind CSS v4, sáng và tối, và hỏi quyền ở máy chủ trước mọi thao tác.",
  diffLabel: "Khác biệt của Tinoleaf",
  diffs: ["Tiếng Việt trước, có tiếng Anh", "Tiền 1.250.000 đ, ngày 14/12/2026", "Tìm không cần dấu"],
  install: "Lệnh cài đặt",
  installRust: "Lệnh thêm crate Rust",
  installGo: "Lệnh thêm module Go",
  copy: "Sao chép lệnh",
  codeTitle: "Khai báo một lần, có đủ danh sách, form và quyền.",
  codeSub:
    "Bảng sản phẩm của ứng dụng mẫu Shop viết bằng Rust hoặc Go: cột, bộ lọc, sắp xếp và action. Tên trường sai bị bắt ngay lúc biên dịch; mọi thao tác đều hỏi policy trên máy chủ.",
  codePoints: [
    [
      "Cột có kiểm tra kiểu",
      "Sáu cột gắn thẳng vào trường của Product: tên, SKU, danh mục quan hệ, giá VND, tồn kho và trạng thái hiển thị; cột phụ tự ẩn trên màn hình nhỏ.",
    ],
    [
      "Tìm kiếm và bộ lọc",
      "Tìm tiếng Việt không dấu theo tên và SKU, lọc theo danh mục quan hệ và bộ lọc ba trạng thái trên cửa hàng.",
    ],
    [
      "Sắp xếp mặc định",
      "Mặc định sắp tăng dần theo tên, cho phép người dùng sắp trên tên, SKU, giá và tồn kho.",
    ],
    [
      "Action và quyền máy chủ",
      "Sửa, xoá từng dòng và xoá hàng loạt; mọi nút và thao tác đều hỏi policy trên máy chủ trước khi ghi.",
    ],
  ] as Array<[string, string]>,
  codeExpand: "Xem hết mã",
  codeCollapse: "Thu gọn",
  codeLines: "dòng",
  previewTitle: "Danh sách sản phẩm Tinoleaf vẽ ra",
  featTitle: "Những gì một trang quản trị cần, có sẵn.",
  featSub:
    "Màn hình thông thường không cần route, controller hay component React. Bạn viết phần riêng của ứng dụng, Tinoleaf lo phần còn lại.",
  demoTitle: "Xem demo",
  demoSub:
    "Hai bản ứng dụng mẫu Shop chạy thật dùng chung một giao diện Tinoleaf: một bản trên Laravel for Rust, một bản trên Laravel Go.",
  demoRust: "Demo Laravel for Rust",
  demoGo: "Demo Laravel Go",
  demoAccountLabel: "Tài khoản demo",
  demoPasswordLabel: "Mật khẩu",
  demoCopyEmail: "Sao chép email demo",
  demoCopyPassword: "Sao chép mật khẩu demo",
  demoResetNotice: "Dữ liệu mẫu, tự đặt lại mỗi 30 phút. Đừng nhập thông tin thật.",
  quickTitle: "Bắt đầu nhanh",
  quickSub: "Bốn bước từ một ứng dụng Laravel for Rust hoặc Laravel Go tới trang sản phẩm chạy được.",
  steps: [
    ["Thêm crate", INSTALL],
    ["Cài panel", "cargo run -- tinoleaf:install"],
    ["Sinh resource", "cargo run -- make:tinoleaf-resource Product --generate"],
    ["Tạo người dùng, mở /admin", "cargo run -- make:tinoleaf-user"],
  ] as Array<[string, string]>,
  goSteps: [
    ["Thêm module Go", GO_INSTALL],
    ["Cài panel", "go run . tinoleaf:install"],
    ["Sinh resource", "go run . make:tinoleaf-resource Product --generate"],
    ["Tạo người dùng, mở /admin", "go run . make:tinoleaf-user"],
  ] as Array<[string, string]>,
  ctaTitle: "Resource đầu tiên của bạn.",
  ctaText:
    "Bắt đầu nhanh dẫn bạn từ lúc cài gói tới danh sách sản phẩm tìm được, form có kiểm tra, policy và một test cho cả bản Rust lẫn bản Go.",
  ctaRead: "Đọc tài liệu",
  by: "Tino Group",
  previewNotice: "Tinoleaf 0.1.0 là bản đầu tiên. Kho mã nguồn chưa công khai.",
  homeMetaTitle: "Tinoleaf — Trang quản trị cho Laravel for Rust và Laravel Go",
  homeMetaDesc:
    "Khai báo resource, form, bảng và widget bằng mã Rust hoặc Go có kiểm tra kiểu. Tinoleaf vẽ chúng thành panel React với Tailwind CSS v4.",
  notFoundTitle: "Không tìm thấy trang",
  notFoundText: "Đường dẫn bạn mở không có trên site Tinoleaf.",
  notFoundMetaTitle: "Không tìm thấy trang — Tinoleaf",
  backHome: "Về trang chủ",
  // Docs
  docsNav: "Mục lục tài liệu",
  docsPick: "Trang tài liệu",
  onThisPage: "Trên trang này",
  prev: "Trước",
  next: "Tiếp",
  copyCode: "Sao chép mã",
  stackGroup: "Ngôn ngữ máy chủ",
  previewLabel: "Xem trước",
  showToast: "Hiện thông báo",
  toastTitle: "Đã lưu sản phẩm",
  deleteButton: "Xoá sản phẩm",
  deleteTitle: "Xoá sản phẩm",
  deleteText: "Bánh kem dâu 20 cm sẽ bị xoá khỏi cửa hàng, không hoàn tác được.",
};

type SiteText = { [K in keyof typeof vi]: (typeof vi)[K] };

const en: SiteText = {
  navDocs: "Docs",
  navQuick: "Quickstart",
  menu: "Menu",
  start: "Get started",
  langGroup: "Language",
  themeToggle: "Switch between light and dark",
  badge: "First release",
  h1: "Admin panels for Laravel for Rust and Laravel Go",
  sub: "Declare resources, forms, tables and widgets in typed Rust or Go. Tinoleaf draws them as the same React panel with Tailwind CSS v4, light and dark, and asks for permission on the server before every action.",
  diffLabel: "What sets Tinoleaf apart",
  diffs: ["Vietnamese first, English included", "₫1,250,000 money, 14 Dec 2026 dates", "Search without accents"],
  install: "Install command",
  installRust: "Command to add the Rust crates",
  installGo: "Command to add the Go module",
  copy: "Copy the command",
  codeTitle: "Declare it once; get the list, the form and the access checks.",
  codeSub:
    "The products table of the Shop sample app in Rust or Go: columns, filters, sorting and actions. A wrong field name is caught at compile time; every action asks your policy on the server.",
  codePoints: [
    [
      "Typed columns",
      "Six columns bound to Product fields: name, SKU, category relationship, VND price, stock count and visibility; secondary columns hide on narrow screens.",
    ],
    [
      "Search and filters",
      "Accent-insensitive search on name and SKU, a category relationship filter and a three-state visibility filter.",
    ],
    [
      "Default sorting",
      "Sorted by name ascending by default, with user sorting on name, SKU, price and stock.",
    ],
    [
      "Actions and server policies",
      "Row edit, row delete and bulk delete; every button and write checks your policy on the server first.",
    ],
  ],
  codeExpand: "Show full code",
  codeCollapse: "Collapse",
  codeLines: "lines",
  previewTitle: "The products list Tinoleaf draws",
  featTitle: "What an admin panel needs, built in.",
  featSub:
    "Standard screens need no routes, controllers or React components. Write what makes your app different; Tinoleaf handles the rest.",
  demoTitle: "Live demo",
  demoSub:
    "Two live Shop sample applications sharing the same Tinoleaf interface: one on Laravel for Rust, one on Laravel Go.",
  demoRust: "Demo Laravel for Rust",
  demoGo: "Demo Laravel Go",
  demoAccountLabel: "Demo account",
  demoPasswordLabel: "Password",
  demoCopyEmail: "Copy demo email",
  demoCopyPassword: "Copy demo password",
  demoResetNotice: "Sample data resets every 30 minutes. Do not enter real information.",
  quickTitle: "Quickstart",
  quickSub: "Four steps from a Laravel for Rust or Laravel Go application to a working products page.",
  steps: [
    ["Add the crates", INSTALL],
    ["Install the panel", "cargo run -- tinoleaf:install"],
    ["Generate a resource", "cargo run -- make:tinoleaf-resource Product --generate"],
    ["Create a user, open /admin", "cargo run -- make:tinoleaf-user"],
  ],
  goSteps: [
    ["Add the Go module", GO_INSTALL],
    ["Install the panel", "go run . tinoleaf:install"],
    ["Generate a resource", "go run . make:tinoleaf-resource Product --generate"],
    ["Create a user, open /admin", "go run . make:tinoleaf-user"],
  ],
  ctaTitle: "Your first resource.",
  ctaText:
    "The quickstart takes you from adding the package to a searchable products list, a validated form, a policy and a test in either Rust or Go.",
  ctaRead: "Read the docs",
  by: "Tino Group",
  previewNotice: "Tinoleaf 0.1.0 is the first release. The source repository is not public yet.",
  homeMetaTitle: "Tinoleaf — Admin panels for Laravel for Rust and Laravel Go",
  homeMetaDesc:
    "Declare resources, forms, tables and widgets in typed Rust or Go. Tinoleaf draws them as a React panel with Tailwind CSS v4.",
  notFoundTitle: "Page not found",
  notFoundText: "The path you opened does not exist on the Tinoleaf site.",
  notFoundMetaTitle: "Page not found — Tinoleaf",
  backHome: "Back to home",
  docsNav: "Docs pages",
  docsPick: "Docs page",
  onThisPage: "On this page",
  prev: "Previous",
  next: "Next",
  copyCode: "Copy code",
  stackGroup: "Server language",
  previewLabel: "Preview",
  showToast: "Show a notification",
  toastTitle: "Product saved",
  deleteButton: "Delete product",
  deleteTitle: "Delete product",
  deleteText: "Bánh kem dâu 20 cm will be removed from the shop. This cannot be undone.",
};

export const siteText = (lang: Lang): SiteText => (lang === "en" ? en : vi);

/** Six features of Home, all in 0.1.0. */
export const FEATURES: Array<{
  icon: "layers" | "filter" | "template" | "bars" | "lock" | "server";
  hue: Hue;
  vi: [string, string];
  en: [string, string];
}> = [
  {
    icon: "layers",
    hue: "green",
    vi: ["Resource có kiểu", "Cột và trường gắn với trường của model: sai tên là lỗi biên dịch, không phải trang hỏng."],
    en: ["Typed resources", "Columns and fields point at model fields: a wrong name is a compile error, not a broken page."],
  },
  {
    icon: "filter",
    hue: "blue",
    vi: ["Bảng đủ dùng", "Tìm không dấu, bộ lọc, sắp xếp, phân trang, xoá hàng loạt."],
    en: ["Capable tables", "Accent-insensitive search, filters, sorting, pagination, bulk delete."],
  },
  {
    icon: "template",
    hue: "violet",
    vi: ["Form có kiểm tra", "Chữ, số tiền VND, số, ngày giờ, bật tắt, chọn từ quan hệ; máy chủ kiểm tra mọi lần ghi."],
    en: ["Validated forms", "Text, VND money, numbers, dates, toggles, relationship selects; the server validates every write."],
  },
  {
    icon: "bars",
    hue: "amber",
    vi: ["Dashboard", "Thẻ số liệu có so sánh kỳ trước và bảng bản ghi mới nhất."],
    en: ["Dashboards", "Stat cards compared with the previous period, and a latest-records table."],
  },
  {
    icon: "lock",
    hue: "red",
    vi: ["Mặc định từ chối", "Năm quyền cho mỗi resource, lọc dòng theo người dùng; nút bị ẩn cũng bị máy chủ từ chối."],
    en: ["Deny by default", "Five permissions per resource and rows scoped per user; hidden actions are refused on the server too."],
  },
  {
    icon: "server",
    hue: "teal",
    vi: ["Một tệp chạy", "Renderer nhúng sẵn trong tệp thực thi. Triển khai như mọi ứng dụng Rust hoặc Go."],
    en: ["One binary", "The renderer is embedded in your binary. Deploy like any Rust or Go app."],
  },
];
