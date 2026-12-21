<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Tables;

use Closure;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Auth\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Schema;
use Illuminate\Testing\TestResponse;
use Tinoleaf\Forms\Components\MoneyInput;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Components\Toggle;
use Tinoleaf\Forms\Form;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Columns\ToggleColumn;
use Tinoleaf\Tables\CsvExport;
use Tinoleaf\Tables\CsvFormulaGuard;
use Tinoleaf\Tables\CsvImport;
use Tinoleaf\Tables\Filters\SelectFilter;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

/**
 * HTTP integration tests for `_export`, `_import/template`, and `_import` ported from `go/csv_http_test.go`.
 */
final class CsvHttpTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Schema::create('ch_categories', static function ($table): void {
            $table->id();
            $table->string('name');
        });

        Schema::create('ch_products', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->string('sku')->unique();
            $table->unsignedBigInteger('category_id');
            $table->bigInteger('price')->default(0);
            $table->boolean('visible')->default(false);
        });

        $this->registerPanel(
            Panel::make('admin')
                ->path('/admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resources([ChGoodsResource::class, ChBulkGoodsResource::class, ChCategoryResource::class]),
        );
    }

    public function test_an_export_is_the_filtered_rows_with_formulas_made_inert(): void
    {
        [$admin, $staff] = $this->users();
        $cakes = $this->createCategory('Bánh kem');
        $breads = $this->createCategory('Bánh mì');

        $this->createProduct("=cmd|'/C calc'!A0", 'F1', $cakes, true);
        $this->createProduct('+84903123214', 'F2', $cakes, false);
        $this->createProduct('Bánh mì que', 'QUE', $breads, true);

        $res = $this->actingAs($admin)->get('/admin/_export/goods?filter[category_id]='.$cakes.'&sort=name&dir=asc');
        $res->assertOk()
            ->assertHeader('Content-Type', 'text/csv; charset=utf-8')
            ->assertDownload('san-pham.csv');

        $want = CsvFormulaGuard::BOM
            ."Sản phẩm,Danh mục,Mã,Giá,Hiện\r\n"
            ."'+84903123214,Bánh kem,F2,100000,Không\r\n"
            ."'=cmd|'/C calc'!A0,Bánh kem,F1,100000,Có\r\n";
        $this->assertSame($want, (string) $res->getContent());

        // Staff export only visible products within Resource::query($user), and never column link URLs.
        $mine = $this->actingAs($staff)->get('/admin/_export/goods?filter[category_id]='.$cakes);
        $mine->assertOk();
        $wantStaff = CsvFormulaGuard::BOM
            ."Sản phẩm,Danh mục,Mã,Giá,Hiện\r\n"
            ."'=cmd|'/C calc'!A0,Bánh kem,F1,100000,Có\r\n";
        $this->assertSame($wantStaff, (string) $mine->getContent());
    }

    public function test_an_export_checks_permission_first_and_selected_keys_must_be_visible(): void
    {
        [$admin, $staff, $viewer] = $this->users();
        $cakes = $this->createCategory('Bánh kem');
        $shown = $this->createProduct('Bánh dâu', 'DAU', $cakes, true);
        $hidden = $this->createProduct('Bánh cam', 'CAM', $cakes, false);

        $unauth = $this->getJson('/admin/_export/goods');
        $unauth->assertUnauthorized();
        JsonSchema::assert('Error', (string) $unauth->getContent());

        // 403 before query parameters are read: unknown sort is never inspected.
        $denied = $this->actingAs($viewer)->getJson('/admin/_export/goods?sort=nope');
        $denied->assertForbidden();
        JsonSchema::assert('Error', (string) $denied->getContent());

        $this->actingAs($admin)->getJson('/admin/_export/categories')->assertNotFound();
        $this->actingAs($admin)->getJson('/admin/_export/nope')->assertNotFound();

        $badSort = $this->actingAs($admin)->getJson('/admin/_export/goods?sort=nope');
        $badSort->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $badSort->getContent());

        $selected = $this->actingAs($staff)->get('/admin/_export/goods?ids[]='.$shown);
        $selected->assertOk();
        $this->assertStringEndsWith("\r\nBánh dâu,Bánh kem,DAU,100000,Có\r\n", (string) $selected->getContent());

        // A selected key outside staff's Resource::query($user) fails the whole export with 404.
        $outOfScope = $this->actingAs($staff)->getJson('/admin/_export/goods?ids[]='.$shown.'&ids[]='.$hidden);
        $outOfScope->assertNotFound();
        JsonSchema::assert('Error', (string) $outOfScope->getContent());

        $tooMany = [];
        for ($id = 1; $id <= 101; $id++) {
            $tooMany[] = 'ids[]='.$id;
        }
        $tooManyRes = $this->actingAs($admin)->getJson('/admin/_export/goods?'.implode('&', $tooMany));
        $tooManyRes->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $tooManyRes->getContent());
    }

    public function test_exports_and_imports_are_limited_to_ten_a_minute(): void
    {
        [$admin] = $this->users();

        for ($i = 0; $i < 10; $i++) {
            $this->actingAs($admin)->get('/admin/_export/goods')->assertOk();
        }

        $export429 = $this->actingAs($admin)->getJson('/admin/_export/goods');
        $export429->assertStatus(429)->assertHeader('Retry-After');
        JsonSchema::assert('Error', (string) $export429->getContent());

        $import429 = $this->uploadCsv($admin, 'x');
        $import429->assertStatus(429)->assertHeader('Retry-After');
        JsonSchema::assert('Error', (string) $import429->getContent());
    }

    public function test_the_list_page_offers_csv_to_whom_it_allows(): void
    {
        [$admin, , $viewer] = $this->users();

        $page = $this->actingAs($admin)->getJson('/admin/_schema?page=goods');
        $page->assertOk();
        $pageBody = (string) $page->getContent();
        JsonSchema::assert('Page', $pageBody);
        $this->assertSame('san-pham.csv', $page->json('table.csv_export.filename'));
        $this->assertSame(3, $page->json('table.csv_import.max_rows'));
        $this->assertSame('Tên sản phẩm', $page->json('table.csv_import.columns.0.label'));

        $viewerPage = $this->actingAs($viewer)->getJson('/admin/_schema?page=goods');
        $viewerPage->assertOk();
        $viewerBody = (string) $viewerPage->getContent();
        JsonSchema::assert('Page', $viewerBody);
        $this->assertStringNotContainsString('csv_export', $viewerBody);
        $this->assertStringNotContainsString('csv_import', $viewerBody);
    }

    public function test_an_import_keeps_every_row_or_none(): void
    {
        [$admin] = $this->users();
        $cakes = (string) $this->createCategory('Bánh kem');

        $done = $this->uploadCsv(
            $admin,
            CsvFormulaGuard::BOM
            ."Tên sản phẩm,Mã,Danh mục,Giá,Hiện\r\n"
            ."Bánh dâu,DAU,{$cakes},120000,1\r\n"
            ."\"Bánh cam, sữa\",CAM,{$cakes},90000,0\r\n"
            .",,,,\r\n",
        );
        $done->assertOk();
        $doneBody = (string) $done->getContent();
        JsonSchema::assert('CsvImportResult', $doneBody);
        $this->assertSame([
            'imported' => 2,
            'notification' => [
                'status' => 'success',
                'title' => 'Đã nhập 2 sản phẩm',
            ],
        ], json_decode($doneBody, true, 512, JSON_THROW_ON_ERROR));

        $strawberry = ChProductModel::query()->where('sku', '=', 'DAU')->firstOrFail();
        $this->assertSame(120000, (int) $strawberry->getAttribute('price'));
        $this->assertTrue((bool) $strawberry->getAttribute('visible'));
        $this->assertSame($cakes, (string) $strawberry->getAttribute('category_id'));
        $this->assertSame(['CAM', 'DAU'], $this->skus());

        // Line 3 repeats line 2's code and line 4 has no name: nothing of the file is kept, line 2 included.
        $failed = $this->uploadCsv(
            $admin,
            "name,sku,category_id,price\n"
            ."Bánh chanh,CHANH,{$cakes},1000\n"
            ."Bánh chanh to,CHANH,{$cakes},2000\n"
            .",MOI,{$cakes},1000\n",
        );
        $failed->assertStatus(422);
        $failedBody = (string) $failed->getContent();
        JsonSchema::assert('CsvImportFailed', $failedBody);
        $this->assertSame([
            'message' => 'Chưa nhập dòng nào: 2 dòng có lỗi. Sửa tệp rồi tải lên lại.',
            'row_errors' => [
                ['line' => 3, 'errors' => ['sku' => ['Mã sản phẩm đã có.']]],
                ['line' => 4, 'errors' => ['name' => ['Nhập tên sản phẩm.']]],
            ],
            'total_errors' => 2,
        ], json_decode($failedBody, true, 512, JSON_THROW_ON_ERROR));
        $this->assertSame(['CAM', 'DAU'], $this->skus());
    }

    public function test_an_import_checks_permission_before_the_file_then_the_whole_file(): void
    {
        [$admin, $staff, $viewer] = $this->users();
        $cakes = (string) $this->createCategory('Bánh kem');
        $internal = (string) $this->createCategory('Nội bộ');

        // 403 before the file is read, even with no file or an oversize file (`403` beats `413`/`422`).
        $this->actingAs($viewer)
            ->post('/admin/_import/goods', [], ['Accept' => 'application/json'])
            ->assertForbidden();
        $this->uploadCsv($viewer, str_repeat('x', 2048))->assertForbidden();
        $this->actingAs($viewer)->getJson('/admin/_import/goods/template')->assertForbidden();
        $this->actingAs($admin)->getJson('/admin/_import/categories/template')->assertNotFound();

        $template = $this->actingAs($admin)->get('/admin/_import/goods/template');
        $template->assertOk()->assertHeader('Content-Type', 'text/csv; charset=utf-8');
        $this->assertSame(
            CsvFormulaGuard::BOM."Tên sản phẩm,Mã,Danh mục,Giá,Hiện\r\n",
            (string) $template->getContent(),
        );

        $assertFileError = function (TestResponse $response, string $want): void {
            $response->assertStatus(422);
            JsonSchema::assert('ValidationError', (string) $response->getContent());
            $this->assertSame($want, $response->json('errors.file.0'));
        };

        $assertFileError(
            $this->actingAs($admin)->post('/admin/_import/goods', ['note' => 'x'], ['Accept' => 'application/json']),
            'Chọn một tệp CSV để nhập.',
        );
        $assertFileError(
            $this->uploadCsv($admin, "\xFF\xFE\x00"),
            'Tệp phải là văn bản UTF-8. Trong Excel, chọn lưu dạng CSV UTF-8.',
        );
        $assertFileError(
            $this->uploadCsv($admin, "name,colour\nBánh,đỏ\n"),
            'Cột "colour" không có trong tệp mẫu.',
        );
        $assertFileError(
            $this->uploadCsv($admin, "name,sku,category_id\nBánh,B1,1\n"),
            'Thiếu cột "Giá".',
        );
        $assertFileError(
            $this->uploadCsv($admin, "name,sku,category_id,price\na,1,1,1\nb,2,1,1\nc,3,1,1\nd,4,1,1\n"),
            'Tệp có hơn 3 dòng dữ liệu. Chia nhỏ tệp rồi nhập từng phần.',
        );

        $oversize = $this->uploadCsv($admin, "name,sku,category_id,price\n".str_repeat('x', 1100)."\n");
        $oversize->assertStatus(413);
        JsonSchema::assert('Error', (string) $oversize->getContent());

        // A staff member's hidden product leaves `Resource::query($user)` (`_row` error), and a hidden
        // category outside `CategoryResource::query($user)` fails on `category_id`.
        $scopedRes = $this->uploadCsv(
            $staff,
            "name,sku,category_id,price,visible\n"
            ."Bánh ẩn,AN,{$cakes},1000,0\n"
            ."Bánh nội bộ,NB,{$internal},1000,1\n",
        );
        $scopedRes->assertStatus(422);
        $scopedBody = (string) $scopedRes->getContent();
        JsonSchema::assert('CsvImportFailed', $scopedBody);
        $this->assertSame([
            'message' => 'Chưa nhập dòng nào: 2 dòng có lỗi. Sửa tệp rồi tải lên lại.',
            'row_errors' => [
                ['line' => 2, 'errors' => ['_row' => ['Dòng này tạo ra bản ghi nằm ngoài phạm vi bạn được xem.']]],
                ['line' => 3, 'errors' => ['category_id' => ['Lựa chọn này không có trong danh sách.']]],
            ],
            'total_errors' => 2,
        ], json_decode($scopedBody, true, 512, JSON_THROW_ON_ERROR));
        $this->assertSame([], $this->skus());
    }

    public function test_import_caps_row_errors_at_fifty_and_enforces_csrf(): void
    {
        [$admin] = $this->users();
        $cakes = (string) $this->createCategory('Bánh kem');

        $lines = ['name,sku,category_id,price'];
        for ($i = 1; $i <= 55; $i++) {
            $lines[] = ",SKU-{$i},{$cakes},not-an-int";
        }

        $res = $this->actingAs($admin)->post(
            '/admin/_import/bulk-goods',
            ['file' => UploadedFile::fake()->createWithContent('bulk.csv', implode("\n", $lines)."\n")],
            ['Accept' => 'application/json'],
        );
        $res->assertStatus(422);
        $body = (string) $res->getContent();
        JsonSchema::assert('CsvImportFailed', $body);
        $decoded = json_decode($body, true, 512, JSON_THROW_ON_ERROR);
        $this->assertSame(55, $decoded['total_errors']);
        $this->assertCount(50, $decoded['row_errors']);
        $this->assertSame(2, $decoded['row_errors'][0]['line']);
        $this->assertSame(51, $decoded['row_errors'][49]['line']);
        $this->assertSame([], $this->skus());

        // Cross-site POST without CSRF token is blocked with 403 + X-CSRF-Error: token-mismatch.
        $this->app['env'] = 'local';
        $csrfRes = $this->actingAs($admin)
            ->withHeader('Sec-Fetch-Site', 'cross-site')
            ->post(
                '/admin/_import/goods',
                ['file' => UploadedFile::fake()->createWithContent('a.csv', "name,sku,category_id,price\nA,S1,{$cakes},10\n")],
                ['Accept' => 'application/json'],
            );
        $csrfRes->assertForbidden()->assertHeader('X-CSRF-Error', 'token-mismatch');
        JsonSchema::assert('Error', (string) $csrfRes->getContent());
    }

    private function uploadCsv(User $as, string $contents): TestResponse
    {
        return $this->actingAs($as)->post(
            '/admin/_import/goods',
            ['file' => UploadedFile::fake()->createWithContent('san-pham.csv', $contents)],
            ['Accept' => 'application/json'],
        );
    }

    private function createCategory(string $name): int
    {
        $cat = ChCategoryModel::query()->create(['name' => $name]);

        return (int) $cat->getKey();
    }

    private function createProduct(string $name, string $sku, int $categoryId, bool $visible): string
    {
        $prod = ChProductModel::query()->create([
            'name' => $name,
            'sku' => $sku,
            'category_id' => $categoryId,
            'price' => 100000,
            'visible' => $visible,
        ]);

        return (string) $prod->getKey();
    }

    /** @return list<string> */
    private function skus(): array
    {
        $list = [];
        foreach (ChProductModel::query()->orderBy('sku')->pluck('sku') as $sku) {
            $list[] = (string) $sku;
        }

        return $list;
    }

    /**
     * @return array{0: User, 1: User, 2: User}
     */
    private function users(): array
    {
        return [
            self::makeUser(1, 'admin@example.vn', 'admin', true),
            self::makeUser(2, 'staff@example.vn', 'staff', true),
            self::makeUser(3, 'viewer@example.vn', 'viewer', true),
        ];
    }

    private function registerPanel(Panel ...$panels): void
    {
        foreach ($panels as $panel) {
            $provider = new class($this->app, $panel) extends PanelProvider
            {
                public function __construct($app, private readonly Panel $given)
                {
                    parent::__construct($app);
                }

                public function panel(Panel $panel): Panel
                {
                    return $this->given;
                }
            };

            $this->app->register($provider, true);
        }
    }

    private static function makeUser(int $id, string $email, string $role, bool $isAdmin): User
    {
        $user = new User;
        $user->forceFill([
            'id' => $id,
            'name' => $role,
            'role' => $role,
            'email' => $email,
            'is_admin' => $isAdmin,
        ]);

        return $user;
    }
}

