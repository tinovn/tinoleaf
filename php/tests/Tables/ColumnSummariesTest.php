<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Tables;

use Carbon\CarbonImmutable;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Console\Support\SchemaChecker;
use Tinoleaf\Exceptions\PanelConfigurationException;
use Tinoleaf\Forms\Components\MoneyInput;
use Tinoleaf\Forms\Components\NumberInput;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Pages\CustomPage;
use Tinoleaf\Pages\PageTable;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Relations\HasManyRelation;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\NumberColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Filters\SelectFilter;
use Tinoleaf\Tables\SortDirection;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tables\TableTab;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;
use Tinoleaf\Widgets\TableWidget;

/**
 * Column summaries (`SummaryKind`, `ColumnSummaryValue`, `MoneyColumn`/`NumberColumn` `->sum()/->avg()/->min()/->max()`,
 * and `Rows.summaries`, `schema/v1` 1.17) across SQLite, PostgreSQL 18, and MySQL 8.4.
 */
final class ColumnSummariesTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Schema::dropIfExists('sum_orders');
        Schema::dropIfExists('sum_customers');

        Schema::create('sum_customers', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('sum_orders', static function ($table): void {
            $table->id();
            $table->string('code');
            $table->string('branch')->default('HCM');
            $table->unsignedBigInteger('customer_id')->nullable();
            $table->string('status')->default('new');
            $table->bigInteger('total')->nullable();
            $table->integer('items_count')->nullable();
            $table->boolean('is_priority')->default(false);
            $table->integer('secret_pin')->nullable();
            $table->bigInteger('salary')->nullable();
            $table->bigInteger('hidden_cost')->nullable();
            $table->timestamp('placed_at');
            $table->softDeletes();
            $table->timestamps();
        });

        $priorityPage = CustomPage::make('priority-ops', 'Đơn ưu tiên')
            ->icon(Icon::Clipboard)
            ->canAccess(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
            ->table(
                PageTable::make('priority-orders', 'Đơn ưu tiên trong ca', SumOrderResource::class)
                    ->narrow(static fn (Builder $q, Authenticatable $u): Builder => $q->where('sum_orders.is_priority', true))
                    ->table(static fn (Table $t): Table => $t
                        ->column(TextColumn::make('code')->label('Mã đơn'))
                        ->column(MoneyColumn::make('total')->label('Tổng')->sum()->avg())),
            );

        $panel = Panel::make('admin')
            ->path('/admin')
            ->timezone('Asia/Ho_Chi_Minh')
            ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
            ->resources([
                SumOrderResource::class,
                SumCustomerResource::class,
            ])
            ->customPage($priorityPage);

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

    private function makeActor(int $id, string $branch): User
    {
        $u = new User;
        $u->forceFill([
            'id' => $id,
            'name' => "User {$branch}",
            'email' => strtolower($branch)."-{$id}@example.vn",
            'is_admin' => true,
            'branch' => $branch,
        ]);

        return $u;
    }

    private function seedOrder(
        string $code,
        string $branch,
        ?int $customerId,
        string $status,
        ?int $total,
        ?int $itemsCount,
        bool $isPriority = false,
        bool $deleted = false,
    ): SumOrderModel {
        return SumOrderModel::query()->create([
            'code' => $code,
            'branch' => $branch,
            'customer_id' => $customerId,
            'status' => $status,
            'total' => $total,
            'items_count' => $itemsCount,
            'is_priority' => $isPriority,
            'placed_at' => CarbonImmutable::parse('2026-12-20T08:00:00Z'),
            'deleted_at' => $deleted ? CarbonImmutable::parse('2026-12-21T08:00:00Z') : null,
        ]);
    }

    public function test_summaries_emit_in_schema_and_stay_identical_across_pages_tabs_and_rules(): void
    {
        $admin = $this->makeActor(1, 'ALL');

        $schemaRes = $this->actingAs($admin)->get('/admin/_schema?page=orders');
        $schemaRes->assertOk();
        $rawSchema = (string) $schemaRes->getContent();
        JsonSchema::assert('Page', $rawSchema);
        /** @var array<string, mixed> $page */
        $page = json_decode($rawSchema, true);
        /** @var list<array<string, mixed>> $cols */
        $cols = $page['table']['columns'];
        $byName = array_column($cols, null, 'name');
        $this->assertSame(['sum', 'avg', 'min', 'max'], $byName['total']['summaries']);
        $this->assertSame(['sum', 'avg'], $byName['items_count']['summaries']);

        for ($i = 1; $i <= 30; $i++) {
            $this->seedOrder(
                code: sprintf('ORD-%03d', $i),
                branch: $i <= 18 ? 'HCM' : 'HN',
                customerId: null,
                status: $i <= 12 ? 'new' : 'paid',
                total: $i * 100_000,
                itemsCount: $i,
                isPriority: $i <= 5,
            );
        }

        $p1Res = $this->actingAs($admin)->get('/admin/_rows/orders?page=1&per_page=10');
        $p1Res->assertOk();
        JsonSchema::assert('Rows', (string) $p1Res->getContent());
        /** @var array<string, mixed> $p1 */
        $p1 = json_decode((string) $p1Res->getContent(), true);

        $p2Res = $this->actingAs($admin)->get('/admin/_rows/orders?page=2&per_page=10');
        $p2Res->assertOk();
        JsonSchema::assert('Rows', (string) $p2Res->getContent());
        /** @var array<string, mixed> $p2 */
        $p2 = json_decode((string) $p2Res->getContent(), true);

        $expectedAll = [
            'total' => [
                'sum' => 46_500_000,
                'avg' => 1_550_000,
                'min' => 100_000,
                'max' => 3_000_000,
            ],
            'items_count' => [
                'sum' => 465,
                'avg' => 15.5,
            ],
        ];
        $this->assertSame(30, $p1['total']);
        $this->assertCount(10, $p1['data']);
        $this->assertSame($expectedAll, $p1['summaries']);
        $this->assertSame($expectedAll, $p2['summaries']);

        // Narrow with ?tab=pending (12 orders: i = 1..12, sum = 78).
        $pendingRes = $this->actingAs($admin)->get('/admin/_rows/orders?tab=pending');
        $pendingRes->assertOk();
        JsonSchema::assert('Rows', (string) $pendingRes->getContent());
        /** @var array<string, mixed> $pending */
        $pending = json_decode((string) $pendingRes->getContent(), true);
        $this->assertSame(12, $pending['total']);
        $this->assertSame([
            'total' => [
                'sum' => 7_800_000,
                'avg' => 650_000,
                'min' => 100_000,
                'max' => 1_200_000,
            ],
            'items_count' => [
                'sum' => 78,
                'avg' => 6.5,
            ],
        ], $pending['summaries']);

        // Narrow with ?rules= (`total >= 2_500_000` => i = 25..30, 6 orders, sum = 165).
        $rules = rawurlencode((string) json_encode([
            'match' => 'all',
            'rules' => [['field' => 'total', 'op' => 'gte', 'value' => 2_500_000]],
        ]));
        $ruledRes = $this->actingAs($admin)->get("/admin/_rows/orders?rules={$rules}");
        $ruledRes->assertOk();
        JsonSchema::assert('Rows', (string) $ruledRes->getContent());
        /** @var array<string, mixed> $ruled */
        $ruled = json_decode((string) $ruledRes->getContent(), true);
        $this->assertSame(6, $ruled['total']);
        $this->assertSame(16_500_000, $ruled['summaries']['total']['sum']);
        $this->assertSame(2_750_000, $ruled['summaries']['total']['avg']);
        $this->assertSame(27.5, $ruled['summaries']['items_count']['avg']);
    }

    public function test_summaries_enforce_user_scope_soft_deletes_relations_custom_page_and_empty_omission(): void
    {
        $admin = $this->makeActor(1, 'ALL');
        $hcm = $this->makeActor(2, 'HCM');
        $hn = $this->makeActor(3, 'HN');

        $custA = SumCustomerModel::query()->create(['name' => 'Khách A']);
        $custB = SumCustomerModel::query()->create(['name' => 'Khách B']);

        $this->seedOrder('HCM-1', 'HCM', (int) $custA->getKey(), 'new', 200_000, 2, isPriority: true);
        $this->seedOrder('HCM-2', 'HCM', (int) $custA->getKey(), 'paid', 500_000, 3);
        $this->seedOrder('HCM-DEL', 'HCM', (int) $custA->getKey(), 'new', 9_000_000, 90, isPriority: true, deleted: true);
        $this->seedOrder('HN-1', 'HN', (int) $custB->getKey(), 'paid', 1_100_000, 4, isPriority: true);
        $this->seedOrder('HN-NULL', 'HN', (int) $custB->getKey(), 'new', null, null);

        // 1. HCM user receives ONLY HCM live totals (200k + 500k = 700k, avg 350k).
        $hcmRaw = (string) $this->actingAs($hcm)->get('/admin/_rows/orders')->assertOk()->getContent();
        JsonSchema::assert('Rows', $hcmRaw);
        /** @var array<string, mixed> $hcmRows */
        $hcmRows = json_decode($hcmRaw, true);
        $this->assertSame(2, $hcmRows['total']);
        $this->assertSame(700_000, $hcmRows['summaries']['total']['sum']);
        $this->assertSame(350_000, $hcmRows['summaries']['total']['avg']);
        $this->assertSame(2.5, $hcmRows['summaries']['items_count']['avg']);

        // 2. HN user receives ONLY HN live totals (1_100_000 + NULL => sum 1_100_000, avg 1_100_000).
        $hnRaw = (string) $this->actingAs($hn)->get('/admin/_rows/orders')->assertOk()->getContent();
        JsonSchema::assert('Rows', $hnRaw);
        /** @var array<string, mixed> $hnRows */
        $hnRows = json_decode($hnRaw, true);
        $this->assertSame(2, $hnRows['total']);
        $this->assertSame(1_100_000, $hnRows['summaries']['total']['sum']);
        $this->assertSame(1_100_000, $hnRows['summaries']['total']['avg']);

        // 3. Soft deletes: ?trashed=only for HCM user shows only the trashed 9_000_000 order.
        $trashRaw = (string) $this->actingAs($hcm)->get('/admin/_rows/orders?trashed=only')->assertOk()->getContent();
        JsonSchema::assert('Rows', $trashRaw);
        /** @var array<string, mixed> $trashRows */
        $trashRows = json_decode($trashRaw, true);
        $this->assertSame(1, $trashRows['total']);
        $this->assertSame(9_000_000, $trashRows['summaries']['total']['sum']);

        // 4. Relation manager (`_relations/customers/{id}/orders/_rows`): strictly custA's live orders.
        $relRaw = (string) $this->actingAs($admin)
            ->get("/admin/_relations/customers/{$custA->getKey()}/orders/_rows")
            ->assertOk()
            ->getContent();
        JsonSchema::assert('Rows', $relRaw);
        /** @var array<string, mixed> $relRows */
        $relRows = json_decode($relRaw, true);
        $this->assertSame(2, $relRows['total']);
        $this->assertSame(700_000, $relRows['summaries']['total']['sum']);

        // 5. Custom page table block (`_pages/priority-ops/_tables/priority-orders`).
        $cpAdminRaw = (string) $this->actingAs($admin)
            ->get('/admin/_pages/priority-ops/_tables/priority-orders')
            ->assertOk()
            ->getContent();
        JsonSchema::assert('Rows', $cpAdminRaw);
        /** @var array<string, mixed> $cpAdmin */
        $cpAdmin = json_decode($cpAdminRaw, true);
        $this->assertSame(2, $cpAdmin['total']);
        $this->assertSame(['total' => ['sum' => 1_300_000, 'avg' => 650_000]], $cpAdmin['summaries']);

        $cpHcmRaw = (string) $this->actingAs($hcm)
            ->get('/admin/_pages/priority-ops/_tables/priority-orders')
            ->assertOk()
            ->getContent();
        JsonSchema::assert('Rows', $cpHcmRaw);
        /** @var array<string, mixed> $cpHcm */
        $cpHcm = json_decode($cpHcmRaw, true);
        $this->assertSame(1, $cpHcm['total']);
        $this->assertSame(['total' => ['sum' => 200_000, 'avg' => 200_000]], $cpHcm['summaries']);

        // 6. Empty result (`total === 0`) omits `summaries` completely.
        $emptyRaw = (string) $this->actingAs($admin)->get('/admin/_rows/orders?q=KHONG-TON-TAI-999')->assertOk()->getContent();
        JsonSchema::assert('Rows', $emptyRaw);
        /** @var array<string, mixed> $emptyRows */
        $emptyRows = json_decode($emptyRaw, true);
        $this->assertSame(0, $emptyRows['total']);
        $this->assertArrayNotHasKey('summaries', $emptyRows);

        // 7. All-NULL column values omit `summaries` instead of emitting fake 0.
        $nullRaw = (string) $this->actingAs($admin)->get('/admin/_rows/orders?q=HN-NULL')->assertOk()->getContent();
        JsonSchema::assert('Rows', $nullRaw);
        /** @var array<string, mixed> $nullRows */
        $nullRows = json_decode($nullRaw, true);
        $this->assertSame(1, $nullRows['total']);
        $this->assertArrayNotHasKey('summaries', $nullRows);
    }

    public function test_boot_and_schema_checker_reject_sensitive_hidden_non_numeric_and_widget_summaries(): void
    {
        $badResourceClasses = [
            SumBadPinResource::class,
            SumBadSalaryResource::class,
            SumBadHiddenResource::class,
            SumBadKeyResource::class,
            SumBadFkResource::class,
            SumBadBoolCastResource::class,
            SumBadTextFieldResource::class,
        ];

        foreach ($badResourceClasses as $badClass) {
            try {
                Panel::make('bad')
                    ->path('/bad')
                    ->access(static fn (): bool => true)
                    ->resource($badClass)
                    ->check();
                $this->fail("Expected PanelConfigurationException for {$badClass}");
            } catch (PanelConfigurationException $e) {
                $this->assertStringContainsString('summaries', $e->getMessage(), $badClass);
            }
        }

        // TableWidget with summaries must fail at boot.
        try {
            Panel::make('bad-widget')
                ->path('/bad-widget')
                ->access(static fn (): bool => true)
                ->resource(SumOrderResource::class)
                ->widget(
                    TableWidget::make('latest', SumOrderResource::class, 5)
                        ->title('Mới nhất')
                        ->column(MoneyColumn::make('total')->sum()),
                )
                ->check();
            $this->fail('Expected PanelConfigurationException for TableWidget summaries');
        } catch (PanelConfigurationException $e) {
            $this->assertStringContainsString('summaries', $e->getMessage());
        }

        // SchemaChecker (`tinoleaf:check`) detects non-numeric DB column (`code` is VARCHAR) on a form-less resource.
        $dbTypePanel = Panel::make('db-check')
            ->path('/db-check')
            ->access(static fn (): bool => true)
            ->resource(SumBadDbStringColumnResource::class);
        $dbTypePanel->check();
        $errors = SchemaChecker::checkPanel($dbTypePanel);
        $this->assertNotEmpty($errors);
        $this->assertStringContainsString('code', implode("\n", $errors));
    }
}

final class SumCustomerModel extends Model
{
    protected $table = 'sum_customers';

    protected $guarded = [];
}

final class SumOrderModel extends Model
{
    use SoftDeletes;

    protected $table = 'sum_orders';

    protected $guarded = [];

    protected $hidden = ['hidden_cost'];

    protected $casts = [
        'total' => 'integer',
        'items_count' => 'integer',
        'is_priority' => 'boolean',
        'placed_at' => 'datetime',
    ];
}

final class SumAllowReadPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return (bool) ($user->is_admin ?? true);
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

    public function restore(Authenticatable $user, Model $record): bool
    {
        return false;
    }
}

