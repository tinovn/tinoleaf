<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Data;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User;
use Illuminate\Log\Events\MessageLogged;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Actions\Action;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\BadgeColumn;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\NumberColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Columns\ToggleColumn;
use Tinoleaf\Tables\Filters\SelectFilter;
use Tinoleaf\Tables\Filters\TernaryFilter;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

final class RowsTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        RwLinkItemResource::$deniedActionUrlCalls = 0;
    }

    public function test_rows_project_declared_columns_and_hide_out_of_scope_relation_titles(): void
    {
        [$admin, , $cats, $prods] = $this->seedShop();

        $res = $this->actingAs($admin)->getJson('/admin/_rows/products');
        $res->assertOk();
        $body = (string) $res->getContent();
        JsonSchema::assert('Rows', $body);

        /** @var array<string, mixed> $decoded */
        $decoded = json_decode($body, true, 512, JSON_THROW_ON_ERROR);
        $this->assertCount(13, $decoded);
        $this->assertSame(4, $decoded['total']);
        $this->assertSame(25, $decoded['per_page']);

        /** @var list<array<string, mixed>> $rows */
        $rows = $decoded['data'];

        // Newest key first; product 4 belongs to category 3 ("Kín") which is outside CategoryResource::query.
        $this->assertSame([
            '_key' => (string) $prods[3],
            '_can' => ['update' => true, 'delete' => false],
            'name' => 'Giảm 50%_off',
            'sku' => 'KM-0001',
            'category.name' => null,
            'price' => 10000,
            'visible' => true,
        ], $rows[0]);

        $this->assertSame([
            '_key' => (string) $prods[0],
            '_can' => ['update' => false, 'delete' => false],
            'name' => 'Bánh kem dâu 20 cm',
            'sku' => 'BK-0142',
            'category.name' => 'Bánh kem',
            'price' => 390000,
            'visible' => true,
        ], $rows[3]);

        $this->assertNotEmpty($cats);
    }

    public function test_search_ignores_marks_and_case_for_nfc_and_nfd_and_escapes_wildcards(): void
    {
        [$admin, , $cats] = $this->seedShop();

        $nfd = "Ba\u{0301}nh mi\u{0300} que";
        RwProductModel::query()->create([
            'name' => $nfd,
            'sku' => 'BM-0300',
            'category_id' => $cats[1],
            'price' => 5000,
            'visible' => false,
        ]);

        $this->assertSame(
            ['BÁNH KEM ĐẶC BIỆT', 'Bánh kem dâu 20 cm'],
            $this->rowNames($admin, 'q='.rawurlencode('banh kem')),
        );
        $this->assertSame(
            [$nfd, 'Bánh mì bơ tỏi'],
            $this->rowNames($admin, 'q='.rawurlencode('bánh MÌ')),
        );
        $this->assertSame(
            ['BÁNH KEM ĐẶC BIỆT'],
            $this->rowNames($admin, 'q='.rawurlencode('DAC biet')),
        );
        $this->assertSame(
            ['Giảm 50%_off'],
            $this->rowNames($admin, 'q='.rawurlencode('50%_')),
        );
        $this->assertSame(
            ['Giảm 50%_off'],
            $this->rowNames($admin, 'q='.rawurlencode('0%')),
        );
        $this->assertSame(
            [],
            $this->rowNames($admin, 'q='.rawurlencode('ẩn đi')),
        );

        $tooLong = $this->actingAs($admin)->getJson('/admin/_rows/products?q='.str_repeat('a', 101));
        $tooLong->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $tooLong->getContent());
    }

    public function test_rows_sort_filter_and_page(): void
    {
        [$admin, , $cats] = $this->seedShop();

        $this->assertSame(
            ['BÁNH KEM ĐẶC BIỆT', 'Bánh kem dâu 20 cm', 'Bánh mì bơ tỏi', 'Giảm 50%_off'],
            $this->rowNames($admin, 'sort=price&dir=desc'),
        );
        $filteredAsc = $this->rowNames($admin, 'filter[category_id]='.$cats[0].'&sort=name');
        $this->assertCount(2, $filteredAsc);
        $this->assertEqualsCanonicalizing(['BÁNH KEM ĐẶC BIỆT', 'Bánh kem dâu 20 cm'], $filteredAsc);
        $this->assertSame(
            array_reverse($filteredAsc),
            $this->rowNames($admin, 'filter[category_id]='.$cats[0].'&sort=name&dir=desc'),
        );

        $ternaryRes = $this->actingAs($admin)->getJson('/admin/_rows/products?filter[visible]=false');
        $ternaryRes->assertOk();
        $this->assertSame(1, $ternaryRes->json('total'));

        $emptyFilterRes = $this->actingAs($admin)->getJson('/admin/_rows/products?filter[visible]=');
        $emptyFilterRes->assertOk();
        $this->assertSame(4, $emptyFilterRes->json('total'));

        $this->assertSame(10, $this->actingAs($admin)->getJson('/admin/_rows/products?per_page=10')->json('per_page'));
        $this->assertSame(25, $this->actingAs($admin)->getJson('/admin/_rows/products?per_page=7')->json('per_page'));

        $invalidCases = [
            'sort=sku' => 'sort',
            'sort=category.name' => 'sort',
            'sort=visible' => 'sort',
            'dir=up' => 'dir',
            'filter[nope]=1' => 'filter.nope',
            'filter[category_id]=a1' => 'filter.category_id',
            'filter[visible]=1' => 'filter.visible',
        ];

        foreach ($invalidCases as $query => $wantField) {
            $bad = $this->actingAs($admin)->getJson('/admin/_rows/products?'.$query);
            $bad->assertStatus(422);
            $raw = (string) $bad->getContent();
            JsonSchema::assert('ValidationError', $raw);
            $this->assertArrayHasKey($wantField, $bad->json('errors'));
        }
    }

    public function test_rows_need_view_any_and_auth(): void
    {
        [$admin, $staff] = $this->seedShop();

        $this->actingAs($staff)->getJson('/admin/_rows/products')->assertForbidden();
        $this->actingAs($admin)->getJson('/admin/_rows/secrets')->assertForbidden();
        $this->actingAs($admin)->getJson('/admin/_rows/nothing')->assertNotFound();

        auth()->logout();
        $this->getJson('/admin/_rows/products')->assertUnauthorized();
    }

    public function test_text_column_limit_and_filter_defaults_are_not_applied_server_side(): void
    {
        Schema::create('rw_v17_items', static function ($table): void {
            $table->id();
            $table->string('title');
            $table->text('note')->nullable();
            $table->string('status')->default('new');
            $table->boolean('on_sale')->default(false);
        });

        $this->registerPanel(
            Panel::make('admin')
                ->path('/admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resources([RwV17ItemResource::class]),
        );

        $admin = self::makeUser(1, 'admin@example.vn', true);
        $longNote = 'Giao buổi sáng trước 9 giờ, gọi điện trước khi tới cổng số 3 giúp khách nhé.';

        RwV17ItemModel::query()->create(['title' => 'Mới + Sale', 'note' => $longNote, 'status' => 'new', 'on_sale' => true]);
        RwV17ItemModel::query()->create(['title' => 'Xong + Thường', 'note' => 'Ngắn', 'status' => 'done', 'on_sale' => false]);

        $schemaRes = $this->actingAs($admin)->getJson('/admin/_schema?page=v17-items');
        $schemaRes->assertOk();
        $schemaBody = (string) $schemaRes->getContent();
        JsonSchema::assert('Page', $schemaBody);
        $this->assertStringContainsString('"limit":20', $schemaBody);
        $this->assertStringContainsString('"default":"new"', $schemaBody);
        $this->assertStringContainsString('"default":true', $schemaBody);

        // _rows returns full untruncated note and does NOT auto-apply filter defaults.
        $allRows = $this->actingAs($admin)->getJson('/admin/_rows/v17-items');
        $allRows->assertOk();
        $allBody = (string) $allRows->getContent();
        JsonSchema::assert('Rows', $allBody);
        $this->assertStringContainsString($longNote, $allBody);
        $this->assertStringContainsString('Mới + Sale', $allBody);
        $this->assertStringContainsString('Xong + Thường', $allBody);

        // Empty filter[status]=&filter[on_sale]= skips filtering (200, not 422).
        $emptyRows = $this->actingAs($admin)->getJson('/admin/_rows/v17-items?filter[status]=&filter[on_sale]=');
        $emptyRows->assertOk();
        $this->assertSame(2, $emptyRows->json('total'));

        // Explicit filters narrow properly.
        $filtered = $this->actingAs($admin)->getJson('/admin/_rows/v17-items?filter[status]=done&filter[on_sale]=false');
        $filtered->assertOk();
        $this->assertSame(1, $filtered->json('total'));
        $this->assertSame('Xong + Thường', $filtered->json('data.0.title'));
    }

    public function test_column_urls_and_row_action_urls_enforce_url_rule_and_warn_at_most_once(): void
    {
        Schema::create('rw_link_items', static function ($table): void {
            $table->id();
            $table->string('title');
            $table->string('kind')->default('plain');
            $table->softDeletes();
        });

        Schema::create('rw_plain_tags', static function ($table): void {
            $table->id();
            $table->string('name');
        });

        $this->registerPanel(
            Panel::make('admin')
                ->path('/admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resources([RwLinkItemResource::class, RwPlainTagResource::class]),
        );

        $admin = self::makeUser(1, 'admin@example.vn', true);

        $titles = [
            'ok_order', 'ok_root', 'ok_max_len', 'empty_url',
            'bad_js', 'bad_proto_rel', 'bad_backslash', 'bad_space',
            'bad_http', 'bad_too_long', 'bad_tab', 'bad_newline', 'bad_nul', 'bad_del',
            'denied_action',
        ];
        $idsByTitle = [];
        foreach ($titles as $title) {
            $rec = RwLinkItemModel::query()->create([
                'title' => $title,
                'kind' => $title === 'ok_order' ? 'dl' : 'plain',
            ]);
            $idsByTitle[$title] = (int) $rec->getKey();
        }

        $trashed = RwLinkItemModel::query()->create(['title' => 'trashed_item', 'kind' => 'dl']);
        $trashed->delete();

        RwPlainTagModel::query()->create(['name' => 'Plain']);

        /** @var list<string> $warnings */
        $warnings = [];
        Log::listen(static function (MessageLogged $event) use (&$warnings): void {
            if ($event->level === 'warning') {
                $warnings[] = $event->message;
            }
        });

        $rowsRes = $this->actingAs($admin)->getJson('/admin/_rows/link-items?trashed=with&per_page=25');
        $rowsRes->assertOk();
        $rowsBody = (string) $rowsRes->getContent();
        JsonSchema::assert('Rows', $rowsBody);

        /** @var array{data: list<array<string, mixed>>} $decoded */
        $decoded = json_decode($rowsBody, true, 512, JSON_THROW_ON_ERROR);
        $byTitle = [];
        foreach ($decoded['data'] as $row) {
            $byTitle[(string) $row['title']] = $row;
        }

        $this->assertSame('/admin/orders/1', $byTitle['ok_order']['_urls']['title'] ?? null);
        $this->assertSame(
            '/admin/_files/link-items/'.$idsByTitle['ok_order'].'/file',
            $byTitle['ok_order']['_urls']['kind'] ?? null,
        );
        $this->assertSame('/', $byTitle['ok_root']['_urls']['title'] ?? null);
        $this->assertSame(2048, strlen((string) ($byTitle['ok_max_len']['_urls']['title'] ?? '')));
        $this->assertSame('/admin/jump/'.$idsByTitle['ok_order'], $byTitle['ok_order']['_action_urls']['open'] ?? null);
        $this->assertTrue($byTitle['ok_order']['_can']['actions']['open']);

        foreach ([
            'empty_url', 'bad_js', 'bad_proto_rel', 'bad_backslash', 'bad_space',
            'bad_http', 'bad_too_long', 'bad_tab', 'bad_newline', 'bad_nul', 'bad_del',
        ] as $unsafeTitle) {
            $this->assertArrayNotHasKey('_urls', $byTitle[$unsafeTitle], "{$unsafeTitle} must omit _urls");
            $this->assertArrayNotHasKey('_action_urls', $byTitle[$unsafeTitle], "{$unsafeTitle} must omit _action_urls");
            $this->assertFalse($byTitle[$unsafeTitle]['_can']['actions']['open']);
        }

        // URL closure must NEVER run when canRun denies or when row is trashed.
        $this->assertSame(0, RwLinkItemResource::$deniedActionUrlCalls);
        $this->assertFalse($byTitle['denied_action']['_can']['actions']['denied-link']);
        $this->assertFalse($byTitle['trashed_item']['_can']['actions']['denied-link']);

        $colWarnings = array_filter($warnings, static fn (string $m): bool => str_contains($m, 'ignored unsafe column URL'));
        $actWarnings = array_filter($warnings, static fn (string $m): bool => str_contains($m, 'ignored unsafe action URL'));
        $this->assertCount(1, $colWarnings);
        $this->assertCount(1, $actWarnings);

        // Plain table without URL columns omits `_urls` completely.
        $plainRes = $this->actingAs($admin)->getJson('/admin/_rows/plain-tags');
        $plainRes->assertOk();
        $plainBody = (string) $plainRes->getContent();
        JsonSchema::assert('Rows', $plainBody);
        $this->assertStringNotContainsString('"_urls"', $plainBody);
    }

    /**
     * @return array{0: User, 1: User, 2: list<int>, 3: list<int>}
     */
    private function seedShop(): array
    {
        Schema::create('rw_categories', static function ($table): void {
            $table->id();
            $table->string('name');
        });

        Schema::create('rw_products', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->string('sku');
            $table->unsignedBigInteger('category_id');
            $table->bigInteger('price');
            $table->boolean('visible')->default(false);
        });

        Schema::create('rw_secrets', static function ($table): void {
            $table->id();
        });

        $this->registerPanel(
            Panel::make('admin')
                ->path('/admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resources([RwCategoryResource::class, RwProductResource::class, RwSecretResource::class]),
        );

        $cats = [];
        foreach (['Bánh kem', 'Bánh mì', 'Kín'] as $name) {
            $cat = RwCategoryModel::query()->create(['name' => $name]);
            $cats[] = (int) $cat->getKey();
        }

        $prods = [];
        foreach ([
            ['name' => 'Bánh kem dâu 20 cm', 'sku' => 'BK-0142', 'category_id' => $cats[0], 'price' => 390000, 'visible' => true],
            ['name' => 'Bánh mì bơ tỏi', 'sku' => 'BM-0007', 'category_id' => $cats[1], 'price' => 35000, 'visible' => true],
            ['name' => 'BÁNH KEM ĐẶC BIỆT', 'sku' => 'BK-0200', 'category_id' => $cats[0], 'price' => 520000, 'visible' => false],
            ['name' => 'Giảm 50%_off', 'sku' => 'KM-0001', 'category_id' => $cats[2], 'price' => 10000, 'visible' => true],
            ['name' => 'Ẩn đi', 'sku' => 'AN-0001', 'category_id' => $cats[0], 'price' => 1, 'visible' => false],
        ] as $seed) {
            $prod = RwProductModel::query()->create($seed);
            $prods[] = (int) $prod->getKey();
        }

        $admin = self::makeUser(1, 'admin@example.vn', true);
        $staff = self::makeUser(2, 'staff@example.vn', true);

        return [$admin, $staff, $cats, $prods];
    }

    /**
     * @return list<string>
     */
    private function rowNames(User $user, string $query): array
    {
        $res = $this->actingAs($user)->getJson('/admin/_rows/products?'.$query);
        $res->assertOk();
        $body = (string) $res->getContent();
        JsonSchema::assert('Rows', $body);

        /** @var array{data: list<array<string, mixed>>} $decoded */
        $decoded = json_decode($body, true, 512, JSON_THROW_ON_ERROR);

        return array_map(static fn (array $row): string => (string) $row['name'], $decoded['data']);
    }

    private function registerPanel(Panel $panel): void
    {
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

    private static function makeUser(int $id, string $email, bool $isAdmin): User
    {
        $user = new User;
        $user->forceFill([
            'id' => $id,
            'name' => explode('@', $email)[0],
            'email' => $email,
            'is_admin' => $isAdmin,
        ]);

        return $user;
    }
}

final class RwCategoryModel extends Model
{
    public $timestamps = false;

    protected $table = 'rw_categories';

    protected $guarded = [];
}

final class RwProductModel extends Model
{
    public $timestamps = false;

    protected $table = 'rw_products';

    protected $guarded = [];

    protected $casts = [
        'visible' => 'boolean',
    ];

    /** @return BelongsTo<RwCategoryModel, $this> */
    public function category(): BelongsTo
    {
        return $this->belongsTo(RwCategoryModel::class, 'category_id');
    }
}

final class RwSecretModel extends Model
{
    public $timestamps = false;

    protected $table = 'rw_secrets';
}

final class RwV17ItemModel extends Model
{
    public $timestamps = false;

    protected $table = 'rw_v17_items';

    protected $guarded = [];

    protected $casts = [
        'on_sale' => 'boolean',
    ];
}

final class RwLinkItemModel extends Model
{
    use SoftDeletes;

    public $timestamps = false;

    protected $table = 'rw_link_items';

    protected $guarded = [];
}

final class RwPlainTagModel extends Model
{
    public $timestamps = false;

    protected $table = 'rw_plain_tags';

    protected $guarded = [];
}

final class RwAdminNotStaffPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return (bool) ($user->is_admin ?? false) && ($user->email ?? '') !== 'staff@example.vn';
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return $this->viewAny($user);
    }

    public function create(Authenticatable $user): bool
    {
        return $this->viewAny($user);
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        return $this->viewAny($user) && (int) $record->getAttribute('price') < 100000;
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return $this->viewAny($user) && ! (bool) $record->getAttribute('visible');
    }
}

