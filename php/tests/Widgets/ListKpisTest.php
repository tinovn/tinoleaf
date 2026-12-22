<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Widgets;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Contracts\Debug\ExceptionHandler;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;
use Throwable;
use Tinoleaf\Exceptions\PanelConfigurationException;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\SortDirection;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tables\TableTab;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;
use Tinoleaf\Widgets\ChartData;
use Tinoleaf\Widgets\ChartRange;
use Tinoleaf\Widgets\ChartSeries;
use Tinoleaf\Widgets\ChartWidget;
use Tinoleaf\Widgets\ListKpi;
use Tinoleaf\Widgets\ListKpis;
use Tinoleaf\Widgets\ListKpiValue;
use Tinoleaf\Widgets\WidgetContext;

final class ListKpisTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Schema::create('lk_orders', static function (Blueprint $table): void {
            $table->id();
            $table->string('code');
            $table->string('branch');
            $table->string('status');
            $table->bigInteger('total')->default(0);
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('lk_categories', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('lk_faults', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('lk_batches', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });
    }

    private int $nextUserId = 1;

    private function makeUser(string $email, bool $admin = true): User
    {
        $user = new User;
        $user->forceFill([
            'id' => $this->nextUserId++,
            'name' => $email,
            'email' => $email,
            'password' => 'secret',
            'is_admin' => $admin,
        ]);

        return $user;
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

    private function registerTestPanel(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->path('/admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resource(LkOrderResource::class)
                ->resource(LkCategoryResource::class)
                ->resource(LkFaultyResource::class)
                ->resource(LkBatchFailResource::class),
        );
    }

    public function test_backward_compatibility_and_authorization_order(): void
    {
        $this->registerTestPanel();

        $admin = $this->makeUser('admin@example.vn', true);
        $hcm = $this->makeUser('hcm@example.vn', true);
        $restricted = $this->makeUser('restricted@example.vn', true);
        $customer = $this->makeUser('customer@example.vn', false);

        // Unauthenticated requests answer 401 before anything else.
        $this->getJson('/admin/_list-kpis/orders')->assertStatus(401);
        $this->getJson('/admin/_widgets/orders-list-trend')->assertStatus(401);

        // Resource without listKpis omits `list_kpis` in `_schema` and answers 404 on `/_list-kpis`.
        $catSchema = $this->actingAs($admin)->getJson('/admin/_schema?page=categories');
        $catSchema->assertOk();
        JsonSchema::assert('Page', (string) $catSchema->getContent());
        $this->assertArrayNotHasKey('list_kpis', $catSchema->json());
        $this->actingAs($admin)->getJson('/admin/_list-kpis/categories')->assertStatus(404);

        // Authorization order on /_list-kpis/{resource}: 403 panel -> 404 -> 403 !canViewAny.
        $this->actingAs($customer)->getJson('/admin/_list-kpis/orders')->assertStatus(403);
        $this->actingAs($admin)->getJson('/admin/_list-kpis/unknown')->assertStatus(404);
        $this->actingAs($restricted)->getJson('/admin/_list-kpis/orders')->assertStatus(403);

        // Authorization order on detail ChartWidget (`orders-list-trend` omitted `->canView(..)`):
        // 403 panel -> 403 !R::canViewAny (BEFORE ?range= 422!).
        $this->actingAs($customer)->getJson('/admin/_widgets/orders-list-trend')->assertStatus(403);
        $this->actingAs($restricted)->getJson('/admin/_widgets/orders-list-trend?range=bogus')->assertStatus(403);
        $this->actingAs($admin)->getJson('/admin/_widgets/orders-list-trend?range=bogus')->assertStatus(422);
        $this->actingAs($hcm)->getJson('/admin/_widgets/orders-admin-chart')->assertStatus(403);

        // `_schema?page=orders`: admin sees 2 charts; hcm sees only `orders-list-trend`.
        $adminSchema = $this->actingAs($admin)->getJson('/admin/_schema?page=orders');
        $adminSchema->assertOk();
        JsonSchema::assert('Page', (string) $adminSchema->getContent());
        $this->assertCount(2, $adminSchema->json('list_kpis.charts'));

        $hcmSchema = $this->actingAs($hcm)->getJson('/admin/_schema?page=orders');
        $hcmSchema->assertOk();
        JsonSchema::assert('Page', (string) $hcmSchema->getContent());
        $this->assertCount(1, $hcmSchema->json('list_kpis.charts'));
        $this->assertSame('orders-list-trend', $hcmSchema->json('list_kpis.charts.0.id'));
    }

    public function test_per_tile_and_whole_batch_error_isolation(): void
    {
        $this->registerTestPanel();
        $admin = $this->makeUser('admin@example.vn', true);

        $res = $this->actingAs($admin)->getJson('/admin/_list-kpis/faulty');
        $res->assertOk();
        $raw = (string) $res->getContent();
        JsonSchema::assert('ListKpisData', $raw);
        $this->assertStringNotContainsString('secret_col', $raw);
        $this->assertStringNotContainsString('private_table', $raw);
        $this->assertSame([
            'items' => [
                ['id' => 'ok-tile', 'value' => 7, 'note' => 'Hôm nay: +2'],
                ['id' => 'err-tile', 'error' => true],
                ['id' => 'nan-tile', 'error' => true],
                ['id' => 'inf-tile', 'error' => true],
                ['id' => 'empty-note-tile', 'value' => 42],
            ],
        ], $res->json());

        $reported = [];
        $handler = $this->app->make(ExceptionHandler::class);
        if (method_exists($handler, 'reportable')) {
            $handler->reportable(static function (Throwable $e) use (&$reported): bool {
                $reported[] = $e;

                return false;
            });
        }

        $batchRes = $this->actingAs($admin)->getJson('/admin/_list-kpis/batch-fail');
        $batchRes->assertOk();
        $batchRaw = (string) $batchRes->getContent();
        JsonSchema::assert('ListKpisData', $batchRaw);
        $this->assertStringNotContainsString('secret_db_host', $batchRaw);
        $this->assertCount(1, $reported, 'loadBatch failure must call report() exactly once.');
        $this->assertSame([
            'items' => [
                ['id' => 'first', 'error' => true],
                ['id' => 'second', 'error' => true],
            ],
        ], $batchRes->json());
    }

    public function test_empty_table_scoping_trash_and_sql_query_count(): void
    {
        $this->registerTestPanel();

        $admin = $this->makeUser('admin@example.vn', true);
        $hcm = $this->makeUser('hcm@example.vn', true);
        $hn = $this->makeUser('hn@example.vn', true);

        // 1) Empty table returns 0 for counts and money (never null) on SQLite, PG 18, and MySQL 8.4.
        $emptyRes = $this->actingAs($admin)->getJson('/admin/_list-kpis/orders');
        $emptyRes->assertOk();
        JsonSchema::assert('ListKpisData', (string) $emptyRes->getContent());
        $this->assertSame([
            'items' => [
                ['id' => 'pending', 'value' => 0],
                ['id' => 'shipping', 'value' => 0],
                ['id' => 'paid-revenue', 'value' => 0],
                ['id' => 'cancelled', 'value' => 0],
            ],
        ], $emptyRes->json());

        // 2) Seed two branches + soft-deleted rows.
        $seed = static function (string $code, string $branch, string $status, int $total, bool $deleted = false): void {
            $order = new LkOrderModel;
            $order->forceFill([
                'code' => $code,
                'branch' => $branch,
                'status' => $status,
                'total' => $total,
            ]);
            $order->save();
            if ($deleted) {
                $order->delete();
            }
        };

        $seed('HCM-1', 'HCM', 'new', 100_000);
        $seed('HCM-2', 'HCM', 'new', 200_000);
        $seed('HCM-3', 'HCM', 'ship', 300_000);
        $seed('HCM-4', 'HCM', 'paid', 500_000);
        $seed('HCM-5', 'HCM', 'paid', 750_000);
        $seed('HCM-6', 'HCM', 'cancel', 90_000);
        $seed('HCM-DEL-1', 'HCM', 'new', 999_000, true);
        $seed('HCM-DEL-2', 'HCM', 'paid', 8_888_000, true);

        $seed('HN-1', 'HN', 'new', 150_000);
        $seed('HN-2', 'HN', 'paid', 400_000);
        $seed('HN-DEL-1', 'HN', 'paid', 7_777_000, true);

        // 3) Measure SQL query count on `lk_orders`.
        $orderSqlCount = 0;
        DB::listen(static function (QueryExecuted $query) use (&$orderSqlCount): void {
            if (str_contains(strtolower($query->sql), 'lk_orders')) {
                $orderSqlCount++;
            }
        });

        // `_schema?page=orders` runs 0 SQL queries on `lk_orders` (collapsed charts do not query).
        $orderSqlCount = 0;
        $this->actingAs($hcm)->getJson('/admin/_schema?page=orders')->assertOk();
        $this->assertSame(0, $orderSqlCount);

        // `/_list-kpis/orders` with loadBatch adds exactly 1 SQL query.
        $orderSqlCount = 0;
        $hcmKpi = $this->actingAs($hcm)->getJson('/admin/_list-kpis/orders');
        $hcmKpi->assertOk();
        $this->assertSame(1, $orderSqlCount);
        JsonSchema::assert('ListKpisData', (string) $hcmKpi->getContent());
        $this->assertSame([
            'items' => [
                ['id' => 'pending', 'value' => 2],
                ['id' => 'shipping', 'value' => 1],
                ['id' => 'paid-revenue', 'value' => 1_250_000],
                ['id' => 'cancelled', 'value' => 1],
            ],
        ], $hcmKpi->json());

        // 4) HN user gets distinct numbers matching their own branch scope.
        $hnKpi = $this->actingAs($hn)->getJson('/admin/_list-kpis/orders');
        $hnKpi->assertOk();
        $this->assertSame([
            'items' => [
                ['id' => 'pending', 'value' => 1],
                ['id' => 'shipping', 'value' => 0],
                ['id' => 'paid-revenue', 'value' => 400_000],
                ['id' => 'cancelled', 'value' => 0],
            ],
        ], $hnKpi->json());

        // 5) Tile counts match `_rows/orders?tab=pending` for each user.
        foreach ([[$hcm, 2], [$hn, 1], [$admin, 3]] as [$u, $want]) {
            $rows = $this->actingAs($u)->getJson('/admin/_rows/orders?tab=pending');
            $rows->assertOk();
            $this->assertSame($want, $rows->json('total'));
        }

        // 6) Expanding chart calls `_widgets/orders-list-trend` and runs 1 scoped SQL query.
        $orderSqlCount = 0;
        $chartRes = $this->actingAs($hn)->getJson('/admin/_widgets/orders-list-trend');
        $chartRes->assertOk();
        JsonSchema::assert('ChartWidgetData', (string) $chartRes->getContent());
        $this->assertSame(1, $orderSqlCount);
        $this->assertSame([2], $chartRes->json('series.0.values'));
    }

    public function test_panel_checker_rejects_invalid_list_kpis(): void
    {
        $cases = [
            'empty' => [LkCheckEmptyResource::class, '1 to 6'],
            'too many items' => [LkCheckTooManyResource::class, '1 to 6'],
            'duplicate id' => [LkCheckDupIdResource::class, 'duplicate'],
            'missing loader' => [LkCheckNoLoaderResource::class, 'load'],
            'bad currency' => [LkCheckBadCurrencyResource::class, 'ISO 4217'],
            'unknown filter_tab' => [LkCheckBadTabResource::class, 'missing'],
            'is_all filter_tab' => [LkCheckAllTabResource::class, 'is_all'],
            'too many charts' => [LkCheckTooManyChartsResource::class, 'at most 2'],
        ];

        foreach ($cases as $name => [$resourceClass, $expected]) {
            try {
                Panel::make('admin')
                    ->access(static fn (): bool => true)
                    ->resource($resourceClass)
                    ->check();
                $this->fail("Case `{$name}` did not throw PanelConfigurationException");
            } catch (PanelConfigurationException $e) {
                $this->assertStringContainsString($expected, $e->getMessage(), "Case `{$name}`");
            }
        }

        // Duplicate chart id colliding with dashboard widget.
        try {
            Panel::make('admin')
                ->access(static fn (): bool => true)
                ->resource(LkCheckCollideChartResource::class)
                ->widget(
                    ChartWidget::make('shared-id', 'Dashboard')
                        ->load(static fn (): ChartData => ChartData::make(['A'])->series(ChartSeries::make('S', [1]))),
                )
                ->check();
            $this->fail('Duplicate chart id did not throw PanelConfigurationException');
        } catch (PanelConfigurationException $e) {
            $this->assertStringContainsString('two widgets use the id `shared-id`', $e->getMessage());
        }
    }
}

final class LkOrderModel extends Model
{
    use SoftDeletes;

    protected $table = 'lk_orders';

    protected $guarded = [];
}

final class LkCategoryModel extends Model
{
    protected $table = 'lk_categories';

    protected $guarded = [];
}

final class LkFaultModel extends Model
{
    protected $table = 'lk_faults';

    protected $guarded = [];
}

final class LkBatchModel extends Model
{
    protected $table = 'lk_batches';

    protected $guarded = [];
}

final class LkAllowPolicy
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

final class LkOrderPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return (string) ($user->email ?? '') !== 'restricted@example.vn';
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return $this->viewAny($user);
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

final class LkOrderResource extends Resource
{
    protected static string $model = LkOrderModel::class;

    protected static ?string $policy = LkOrderPolicy::class;

    protected static ?string $slug = 'orders';

    protected static Icon $icon = Icon::Clipboard;

    protected static string $label = 'đơn hàng';

    protected static string $pluralLabel = 'Đơn hàng';

    public static function query(Authenticatable $user): Builder
    {
        $email = (string) ($user->email ?? '');

        return match ($email) {
            'hcm@example.vn' => LkOrderModel::query()->where('lk_orders.branch', '=', 'HCM'),
            'hn@example.vn' => LkOrderModel::query()->where('lk_orders.branch', '=', 'HN'),
            default => LkOrderModel::query(),
        };
    }

    public static function table(Table $table): Table
    {
        return $table
            ->perPage(10)
            ->tabs([
                TableTab::all('Tất cả'),
                TableTab::make('pending', 'Chờ xử lý')
                    ->query(static fn (Builder $q): Builder => $q->where('lk_orders.status', '=', 'new')),
                TableTab::make('shipping', 'Đang giao')
                    ->query(static fn (Builder $q): Builder => $q->where('lk_orders.status', '=', 'ship')),
                TableTab::make('cancelled', 'Đã huỷ')
                    ->query(static fn (Builder $q): Builder => $q->where('lk_orders.status', '=', 'cancel')),
            ])
            ->column(TextColumn::make('code')->label('Mã đơn')->searchable()->sortable())
            ->column(TextColumn::make('status')->label('Trạng thái')->sortable())
            ->column(MoneyColumn::make('total')->label('Tổng tiền')->vnd()->sortable())
            ->defaultSort('id', SortDirection::Asc);
    }

    public static function canViewAny(Authenticatable $user): bool
    {
        return (string) ($user->email ?? '') !== 'restricted@example.vn';
    }

    public static function canView(Authenticatable $user, Model $record): bool
    {
        return self::canViewAny($user);
    }

    public static function canCreate(Authenticatable $user): bool
    {
        return false;
    }

    public static function canUpdate(Authenticatable $user, Model $record): bool
    {
        return false;
    }

    public static function canDelete(Authenticatable $user, Model $record): bool
    {
        return false;
    }

    public static function listKpis(): ?ListKpis
    {
        return ListKpis::make()
            ->kpis([
                ListKpi::number('pending', 'Chờ xử lý')
                    ->icon(Icon::Clock)
                    ->color(Color::Warning)
                    ->filterTab('pending'),
                ListKpi::number('shipping', 'Đang giao')
                    ->icon(Icon::Send)
                    ->color(Color::Info)
                    ->filterTab('shipping'),
                ListKpi::money('paid-revenue', 'Doanh thu đã thanh toán', 'VND')
                    ->icon(Icon::Coins)
                    ->color(Color::Success),
                ListKpi::number('cancelled', 'Đã huỷ')
                    ->icon(Icon::Warning)
                    ->color(Color::Neutral)
                    ->filterTab('cancelled'),
            ])
            ->loadBatch(static function (WidgetContext $ctx): array {
                $eloquent = self::query($ctx->user);
                $sub = $eloquent->toBase()->cloneWithout(['orders']);
                $row = $eloquent->getConnection()
                    ->query()
                    ->fromSub($sub, '_tl_kpi')
                    ->selectRaw(
                        "COUNT(CASE WHEN status = 'new' THEN 1 END) AS pending, ".
                        "COUNT(CASE WHEN status = 'ship' THEN 1 END) AS shipping, ".
                        "COALESCE(SUM(CASE WHEN status = 'paid' THEN total ELSE 0 END), 0) AS paid_revenue, ".
                        "COUNT(CASE WHEN status = 'cancel' THEN 1 END) AS cancelled",
                    )
                    ->first();

                return [
                    'pending' => ListKpiValue::of((int) ($row->pending ?? 0)),
                    'shipping' => ListKpiValue::of((int) ($row->shipping ?? 0)),
                    'paid-revenue' => ListKpiValue::of((int) ($row->paid_revenue ?? 0)),
                    'cancelled' => ListKpiValue::of((int) ($row->cancelled ?? 0)),
                ];
            })
            // Deliberately omits `->canView(..)` on orders-list-trend to verify automatic R::canViewAny wrapping.
            ->charts([
                ChartWidget::make('orders-list-trend', 'Xu hướng đơn hàng')
                    ->line()
                    ->number()
                    ->ranges(
                        ChartRange::make('7d', '7 ngày'),
                        ChartRange::make('14d', '14 ngày'),
                    )
                    ->defaultRange('14d')
                    ->load(static function (WidgetContext $ctx): ChartData {
                        $cnt = self::query($ctx->user)->count();

                        return ChartData::make(['Hôm nay'])->series(ChartSeries::make('Số đơn', [$cnt]));
                    }),
                ChartWidget::make('orders-admin-chart', 'Chi tiết quản trị')
                    ->bar()
                    ->number()
                    ->canView(static fn (Authenticatable $u): bool => (string) ($u->email ?? '') === 'admin@example.vn')
                    ->load(static fn (): ChartData => ChartData::make(['T1'])->series(ChartSeries::make('A', [1]))),
            ])
            ->chartsLabel('Xem biểu đồ đơn hàng');
    }
}

final class LkCategoryResource extends Resource
{
    protected static string $model = LkCategoryModel::class;

    protected static ?string $policy = LkAllowPolicy::class;

    protected static ?string $slug = 'categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    public static function query(Authenticatable $user): Builder
    {
        return LkCategoryModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }

    public static function canViewAny(Authenticatable $user): bool
    {
        return true;
    }

    public static function canView(Authenticatable $user, Model $record): bool
    {
        return true;
    }

    public static function canCreate(Authenticatable $user): bool
    {
        return false;
    }

    public static function canUpdate(Authenticatable $user, Model $record): bool
    {
        return false;
    }

    public static function canDelete(Authenticatable $user, Model $record): bool
    {
        return false;
    }
}

final class LkFaultyResource extends Resource
{
    protected static string $model = LkFaultModel::class;

    protected static ?string $policy = LkAllowPolicy::class;

    protected static ?string $slug = 'faulty';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'mục';

    protected static string $pluralLabel = 'Mục lỗi';

    public static function query(Authenticatable $user): Builder
    {
        return LkFaultModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }

    public static function canViewAny(Authenticatable $user): bool
    {
        return true;
    }

    public static function canView(Authenticatable $user, Model $record): bool
    {
        return true;
    }

    public static function canCreate(Authenticatable $user): bool
    {
        return false;
    }

    public static function canUpdate(Authenticatable $user, Model $record): bool
    {
        return false;
    }

    public static function canDelete(Authenticatable $user, Model $record): bool
    {
        return false;
    }

    public static function listKpis(): ?ListKpis
    {
        return ListKpis::make()->kpis([
            ListKpi::number('ok-tile', 'Bình thường')
                ->load(static fn (): ListKpiValue => ListKpiValue::of(7, 'Hôm nay: +2')),
            ListKpi::number('err-tile', 'Lỗi SQL')
                ->load(static function (): ListKpiValue {
                    throw new RuntimeException('SELECT secret_col FROM private_table failed');
                }),
            ListKpi::percent('nan-tile', 'Chia không')
                ->decimals(1)
                ->load(static fn (): ListKpiValue => ListKpiValue::of(NAN)),
            ListKpi::number('inf-tile', 'Vô cực')
                ->load(static fn (): ListKpiValue => ListKpiValue::of(INF)),
            ListKpi::number('empty-note-tile', 'Ghi chú rỗng')
                ->load(static fn (): ListKpiValue => ListKpiValue::of(42, '')),
        ]);
    }
}

final class LkBatchFailResource extends Resource
{
    protected static string $model = LkBatchModel::class;

    protected static ?string $policy = LkAllowPolicy::class;

    protected static ?string $slug = 'batch-fail';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'nhãn';

    protected static string $pluralLabel = 'Nhãn';

    public static function query(Authenticatable $user): Builder
    {
        return LkBatchModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }

    public static function canViewAny(Authenticatable $user): bool
    {
        return true;
    }

    public static function canView(Authenticatable $user, Model $record): bool
    {
        return true;
    }

    public static function canCreate(Authenticatable $user): bool
    {
        return false;
    }

    public static function canUpdate(Authenticatable $user, Model $record): bool
    {
        return false;
    }

    public static function canDelete(Authenticatable $user, Model $record): bool
    {
        return false;
    }

    public static function listKpis(): ?ListKpis
    {
        return ListKpis::make()
            ->kpis([
                ListKpi::number('first', 'Ô một'),
                ListKpi::number('second', 'Ô hai'),
            ])
            ->loadBatch(static function (): array {
                throw new RuntimeException('connection lost to secret_db_host:5432');
            });
    }
}

abstract class LkBaseCheckResource extends Resource
{
    protected static string $model = LkOrderModel::class;

    protected static ?string $policy = LkAllowPolicy::class;

    protected static ?string $slug = 'orders';

    protected static Icon $icon = Icon::Clipboard;

    protected static string $label = 'đơn hàng';

    protected static string $pluralLabel = 'Đơn hàng';

    public static function query(Authenticatable $user): Builder
    {
        return LkOrderModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->tabs([
                TableTab::all('Tất cả'),
                TableTab::make('pending', 'Chờ xử lý')
                    ->query(static fn (Builder $q): Builder => $q->where('lk_orders.status', '=', 'new')),
            ])
            ->column(TextColumn::make('code')->label('Mã'));
    }

    public static function canViewAny(Authenticatable $user): bool
    {
        return true;
    }

    public static function canView(Authenticatable $user, Model $record): bool
    {
        return true;
    }

    public static function canCreate(Authenticatable $user): bool
    {
        return false;
    }

    public static function canUpdate(Authenticatable $user, Model $record): bool
    {
        return false;
    }

    public static function canDelete(Authenticatable $user, Model $record): bool
    {
        return false;
    }
}

final class LkCheckEmptyResource extends LkBaseCheckResource
{
    public static function listKpis(): ?ListKpis
    {
        return ListKpis::make();
    }
}

final class LkCheckTooManyResource extends LkBaseCheckResource
{
    public static function listKpis(): ?ListKpis
    {
        $noop = static fn (): ListKpiValue => ListKpiValue::of(0);

        return ListKpis::make()->kpis([
            ListKpi::number('a', 'A')->load($noop),
            ListKpi::number('b', 'B')->load($noop),
            ListKpi::number('c', 'C')->load($noop),
            ListKpi::number('d', 'D')->load($noop),
            ListKpi::number('e', 'E')->load($noop),
            ListKpi::number('f', 'F')->load($noop),
            ListKpi::number('g', 'G')->load($noop),
        ]);
    }
}

final class LkCheckDupIdResource extends LkBaseCheckResource
{
    public static function listKpis(): ?ListKpis
    {
        $noop = static fn (): ListKpiValue => ListKpiValue::of(0);

        return ListKpis::make()->kpis([
            ListKpi::number('dup', 'A')->load($noop),
            ListKpi::number('dup', 'B')->load($noop),
        ]);
    }
}

final class LkCheckNoLoaderResource extends LkBaseCheckResource
{
    public static function listKpis(): ?ListKpis
    {
        return ListKpis::make()->kpis([
            ListKpi::number('a', 'A'),
        ]);
    }
}

final class LkCheckBadCurrencyResource extends LkBaseCheckResource
{
    public static function listKpis(): ?ListKpis
    {
        return ListKpis::make()->kpis([
            ListKpi::money('rev', 'Rev', 'vnd')->load(static fn (): ListKpiValue => ListKpiValue::of(0)),
        ]);
    }
}

final class LkCheckBadTabResource extends LkBaseCheckResource
{
    public static function listKpis(): ?ListKpis
    {
        return ListKpis::make()->kpis([
            ListKpi::number('a', 'A')->filterTab('missing')->load(static fn (): ListKpiValue => ListKpiValue::of(0)),
        ]);
    }
}

final class LkCheckAllTabResource extends LkBaseCheckResource
{
    public static function listKpis(): ?ListKpis
    {
        return ListKpis::make()->kpis([
            ListKpi::number('a', 'A')->filterTab('all')->load(static fn (): ListKpiValue => ListKpiValue::of(0)),
        ]);
    }
}

final class LkCheckTooManyChartsResource extends LkBaseCheckResource
{
    public static function listKpis(): ?ListKpis
    {
        $chart = static fn (string $id): ChartWidget => ChartWidget::make($id, 'Biểu đồ')
            ->load(static fn (): ChartData => ChartData::make(['A'])->series(ChartSeries::make('S', [1])));

        return ListKpis::make()
            ->kpis([ListKpi::number('a', 'A')->load(static fn (): ListKpiValue => ListKpiValue::of(0))])
            ->charts([$chart('c1'), $chart('c2'), $chart('c3')]);
    }
}

final class LkCheckCollideChartResource extends LkBaseCheckResource
{
    public static function listKpis(): ?ListKpis
    {
        return ListKpis::make()
            ->kpis([ListKpi::number('a', 'A')->load(static fn (): ListKpiValue => ListKpiValue::of(0))])
            ->charts([
                ChartWidget::make('shared-id', 'Trùng')
                    ->load(static fn (): ChartData => ChartData::make(['A'])->series(ChartSeries::make('S', [1]))),
            ]);
    }
}
