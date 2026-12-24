<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Http;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Contracts\Debug\ExceptionHandler;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;
use Tinoleaf\Exceptions\PanelConfigurationException;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\WidgetSpan;
use Tinoleaf\Tables\Columns\ImageColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;
use Tinoleaf\Widgets\ChartData;
use Tinoleaf\Widgets\ChartRange;
use Tinoleaf\Widgets\ChartSeries;
use Tinoleaf\Widgets\ChartWidget;
use Tinoleaf\Widgets\Stat;
use Tinoleaf\Widgets\StatsWidget;
use Tinoleaf\Widgets\StatValue;
use Tinoleaf\Widgets\TableWidget;
use Tinoleaf\Widgets\WidgetContext;

final class WidgetsHttpTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Schema::create('wh_categories', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('wh_products', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->unsignedBigInteger('category_id')->nullable();
            $table->string('photo')->nullable();
            $table->boolean('featured')->default(false);
            $table->softDeletes();
            $table->timestamps();
        });
    }

    public function test_table_widget_schema_data_scoping_relations_urls_and_permissions(): void
    {
        [$admin, $staff, $prods] = $this->seedCatalog();

        $this->registerPanels(
            Panel::make('admin')
                ->access(static fn (Authenticatable $u): bool => true)
                ->resource(WhCategoryResource::class)
                ->resource(WhProductResource::class)
                ->widget(
                    TableWidget::make('san-pham-moi', WhProductResource::class, 2, static fn (): array => [
                        ImageColumn::make('photo')->label('Ảnh'),
                        TextColumn::make('name')->label('Tên')->url(
                            static fn (Model $record): string => '/admin/products/'.(string) $record->getKey(),
                        ),
                        TextColumn::make('category_id')->label('Danh mục')->relationship(WhCategoryModel::class, 'name'),
                    ])->title('Sản phẩm mới')->span(WidgetSpan::Main),
                )
                ->widget(
                    TableWidget::make('chi-admin', WhProductResource::class, 1, static fn (): array => [
                        TextColumn::make('name'),
                    ])->canView(static fn (Authenticatable $u): bool => (string) ($u->email ?? '') === 'admin@example.vn'),
                )
                ->widget(
                    TableWidget::make('noi-bat', WhProductResource::class, 5, static fn (): array => [
                        TextColumn::make('name')->label('Tên'),
                    ])->query(static fn (Builder $q): Builder => $q->where('featured', '=', true)->orWhere('name', '=', 'Ẩn đi')),
                ),
        );

        // Dashboard schema lists visible table widgets with resolved resource slug.
        $schemaRes = $this->actingAs($admin)->getJson('/admin/_schema')->assertOk();
        JsonSchema::assert('Page', (string) $schemaRes->getContent());
        $this->assertSame(['san-pham-moi', 'chi-admin', 'noi-bat'], array_column($schemaRes->json('widgets'), 'id'));
        $this->assertSame('products', $schemaRes->json('widgets.0.resource'));

        // Two newest live records in Query(user) ("Ẩn đi" and trashed row excluded); hidden category -> null.
        $res = $this->actingAs($admin)->getJson('/admin/_widgets/san-pham-moi')->assertOk();
        $body = (string) $res->getContent();
        JsonSchema::assert('TableWidgetData', $body);

        /** @var array{data: list<array<string, mixed>>} $decoded */
        $decoded = json_decode($body, true, 512, JSON_THROW_ON_ERROR);
        $this->assertSame([
            [
                '_key' => (string) $prods[2],
                '_can' => ['update' => true, 'delete' => false],
                '_urls' => ['name' => '/admin/products/'.(string) $prods[2]],
                'photo' => null,
                'name' => 'Giảm 50%_off',
                'category.name' => null,
            ],
            [
                '_key' => (string) $prods[1],
                '_can' => ['update' => false, 'delete' => true],
                'media' => ['photo' => '/admin/_files/products/'.(string) $prods[1].'/photo'],
                '_urls' => ['name' => '/admin/products/'.(string) $prods[1]],
                'photo' => 'tinoleaf/products/photo/abc123.jpg',
                'name' => 'BÁNH KEM ĐẶC BIỆT',
                'category.name' => 'Bánh kem',
            ],
        ], $decoded['data']);

        // TableWidget::query() cannot escape Resource::query($user) or soft-delete filter via orWhere.
        $narrowRes = $this->actingAs($admin)->getJson('/admin/_widgets/noi-bat')->assertOk();
        JsonSchema::assert('TableWidgetData', (string) $narrowRes->getContent());
        $this->assertSame(['BÁNH KEM ĐẶC BIỆT'], array_column($narrowRes->json('data'), 'name'));

        // Unknown widget -> 404.
        $this->actingAs($admin)->getJson('/admin/_widgets/khong-co')->assertNotFound();

        // Staff lacks resource viewAny and chi-admin canView -> 403 and widgets omitted from _schema.
        $this->actingAs($staff)->getJson('/admin/_widgets/san-pham-moi')->assertForbidden();
        $this->actingAs($staff)->getJson('/admin/_widgets/chi-admin')->assertForbidden();
        $staffSchema = $this->actingAs($staff)->getJson('/admin/_schema')->assertOk();
        JsonSchema::assert('Page', (string) $staffSchema->getContent());
        $this->assertArrayNotHasKey('widgets', $staffSchema->json());

        // Guest -> 401.
        auth()->logout();
        $this->getJson('/admin/_widgets/san-pham-moi')->assertUnauthorized();
    }

    public function test_stats_widget_data_failure_isolation_reporting_and_intentional_4xx(): void
    {
        [$admin, $staff] = $this->seedCatalog();

        $this->registerPanels(
            Panel::make('admin')
                ->access(static fn (Authenticatable $u): bool => true)
                ->resource(WhCategoryResource::class)
                ->resource(WhProductResource::class)
                ->widget(
                    StatsWidget::make('so-lieu')
                        ->stat(Stat::number('Sản phẩm', static function (WidgetContext $ctx): StatValue {
                            $count = WhProductResource::query($ctx->user)->count();

                            return StatValue::of($count)
                                ->trend(12.14)
                                ->description((string) ($ctx->user->email ?? '').' '.$ctx->timezone->getName());
                        }))
                        ->stat(Stat::money('Doanh thu', static fn (): StatValue => StatValue::of(390000)
                            ->badge('Cần xem', Color::Warning))),
                )
                ->widget(
                    StatsWidget::make('chia-cho-khong')
                        ->stat(Stat::percent('Tỉ lệ huỷ', static fn (): StatValue => StatValue::of(NAN))),
                )
                ->widget(
                    StatsWidget::make('vo-cuc')
                        ->stat(Stat::number('Vô cực', static fn (): StatValue => StatValue::of(INF))),
                )
                ->widget(
                    StatsWidget::make('loi-sql')
                        ->stat(Stat::number('Lỗi', static function (): StatValue {
                            DB::table('no_such_tinoleaf_widget_table')->count();

                            return StatValue::of(0);
                        })),
                )
                ->widget(
                    StatsWidget::make('tu-choi')
                        ->stat(Stat::number('Từ chối', static function (): StatValue {
                            throw new HttpException(409, 'Đang khoá sổ.');
                        })),
                )
                ->widget(
                    StatsWidget::make('chi-admin-so')
                        ->canView(static fn (Authenticatable $u): bool => (string) ($u->email ?? '') === 'admin@example.vn')
                        ->stat(Stat::number('Bí mật', static fn (): StatValue => StatValue::of(1))),
                ),
        );

        $res = $this->actingAs($admin)->getJson('/admin/_widgets/so-lieu')->assertOk();
        $body = (string) $res->getContent();
        JsonSchema::assert('StatsData', $body);

        $this->assertSame([
            'stats' => [
                [
                    'label' => 'Sản phẩm',
                    'value' => 3,
                    'format' => 'number',
                    'description' => 'admin@example.vn Asia/Ho_Chi_Minh',
                    'badge' => ['label' => '+12,1%', 'color' => 'success'],
                ],
                [
                    'label' => 'Doanh thu',
                    'value' => 390000,
                    'format' => 'money',
                    'currency' => 'VND',
                    'badge' => ['label' => 'Cần xem', 'color' => 'warning'],
                ],
            ],
        ], json_decode($body, true, 512, JSON_THROW_ON_ERROR));

        // Capture report($e) calls to verify every failure is reported exactly once with panel_id & widget_id.
        /** @var list<Throwable> $reported */
        $reported = [];
        $handler = $this->app->make(ExceptionHandler::class);
        if (method_exists($handler, 'reportable')) {
            $handler->reportable(static function (Throwable $e) use (&$reported): bool {
                $reported[] = $e;

                return false;
            });
        }

        foreach (['chia-cho-khong', 'vo-cuc', 'loi-sql'] as $failingId) {
            $beforeCount = count($reported);
            $failRes = $this->actingAs($admin)->getJson('/admin/_widgets/'.$failingId)->assertStatus(500);
            $failBody = (string) $failRes->getContent();
            JsonSchema::assert('Error', $failBody);
            $this->assertSame('{"message":"The widget could not be loaded."}', $failBody);
            $this->assertStringNotContainsString('no_such_tinoleaf_widget_table', $failBody);

            $this->assertCount($beforeCount + 1, $reported, "Widget {$failingId} must call report() exactly once.");
            $last = $reported[$beforeCount];
            $this->assertStringContainsString($failingId, $last->getMessage());
            $this->assertStringContainsString('admin', $last->getMessage());
            if (method_exists($last, 'context')) {
                $this->assertSame(['panel_id' => 'admin', 'widget_id' => $failingId], $last->context());
            }
        }

        // Intentional 4xx HTTP error passes through without calling report().
        $beforeIntentional = count($reported);
        $conflict = $this->actingAs($admin)->getJson('/admin/_widgets/tu-choi')->assertStatus(409);
        JsonSchema::assert('Error', (string) $conflict->getContent());
        $this->assertSame('Đang khoá sổ.', $conflict->json('message'));
        $this->assertCount($beforeIntentional, $reported);

        // Staff sees stats without canView, but gets 403 on chi-admin-so and omits it from _schema.
        $this->actingAs($staff)->getJson('/admin/_widgets/so-lieu')->assertOk();
        $this->actingAs($staff)->getJson('/admin/_widgets/chi-admin-so')->assertForbidden();
        $staffPage = $this->actingAs($staff)->getJson('/admin/_schema')->assertOk();
        $this->assertSame(
            ['so-lieu', 'chia-cho-khong', 'vo-cuc', 'loi-sql', 'tu-choi'],
            array_column($staffPage->json('widgets'), 'id'),
        );
    }

    public function test_chart_widget_ranges_permission_before_range_validation_and_failure_isolation(): void
    {
        $admin = self::makeUser(1, 'admin@example.vn');
        $staff = self::makeUser(2, 'staff@example.vn');

        $this->registerPanels(
            Panel::make('admin')
                ->access(static fn (Authenticatable $u): bool => true)
                ->widget(
                    ChartWidget::make('doanh-thu', 'Doanh thu theo ngày')
                        ->bar()
                        ->money('VND')
                        ->ranges(
                            ChartRange::make('7d', '7 ngày'),
                            ChartRange::make('14d', '14 ngày'),
                        )
                        ->defaultRange('14d')
                        ->canView(static fn (Authenticatable $u): bool => (string) ($u->email ?? '') === 'admin@example.vn')
                        ->load(static fn (WidgetContext $ctx): ChartData => ChartData::make(['T2', 'T3'])
                            ->series(ChartSeries::make($ctx->range, [100000, 250000])->color(Color::Success))
                            ->summary('350.000 đ')
                            ->delta('+14,2%')
                            ->deltaTone(Color::Success)),
                )
                ->widget(
                    ChartWidget::make('khong-range', 'Biểu đồ cố định')
                        ->line()
                        ->load(static fn (): ChartData => ChartData::make(['T1', 'T2'])
                            ->series(ChartSeries::make('Đơn', [5, 8]))),
                )
                ->widget(
                    ChartWidget::make('nan-chart', 'Biểu đồ lỗi số')
                        ->bar()
                        ->load(static fn (): ChartData => ChartData::make(['T1'])
                            ->series(ChartSeries::make('Bad', [NAN]))),
                )
                ->widget(
                    StatsWidget::make('plain-stat')
                        ->stat(Stat::number('Tổng', static fn (): StatValue => StatValue::of(10))),
                ),
        );

        // Omitting ?range= resolves to defaultRange ('14d').
        $defaultRes = $this->actingAs($admin)->getJson('/admin/_widgets/doanh-thu')->assertOk();
        JsonSchema::assert('ChartWidgetData', (string) $defaultRes->getContent());
        $this->assertSame('14d', $defaultRes->json('series.0.name'));

        // Explicit valid range ('7d').
        $explicitRes = $this->actingAs($admin)->getJson('/admin/_widgets/doanh-thu?range=7d')->assertOk();
        JsonSchema::assert('ChartWidgetData', (string) $explicitRes->getContent());
        $this->assertSame('7d', $explicitRes->json('series.0.name'));

        // Invalid range on chart with ranges -> 422 ValidationError at errors.range.
        $badRange = $this->actingAs($admin)->getJson('/admin/_widgets/doanh-thu?range=99d')->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $badRange->getContent());
        $this->assertSame('Biểu đồ không có khoảng thời gian này.', $badRange->json('errors.range.0'));

        // ?range= on chart without ranges or on non-chart widget -> 422.
        $noRangeChart = $this->actingAs($admin)->getJson('/admin/_widgets/khong-range?range=7d')->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $noRangeChart->getContent());

        $statRange = $this->actingAs($admin)->getJson('/admin/_widgets/plain-stat?range=7d')->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $statRange->getContent());

        // Permission check (403) MUST happen BEFORE ?range= validation (422).
        $deniedWithBadRange = $this->actingAs($staff)->getJson('/admin/_widgets/doanh-thu?range=bogus')->assertForbidden();
        JsonSchema::assert('Error', (string) $deniedWithBadRange->getContent());

        // Non-finite chart value -> isolated 500 with generic message.
        $nanRes = $this->actingAs($admin)->getJson('/admin/_widgets/nan-chart')->assertStatus(500);
        JsonSchema::assert('Error', (string) $nanRes->getContent());
        $this->assertSame('{"message":"The widget could not be loaded."}', (string) $nanRes->getContent());
    }

    public function test_widget_configuration_mistakes_fail_panel_check(): void
    {
        $cols = static fn (): array => [TextColumn::make('name')];
        $cases = [
            'bad id' => [
                static fn (): Panel => Panel::make('w-bad-id')
                    ->path('/w-bad-id')
                    ->access(static fn (): bool => true)
                    ->resource(WhCategoryResource::class)
                    ->resource(WhProductResource::class)
                    ->widget(TableWidget::make('Mới', WhProductResource::class, 5, $cols)),
                'Mới',
            ],
            'duplicate id' => [
                static fn (): Panel => Panel::make('w-dup')
                    ->path('/w-dup')
                    ->access(static fn (): bool => true)
                    ->resource(WhCategoryResource::class)
                    ->resource(WhProductResource::class)
                    ->widget(TableWidget::make('moi', WhProductResource::class, 5, $cols))
                    ->widget(TableWidget::make('moi', WhProductResource::class, 5, $cols)),
                'moi',
            ],
            'limit over 100' => [
                static fn (): Panel => Panel::make('w-limit')
                    ->path('/w-limit')
                    ->access(static fn (): bool => true)
                    ->resource(WhCategoryResource::class)
                    ->resource(WhProductResource::class)
                    ->widget(TableWidget::make('moi', WhProductResource::class, 101, $cols)),
                'the limit is 1 to 100',
            ],
            'resource not in panel' => [
                static fn (): Panel => Panel::make('w-no-res')
                    ->path('/w-no-res')
                    ->access(static fn (): bool => true)
                    ->widget(TableWidget::make('moi', WhProductResource::class, 5, $cols)),
                'no resource',
            ],
            'no column' => [
                static fn (): Panel => Panel::make('w-no-col')
                    ->path('/w-no-col')
                    ->access(static fn (): bool => true)
                    ->resource(WhCategoryResource::class)
                    ->resource(WhProductResource::class)
                    ->widget(TableWidget::make('moi', WhProductResource::class, 5, static fn (): array => [])),
                'has no column',
            ],
        ];

        foreach ($cases as $name => [$factory, $want]) {
            try {
                $factory()->check();
                $this->fail("Expected PanelConfigurationException for case: {$name}");
            } catch (PanelConfigurationException $e) {
                $this->assertStringContainsString($want, $e->getMessage(), "Case {$name}");
            }
        }
    }

    /**
     * @return array{0: User, 1: User, 2: list<int>}
     */
    private function seedCatalog(): array
    {
        $admin = self::makeUser(1, 'admin@example.vn');
        $staff = self::makeUser(2, 'staff@example.vn');

        $catVisible = WhCategoryModel::query()->create(['name' => 'Bánh kem']);
        $catHidden = WhCategoryModel::query()->create(['name' => 'Kín']);

        $p1 = WhProductModel::query()->create(['name' => 'Bánh kem dâu', 'category_id' => $catVisible->getKey(), 'featured' => false]);
        $p2 = WhProductModel::query()->create(['name' => 'BÁNH KEM ĐẶC BIỆT', 'category_id' => $catVisible->getKey(), 'photo' => 'tinoleaf/products/photo/abc123.jpg', 'featured' => true]);
        $p3 = WhProductModel::query()->create(['name' => 'Giảm 50%_off', 'category_id' => $catHidden->getKey(), 'featured' => false]);
        WhProductModel::query()->create(['name' => 'Ẩn đi', 'category_id' => $catVisible->getKey(), 'featured' => true]);
        $trashed = WhProductModel::query()->create(['name' => 'Đã xóa', 'category_id' => $catVisible->getKey(), 'featured' => true]);
        $trashed->delete();

        return [$admin, $staff, [(int) $p1->getKey(), (int) $p2->getKey(), (int) $p3->getKey()]];
    }

    private function registerPanels(Panel ...$panels): void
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

    private static function makeUser(int $id, string $email): User
    {
        $user = new User;
        $user->forceFill([
            'id' => $id,
            'name' => explode('@', $email)[0],
            'email' => $email,
        ]);

        return $user;
    }
}