final class ChCategoryModel extends Model
{
    public $timestamps = false;

    protected $table = 'ch_categories';

    protected $guarded = [];
}

final class ChProductModel extends Model
{
    public $timestamps = false;

    protected $table = 'ch_products';

    protected $guarded = [];

    protected $casts = [
        'category_id' => 'integer',
        'price' => 'integer',
        'visible' => 'boolean',
    ];
}

final class ChCategoryPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return in_array(($user->role ?? ''), ['admin', 'staff', 'viewer'], true);
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return $this->viewAny($user);
    }

    public function create(Authenticatable $user): bool
    {
        return ($user->role ?? '') === 'admin';
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        return ($user->role ?? '') === 'admin';
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return ($user->role ?? '') === 'admin';
    }
}

final class ChCategoryResource extends Resource
{
    protected static string $model = ChCategoryModel::class;

    protected static ?string $slug = 'categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    protected static ?string $policy = ChCategoryPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        $query = ChCategoryModel::query();
        if (($user->role ?? '') === 'staff') {
            $query->where('name', '!=', 'Nội bộ');
        }

        return $query;
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }
}

final class ChGoodsPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return in_array(($user->role ?? ''), ['admin', 'staff', 'viewer'], true);
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return $this->viewAny($user);
    }

    public function create(Authenticatable $user): bool
    {
        return in_array(($user->role ?? ''), ['admin', 'staff'], true);
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        return ($user->role ?? '') === 'admin';
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return ($user->role ?? '') === 'admin';
    }
}