final class RwAllowAllPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return true;
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return true;
    }

    public function create(Authenticatable $user): bool
    {
        return true;
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        return true;
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return true;
    }
}

final class RwNobodyPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return false;
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return false;
    }

    public function create(Authenticatable $user): bool
    {
        return false;
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        return false;
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return false;
    }
}

final class RwCategoryResource extends Resource
{
    protected static string $model = RwCategoryModel::class;

    protected static ?string $slug = 'categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    protected static ?string $policy = RwAdminNotStaffPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return RwCategoryModel::query()->where('name', '!=', 'Kín');
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }
}

final class RwProductResource extends Resource
{
    protected static string $model = RwProductModel::class;

    protected static ?string $slug = 'products';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'sản phẩm';

    protected static string $pluralLabel = 'Sản phẩm';

    protected static ?string $policy = RwAdminNotStaffPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return RwProductModel::query()->where('name', '<>', 'Ẩn đi');
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name')->label('Tên')->searchable()->sortable()->description('sku'))
            ->column(TextColumn::make('category_id')->label('Danh mục')->relationship('category', 'name'))
            ->column(MoneyColumn::make('price')->label('Giá')->sortable())
            ->column(ToggleColumn::make('visible')->label('Hiện'))
            ->filter(SelectFilter::make('category_id')->label('Danh mục')->relationship('category', 'name'))
            ->filter(TernaryFilter::make('visible')->label('Hiện'))
            ->editAction();
    }
}

