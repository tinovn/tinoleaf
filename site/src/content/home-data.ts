// Bilingual Home page copy and pre-highlighted Rust/Go/PHP snippets.
// Rust and Go samples come from examples/shop and go/examples/shop; PHP samples follow reports/api-php.md.
// Vietnamese strings match the approved site v2 design; English mirrors Tinoleaf's concise technical tone.
import type { Lang } from "../i18n";
import { highlightLines, shortSnippetFile, type HighlightedLine } from "../lib/code-highlight";
import { DOC_PAGES_PER_EDITION } from "../lib/install-commands";
import { SNIPPETS } from "./snippets.gen";

export interface HomeTocItem {
  id: string;
  label: string;
}

export interface HomeFeatureGroup {
  group: string;
  items: Array<{ title: string; body: string }>;
}

export interface HomeCodeSample {
  file: string;
  lines: HighlightedLine[];
}

export interface HomeCodePair {
  id: string;
  docSlug: string;
  title: string;
  body: string;
  link: string;
  rust: HomeCodeSample;
  go: HomeCodeSample;
  php: HomeCodeSample;
}

export interface LivePreviewColumn {
  label: string;
  key: RegExp;
  align: "left" | "right" | "center";
  mono?: boolean;
}

export interface DemoShot {
  id: string;
  label: string;
  path: string;
  src: string;
  width: number;
  height: number;
  alt: string;
}

export interface HomeStat {
  value: string;
  label: string;
  bar: "split" | "full" | "empty" | "partial";
}

export interface HomeFaqItem {
  id: string;
  q: string;
  a: string;
}

function snippet(id: string): { file: string; code: string } {
  const found = SNIPPETS[id];
  if (!found) throw new Error(`no docs:start ${id} in examples/shop`);
  return { file: `examples/shop/${found.file}`, code: found.code };
}

function goSnippet(id: string): { file: string; code: string } {
  const found = SNIPPETS[`go:${id}`];
  if (!found) throw new Error(`no docs:start ${id} in go/examples/shop`);
  return { file: `go/examples/shop/${found.file}`, code: found.code };
}

function buildSample(
  raw: { file: string; code: string },
  maxLines: number,
  lang: "rust" | "go" | "php" = "rust",
): HomeCodeSample {
  return {
    file: shortSnippetFile(raw.file),
    lines: highlightLines(raw.code, maxLines, lang),
  };
}