final class ChGoodsResource extends Resource
{
    protected static string $model = ChProductModel::class;

    protected static ?string $slug = 'goods';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'sản phẩm';

    protected static string $pluralLabel = 'Sản phẩm';

    protected static ?string $policy = ChGoodsPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        $query = ChProductModel::query();
        if (($user->role ?? '') === 'staff') {
            $query->where('ch_products.visible', '=', true);
        }

        return $query;
    }

    public static function table(Table $table): Table
    {
        $exchange = static fn (Authenticatable $u): bool => in_array(($u->role ?? ''), ['admin', 'staff'], true);

        return $table
            ->column(
                TextColumn::make('name')
                    ->label('Sản phẩm')
                    ->sortable()
                    ->url(static fn (Model $r): string => '/admin/goods/'.$r->getKey()),
            )
            ->column(TextColumn::make('category_id')->label('Danh mục')->relationship(ChCategoryModel::class, 'name'))
            ->column(TextColumn::make('sku')->label('Mã'))
            ->column(MoneyColumn::make('price')->label('Giá'))
            ->column(ToggleColumn::make('visible')->label('Hiện'))
            ->filter(SelectFilter::make('category_id')->label('Danh mục')->relationship(ChCategoryModel::class, 'name'))
            ->exportCsv(CsvExport::make()->filename('san-pham.csv')->canExport($exchange))
            ->importCsv(
                CsvImport::make()
                    ->maxRows(3)
                    ->maxKb(1)
                    ->canImport($exchange)
                    ->column('name', 'Tên sản phẩm', true)
                    ->column('sku', 'Mã', true)
                    ->column('category_id', 'Danh mục', true)
                    ->column('price', 'Giá', true)
                    ->column('visible', 'Hiện', false),
            );
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('name')->label('Tên sản phẩm')->required())
            ->field(TextInput::make('sku')->label('Mã')->required())
            ->field(Select::make('category_id')->label('Danh mục')->relationship(ChCategoryModel::class, 'name'))
            ->field(MoneyInput::make('price')->label('Giá'))
            ->field(Toggle::make('visible')->label('Hiện'));
    }

    public static function rules(?Model $record = null): array
    {
        return [
            'name' => ['required'],
            'sku' => [
                'required',
                static function (string $attribute, mixed $value, Closure $fail): void {
                    if (is_string($value) && ChProductModel::query()->where('sku', '=', $value)->exists()) {
                        $fail('Mã sản phẩm đã có.');
                    }
                },
            ],
            'category_id' => ['required'],
        ];
    }

    public static function mutateFormDataBeforeCreate(array $data, Authenticatable $user): array
    {
        $data['price'] ??= 0;
        $data['visible'] ??= false;

        return $data;
    }
}

