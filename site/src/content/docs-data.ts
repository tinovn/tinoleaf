// The ten Docs pages, in English and Vietnamese, about what 0.1.0 does. Rust and Go samples come from
// examples/shop and go/examples/shop at build time through `snippet("<id>")`, `goSnippet("<id>")` and
// `dualSnippet("<id>")`: a missing `// docs:start <id>` fails the build (scripts/extract-snippets.mjs).
// `code` in backticks is drawn as a <code> element.
import { SNIPPETS } from "virtual:shop-snippets";
import type { Text } from "../i18n";

export type Block =
  | { kind: "p"; text: Text }
  | { kind: "h2"; id: string; text: Text }
  | { kind: "list" | "steps"; items: Text[] }
  | { kind: "code"; lang: string; file?: string; code: string }
  | { kind: "tabs"; rust: Block[]; go: Block[] }
  | { kind: "callout"; tone: "info" | "warn"; text: Text }
  | { kind: "table"; head: Text[]; rows: Text[][] }
  | { kind: "cards"; items: Array<{ slug: DocSlug; title: Text; desc: Text }> }
  | {
      kind: "feature";
      items: Array<{ icon: "layers" | "grid" | "lock" | "blocks"; title: Text; desc: Text }>;
    }
  | { kind: "faq"; items: Array<{ q: Text; a: Text }> }
  | { kind: "preview"; preview: "table" | "form" | "stats" | "modal" | "toast" }
  | { kind: "demo" };

export type DocSlug =
  | "installation"
  | "quickstart"
  | "panels"
  | "resources"
  | "forms"
  | "tables"
  | "actions"
  | "widgets"
  | "access"
  | "commands";

export interface DocPage {
  slug: DocSlug;
  title: Text;
  lead: Text;
  blocks: Block[];
}

export const FIRST_DOC: DocSlug = "installation";
const REPO = "https://github.com/tinovn/tinoleaf";
export const INSTALL = `cargo add --git ${REPO} --tag v0.1.0 tinoleaf tinoleaf-react`;
const GO_INSTALL = "GOPRIVATE=github.com/tinovn go get github.com/tinovn/tinoleaf/go@go/v0.1.0";

/** A sample from examples/shop, as a Rust code block. */
export function snippet(id: string): { kind: "code"; lang: "rust"; file: string; code: string } {
  const found = SNIPPETS[id];
  if (!found) throw new Error(`no docs:start ${id} in examples/shop`);
  return { kind: "code", lang: "rust", file: `examples/shop/${found.file}`, code: found.code };
}

/** A sample from go/examples/shop, as a Go code block. */
export function goSnippet(id: string): { kind: "code"; lang: "go"; file: string; code: string } {
  const found = SNIPPETS[`go:${id}`];
  if (!found) throw new Error(`no docs:start ${id} in go/examples/shop`);
  return { kind: "code", lang: "go", file: `go/examples/shop/${found.file}`, code: found.code };
}

/** Paired Rust and Go samples from examples/shop and go/examples/shop with the same id. */
function dualSnippet(id: string): Block {
  return { kind: "tabs", rust: [snippet(id)], go: [goSnippet(id)] };
}

const t = (en: string, vi: string): Text => ({ en, vi });
const p = (en: string, vi: string): Block => ({ kind: "p", text: t(en, vi) });
const h2 = (id: string, en: string, vi: string): Block => ({ kind: "h2", id, text: t(en, vi) });
const info = (en: string, vi: string): Block => ({ kind: "callout", tone: "info", text: t(en, vi) });
const warn = (en: string, vi: string): Block => ({ kind: "callout", tone: "warn", text: t(en, vi) });
const sh = (code: string): Block => ({ kind: "code", lang: "sh", code });
const tabs = (rust: Block[], go: Block[]): Block => ({ kind: "tabs", rust, go });
const list = (...items: Text[]): Block => ({ kind: "list", items });
const table = (head: Text[], ...rows: Text[][]): Block => ({ kind: "table", head, rows });
const same = (s: string): Text => t(s, s);

export const DOC_NAV: Array<{ title: Text; items: DocSlug[] }> = [
  { title: t("Getting started", "Bắt đầu"), items: ["installation", "quickstart"] },
  {
    title: t("Core concepts", "Khái niệm"),
    items: ["panels", "resources", "forms", "tables", "actions", "widgets", "access"],
  },
  { title: t("Reference", "Tra cứu"), items: ["commands"] },
];