const PHP_HOME_SAMPLES = {
  panel: {
    file: "php/examples/shop/app/Providers/AdminPanelProvider.php",
    code: [
      "final class AdminPanelProvider extends PanelProvider",
      "{",
      "    public function panel(Panel $panel): Panel",
      "    {",
      "        return $panel",
      "            ->id('admin')",
      "            ->path('/admin')",
      "            ->brand('Shop')",
      "            ->locale(Locale::Vi)",
      "            ->access([AdminPanelPolicy::class, 'viewPanel'])",
      "            ->loginGuard([AdminPanelPolicy::class, 'loginGuard'])",
      "            ->navigationGroup('Bán hàng')",
      "            ->resource(OrderResource::class)",
      "            ->resource(CustomerResource::class)",
      "            ->navigationGroup('Hàng hoá')",
      "            ->resource(ProductResource::class)",
      "            ->resource(CategoryResource::class)",
      "            ->widgets([DashboardWidgets::numbers(), DashboardWidgets::latestOrders()]);",
      "    }",
      "}",
    ].join("\n"),
  },
  table: {
    file: "php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php",
    code: [
      "public static function table(Table $table): Table",
      "{",
      "    return $table",
      "        ->column(TextColumn::make('name')->label('Sản phẩm')->searchable()->sortable())",
      "        ->column(",
      "            TextColumn::make('sku')",
      "                ->label('SKU')",
      "                ->mono()",
      "                ->searchable()",
      "                ->sortable()",
      "                ->hideBelow(Breakpoint::Md),",
      "        )",
      "        ->column(",
      "            TextColumn::make('category_id')",
      "                ->label('Danh mục')",
      "                ->relationship(Category::class, 'name')",
      "                ->hideBelow(Breakpoint::Md),",
      "        )",
      "        ->column(MoneyColumn::make('price')->label('Giá')->sortable())",
      "        ->column(NumberColumn::make('stock')->label('Tồn kho')->suffix('cái')->sortable())",
      "        ->column(ToggleColumn::make('is_visible')->label('Hiện'))",
      "        ->filter(SelectFilter::make('category_id')->label('Danh mục')->relationship(Category::class, 'name'))",
      "        ->filter(TernaryFilter::make('is_visible')->label('Trên cửa hàng')->trueLabel('Đang hiện')->falseLabel('Đang ẩn'))",
      "        ->defaultSort('name', SortDirection::Asc)",
      "        ->editAction()",
      "        ->deleteAction();",
      "}",
    ].join("\n"),
  },
  form: {
    file: "php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php",
    code: [
      "public static function form(Form $form): Form",
      "{",
      "    return $form",
      "        ->columns(3)",
      "        ->section(",
      "            Section::make('Thông tin sản phẩm')",
      "                ->columns(2)",
      "                ->field(TextInput::make('name')->label('Tên')->required())",
      "                ->field(TextInput::make('sku')->label('SKU')->mono()->required())",
      "                ->field(Select::make('category_id')->label('Danh mục')->relationship(Category::class, 'name')->required())",
      "                ->field(Textarea::make('description')->label('Mô tả')->columnSpanFull()),",
      "        )",
      "        ->section(",
      "            Section::make('Giá & hiển thị')",
      "                ->aside()",
      "                ->field(MoneyInput::make('price')->label('Giá bán')->required())",
      "                ->field(NumberInput::make('stock')->label('Tồn kho')->min(0)->suffix('cái'))",
      "                ->field(Toggle::make('is_visible')->label('Hiện trên cửa hàng')->default(true)),",
      "        );",
      "}",
    ].join("\n"),
  },
  policy: {
    file: "php/examples/shop/app/Policies/ProductPolicy.php",
    code: [
      "final class ProductPolicy",
      "{",
      "    public function viewAny(User $user): bool { return $user->isAdmin(); }",
      "    public function view(User $user, Product $product): bool { return $user->isAdmin(); }",
      "    public function create(User $user): bool { return $user->isAdmin(); }",
      "    public function update(User $user, Product $product): bool { return $user->isAdmin(); }",
      "    public function delete(User $user, Product $product): bool { return $user->isAdmin(); }",
      "    public function restore(User $user, Product $product): bool { return $user->isAdmin(); }",
      "    public function forceDelete(User $user, Product $product): bool { return $user->isAdmin(); }",
      "}",
    ].join("\n"),
  },
  dash: {
    file: "php/examples/shop/app/Tinoleaf/Admin/Widgets/DashboardWidgets.php",
    code: [
      "public static function numbers(): StatsWidget",
      "{",
      "    return StatsWidget::make('numbers')",
      "        ->title('Tổng quan tháng')",
      "        ->span(WidgetSpan::Full)",
      "        ->canView(static fn (User $user): bool => $user->isAdmin())",
      "        ->stat(",
      "            Stat::money('Doanh thu tháng', static fn (WidgetContext $ctx): StatValue =>",
      "                StatValue::of(Order::monthlyRevenue($ctx->timezone))->trend(12.1),",
      "            )->icon(Icon::Coins)->color(Color::Success),",
      "        )",
      "        ->stat(",
      "            Stat::number('Đơn hàng tháng này', static fn (WidgetContext $ctx): StatValue =>",
      "                StatValue::of(Order::monthlyCount($ctx->timezone)),",
      "            )->icon(Icon::Bars)->color(Color::Info),",
      "        );",
      "}",
    ].join("\n"),
  },
  test: {
    file: "php/examples/shop/tests/Feature/AdminProductsTest.php",
    code: [
      "public function test_admin_can_search_filter_and_reject_duplicate_sku(): void",
      "{",
      "    $admin = User::factory()->admin()->create();",
      "",
      "    $this->actingAs($admin)",
      "        ->getJson('/admin/_rows/products?q=banh+mi')",
      "        ->assertOk()",
      "        ->assertJsonPath('rows.0.cells.sku', 'BM-001');",
      "",
      "    $this->actingAs($admin)",
      "        ->postJson('/admin/_records/products', [",
      "            'name' => 'Bánh mì mới',",
      "            'sku' => 'BM-001',",
      "            'category_id' => $this->category->id,",
      "            'price' => 35_000,",
      "        ])",
      "        ->assertUnprocessable()",
      "        ->assertJsonValidationErrors(['sku']);",
      "}",
    ].join("\n"),
  },
} as const;