final class SumCustomerResource extends Resource
{
    protected static string $model = SumCustomerModel::class;

    protected static ?string $slug = 'customers';

    protected static Icon $icon = Icon::Users;

    protected static string $label = 'khách hàng';

    protected static string $pluralLabel = 'Khách hàng';

    protected static ?string $policy = SumAllowReadPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return SumCustomerModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('name')->label('Tên')->required());
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->entry(TextEntry::make('name')->label('Tên'));
    }

    public static function relations(): array
    {
        return [
            HasManyRelation::make('orders', SumOrderResource::class, 'customer_id'),
        ];
    }
}

final class SumOrderResource extends Resource
{
    protected static string $model = SumOrderModel::class;

    protected static ?string $slug = 'orders';

    protected static Icon $icon = Icon::Clipboard;

    protected static string $label = 'đơn hàng';

    protected static string $pluralLabel = 'Đơn hàng';

    protected static ?string $policy = SumAllowReadPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        $branch = (string) ($user->branch ?? 'ALL');
        if ($branch === 'HCM' || $branch === 'HN') {
            return SumOrderModel::query()->where('sum_orders.branch', $branch);
        }

        return SumOrderModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->perPage(10)
            ->tabs([
                TableTab::all('Tất cả'),
                TableTab::make('pending', 'Chờ xử lý')
                    ->query(static fn (Builder $q, Authenticatable $u): Builder => $q->where('sum_orders.status', 'new')),
            ])
            ->column(TextColumn::make('code')->label('Mã đơn')->searchable()->sortable())
            ->column(TextColumn::make('status')->label('Trạng thái')->sortable())
            ->column(
                MoneyColumn::make('total')
                    ->label('Tổng tiền')
                    ->vnd()
                    ->sortable()
                    ->sum()
                    ->avg()
                    ->min()
                    ->max(),
            )
            ->column(
                NumberColumn::make('items_count')
                    ->label('Số món')
                    ->suffix('món')
                    ->sortable()
                    ->sum()
                    ->avg(),
            )
            ->filter(
                SelectFilter::make('status')
                    ->label('Trạng thái')
                    ->option('new', 'Chờ xử lý')
                    ->option('paid', 'Đã thanh toán')
                    ->option('cancel', 'Đã huỷ'),
            )
            ->advancedFilters()
            ->defaultSort('id', SortDirection::Asc);
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('code')->label('Mã đơn')->required())
            ->field(MoneyInput::make('total')->label('Tổng tiền'))
            ->field(NumberInput::make('items_count')->label('Số món'));
    }
}