export const DOCS: DocPage[] = [
  {
    slug: "installation",
    title: t("Installation", "Cài đặt"),
    lead: t(
      "Add Tinoleaf and its React renderer to a Laravel for Rust or Laravel Go application, register it and open the panel.",
      "Thêm Tinoleaf và renderer React vào ứng dụng Laravel for Rust hoặc Laravel Go, đăng ký rồi mở panel.",
    ),
    blocks: [
      info(
        "Start from an application created with the Laravel for Rust or Laravel Go starter, with its database configured and migrated.",
        "Bắt đầu từ một ứng dụng tạo bằng bộ khởi tạo Laravel for Rust hoặc Laravel Go, đã cấu hình và chạy migration cơ sở dữ liệu.",
      ),
      h2("live-demo", "Live demo", "Xem demo"),
      p(
        "Try both Shop demos before installing: the Rust and Go servers emit the same schema v1 JSON and embed the same renderer.",
        "Thử trực tiếp cả hai bản mẫu Shop trước khi cài đặt: máy chủ Rust và Go phát cùng JSON schema v1 và nhúng chung một renderer.",
      ),
      { kind: "demo" },
      h2("requirements", "Requirements", "Yêu cầu"),
      table(
        [t("Needs", "Cần"), t("Version", "Phiên bản"), t("Notes", "Ghi chú")],
        [
          same("Laravel for Rust"),
          same("0.3"),
          t(
            "The starter application has a `User` model and a session guard but no login page; Tinoleaf brings its own login page",
            "Ứng dụng mẫu có model `User` và guard session nhưng không có trang đăng nhập; Tinoleaf tự có trang đăng nhập",
          ),
        ],
        [same("Rust"), same("1.99+"), t("`rustfmt` for the generators", "Cần `rustfmt` cho các lệnh sinh mã")],
        [
          same("Laravel Go"),
          same("v0.3.0"),
          t(
            "Same starter layout with `models.User` and a session guard; Tinoleaf brings its own login page",
            "Cùng cấu trúc ứng dụng mẫu với `models.User` và guard session; Tinoleaf tự có trang đăng nhập",
          ),
        ],
        [
          same("Go"),
          same("1.27"),
          t(
            "Required for Go 1.27 generic methods such as `Relationship` and formatted generated code",
            "Cần cho phương thức generic của Go 1.27 như `Relationship` và định dạng mã sinh",
          ),
        ],
        [
          t("Database", "Cơ sở dữ liệu"),
          same("SQLite"),
          t(
            "Accent-insensitive Vietnamese search on SQLite; PostgreSQL comes in 0.2.0, then MySQL",
            "Tìm kiếm tiếng Việt không dấu trên SQLite; PostgreSQL có ở 0.2.0, sau đó tới MySQL",
          ),
        ],
        [
          t("Browsers", "Trình duyệt"),
          same("ES2022"),
          t("Current Chrome, Edge, Firefox and Safari", "Chrome, Edge, Firefox và Safari bản hiện tại"),
        ],
      ),
      h2("add-tinoleaf", "Add Tinoleaf", "Thêm Tinoleaf"),
      tabs(
        [
          sh(INSTALL),
          p(
            "`tinoleaf` holds the declarations, the HTTP endpoints and the generators. `tinoleaf-react` embeds the prebuilt renderer in your binary. Keep both on the same tag. `tinoleaf` turns on only the `database` feature of `laravel-rust`; your application keeps choosing its driver, such as `database-sqlite`.",
            "`tinoleaf` chứa phần khai báo, các endpoint HTTP và lệnh sinh mã. `tinoleaf-react` nhúng renderer đã dựng sẵn vào tệp thực thi. Giữ hai crate cùng một tag. `tinoleaf` chỉ bật tính năng `database` của `laravel-rust`; ứng dụng vẫn tự chọn driver, ví dụ `database-sqlite`.",
          ),
        ],
        [
          sh(GO_INSTALL),
          p(
            "While the repository is private, set `GOPRIVATE=github.com/tinovn` when running `go get github.com/tinovn/tinoleaf/go@go/v0.1.0`. The single module `github.com/tinovn/tinoleaf/go` includes the builders, HTTP endpoints, generators and the prebuilt embedded renderer.",
            "Khi kho mã nguồn còn ở chế độ riêng tư, cần đặt `GOPRIVATE=github.com/tinovn` khi chạy `go get github.com/tinovn/tinoleaf/go@go/v0.1.0`. Module duy nhất `github.com/tinovn/tinoleaf/go` đã gồm phần khai báo, các endpoint HTTP, lệnh sinh mã và bộ renderer nhúng sẵn.",
          ),
        ],
      ),
      h2("register-the-provider", "Register Tinoleaf", "Đăng ký Tinoleaf"),
      tabs(
        [
          p(
            "In `src/app.rs`, add the provider with the renderer and your panel. On the very first run, before the next step creates `src/admin/mod.rs`, leave out `.panel(..)`.",
            "Trong `src/app.rs`, thêm provider với renderer và panel của bạn. Ở lần chạy đầu tiên, trước khi bước sau tạo `src/admin/mod.rs`, bỏ `.panel(..)`.",
          ),
          {
            kind: "code",
            lang: "rust",
            file: "src/app.rs",
            code: "use tinoleaf::TinoleafServiceProvider;\nuse tinoleaf_react::React;",
          },
          snippet("provider-registration"),
        ],
        [
          p(
            "In `bootstrap/app.go`, register the Tinoleaf package in `laravel.Options.Packages`. On the very first run, before the next step creates `admin/panel.go`, call `tinoleaf.New()` with no panel.",
            "Trong `bootstrap/app.go`, đăng ký gói Tinoleaf trong `laravel.Options.Packages`. Ở lần chạy đầu tiên, trước khi bước sau tạo `admin/panel.go`, gọi `tinoleaf.New()` chưa truyền panel.",
          ),
          {
            kind: "code",
            lang: "go",
            file: "bootstrap/app.go",
            code: 'import (\n\ttinoleaf "github.com/tinovn/tinoleaf/go"\n\t_ "github.com/tinovn/tinoleaf/go/sqlitefold"\n)',
          },
          goSnippet("provider-registration"),
          p(
            "When your application uses SQLite, keep the blank import `_ \"github.com/tinovn/tinoleaf/go/sqlitefold\"`. It registers the `tinoleaf_fold` SQLite function for fast accent-insensitive Vietnamese search; without it, Tinoleaf falls back to nested `replace()` calls with the same results more slowly. On PostgreSQL or MySQL, search uses plain case-insensitive `LIKE` and logs a warning at boot.",
            "Khi ứng dụng dùng SQLite, giữ dòng import trống `_ \"github.com/tinovn/tinoleaf/go/sqlitefold\"`. Gói con này đăng ký hàm SQLite `tinoleaf_fold` giúp tìm kiếm tiếng Việt không dấu nhanh hơn; nếu không import, Tinoleaf tự dùng các hàm `replace()` lồng nhau cho cùng kết quả nhưng chậm hơn. Trên PostgreSQL hoặc MySQL, tìm kiếm dùng `LIKE` không phân biệt hoa thường và ghi cảnh báo lúc khởi động.",
          ),
        ],
      ),
      h2("install-the-panel", "Install the panel", "Cài panel"),
      tabs(
        [
          sh("cargo run -- tinoleaf:install"),
          p(
            "The command writes the panel in `src/admin/mod.rs`, an access policy in `src/policies/admin.rs`, the `make:tinoleaf-user` command and a panel test, then prints the module lines to add to `src/lib.rs`, `src/console/mod.rs` and `src/app.rs`. Files you already have are never overwritten. `--path` changes where the panel lives (default `/admin`); `--lang en` writes English messages and comments.",
            "Lệnh tạo panel ở `src/admin/mod.rs`, policy truy cập ở `src/policies/admin.rs`, lệnh `make:tinoleaf-user` và một test panel, rồi in các dòng module cần thêm vào `src/lib.rs`, `src/console/mod.rs` và `src/app.rs`. Tệp đã có không bao giờ bị ghi đè. `--path` đổi chỗ của panel (mặc định `/admin`); `--lang en` viết thông báo và chú thích bằng tiếng Anh.",
          ),
        ],
        [
          sh("go run . tinoleaf:install"),
          p(
            "The command writes the panel in `admin/panel.go`, an access policy in `policies/admin.go`, the `make:tinoleaf-user` command and a panel test, then prints the lines to add to `bootstrap/app.go` and your command list. Files you already have are never overwritten. `--path` changes where the panel lives (default `/admin`); `--lang en` writes English messages and comments.",
            "Lệnh tạo panel ở `admin/panel.go`, policy truy cập ở `policies/admin.go`, lệnh `make:tinoleaf-user` và một test panel, rồi in các dòng cần thêm vào `bootstrap/app.go` và danh sách lệnh của ứng dụng. Tệp đã có không bao giờ bị ghi đè. `--path` đổi chỗ của panel (mặc định `/admin`); `--lang en` viết thông báo và chú thích bằng tiếng Anh.",
          ),
        ],
      ),
      h2("choose-who-may-enter", "Choose who may enter", "Chọn ai được vào"),
      p(
        "The panel asks `access` and `login_guard` (in Go: `Access` and `LoginGuard`) at login and on every request. The Shop sample lets in users with admin access whose email is verified:",
        "Panel hỏi `access` và `login_guard` (ở bản Go là `Access` và `LoginGuard`) lúc đăng nhập và ở mọi request. Ứng dụng mẫu Shop cho vào người dùng có quyền quản trị và đã xác minh email:",
      ),
      dualSnippet("admin-policy"),
      warn(
        "When the user model has no admin field, the generated policy lets in only the emails listed in `ADMIN_EMAILS` (in Go: `AdminEmails`), and only once they are verified. Until you add an email, nobody may enter.",
        "Khi model người dùng không có trường quản trị, policy sinh ra chỉ cho vào các email trong `ADMIN_EMAILS` (ở bản Go là `AdminEmails`), và chỉ khi đã xác minh. Chưa thêm email nào thì không ai vào được.",
      ),
      h2("generate-a-resource", "Generate a resource", "Sinh resource"),
      tabs(
        [
          sh("cargo run -- make:tinoleaf-resource Product --generate"),
          p(
            "Generates `src/admin/resources/product.rs` and `src/policies/product.rs` from your model, then prints the lines to register them. Every generated policy permission returns `false` until you edit it; sensitive fields are left out and listed at the top of the file.",
            "Sinh `src/admin/resources/product.rs` và `src/policies/product.rs` từ model rồi in các dòng để đăng ký. Mọi quyền sinh ra trong policy đều từ chối (`false`) cho tới khi bạn sửa; các trường nhạy cảm bị bỏ ra và liệt kê ở đầu tệp.",
          ),
        ],
        [
          sh("go run . make:tinoleaf-resource Product --generate"),
          p(
            "Generates `admin/resources/product.go` and `policies/product.go` from your model, then prints the lines to register them. Every generated policy refuses all access until you edit it; sensitive fields are left out and listed at the top of the file.",
            "Sinh `admin/resources/product.go` và `policies/product.go` từ model rồi in các dòng để đăng ký. Mọi quyền sinh ra trong policy đều từ chối cho tới khi bạn sửa; các trường nhạy cảm bị bỏ ra và liệt kê ở đầu tệp.",
          ),
        ],
      ),
      h2("create-a-user-and-log-in", "Create a user and log in", "Tạo người dùng và đăng nhập"),
      tabs(
        [sh("cargo run -- make:tinoleaf-user\ncargo run")],
        [sh("go run . make:tinoleaf-user\ngo run .")],
      ),
      p(
        "The command asks for a name, an email and a password of at least 12 characters. Open `/admin`: it shows the login page, then the dashboard.",
        "Lệnh hỏi tên, email và mật khẩu ít nhất 12 ký tự. Mở `/admin`: panel hiện trang đăng nhập, rồi tới dashboard.",
      ),
      h2("go-differences", "Differences in the Go version", "Khác biệt của bản Go"),
      p(
        "The Go module lives in the same repository (`github.com/tinovn/tinoleaf/go`), emits the same `schema/v1` JSON and embeds the same prebuilt renderer (`dist/`), with a Go API matching Rust:",
        "Bản Go nằm cùng kho mã nguồn (`github.com/tinovn/tinoleaf/go`), phát cùng JSON `schema/v1` và nhúng cùng bộ renderer dựng sẵn (`dist/`), với API viết theo phong cách Go tương ứng bản Rust:",
      ),
      list(
        t(
          "Abilities are `auth.Ability[U]` functions (`func(*M) auth.Ability[U]` for per-record checks), matching Laravel Go policies; leaving out `Query` or any of the five permissions fails `laravel.New` at boot.",
          "Quyền là hàm `auth.Ability[U]` (theo bản ghi: `func(*M) auth.Ability[U]`), đúng kiểu policy của Laravel Go; thiếu `Query` hoặc một trong năm quyền thì `laravel.New` báo lỗi lúc khởi động.",
        ),
        t(
          "Columns and fields take struct field pointers (`&p.Name`) resolved through `db.Fields`, checked at compile time (`NewMoneyColumn` accepts only integers, `NewToggleColumn` only `bool`, `NewDateColumn` picks date or datetime from `date.Date` or `time.Time`). Relationships use Go 1.27 generic `Relationship` methods.",
          "Cột và trường nhận con trỏ trường của struct (`&p.Name`) đọc qua `db.Fields`, kiểm tra kiểu lúc biên dịch (`NewMoneyColumn` chỉ nhận số nguyên, `NewToggleColumn` chỉ nhận `bool`, `NewDateColumn` chọn ngày hoặc ngày giờ theo `date.Date` hay `time.Time`). Quan hệ dùng phương thức generic `Relationship` của Go 1.27.",
        ),
        t(
          "Record keys are always strings in JSON in both versions; the Go version parses integer keys strictly (`012`, `12.0` and `+12` return `404`) and keeps string keys unchanged.",
          "Khoá bản ghi luôn là chuỗi trong JSON ở cả hai phiên bản; bản Go kiểm tra chặt khoá số nguyên (`012`, `12.0` và `+12` trả `404`) và giữ nguyên khoá chuỗi.",
        ),
        t(
          "Importing `_ \"github.com/tinovn/tinoleaf/go/sqlitefold\"` registers the `tinoleaf_fold` SQLite function on `modernc.org/sqlite`; the core module does not import SQLite and falls back to nested `replace()` calls like Rust when `sqlitefold` is not imported.",
          "Import `_ \"github.com/tinovn/tinoleaf/go/sqlitefold\"` đăng ký hàm SQLite `tinoleaf_fold` với `modernc.org/sqlite`; lõi không import SQLite và tự dùng `replace()` lồng như bản Rust khi không import `sqlitefold`.",
        ),
        t(
          "Sign-in checks `auth.Validate`, `Access` and `LoginGuard` before calling `auth.Login`, using atomic `rate.Attempt` limits; panel routes strip Inertia via `.Without(inertia.Middleware{}).JSON()`. Boot errors are in English like Rust while panel text defaults to Vietnamese.",
          "Đăng nhập kiểm `auth.Validate`, `Access` và `LoginGuard` trước khi gọi `auth.Login` cùng bộ đếm `rate.Attempt`; nhóm route panel bỏ middleware Inertia bằng `.Without(inertia.Middleware{}).JSON()`. Thông báo lỗi lúc khởi động bằng tiếng Anh như bản Rust, còn chữ giao diện mặc định vẫn là tiếng Việt.",
        ),
      ),
      h2("when-the-app-does-not-start", "When the app does not start", "Khi ứng dụng không khởi động"),
      {
        kind: "faq",
        items: [
          {
            q: t("The app stops at boot with a panel error", "Ứng dụng dừng lúc khởi động vì lỗi panel"),
            a: t(
              "`Panel::check` in Rust (and `tinoleaf.New` in Go) runs at boot and names what is wrong: missing access check, two resources for one model, a relationship column marked sortable or searchable, or a relationship whose target model has no resource in the panel. Fix the declaration it names.",
              "`Panel::check` ở bản Rust (và `tinoleaf.New` ở bản Go) chạy lúc khởi động và nêu đúng chỗ sai: thiếu quyền truy cập, hai resource cho một model, cột quan hệ đặt sắp xếp hay tìm kiếm, hoặc quan hệ mà model đích chưa có resource trong panel. Sửa khai báo được nêu.",
            ),
          },
          {
            q: t("The build fails on the schema version", "Biên dịch lỗi vì phiên bản schema"),
            a: t(
              "In Rust, `tinoleaf` and `tinoleaf-react` are on different tags; the schema version is checked at compile time. Put both on the same tag and run `cargo update -p tinoleaf -p tinoleaf-react`. In Go, the renderer is embedded inside `github.com/tinovn/tinoleaf/go` and checked against `SchemaVersion` at boot.",
              "Ở bản Rust, `tinoleaf` và `tinoleaf-react` khác tag; phiên bản schema được kiểm lúc biên dịch. Đặt cả hai cùng một tag rồi chạy `cargo update -p tinoleaf -p tinoleaf-react`. Ở bản Go, renderer nằm sẵn trong `github.com/tinovn/tinoleaf/go` và được kiểm khớp `SchemaVersion` lúc khởi động.",
            ),
          },
        ],
      },
      {
        kind: "cards",
        items: [
          { slug: "quickstart", title: t("Quickstart", "Bắt đầu nhanh"), desc: t("Build a products resource.", "Dựng resource sản phẩm.") },
          { slug: "access", title: t("Users and access", "Người dùng và quyền"), desc: t("Who may enter, and what they may do.", "Ai được vào, và được làm gì.") },
        ],
      },
    ],
  },
  {
    slug: "quickstart",
    title: t("Quickstart", "Bắt đầu nhanh"),
    lead: t(
      "Build a products resource with a searchable list, a validated form, a policy and a test, as in the Rust and Go Shop samples.",
      "Dựng resource sản phẩm có danh sách tìm được, form có kiểm tra, policy và một test, như ứng dụng mẫu Shop bản Rust và bản Go.",
    ),
    blocks: [
      h2("generate", "Generate the resource", "Sinh resource"),
      tabs(
        [
          sh("cargo run -- make:tinoleaf-resource Product --generate"),
          p(
            "`--generate` reads `src/models/product.rs` and fills the table, the form and the input structs from the model's fields. It writes `src/admin/resources/product.rs` and `src/policies/product.rs`, then prints the lines to register them. Fields it leaves out, such as passwords or `is_admin`, are listed at the top of the file with the reason.",
            "`--generate` đọc `src/models/product.rs` rồi điền bảng, form và struct input từ các trường của model. Lệnh tạo `src/admin/resources/product.rs` và `src/policies/product.rs`, rồi in các dòng để đăng ký. Trường bị bỏ ra, như mật khẩu hay `is_admin`, được liệt kê ở đầu tệp kèm lý do.",
          ),
        ],
        [
          sh("go run . make:tinoleaf-resource Product --generate"),
          p(
            "`--generate` reads `models/product.go` and fills the table, the form and the input structs from the model's fields. It writes `admin/resources/product.go` and `policies/product.go`, then prints the lines to register them. Fields it leaves out, such as passwords or `IsAdmin`, are listed at the top of the file with the reason.",
            "`--generate` đọc `models/product.go` rồi điền bảng, form và struct input từ các trường của model. Lệnh tạo `admin/resources/product.go` và `policies/product.go`, rồi in các dòng để đăng ký. Trường bị bỏ ra, như mật khẩu hay `IsAdmin`, được liệt kê ở đầu tệp kèm lý do.",
          ),
        ],
      ),
      h2("register", "Register it in the panel", "Đăng ký vào panel"),
      dualSnippet("panel"),
      h2("allow", "Allow what users may do", "Cho phép người dùng làm gì"),
      p(
        "Every generated permission denies access by default (`false` in Rust, `auth.Deny` in Go), so the new page is closed until you edit the policy:",
        "Mọi quyền sinh ra đều mặc định từ chối (`false` ở bản Rust, `auth.Deny` ở bản Go), nên trang mới đóng cho tới khi bạn sửa policy:",
      ),
      dualSnippet("product-policy"),
      h2("shape", "Shape the list and the form", "Chỉnh danh sách và form"),
      p(
        "Labels, columns, filters and form sections are plain Rust or Go. This is the Shop's product table:",
        "Nhãn, cột, bộ lọc và khối form đều là mã Rust hoặc Go thường. Đây là bảng sản phẩm của Shop:",
      ),
      dualSnippet("product-table"),
      { kind: "preview", preview: "table" },
      h2("test", "Test it", "Viết test"),
      p(
        "The panel's endpoints are ordinary routes, so your test client (`#[laravel::test]` in Rust, `laraveltest` in Go) drives them with a logged-in user and checks the answers against schema v1:",
        "Các endpoint của panel là route thường, nên bộ test (`#[laravel::test]` ở bản Rust, `laraveltest` ở bản Go) gọi chúng với một người dùng đã đăng nhập và đối chiếu câu trả lời với schema v1:",
      ),
      dualSnippet("products-test"),
      {
        kind: "cards",
        items: [
          { slug: "resources", title: t("Resources", "Resource"), desc: t("Everything a resource declares.", "Mọi thứ một resource khai báo.") },
          { slug: "tables", title: t("Tables", "Bảng"), desc: t("Columns, filters, search and sorting.", "Cột, bộ lọc, tìm kiếm và sắp xếp.") },
        ],
      },
    ],
  },
  {
    slug: "panels",
    title: t("Panels", "Panel"),
    lead: t(
      "A panel is the admin area at one path: its brand, language, menu, resources and dashboard.",
      "Panel là khu quản trị ở một đường dẫn: thương hiệu, ngôn ngữ, menu, resource và dashboard.",
    ),
    blocks: [
      snippet("panel"),
      h2("options", "Options", "Tuỳ chọn"),
      table(
        [t("Method", "Hàm"), t("What it sets", "Đặt gì")],
        [same("`make(id)`"), t("The panel's id; one panel per user type", "Id của panel; mỗi kiểu người dùng một panel")],
        [same("`path`"), t("Where it lives, such as `/admin`", "Đường dẫn, ví dụ `/admin`")],
        [
          same("`asset_prefix`"),
          t(
            "Optional subpath prepended to `/vendor/tinoleaf/` asset URLs in the HTML shell when a reverse proxy strips it (Go: `AssetPrefix`)",
            "Tiền tố tuỳ chọn ghép vào URL `/vendor/tinoleaf/` trong khung HTML khi reverse proxy bỏ nó đi (Go: `AssetPrefix`)",
          ),
        ],
        [same("`brand`"), t("Name in the menu and the page title", "Tên trên menu và tiêu đề trang")],
        [
          same("`logo_url`"),
          t(
            "Your logo, from the same origin (the panel's CSP allows images only from itself); otherwise the Tinoleaf leaf",
            "Logo của bạn, cùng nguồn với ứng dụng (CSP của panel chỉ cho ảnh từ chính nó); không thì dùng chiếc lá Tinoleaf",
          ),
        ],
        [same("`locale`"), t("`Locale::Vi` (default) or `Locale::En`", "`Locale::Vi` (mặc định) hoặc `Locale::En`")],
        [same("`timezone`"), t("Shown dates and widget periods; default `Asia/Ho_Chi_Minh`", "Ngày hiển thị và kỳ của widget; mặc định `Asia/Ho_Chi_Minh`")],
        [same("`access`, `login_guard`"), t("Who may enter (see Users and access)", "Ai được vào (xem Người dùng và quyền)")],
        [same("`navigation_group`"), t("Starts a menu group; the resources after it go in it", "Mở một nhóm menu; các resource sau nó vào nhóm đó")],
        [same("`resource::<R>()`"), t("Adds a resource page", "Thêm trang của một resource")],
        [same("`widget`"), t("Adds a dashboard widget", "Thêm widget vào dashboard")],
      ),
      h2("languages", "Languages and money", "Ngôn ngữ và tiền"),
      p(
        "The panel speaks Vietnamese first and English as well; each user can switch, and the choice is kept in the browser. Money is VND by default: `390.000 đ` in Vietnamese, `₫390,000` in English. Search ignores Vietnamese accents: `banh kem` finds `Bánh kem dâu`.",
        "Panel nói tiếng Việt trước, có tiếng Anh; mỗi người dùng tự đổi được, lựa chọn lưu trong trình duyệt. Tiền mặc định là VND: `390.000 đ` khi tiếng Việt, `₫390,000` khi tiếng Anh. Tìm kiếm bỏ qua dấu tiếng Việt: gõ `banh kem` ra `Bánh kem dâu`.",
      ),
      h2("subpath", "Running a panel under a subpath", "Chạy panel dưới đường dẫn con"),
      p(
        "To serve a panel under a subpath such as `/rust/admin` or `/go/admin` behind a reverse proxy, set both `path` and `asset_prefix` (in Go: `Path` and `AssetPrefix`). The proxy forwards the panel path unchanged to the application and strips the prefix before forwarding `/vendor/tinoleaf/` asset requests, while the application keeps serving the renderer bundle at `/vendor/tinoleaf/`.",
        "Để chạy panel dưới đường dẫn con như `/rust/admin` hoặc `/go/admin` sau reverse proxy, đặt cả `path` và `asset_prefix` (ở bản Go là `Path` và `AssetPrefix`). Proxy chuyển nguyên đường dẫn của panel vào ứng dụng và bỏ tiền tố khi chuyển các tệp giao diện tới `/vendor/tinoleaf/`, trong khi ứng dụng vẫn phục vụ bundle ở `/vendor/tinoleaf/`.",
      ),
      tabs(
        [
          {
            kind: "code",
            lang: "rust",
            code: 'Panel::make("admin")\n    .path("/rust/admin")\n    .asset_prefix("/rust")',
          },
        ],
        [
          {
            kind: "code",
            lang: "go",
            code: 'tinoleaf.NewPanel[models.User]("admin").\n\tPath("/go/admin").\n\tAssetPrefix("/go")',
          },
        ],
      ),
      p(
        "When several applications share one domain, isolate their cookies per subpath with `SESSION_PATH` (for example `/rust` or `/go`) and a distinct `SESSION_COOKIE` name; both Laravel for Rust and Laravel Go scope `XSRF-TOKEN` to `SESSION_PATH` as well.",
        "Khi nhiều ứng dụng dùng chung một tên miền, tách cookie theo từng đường dẫn con bằng `SESSION_PATH` (ví dụ `/rust` hoặc `/go`) và đặt `SESSION_COOKIE` riêng; cả Laravel for Rust và Laravel Go đều đặt cookie `XSRF-TOKEN` theo `SESSION_PATH`.",
      ),
      h2("checked-at-boot", "Checked at boot", "Kiểm lúc khởi động"),
      p(
        "`Panel::check` runs when the app boots and stops it with a clear message when a declaration cannot work: two resources with one slug or one model, a relationship column marked sortable or searchable, a relationship to a model without a resource, a `per_page` other than 10, 25, 50 or 100. Two panels for one user type also stop the app.",
        "`Panel::check` chạy lúc ứng dụng khởi động và dừng nó với thông báo rõ khi một khai báo không chạy được: hai resource cùng slug hay cùng model, cột quan hệ đặt sắp xếp hay tìm kiếm, quan hệ tới model chưa có resource, `per_page` khác 10, 25, 50 hay 100. Hai panel cho cùng một kiểu người dùng cũng dừng ứng dụng.",
      ),
    ],
  },
  {
    slug: "resources",
    title: t("Resources", "Resource"),
    lead: t(
      "A resource turns a model into a list, a create form and an edit form, with the permissions and the records each user may reach.",
      "Resource biến một model thành trang danh sách, form tạo và form sửa, kèm quyền và phạm vi bản ghi của từng người dùng.",
    ),
    blocks: [
      p(
        "It implements the `Resource` trait: the model, the user type, the two input structs, a slug and an icon, labels, the table, the form, `query(user)`, five permissions and the three writes. The whole product resource of the Shop:",
        "Resource cài trait `Resource`: model, kiểu người dùng, hai struct input, slug và icon, nhãn, bảng, form, `query(user)`, năm quyền và ba thao tác ghi. Toàn bộ resource sản phẩm của Shop:",
      ),
      snippet("product-resource"),
      h2("records-a-user-may-reach", "Records a user may reach", "Bản ghi người dùng được chạm tới"),
      p(
        "`query(user)` is the only way Tinoleaf loads records: the list, a record by key, bulk delete, table widgets, relationship titles and option lists. A record outside it answers `404`, as if it did not exist.",
        "`query(user)` là đường duy nhất Tinoleaf lấy bản ghi: danh sách, bản ghi theo khoá, xoá hàng loạt, widget bảng, tiêu đề quan hệ và danh sách lựa chọn. Bản ghi ngoài phạm vi trả `404`, như không tồn tại.",
      ),
      snippet("product-access"),
      list(
        t(
          "`can_view` opens one record. It does not hide records from the list: filter them out in `query(user)`.",
          "`can_view` cho mở một bản ghi. Nó không ẩn bản ghi khỏi danh sách: muốn ẩn thì lọc trong `query(user)`.",
        ),
        t(
          "A relationship value on a write must be a record the user may list in the related resource; otherwise the field gets an error.",
          "Giá trị quan hệ khi ghi phải là bản ghi người dùng được liệt kê ở resource đích; không thì trường đó báo lỗi.",
        ),
        t(
          "After a create or an update the record must still be inside `query(user)`; otherwise the write is rolled back with `403`.",
          "Sau khi tạo hay sửa, bản ghi phải còn trong `query(user)`; không thì lần ghi bị huỷ với `403`.",
        ),
      ),
      h2("inputs", "What a write may change", "Lần ghi được đổi gì"),
      p(
        "Creates and updates go through typed input structs with `#[laravel::input(fills = ..)]` and `#[validate(..)]`, so fields you did not declare cannot be written. In the update input, `Sometimes<T>` keeps a field that was not sent.",
        "Tạo và sửa đi qua struct input có kiểu với `#[laravel::input(fills = ..)]` và `#[validate(..)]`, nên trường không khai báo thì không ghi được. Trong input sửa, `Sometimes<T>` giữ nguyên trường không gửi lên.",
      ),
      snippet("product-input"),
      h2("menu-badge", "A count next to the menu item", "Số đếm cạnh mục menu"),
      p(
        "`navigation_badge(user)` returns a number shown next to the resource in the menu, such as new orders. It is read on every page load; when it fails, the error is reported and the number is left out.",
        "`navigation_badge(user)` trả một số hiện cạnh resource trên menu, ví dụ số đơn mới. Số được đọc mỗi lần tải trang; khi lỗi, lỗi được báo lại và số bị bỏ qua.",
      ),
    ],
  },
  {
    slug: "forms",
    title: t("Forms", "Form"),
    lead: t(
      "The create and edit pages draw the form you declare; the server validates the input struct on every write.",
      "Trang tạo và trang sửa vẽ form bạn khai báo; máy chủ kiểm struct input ở mọi lần ghi.",
    ),
    blocks: [
      snippet("product-form"),
      { kind: "preview", preview: "form" },
      h2("sections", "Sections", "Khối"),
      p(
        "`Section::make(title)` groups fields; `.columns(2)` lays them out in two columns, `.description(..)` adds a line under the title and `.aside()` puts the section in the side column on wide screens.",
        "`Section::make(title)` gom các trường; `.columns(2)` xếp chúng thành hai cột, `.description(..)` thêm một dòng dưới tiêu đề và `.aside()` đặt khối vào cột bên trên màn hình rộng.",
      ),
      h2("fields", "Fields", "Trường"),
      table(
        [t("Field", "Trường"), t("For", "Dùng cho"), t("Options", "Tuỳ chọn")],
        [same("`TextInput`"), t("Text", "Chữ"), same("`email`, `tel`, `url`, `mono`, `max_length`")],
        [same("`Textarea`"), t("Long text", "Chữ dài"), same("`rows`, `max_length`")],
        [same("`MoneyInput`"), t("Money in the smallest unit (VND)", "Tiền theo đơn vị nhỏ nhất (VND)"), same("`currency`, `decimals`, `min`, `max`")],
        [same("`NumberInput`"), t("Numbers", "Số"), same("`min`, `max`, `step`, `suffix`")],
        [same("`Toggle`"), t("Yes or no", "Có hoặc không"), same("`default`")],
        [same("`Select`"), t("Fixed options or a relationship", "Lựa chọn cố định hoặc quan hệ"), same("`options`, `relationship`, `searchable`")],
        [same("`DatePicker`, `DateTimePicker`"), t("Dates and times", "Ngày, ngày giờ"), same("`default`")],
      ),
      p(
        "Every field also takes `label`, `hint`, `placeholder`, `required`, `disabled` and `column_span_full`.",
        "Mọi trường đều có thêm `label`, `hint`, `placeholder`, `required`, `disabled` và `column_span_full`.",
      ),
      h2("validation", "Validation", "Kiểm tra"),
      p(
        "Rules live on the input struct, not on the field, so they hold for every client. Errors come back on the field, in the panel's language. An update sends only the fields that changed.",
        "Luật kiểm tra nằm ở struct input, không ở trường, nên áp cho mọi client. Lỗi trả về ngay trên trường, theo ngôn ngữ của panel. Lần sửa chỉ gửi các trường đã đổi.",
      ),
    ],
  },
  {
    slug: "tables",
    title: t("Tables", "Bảng"),
    lead: t(
      "The list page: columns, search, filters, sorting, pagination and the actions of each row.",
      "Trang danh sách: cột, tìm kiếm, bộ lọc, sắp xếp, phân trang và action của từng dòng.",
    ),
    blocks: [
      snippet("product-table"),
      { kind: "preview", preview: "table" },
      h2("columns", "Columns", "Cột"),
      table(
        [t("Column", "Cột"), t("Shows", "Hiện"), t("Options", "Tuỳ chọn")],
        [same("`TextColumn`"), t("Text, or the title of a related record", "Chữ, hoặc tiêu đề bản ghi liên quan"), same("`relationship`, `description`, `mono`, `copyable`")],
        [same("`MoneyColumn`"), t("Money", "Tiền"), same("`currency`, `decimals`")],
        [same("`NumberColumn`"), t("Numbers", "Số"), same("`decimals`, `suffix`")],
        [same("`BadgeColumn`"), t("A value as a coloured badge", "Giá trị dạng nhãn màu"), same("`option(value, label, color)`")],
        [same("`ToggleColumn`"), t("Yes or no, read only", "Có hoặc không, chỉ xem"), same("—")],
        [same("`DateColumn`"), t("A date, or a date and time", "Ngày, hoặc ngày giờ"), same("—")],
      ),
      p(
        "Every column takes `label`, `sortable`, `searchable` (text columns) and `hide_below(Breakpoint::Md)` for narrow screens.",
        "Mọi cột đều có `label`, `sortable`, `searchable` (cột chữ) và `hide_below(Breakpoint::Md)` cho màn hình hẹp.",
      ),
      h2("search", "Search", "Tìm kiếm"),
      p(
        "The search box looks in the `searchable` columns of the model itself. On SQLite it ignores case and Vietnamese accents. Queries are capped at 100 characters.",
        "Ô tìm kiếm tìm trong các cột `searchable` của chính model. Trên SQLite, tìm bỏ qua hoa thường và dấu tiếng Việt. Từ khoá tối đa 100 ký tự.",
      ),
      h2("filters", "Filters", "Bộ lọc"),
      list(
        t(
          "`SelectFilter`: fixed `options` or a `relationship`; `.chips()` shows them as chips above the table.",
          "`SelectFilter`: lựa chọn cố định (`options`) hoặc theo quan hệ (`relationship`); `.chips()` hiện thành nút chọn trên bảng.",
        ),
        t(
          "`TernaryFilter`: yes, no or all, with your own `true_label` and `false_label`.",
          "`TernaryFilter`: có, không hoặc tất cả, với nhãn riêng `true_label` và `false_label`.",
        ),
      ),
      h2("sorting-and-pages", "Sorting and pages", "Sắp xếp và phân trang"),
      p(
        "`default_sort(column, direction)` sets the first order; users sort by any `sortable` column. Pages hold 10, 25, 50 or 100 rows; `per_page` picks the default. `empty_state` sets what an empty list says.",
        "`default_sort(column, direction)` đặt thứ tự ban đầu; người dùng sắp theo mọi cột `sortable`. Mỗi trang 10, 25, 50 hoặc 100 dòng; `per_page` chọn số mặc định. `empty_state` đặt chữ khi danh sách trống.",
      ),
    ],
  },
  {
    slug: "actions",
    title: t("Actions", "Action"),
    lead: t(
      "Edit, delete and bulk delete, each checked against your permissions on the server.",
      "Sửa, xoá và xoá hàng loạt, mỗi thao tác đều được kiểm quyền trên máy chủ.",
    ),
    blocks: [
      table(
        [t("Action", "Action"), t("Where", "Ở đâu"), t("Asks", "Hỏi quyền")],
        [same("`EditAction`"), t("Each row", "Mỗi dòng"), same("`can_update`")],
        [same("`DeleteAction`"), t("Each row, after a confirmation", "Mỗi dòng, sau khi xác nhận"), same("`can_delete`")],
        [same("`BulkDeleteAction`"), t("Selected rows, after a confirmation", "Các dòng đã chọn, sau khi xác nhận"), same("`can_delete`")],
      ),
      { kind: "preview", preview: "modal" },
      h2("per-row", "Allowed per row", "Quyền theo từng dòng"),
      p(
        "Each row carries what the user may do with it, so a button the user may not use is not shown. The server asks the same permission again before it writes.",
        "Mỗi dòng mang theo việc người dùng được làm với nó, nên nút không được dùng thì không hiện. Máy chủ hỏi lại đúng quyền đó trước khi ghi.",
      ),
      h2("bulk-delete", "Bulk delete", "Xoá hàng loạt"),
      p(
        "Bulk delete takes up to 100 records at once and loads them through `query(user)`. Records the user may not delete are skipped, and the notification says how many. The rest are deleted in one transaction: a failure part way, such as a foreign key, rolls back the whole batch.",
        "Xoá hàng loạt nhận tối đa 100 bản ghi một lần và lấy chúng qua `query(user)`. Bản ghi người dùng không được xoá thì bỏ qua, thông báo cho biết bao nhiêu bản ghi bị bỏ qua. Phần còn lại xoá trong một transaction: lỗi giữa chừng, ví dụ khoá ngoại, thì cả lượt được quay lui.",
      ),
      { kind: "preview", preview: "toast" },
      info(
        "Custom actions, with or without a form, come in 0.2.0.",
        "Action tuỳ chỉnh, có hoặc không có form, có ở 0.2.0.",
      ),
    ],
  },
  {
    slug: "widgets",
    title: t("Widgets", "Widget"),
    lead: t(
      "The dashboard shows stat cards and tables of the latest records.",
      "Dashboard hiện thẻ số liệu và bảng các bản ghi mới nhất.",
    ),
    blocks: [
      { kind: "preview", preview: "stats" },
      snippet("dashboard-widgets"),
      h2("stats", "Stat cards", "Thẻ số liệu"),
      p(
        "`StatsWidget::make(id)` holds cards made with `Stat::money`, `Stat::number` or `Stat::percent`. Each card reads its value in an async function that gets the user and the panel's time zone, and can add a trend, a badge and a description.",
        "`StatsWidget::make(id)` chứa các thẻ tạo bằng `Stat::money`, `Stat::number` hoặc `Stat::percent`. Mỗi thẻ đọc giá trị trong một hàm async nhận người dùng và múi giờ của panel, và có thể thêm xu hướng, nhãn và mô tả.",
      ),
      warn(
        "A stats widget runs your own queries, so it does not go through any resource's `query(user)`. Gate it with `can_view`, and scope the numbers yourself.",
        "Widget số liệu chạy truy vấn của chính bạn, nên không đi qua `query(user)` của resource nào. Chặn bằng `can_view`, và tự giới hạn số liệu theo người dùng.",
      ),
      h2("latest-records", "Latest records", "Bản ghi mới nhất"),
      p(
        "`TableWidget::<R>::latest(id, n)` shows the last `n` records of a resource, through its `query(user)` and `can_view_any`, with the columns you pick.",
        "`TableWidget::<R>::latest(id, n)` hiện `n` bản ghi mới nhất của một resource, qua `query(user)` và `can_view_any` của nó, với các cột bạn chọn.",
      ),
      info("Chart widgets come in 0.2.0.", "Widget biểu đồ có ở 0.2.0."),
    ],
  },
  {
    slug: "access",
    title: t("Users and access", "Người dùng và quyền"),
    lead: t(
      "Who may enter the panel, what each user may do there, and how the login page protects itself.",
      "Ai được vào panel, mỗi người được làm gì trong đó, và trang đăng nhập tự bảo vệ ra sao.",
    ),
    blocks: [
      h2("entering", "Entering the panel", "Vào panel"),
      snippet("admin-policy"),
      p(
        "`access` decides who may use the panel; `login_guard` can refuse an account, such as one not verified or locked. Both are asked at login and on every request, so locking an account also ends its open sessions.",
        "`access` quyết định ai được dùng panel; `login_guard` từ chối một tài khoản, ví dụ chưa xác minh hay bị khoá. Cả hai được hỏi lúc đăng nhập và ở mọi request, nên khoá tài khoản là chặn luôn các phiên đang mở.",
      ),
      h2("permissions", "Permissions", "Quyền"),
      p(
        "Each resource answers five questions: `can_view_any`, `can_view`, `can_create`, `can_update`, `can_delete`. There is no default that allows: generated policies return `false` until you edit them. Permission is checked before any data is read or any input is validated.",
        "Mỗi resource trả lời năm câu hỏi: `can_view_any`, `can_view`, `can_create`, `can_update`, `can_delete`. Không có mặc định cho phép: policy sinh ra trả `false` cho tới khi bạn sửa. Quyền được kiểm trước khi đọc dữ liệu hay kiểm tra input.",
      ),
      h2("login-page", "The login page", "Trang đăng nhập"),
      list(
        t(
          "Every failure gives the same answer, so it does not tell whether an email exists.",
          "Mọi lần sai đều nhận cùng một câu trả lời, nên không lộ email nào có thật.",
        ),
        t(
          "Attempts are limited per email and IP together (5 in 15 minutes), per IP (20 in 15 minutes, IPv6 by `/64`) and per email from any IP (50 in an hour). Someone who only knows an admin's email cannot lock that admin out.",
          "Số lần thử bị giới hạn theo email và IP cùng lúc (5 lần trong 15 phút), theo IP (20 lần trong 15 phút, IPv6 theo `/64`) và theo email từ mọi IP (50 lần trong một giờ). Người chỉ biết email quản trị không khoá được tài khoản đó.",
        ),
        t(
          "The session id changes after a successful login.",
          "Mã phiên đổi sau khi đăng nhập thành công.",
        ),
      ),
      warn(
        "The panel's login page does not know your app's own login rules, such as a captcha, two-factor authentication or IP allow lists. Behind a reverse proxy, configure the trusted proxies, or every request shares the proxy's IP. Counters live in the app's default cache: with several processes, use a shared store such as `database` or `redis`.",
        "Trang đăng nhập của panel không biết luật đăng nhập riêng của ứng dụng, như captcha, xác thực hai bước hay danh sách IP được phép. Sau reverse proxy, hãy cấu hình proxy tin cậy, không thì mọi request chung một IP của proxy. Bộ đếm nằm trong cache mặc định của ứng dụng: chạy nhiều tiến trình thì dùng store dùng chung như `database` hay `redis`.",
      ),
      h2("headers", "Security headers", "Header bảo mật"),
      p(
        "Every response under the panel's path, errors included, carries a Content Security Policy that allows only the app's own origin and no framing, plus `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin` and `Cache-Control: no-store`. A logo set with `logo_url` must come from the same origin.",
        "Mọi phản hồi dưới đường dẫn panel, kể cả lỗi, đều có Content Security Policy chỉ cho nguồn của chính ứng dụng và cấm nhúng khung, cùng `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin` và `Cache-Control: no-store`. Logo đặt bằng `logo_url` phải cùng nguồn.",
      ),
    ],
  },
  {
    slug: "commands",
    title: t("Commands", "Lệnh"),
    lead: t(
      "Three commands set up a panel, generate resources and create users. Everything they generate denies by default.",
      "Ba lệnh dựng panel, sinh resource và tạo người dùng. Mọi thứ chúng sinh ra đều mặc định từ chối.",
    ),
    blocks: [
      h2("install", "tinoleaf:install", "tinoleaf:install"),
      sh("cargo run -- tinoleaf:install --path /admin --lang vi"),
      p(
        "Writes the panel, the access policy, the `make:tinoleaf-user` command and a panel test, and prints the lines to register them. It never overwrites a file.",
        "Tạo panel, policy truy cập, lệnh `make:tinoleaf-user` và một test panel, rồi in các dòng để đăng ký. Lệnh không bao giờ ghi đè tệp.",
      ),
      h2("make-resource", "make:tinoleaf-resource", "make:tinoleaf-resource"),
      sh("cargo run -- make:tinoleaf-resource Product --generate"),
      p(
        "Writes a resource and a policy for a model. With `--generate` it fills the table, the form and the inputs from the model's fields: text, money, numbers, dates, toggles and `#[belongs_to]` relationships. Every permission of the policy returns `false`.",
        "Tạo resource và policy cho một model. Có `--generate` thì điền bảng, form và input từ các trường của model: chữ, tiền, số, ngày, bật tắt và quan hệ `#[belongs_to]`. Mọi quyền của policy đều trả `false`.",
      ),
      p(
        "Some fields are never generated, so they cannot be read or written from the panel by mistake. They are listed at the top of the file with the reason; add one by hand only when you are sure:",
        "Một số trường không bao giờ được sinh, để không bị đọc hay ghi nhầm từ panel. Chúng được liệt kê ở đầu tệp kèm lý do; chỉ thêm tay khi chắc chắn:",
      ),
      table(
        [t("Kind", "Loại"), t("Examples", "Ví dụ")],
        [t("Credentials", "Thông tin đăng nhập"), same("`password`, `remember_token`, `api_key`, `two_factor_secret`, `otp`")],
        [t("What grants access", "Thứ cấp quyền"), same("`is_admin`, `role_id`, `permissions`, `owner_id`, `email_verified_at`, `is_locked`")],
        [t("Money the user holds", "Tiền người dùng có"), same("`balance`, `wallet_balance`, `credits`, `salary`")],
        [t("Personal data", "Dữ liệu cá nhân"), same("`national_id`, `passport_number`, `card_number`, `cvv`, `bank_account`")],
        [t("Set by the app", "Ứng dụng tự đặt"), same("`id`, `created_at`, `updated_at`, `#[serde(skip)]` fields")],
      ),
      p(
        "Names are matched by word, in snake case and camel case, so `isAdmin`, `superadmin` and `accessToken` stay out too.",
        "Tên được so theo từng từ, cả snake case lẫn camel case, nên `isAdmin`, `superadmin` và `accessToken` cũng bị bỏ.",
      ),
      h2("make-user", "make:tinoleaf-user", "make:tinoleaf-user"),
      sh("cargo run -- make:tinoleaf-user"),
      p(
        "Generated by `tinoleaf:install` into your app. It asks for a name, an email and a password of at least 12 characters, and creates a user who may enter the panel.",
        "Do `tinoleaf:install` sinh vào ứng dụng của bạn. Lệnh hỏi tên, email và mật khẩu ít nhất 12 ký tự, rồi tạo người dùng được vào panel.",
      ),
    ],
  },
];