// All six code pairs extracted via snippet()/goSnippet() so extract-snippets.mjs validates every marker.
const PAIR_CODE = {
  panel: {
    rust: buildSample(snippet("panel"), 16, "rust"),
    go: buildSample(goSnippet("panel"), 18, "go"),
    php: buildSample(PHP_HOME_SAMPLES.panel, 20, "php"),
  },
  table: {
    rust: buildSample(snippet("product-table"), 30, "rust"),
    go: buildSample(goSnippet("product-table"), 30, "go"),
    php: buildSample(PHP_HOME_SAMPLES.table, 30, "php"),
  },
  form: {
    rust: buildSample(snippet("product-form"), 26, "rust"),
    go: buildSample(goSnippet("product-form"), 27, "go"),
    php: buildSample(PHP_HOME_SAMPLES.form, 26, "php"),
  },
  policy: {
    rust: buildSample(snippet("product-policy"), 24, "rust"),
    go: buildSample(goSnippet("product-policy"), 14, "go"),
    php: buildSample(PHP_HOME_SAMPLES.policy, 14, "php"),
  },
  dash: {
    rust: buildSample(snippet("dashboard-widgets"), 25, "rust"),
    go: buildSample(goSnippet("dashboard-widgets"), 17, "go"),
    php: buildSample(PHP_HOME_SAMPLES.dash, 20, "php"),
  },
  test: {
    rust: buildSample(snippet("products-test"), 26, "rust"),
    go: buildSample(goSnippet("products-test"), 26, "go"),
    php: buildSample(PHP_HOME_SAMPLES.test, 22, "php"),
  },
} as const;

export const LIVE_TYPING_CODE = {
  rust: PAIR_CODE.table.rust.lines,
  go: PAIR_CODE.table.go.lines,
  php: PAIR_CODE.table.php.lines,
} as const;

const COL_MATCHERS = [
  { key: /Product::name|p\.Name|'name'/, align: "left" as const, mono: false },
  { key: /Product::sku|p\.SKU|'sku'/, align: "left" as const, mono: true },
  { key: /Product::category_id|p\.CategoryID|'category_id'/, align: "left" as const, mono: false },
  { key: /Product::price|p\.Price|'price'/, align: "right" as const, mono: false },
  { key: /Product::stock|p\.Stock|'stock'/, align: "right" as const, mono: false },
  { key: /Product::is_visible|p\.IsVisible|'is_visible'/, align: "center" as const, mono: false },
];

const DOC_COUNT = String(DOC_PAGES_PER_EDITION);

export interface HomeContent {
  heroTitle: string;
  heroBody: string;
  heroPrimaryCta: string;
  heroSecondaryCta: string;
  stackGroupLabel: string;
  installRustSr: string;
  installGoSr: string;
  installPhpSr: string;
  copyInstall: string;
  copiedInstall: string;
  heroImageAlt: string;
  tocHeading: string;
  tocAria: string;
  toc: HomeTocItem[];
  builtInLead: string;
  builtInMuted: string;
  featureGroups: HomeFeatureGroup[];
  familiarTitle: string;
  familiarBody: string;
  pairs: HomeCodePair[];
  liveTitle: string;
  liveBody: string;
  liveTableTitle: string;
  liveTableAria: string;
  liveColsUnit: string;
  liveCols: LivePreviewColumn[];
  liveRows: Array<[string, string, string, string, string, string]>;
  liveOffValue: string;
  demoTitle: string;
  demoBody: string;
  demoPickerAria: string;
  demoShots: DemoShot[];
  demoRustCta: string;
  demoGoCta: string;
  demoAccountLabel: string;
  twoFrameworksLead: string;
  twoFrameworksMuted: string;
  twoFrameworksBody: string;
  stats: HomeStat[];
  faqTitle: string;
  faqs: HomeFaqItem[];
  ctaTitle: string;
  ctaBody: string;
  ctaPrimary: string;
  ctaSecondary: string;
}