final class ChBulkProductModel extends Model
{
    public $timestamps = false;

    protected $table = 'ch_products';

    protected $guarded = [];

    protected $casts = [
        'category_id' => 'integer',
        'price' => 'integer',
        'visible' => 'boolean',
    ];
}

final class ChBulkGoodsResource extends Resource
{
    protected static string $model = ChBulkProductModel::class;

    protected static ?string $slug = 'bulk-goods';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'hàng lô';

    protected static string $pluralLabel = 'Hàng lô';

    protected static ?string $policy = ChGoodsPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return ChProductModel::query();
    }

    public static function table(Table $table): Table
    {
        $allow = static fn (Authenticatable $u): bool => ($u->role ?? '') === 'admin';

        return $table
            ->column(TextColumn::make('name')->label('Sản phẩm'))
            ->exportCsv(CsvExport::make()->maxRows(2)->canExport($allow))
            ->importCsv(
                CsvImport::make()
                    ->maxRows(60)
                    ->maxKb(64)
                    ->canImport($allow)
                    ->column('name', 'Tên sản phẩm', true)
                    ->column('sku', 'Mã', true)
                    ->column('category_id', 'Danh mục', true)
                    ->column('price', 'Giá', true),
            );
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('name')->label('Tên sản phẩm')->required())
            ->field(TextInput::make('sku')->label('Mã')->required())
            ->field(Select::make('category_id')->label('Danh mục')->relationship(ChCategoryModel::class, 'name')->required())
            ->field(MoneyInput::make('price')->label('Giá')->required());
    }
}