final class WhCategoryModel extends Model
{
    protected $table = 'wh_categories';

    protected $guarded = [];
}

final class WhProductModel extends Model
{
    use SoftDeletes;

    protected $table = 'wh_products';

    protected $guarded = [];
}

final class WhCategoryPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return (string) ($user->email ?? '') === 'admin@example.vn';
    }

    public function view(Authenticatable $user, WhCategoryModel $record): bool
    {
        return true;
    }

    public function create(Authenticatable $user): bool
    {
        return false;
    }

    public function update(Authenticatable $user, WhCategoryModel $record): bool
    {
        return false;
    }

    public function delete(Authenticatable $user, WhCategoryModel $record): bool
    {
        return false;
    }
}

final class WhProductPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return (string) ($user->email ?? '') === 'admin@example.vn';
    }

    public function view(Authenticatable $user, WhProductModel $record): bool
    {
        return true;
    }

    public function create(Authenticatable $user): bool
    {
        return false;
    }

    public function update(Authenticatable $user, WhProductModel $record): bool
    {
        return $record->name === 'Giảm 50%_off';
    }

    public function delete(Authenticatable $user, WhProductModel $record): bool
    {
        return $record->name === 'BÁNH KEM ĐẶC BIỆT';
    }
}

final class WhCategoryResource extends Resource
{
    protected static string $model = WhCategoryModel::class;

    protected static ?string $slug = 'categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    protected static ?string $policy = WhCategoryPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return WhCategoryModel::query()->where('name', '<>', 'Kín');
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }
}

final class WhProductResource extends Resource
{
    protected static string $model = WhProductModel::class;

    protected static ?string $slug = 'products';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'sản phẩm';

    protected static string $pluralLabel = 'Sản phẩm';

    protected static ?string $policy = WhProductPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return WhProductModel::query()->where('name', '<>', 'Ẩn đi');
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }
}