const vi: HomeContent = {
  heroTitle: "Trang quản trị cho Laravel for Rust, Laravel Go và Laravel PHP.",
  heroBody:
    "Khai báo resource, bảng, form và quyền bằng Rust, Go hoặc PHP có kiểm tra kiểu. Tinoleaf vẽ chúng thành một panel React sáng và tối, hỏi quyền ở máy chủ trước mọi thao tác. Không viết route, controller hay component nào.",
  heroPrimaryCta: "Bắt đầu nhanh",
  heroSecondaryCta: "Xem panel thật",
  stackGroupLabel: "Chọn bản",
  installRustSr: "Lệnh thêm crate Rust",
  installGoSr: "Lệnh thêm module Go",
  installPhpSr: "Lệnh cài gói Composer PHP",
  copyInstall: "Chép lệnh cài",
  copiedInstall: "Đã chép lệnh cài",
  heroImageAlt:
    "Hai khối máy chủ dẫn đường sáng vào chiếc lá Tinoleaf, từ lá mọc ra bảng dữ liệu và form",
  tocHeading: "Tinoleaf",
  tocAria: "Mục lục",
  toc: [
    { id: "top", label: "Giới thiệu" },
    { id: "co-san", label: "Có sẵn" },
    { id: "panel", label: "Panel" },
    { id: "bang", label: "Bảng" },
    { id: "form", label: "Form" },
    { id: "quyen", label: "Quyền" },
    { id: "so-lieu", label: "Bảng điều khiển" },
    { id: "kiem-thu", label: "Kiểm thử" },
    { id: "ve-ra", label: "Khai báo và vẽ ra" },
    { id: "demo", label: "Panel thật" },
    { id: "hai-ban", label: "Rust, Go và PHP" },
    { id: "hoi-dap", label: "Câu hỏi" },
  ],
  builtInLead: "Có sẵn mọi thứ một trang quản trị cần.",
  builtInMuted:
    "Resource có kiểu, bảng tìm không dấu, form có kiểm tra, quyền ở máy chủ, bảng điều khiển và đăng nhập, cùng chạy như một khối.",
  featureGroups: [
    {
      group: "Dữ liệu",
      items: [
        {
          title: "Resource có kiểu",
          body: "Cột và trường gắn với trường của model. Sai tên là lỗi biên dịch.",
        },
        {
          title: "Sinh từ model",
          body: "make:tinoleaf-resource --generate điền bảng, form và input từ model.",
        },
        {
          title: "Kiểm tra dữ liệu",
          body: "Luật required, unique, exists, độ dài ngay trên struct input.",
        },
      ],
    },
    {
      group: "Bảng",
      items: [
        {
          title: "Tìm không dấu",
          body: "Gõ “banh mi” vẫn ra “Bánh mì”, theo tên và SKU.",
        },
        {
          title: "Lọc, sắp xếp, phân trang",
          body: "Lọc theo quan hệ và ba trạng thái, sắp xếp mặc định theo cột.",
        },
        {
          title: "Thao tác hàng loạt",
          body: "Sửa, xoá từng dòng hoặc nhiều dòng, mỗi lệnh đều hỏi quyền.",
        },
      ],
    },
    {
      group: "Người dùng",
      items: [
        {
          title: "Đăng nhập dựng sẵn",
          body: "Trang đăng nhập, ghi nhớ đăng nhập, giới hạn số lần nhập sai.",
        },
        {
          title: "Policy cho từng thao tác",
          body: "Xem, tạo, sửa, xoá hỏi policy của resource trên mọi request.",
        },
        {
          title: "Mặc định từ chối",
          body: "Nút bị ẩn cũng bị máy chủ từ chối. Chặn tài khoản chưa xác minh email.",
        },
      ],
    },
    {
      group: "Giao diện",
      items: [
        {
          title: "Tiếng Việt trước",
          body: "Có tiếng Anh. Tiền tính bằng đồng: 1.250.000 đ.",
        },
        {
          title: "Sáng và tối",
          body: "Theo máy người dùng, nhớ lựa chọn cho lần sau.",
        },
        {
          title: "Một tệp chạy",
          body: "Giao diện nhúng sẵn trong tệp thực thi. Triển khai như mọi ứng dụng.",
        },
      ],
    },
  ],
  familiarTitle: "Quen ngay từ tệp đầu tiên.",
  familiarBody:
    "Một panel là vài dòng đăng ký resource. Mỗi resource khai báo bảng, form và quyền bên cạnh model. Đã biết Laravel là đọc được ngay, bằng Rust, Go hay PHP.",
  pairs: [
    {
      id: "panel",
      docSlug: "panels",
      title: "Một panel, vài dòng.",
      body: "Đặt đường dẫn, ngôn ngữ, ai được vào, rồi đăng ký resource theo nhóm menu và widget của bảng điều khiển.",
      link: "Panel",
      ...PAIR_CODE.panel,
    },
    {
      id: "bang",
      docSlug: "tables",
      title: "Bảng khai báo một lần.",
      body: "Cột gắn thẳng vào trường của model: tìm, sắp xếp, quan hệ, ẩn trên màn nhỏ. Viết sai tên trường là lỗi lúc biên dịch.",
      link: "Bảng",
      ...PAIR_CODE.table,
    },
    {
      id: "form",
      docSlug: "forms",
      title: "Form chia mục, kiểm tra ở máy chủ.",
      body: "Ô tiền VND, số có đơn vị, chọn theo quan hệ, bật tắt. Luật kiểm tra nằm trên input, lỗi trả về bằng tiếng Việt.",
      link: "Form",
      ...PAIR_CODE.form,
    },
    {
      id: "quyen",
      docSlug: "access",
      title: "Hỏi quyền trước mọi thao tác.",
      body: "Mỗi thao tác xem, tạo, sửa, xoá đi qua policy. Tinoleaf hỏi ở máy chủ, không tin nút bấm trên giao diện.",
      link: "Người dùng và quyền",
      ...PAIR_CODE.policy,
    },
    {
      id: "so-lieu",
      docSlug: "widgets",
      title: "Bảng điều khiển với số liệu thật.",
      body: "Thẻ số liệu so với cùng kỳ tháng trước và bảng đơn mới nhất, mỗi widget tự hỏi ai được xem.",
      link: "Widget",
      ...PAIR_CODE.dash,
    },
    {
      id: "kiem-thu",
      docSlug: "getting-started/quickstart",
      title: "Test cả panel như mọi route.",
      body: "Gọi API của panel trong test của framework: tìm theo SKU, lọc theo danh mục, SKU trùng bị từ chối với lỗi rõ ràng.",
      link: "Bắt đầu nhanh",
      ...PAIR_CODE.test,
    },
  ],
  liveTitle: "Khai báo đến đâu, panel hiện đến đó.",
  liveBody:
    "Mỗi cột bạn thêm vào bảng sản phẩm là một cột trên màn hình, có tìm, sắp xếp và ẩn trên màn nhỏ đúng như đã viết.",
  liveTableTitle: "Sản phẩm",
  liveTableAria: "Bảng sản phẩm mẫu",
  liveColsUnit: "cột",
  liveCols: [
    { label: "Sản phẩm", ...COL_MATCHERS[0]! },
    { label: "SKU", ...COL_MATCHERS[1]! },
    { label: "Danh mục", ...COL_MATCHERS[2]! },
    { label: "Giá", ...COL_MATCHERS[3]! },
    { label: "Tồn kho", ...COL_MATCHERS[4]! },
    { label: "Hiện", ...COL_MATCHERS[5]! },
  ],
  liveRows: [
    ["Bánh bông lan trứng muối", "BN-0041", "Bánh ngọt", "20.000 đ", "17 cái", "Bật"],
    ["Bánh chuối nướng", "BN-0132", "Bánh ngọt", "35.000 đ", "20 cái", "Bật"],
    ["Bánh chưng nhỏ", "BT-0090", "Theo mùa", "95.000 đ", "44 cái", "Tắt"],
    ["Bánh cuộn lá dứa", "BN-0080", "Bánh ngọt", "50.000 đ", "38 cái", "Bật"],
    ["Bánh dẻo sen", "BT-0116", "Theo mùa", "85.000 đ", "12 cái", "Bật"],
  ],
  liveOffValue: "Tắt",
  demoTitle: "Panel thật, không phải ảnh dựng.",
  demoBody:
    "Ảnh chụp từ ứng dụng mẫu Shop đang chạy. Ba bản Rust, Go và PHP phát cùng schema/v1 và dùng chung đúng một bộ hiển thị React. Demo công khai chạy bản Rust và Go (tự đặt lại mỗi 30 phút); bản PHP chạy tại máy bằng cd php/examples/shop && php artisan serve.",
  demoPickerAria: "Chọn màn hình",
  demoShots: [
    {
      id: "dashboard",
      label: "Tổng quan",
      path: "/rust/admin",
      src: "/images/panel-dashboard.webp",
      width: 1440,
      height: 900,
      alt: "Bảng điều khiển: doanh thu tháng, đơn hàng, khách mới, sắp hết hàng và năm đơn mới nhất",
    },
    {
      id: "products",
      label: "Sản phẩm",
      path: "/rust/admin/products",
      src: "/images/panel-products.webp",
      width: 1440,
      height: 900,
      alt: "Danh sách sản phẩm có ô tìm không dấu, lọc theo danh mục, cột giá và tồn kho",
    },
    {
      id: "form",
      label: "Sửa sản phẩm",
      path: "/rust/admin/products/13/edit",
      src: "/images/panel-form.webp",
      width: 1440,
      height: 900,
      alt: "Form sửa sản phẩm: thông tin bên trái, giá và kho bên phải",
    },
  ],
  demoRustCta: "Mở demo Laravel for Rust",
  demoGoCta: "Mở demo Laravel Go",
  demoAccountLabel: "Tài khoản demo",
  twoFrameworksLead: "Một giao diện.",
  twoFrameworksMuted: "Ba framework.",
  twoFrameworksBody:
    "Bản Rust, bản Go và bản PHP cùng xuất một schema JSON, cùng một renderer React. Đổi framework không đổi màn hình người dùng thấy.",
  stats: [
    { value: "3", label: "framework: Laravel for Rust, Laravel Go và Laravel PHP", bar: "split" },
    { value: "1", label: "schema JSON chung giữa máy chủ và giao diện", bar: "full" },
    { value: "0", label: "dòng React bạn phải viết", bar: "empty" },
    { value: DOC_COUNT, label: "trang tài liệu, tiếng Việt và tiếng Anh", bar: "partial" },
  ],
  faqTitle: "Câu hỏi thường gặp.",
  faqs: [
    {
      id: "faq-react",
      q: "Có cần biết React không?",
      a: "Không. Bạn khai báo panel bằng Rust, Go hoặc PHP. Giao diện React có sẵn trong Tinoleaf và được đóng gói kèm ứng dụng của bạn.",
    },
    {
      id: "faq-diff",
      q: "Bản Rust, Go và PHP khác nhau thế nào?",
      a: "Cùng giao diện, cùng schema JSON. Chỉ khác cách viết theo từng ngôn ngữ; tài liệu có ba bản riêng cho Rust, Go và PHP để tra cứu trực tiếp.",
    },
    {
      id: "faq-existing",
      q: "Thêm vào ứng dụng đang có được không?",
      a: "Được. Thêm Tinoleaf, đăng ký panel trong provider, chạy lệnh tinoleaf:install rồi sinh resource từ model có sẵn.",
    },
    {
      id: "faq-auth",
      q: "Quyền được kiểm ở đâu?",
      a: "Ở máy chủ, trên mọi request, bằng policy của từng resource. Nút bị ẩn trên giao diện cũng bị máy chủ từ chối.",
    },
    {
      id: "faq-source",
      q: "Mã nguồn đã công khai chưa?",
      a: "Rồi. Mã nguồn cả ba bản Rust, Go và PHP đều mở công khai theo giấy phép MIT tại github.com/tinovn/tinoleaf.",
    },
    {
      id: "faq-demo",
      q: "Có chỗ thử trước không?",
      a: "Có. Hai bản Shop chạy trực tuyến ở /rust/admin và /go/admin (dữ liệu mẫu tự đặt lại mỗi 30 phút), dùng chung bộ hiển thị React với bản PHP. Bạn có thể chạy Shop PHP tại máy bằng cd php/examples/shop && php artisan serve.",
    },
  ],
  ctaTitle: "Resource đầu tiên của bạn, trong vài phút.",
  ctaBody:
    "Thêm Tinoleaf, chạy lệnh cài, sinh resource từ model rồi mở /admin. Hướng dẫn có đủ ba bản Rust, Go và PHP.",
  ctaPrimary: "Bắt đầu nhanh",
  ctaSecondary: "Đọc tài liệu",
};