final class RwSecretResource extends Resource
{
    protected static string $model = RwSecretModel::class;

    protected static ?string $slug = 'secrets';

    protected static ?string $policy = RwNobodyPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return RwSecretModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(NumberColumn::make('id'));
    }
}

final class RwV17ItemResource extends Resource
{
    protected static string $model = RwV17ItemModel::class;

    protected static ?string $slug = 'v17-items';

    protected static ?string $policy = RwAllowAllPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return RwV17ItemModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('title')->label('Tiêu đề')->sortable()->searchable())
            ->column(TextColumn::make('note')->label('Ghi chú')->limit(20))
            ->column(
                BadgeColumn::make('status')
                    ->label('Trạng thái')
                    ->option('new', 'Mới', Color::Warning)
                    ->option('done', 'Xong', Color::Success),
            )
            ->column(ToggleColumn::make('on_sale')->label('Khuyến mãi'))
            ->filter(
                SelectFilter::make('status')
                    ->label('Trạng thái')
                    ->option('new', 'Mới')
                    ->option('done', 'Xong')
                    ->default('new'),
            )
            ->filter(TernaryFilter::make('on_sale')->label('Khuyến mãi')->default(true));
    }
}

final class RwLinkItemResource extends Resource
{
    public static int $deniedActionUrlCalls = 0;