abstract class SumBadBaseResource extends Resource
{
    protected static string $model = SumOrderModel::class;

    protected static ?string $slug = 'bad-orders';

    protected static Icon $icon = Icon::Clipboard;

    protected static string $label = 'đơn';

    protected static string $pluralLabel = 'Đơn';

    protected static ?string $policy = SumAllowReadPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return SumOrderModel::query();
    }
}

final class SumBadPinResource extends SumBadBaseResource
{
    public static function table(Table $table): Table
    {
        return $table->column(NumberColumn::make('secret_pin')->sum());
    }
}

final class SumBadSalaryResource extends SumBadBaseResource
{
    public static function table(Table $table): Table
    {
        return $table->column(MoneyColumn::make('salary')->sum());
    }
}

final class SumBadHiddenResource extends SumBadBaseResource
{
    public static function table(Table $table): Table
    {
        return $table->column(MoneyColumn::make('hidden_cost')->sum());
    }
}

final class SumBadKeyResource extends SumBadBaseResource
{
    public static function table(Table $table): Table
    {
        return $table->column(NumberColumn::make('id')->max());
    }
}

final class SumBadFkResource extends SumBadBaseResource
{
    public static function table(Table $table): Table
    {
        return $table->column(NumberColumn::make('customer_id')->min());
    }
}

final class SumBadBoolCastResource extends SumBadBaseResource
{
    public static function table(Table $table): Table
    {
        return $table->column(NumberColumn::make('is_priority')->sum());
    }
}

final class SumBadTextFieldResource extends SumBadBaseResource
{
    public static function table(Table $table): Table
    {
        return $table->column(NumberColumn::make('code')->sum());
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('code')->required());
    }
}

final class SumBadDbStringColumnResource extends SumBadBaseResource
{
    public static function table(Table $table): Table
    {
        return $table->column(NumberColumn::make('code')->sum());
    }
}