const en: HomeContent = {
  heroTitle: "Admin panels for Laravel for Rust, Laravel Go, and Laravel PHP.",
  heroBody:
    "Declare resources, tables, forms and permissions in typed Rust, Go, or PHP. Tinoleaf draws them as one React panel in light and dark mode, checking permissions on the server before every action. No routes, controllers or components to write.",
  heroPrimaryCta: "Quickstart",
  heroSecondaryCta: "See the real panel",
  stackGroupLabel: "Choose stack",
  installRustSr: "Command to add the Rust crates",
  installGoSr: "Command to add the Go module",
  installPhpSr: "Command to install the PHP Composer package",
  copyInstall: "Copy install command",
  copiedInstall: "Install command copied",
  heroImageAlt:
    "Two server blocks channeling light into the Tinoleaf leaf, growing a data table and form from the leaf",
  tocHeading: "Tinoleaf",
  tocAria: "Table of contents",
  toc: [
    { id: "top", label: "Introduction" },
    { id: "co-san", label: "Built in" },
    { id: "panel", label: "Panel" },
    { id: "bang", label: "Tables" },
    { id: "form", label: "Forms" },
    { id: "quyen", label: "Permissions" },
    { id: "so-lieu", label: "Dashboard" },
    { id: "kiem-thu", label: "Testing" },
    { id: "ve-ra", label: "Declare & render" },
    { id: "demo", label: "Real panel" },
    { id: "hai-ban", label: "Rust, Go & PHP" },
    { id: "hoi-dap", label: "FAQ" },
  ],
  builtInLead: "Everything an admin panel needs, built in.",
  builtInMuted:
    "Typed resources, accent-insensitive tables, validated forms, server-side permissions, dashboards and sign-in, working together as one piece.",
  featureGroups: [
    {
      group: "Data",
      items: [
        {
          title: "Typed resources",
          body: "Columns and fields point at model fields. A wrong name is a compile error.",
        },
        {
          title: "Generated from models",
          body: "make:tinoleaf-resource --generate fills in the table, form and input from your model.",
        },
        {
          title: "Server validation",
          body: "required, unique, exists and length rules right on the input struct.",
        },
      ],
    },
    {
      group: "Tables",
      items: [
        {
          title: "Accent-insensitive search",
          body: "Typing “banh mi” still matches “Bánh mì”, across name and SKU.",
        },
        {
          title: "Filters, sorting, pagination",
          body: "Relationship and three-state filters, with default column sorting.",
        },
        {
          title: "Bulk actions",
          body: "Edit or delete one row or many; every command checks permissions.",
        },
      ],
    },
    {
      group: "Users",
      items: [
        {
          title: "Built-in sign-in",
          body: "Sign-in screen, remember-me sessions and failed-attempt rate limits.",
        },
        {
          title: "Per-action policies",
          body: "View, create, update and delete check your resource policy on every request.",
        },
        {
          title: "Deny by default",
          body: "Hidden actions are refused on the server too. Unverified email accounts are blocked.",
        },
      ],
    },
    {
      group: "Interface",
      items: [
        {
          title: "Vietnamese first",
          body: "English included. VND money formatted cleanly: ₫1,250,000.",
        },
        {
          title: "Light and dark",
          body: "Switch anytime and keep your preference for the next visit.",
        },
        {
          title: "Single binary",
          body: "The interface is embedded in your binary. Deploy like any Rust or Go app.",
        },
      ],
    },
  ],
  familiarTitle: "Familiar from the very first file.",
  familiarBody:
    "A panel is a few lines registering resources. Each resource declares its table, form and policy next to the model. If you know Laravel, you can read it right away in Rust, Go, or PHP.",
  pairs: [
    {
      id: "panel",
      docSlug: "panels",
      title: "One panel, a few lines.",
      body: "Set the path, language and who can enter, then register resources by navigation group and dashboard widgets.",
      link: "Panels",
      ...PAIR_CODE.panel,
    },
    {
      id: "bang",
      docSlug: "tables",
      title: "Tables declared once.",
      body: "Columns bind directly to model fields: search, sorting, relationships and responsive hiding. A wrong field name fails to compile.",
      link: "Tables",
      ...PAIR_CODE.table,
    },
    {
      id: "form",
      docSlug: "forms",
      title: "Sectioned forms, validated on the server.",
      body: "VND money inputs, suffixed numbers, relationship selects and toggles. Validation rules live on the input, with clear error messages.",
      link: "Forms",
      ...PAIR_CODE.form,
    },
    {
      id: "quyen",
      docSlug: "access",
      title: "Checked before every action.",
      body: "Every view, create, update and delete goes through a policy. Tinoleaf checks on the server and never trusts UI buttons.",
      link: "Users and access",
      ...PAIR_CODE.policy,
    },
    {
      id: "so-lieu",
      docSlug: "widgets",
      title: "Dashboards with live metrics.",
      body: "Stat cards compared with the previous period and a latest-orders table, each widget checking who may see it.",
      link: "Widgets",
      ...PAIR_CODE.dash,
    },
    {
      id: "kiem-thu",
      docSlug: "getting-started/quickstart",
      title: "Test the panel like any route.",
      body: "Call panel endpoints inside your framework tests: search by SKU, filter by category and verify duplicate SKUs are rejected cleanly.",
      link: "Quickstart",
      ...PAIR_CODE.test,
    },
  ],
  liveTitle: "Declare a column, watch the panel appear.",
  liveBody:
    "Every column you add to the products table becomes a live column on screen, with search, sorting and responsive hiding just as declared.",
  liveTableTitle: "Products",
  liveTableAria: "Sample products table",
  liveColsUnit: "columns",
  liveCols: [
    { label: "Product", ...COL_MATCHERS[0]! },
    { label: "SKU", ...COL_MATCHERS[1]! },
    { label: "Category", ...COL_MATCHERS[2]! },
    { label: "Price", ...COL_MATCHERS[3]! },
    { label: "Stock", ...COL_MATCHERS[4]! },
    { label: "Visible", ...COL_MATCHERS[5]! },
  ],
  liveRows: [
    ["Bánh bông lan trứng muối", "BN-0041", "Pastries", "₫20,000", "17 pcs", "On"],
    ["Bánh chuối nướng", "BN-0132", "Pastries", "₫35,000", "20 pcs", "On"],
    ["Bánh chưng nhỏ", "BT-0090", "Seasonal", "₫95,000", "44 pcs", "Off"],
    ["Bánh cuộn lá dứa", "BN-0080", "Pastries", "₫50,000", "38 pcs", "On"],
    ["Bánh dẻo sen", "BT-0116", "Seasonal", "₫85,000", "12 pcs", "On"],
  ],
  liveOffValue: "Off",
  demoTitle: "A real panel, not a mockup.",
  demoBody:
    "Captured from the live Shop sample app. Rust, Go, and PHP all emit the same schema/v1 contract and share the exact same React renderer. Live demos run the Rust and Go servers (reset every 30 minutes); run the PHP Shop locally with cd php/examples/shop && php artisan serve.",
  demoPickerAria: "Choose screen",
  demoShots: [
    {
      id: "dashboard",
      label: "Dashboard",
      path: "/rust/admin",
      src: "/images/panel-dashboard.webp",
      width: 1440,
      height: 900,
      alt: "Dashboard: monthly revenue, orders, new customers, low stock and the five latest orders",
    },
    {
      id: "products",
      label: "Products",
      path: "/rust/admin/products",
      src: "/images/panel-products.webp",
      width: 1440,
      height: 900,
      alt: "Products list with accent-insensitive search, category filter, price and stock columns",
    },
    {
      id: "form",
      label: "Edit product",
      path: "/rust/admin/products/13/edit",
      src: "/images/panel-form.webp",
      width: 1440,
      height: 900,
      alt: "Product edit form: details on the left, pricing and inventory on the right",
    },
  ],
  demoRustCta: "Open Laravel for Rust demo",
  demoGoCta: "Open Laravel Go demo",
  demoAccountLabel: "Demo account",
  twoFrameworksLead: "One interface.",
  twoFrameworksMuted: "Three frameworks.",
  twoFrameworksBody:
    "Rust, Go, and PHP emit one JSON schema and share one React renderer. Switching frameworks never changes what users see.",
  stats: [
    { value: "3", label: "frameworks: Laravel for Rust, Laravel Go, and Laravel PHP", bar: "split" },
    { value: "1", label: "shared JSON schema between server and UI", bar: "full" },
    { value: "0", label: "lines of React you have to write", bar: "empty" },
    { value: DOC_COUNT, label: "documentation pages, in Vietnamese and English", bar: "partial" },
  ],
  faqTitle: "Frequently asked questions.",
  faqs: [
    {
      id: "faq-react",
      q: "Do I need to know React?",
      a: "No. You declare the panel in Rust, Go, or PHP. The React interface ships inside Tinoleaf and is bundled with your application.",
    },
    {
      id: "faq-diff",
      q: "How do the Rust, Go, and PHP versions differ?",
      a: "Same interface, same JSON schema. Only the language syntax differs; the documentation provides dedicated Rust, Go, and PHP editions.",
    },
    {
      id: "faq-existing",
      q: "Can I add it to an existing application?",
      a: "Yes. Add Tinoleaf, register the panel in your service provider, run tinoleaf:install and generate resources from existing models.",
    },
    {
      id: "faq-auth",
      q: "Where are permissions checked?",
      a: "On the server, on every request, through each resource's policy. Even buttons hidden in the UI are refused by the server.",
    },
    {
      id: "faq-source",
      q: "Is the source code public yet?",
      a: "Yes. The Rust, Go, and PHP editions are open source under the MIT license at github.com/tinovn/tinoleaf.",
    },
    {
      id: "faq-demo",
      q: "Can I try it before installing?",
      a: "Yes. Two live Shop demos run at /rust/admin and /go/admin (sample data resets every 30 minutes) and share the same React renderer as PHP. Run the PHP Shop locally with cd php/examples/shop && php artisan serve.",
    },
  ],
  ctaTitle: "Your first resource, in minutes.",
  ctaBody:
    "Add Tinoleaf, run the install command, generate a resource from a model and open /admin. Guides cover Rust, Go, and PHP.",
  ctaPrimary: "Quickstart",
  ctaSecondary: "Read the docs",
};

export const homeContent = (lang: Lang): HomeContent => (lang === "en" ? en : vi);