    protected static string $model = RwLinkItemModel::class;

    protected static ?string $slug = 'link-items';

    protected static ?string $policy = RwAllowAllPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return RwLinkItemModel::query();
    }

    public static function table(Table $table): Table
    {
        $urlByTitle = [
            'ok_order' => '/admin/orders/1',
            'ok_root' => '/',
            'ok_max_len' => '/'.str_repeat('a', 2047),
            'empty_url' => '',
            'bad_js' => 'javascript:alert(1)',
            'bad_proto_rel' => '//evil.example',
            'bad_backslash' => '/a\\b',
            'bad_space' => '/a b',
            'bad_http' => 'http://x',
            'bad_too_long' => '/'.str_repeat('a', 2048),
            'bad_tab' => "/a\tb",
            'bad_newline' => "/a\nb",
            'bad_nul' => "/a\x00b",
            'bad_del' => "/a\x7fb",
        ];

        return $table
            ->column(
                TextColumn::make('title')
                    ->label('Tiêu đề')
                    ->url(static fn (RwLinkItemModel $rec): string => $urlByTitle[(string) $rec->getAttribute('title')] ?? ''),
            )
            ->column(
                TextColumn::make('kind')
                    ->label('Tệp')
                    ->url(static fn (RwLinkItemModel $rec): string => $rec->getAttribute('kind') === 'dl'
                        ? '/admin/_files/link-items/'.$rec->getKey().'/file'
                        : '')
                    ->download(),
            )
            ->action(
                Action::make('open', 'Mở')
                    ->canRun(static fn (Authenticatable $u, RwLinkItemModel $rec): bool => $rec->getAttribute('title') !== 'denied_action')
                    ->url(static function (RwLinkItemModel $rec) use ($urlByTitle): string {
                        $title = (string) $rec->getAttribute('title');
                        if (str_starts_with($title, 'ok_')) {
                            return '/admin/jump/'.$rec->getKey();
                        }

                        return $urlByTitle[$title] ?? '';
                    }),
            )
            ->action(
                Action::make('denied-link', 'Cấm')
                    ->canRun(static fn (Authenticatable $u, RwLinkItemModel $rec): bool => false)
                    ->url(static function (RwLinkItemModel $rec): string {
                        self::$deniedActionUrlCalls++;

                        return '/admin/should-never-run/'.$rec->getKey();
                    }),
            );
    }
}

final class RwPlainTagResource extends Resource
{
    protected static string $model = RwPlainTagModel::class;

    protected static ?string $slug = 'plain-tags';

    protected static ?string $policy = RwAllowAllPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return RwPlainTagModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name'));
    }
}
