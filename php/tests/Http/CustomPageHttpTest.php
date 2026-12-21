<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Http;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Actions\ActionContext;
use Tinoleaf\Actions\ActionOutcome;
use Tinoleaf\Actions\HeaderAction;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\Textarea;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Forms\Section;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Infolists\InfolistSection;
use Tinoleaf\Pages\CustomPage;
use Tinoleaf\Pages\PageForm;
use Tinoleaf\Pages\PageFormContext;
use Tinoleaf\Pages\PageTable;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\WidgetSpan;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;
use Tinoleaf\Widgets\Stat;
use Tinoleaf\Widgets\StatsWidget;
use Tinoleaf\Widgets\StatValue;
use Tinoleaf\Widgets\WidgetContext;

final class CustomPageHttpTest extends TestCase
{
    public const string ADMIN_EMAIL = 'admin@example.vn';

    public const string STAFF_A_EMAIL = 'staffa@example.vn';

    public const string STAFF_B_EMAIL = 'staffb@example.vn';

    public const string VIEWER_EMAIL = 'viewer@example.vn';

    /** @var array<string, mixed> */
    public static array $handoverState = [];

    protected function setUp(): void
    {
        parent::setUp();

        self::$handoverState = [
            'shift' => 'morning',
            'note' => 'Ca sáng sẵn sàng',
            'category_id' => null,
            'locked_branch' => 'CN-Q1',
        ];

        Schema::dropIfExists('cp_http_orders');
        Schema::dropIfExists('cp_http_categories');

        Schema::create('cp_http_categories', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('cp_http_orders', static function (Blueprint $table): void {
            $table->id();
            $table->string('code');
            $table->unsignedBigInteger('category_id');
            $table->unsignedBigInteger('owner_id')->nullable();
            $table->string('status');
            $table->bigInteger('total')->default(0);
            $table->softDeletes();
            $table->timestamps();
        });
    }

    public function test_custom_page_http_enforces_401_403_before_422_row_scoping_and_strips_sensitive_data(): void
    {
        $admin = self::makeUser(1, self::ADMIN_EMAIL);
        $staffA = self::makeUser(2, self::STAFF_A_EMAIL);
        $staffB = self::makeUser(3, self::STAFF_B_EMAIL);
        $viewer = self::makeUser(4, self::VIEWER_EMAIL);

        $cat = CpHttpCategoryModel::query()->create(['name' => 'Bánh ngọt']);
        CpHttpOrderModel::query()->create([
            'code' => 'DH-A1',
            'category_id' => $cat->getKey(),
            'owner_id' => 2,
            'status' => 'new',
            'total' => 125_000,
        ]);
        CpHttpOrderModel::query()->create([
            'code' => 'DH-A2-PAID',
            'category_id' => $cat->getKey(),
            'owner_id' => 2,
            'status' => 'paid',
            'total' => 90_000,
        ]);
        CpHttpOrderModel::query()->create([
            'code' => 'DH-B1',
            'category_id' => $cat->getKey(),
            'owner_id' => 3,
            'status' => 'new',
            'total' => 210_000,
        ]);

        $isAdmin = static fn (Authenticatable $u): bool => (string) ($u->email ?? '') === self::ADMIN_EMAIL;
        $allowOps = static fn (Authenticatable $u): bool => in_array((string) ($u->email ?? ''), [
            self::ADMIN_EMAIL,
            self::STAFF_A_EMAIL,
            self::STAFF_B_EMAIL,
        ], true);

        $shiftOps = CustomPage::make('shift-ops', 'Vận hành ca')
            ->icon(Icon::Activity)
            ->description('Đơn cần xử lý ngay trong ca và sổ bàn giao giữa các ca trực.')
            ->canAccess($allowOps)
            ->navigationBadge(static fn (Authenticatable $u): int => CpHttpOrderResource::query($u)->where('status', 'new')->count())
            ->headerAction(
                HeaderAction::make('ping-kitchen', 'Nhắc bếp nhận đơn')
                    ->icon(Icon::Bell)
                    ->color(Color::Info)
                    ->confirmReason('Nhắc bếp', 'Ghi lý do nhắc bếp', 5)
                    ->field(TextInput::make('station')->label('Quầy')->required())
                    ->rules(['station' => ['required', 'string', 'min:3']])
                    ->canRun($isAdmin)
                    ->handle(static fn (ActionContext $ctx, array $data): ActionOutcome => ActionOutcome::success(
                        'Đã nhắc '.(string) ($data['station'] ?? '').' ('.(string) ($ctx->reason ?? '').')',
                    )),
            )
            ->widgets('shift-kpis', [
                StatsWidget::make('shift-summary')
                    ->span(WidgetSpan::Full)
                    ->stat(Stat::number('Đơn mới trong ca', static fn (WidgetContext $ctx): StatValue => StatValue::of(
                        CpHttpOrderResource::query($ctx->user)->where('status', 'new')->count(),
                    ))),
                StatsWidget::make('admin-only-kpi')
                    ->canView($isAdmin)
                    ->stat(Stat::number('Nội bộ', static fn (): StatValue => StatValue::of(9))),
            ])
            ->table(
                PageTable::make('urgent-orders', 'Đơn chờ xác nhận', CpHttpOrderResource::class)
                    ->description('Chỉ hiện đơn ở trạng thái Mới thuộc phạm vi của bạn.')
                    ->narrow(static fn (Builder $q, Authenticatable $u): Builder => $q
                        // Even with orWhere, RecordScope::narrow isolates this inside WHERE (...) so DH-B1 never leaks to staffA.
                        ->where('status', 'new')
                        ->orWhere('code', 'DH-B1'))
                    ->table(static fn (Table $table): Table => $table
                        ->columns([
                            TextColumn::make('code')->label('Mã đơn')->mono()->searchable()->sortable(),
                            TextColumn::make('category_id')->label('Danh mục')->belongsTo('category', 'name'),
                            MoneyColumn::make('total')->label('Tổng')->vnd(),
                        ])
                        ->viewAction()
                        ->perPage(10)),
            )
            ->form(
                PageForm::make('handover-note', 'Sổ bàn giao ca')
                    ->submitLabel('Lưu bàn giao')
                    ->canSave($isAdmin)
                    ->form(static fn (Form $form): Form => $form->sections([
                        Section::make('Ghi chú ca hiện tại')
                            ->columns(2)
                            ->field(Select::make('shift')->label('Ca trực')->options([
                                'morning' => 'Ca sáng',
                                'evening' => 'Ca tối',
                            ])->required())
                            ->field(Textarea::make('note')->label('Nội dung bàn giao')->rows(3)->maxLength(500)->required())
                            ->field(Select::make('category_id')->label('Danh mục ưu tiên')->relationship(CpHttpCategoryModel::class, 'name'))
                            ->field(TextInput::make('locked_branch')->label('Chi nhánh cố định')->disabled()),
                    ]))
                    ->rules([
                        'shift' => ['required', 'in:morning,evening'],
                        'note' => ['required', 'string', 'max:500'],
                        'category_id' => ['nullable'],
                        'locked_branch' => ['required', 'string'],
                    ])
                    ->fill(static fn (PageFormContext $ctx): array => [
                        ...self::$handoverState,
                        'password' => 'LEAKED-PASSWORD-HASH',
                        'api_token' => 'LEAKED-API-TOKEN',
                        'two_factor_secret' => 'LEAKED-TOTP-SECRET',
                    ])
                    ->save(static function (PageFormContext $ctx, array $data): ActionOutcome {
                        self::$handoverState = $data;

                        return ActionOutcome::success('Đã lưu sổ bàn giao ca');
                    }),
            );

        $this->registerPanel(
            Panel::make('admin')
                ->access(static fn (Authenticatable $u): bool => true)
                ->navigationGroup('Bán hàng')
                ->resource(CpHttpCategoryResource::class)
                ->resource(CpHttpOrderResource::class)
                ->customPage($shiftOps),
        );

        // 1. Guest receives 401 on every custom page endpoint.
        $this->getJson('/admin/_schema?page=shift-ops')->assertUnauthorized();
        $this->getJson('/admin/_pages/shift-ops/_tables/urgent-orders')->assertUnauthorized();
        $this->getJson('/admin/_pages/shift-ops/_forms/handover-note')->assertUnauthorized();
        $this->putJson('/admin/_pages/shift-ops/_forms/handover-note', [])->assertUnauthorized();
        $this->postJson('/admin/_pages/shift-ops/_actions/ping-kitchen', [])->assertUnauthorized();

        // 2. Viewer (canAccess = false): omitted from navigation; 403 beats 422 everywhere (even on empty body / bad sort).
        $viewerDash = (string) $this->actingAs($viewer)->getJson('/admin/_schema')->assertOk()->getContent();
        $this->assertStringNotContainsString('"shift-ops"', $viewerDash);
        $this->actingAs($viewer)->getJson('/admin/_schema?page=shift-ops')->assertForbidden();
        $this->actingAs($viewer)->getJson('/admin/_pages/shift-ops/_tables/urgent-orders?sort=BAD_COL')->assertForbidden();
        $this->actingAs($viewer)->getJson('/admin/_pages/shift-ops/_forms/handover-note')->assertForbidden();
        $this->actingAs($viewer)->putJson('/admin/_pages/shift-ops/_forms/handover-note', [])->assertForbidden();
        $this->actingAs($viewer)->postJson('/admin/_pages/shift-ops/_actions/ping-kitchen', [])->assertForbidden();
        $this->actingAs($viewer)->getJson('/admin/_widgets/shift-summary?range=INVALID')->assertForbidden();

        // 3. Staff A (canAccess = true, canSave = false, ping-kitchen.canRun = false):
        //    - Valid Page JSON Schema, can_save = false, admin-only-kpi & ping-kitchen filtered out.
        //    - PUT /_forms/handover-note with empty {} returns 403 (beats 422!).
        //    - POST /_actions/ping-kitchen with empty {} returns 403 (beats 422!).
        //    - GET /_tables/urgent-orders returns ONLY DH-A1 (DH-A2-PAID excluded by narrow; DH-B1 excluded by query(user)).
        $staffSchemaRes = $this->actingAs($staffA)->getJson('/admin/_schema?page=shift-ops')->assertOk();
        $staffSchemaBody = (string) $staffSchemaRes->getContent();
        JsonSchema::assert('Page', $staffSchemaBody);
        /** @var array<string, mixed> $staffPage */
        $staffPage = json_decode($staffSchemaBody, true);
        $this->assertSame('custom', $staffPage['page']['kind']);
        $this->assertArrayNotHasKey('actions', $staffPage);
        $this->assertCount(1, $staffPage['blocks'][0]['widgets']);
        $this->assertFalse($staffPage['blocks'][2]['can_save']);

        $this->actingAs($staffA)->putJson('/admin/_pages/shift-ops/_forms/handover-note', [])->assertForbidden();
        $this->actingAs($staffA)->postJson('/admin/_pages/shift-ops/_actions/ping-kitchen', [])->assertForbidden();
        $this->actingAs($staffA)->getJson('/admin/_widgets/admin-only-kpi')->assertForbidden();

        $kpiRes = $this->actingAs($staffA)->getJson('/admin/_widgets/shift-summary')->assertOk();
        JsonSchema::assert('StatsData', (string) $kpiRes->getContent());

        $rowsRes = $this->actingAs($staffA)->getJson('/admin/_pages/shift-ops/_tables/urgent-orders')->assertOk();
        $rowsBody = (string) $rowsRes->getContent();
        JsonSchema::assert('Rows', $rowsBody);
        /** @var array<string, mixed> $rows */
        $rows = json_decode($rowsBody, true);
        $this->assertSame(1, $rows['total']);
        $this->assertSame('DH-A1', $rows['data'][0]['code']);
        $this->assertSame('Bánh ngọt', $rows['data'][0]['category.name']);
        $this->assertTrue($rows['data'][0]['_can']['view']);

        // ?trashed=with is rejected with 422 on read-only PageTable even when Order uses SoftDeletes.
        $this->actingAs($staffA)->getJson('/admin/_pages/shift-ops/_tables/urgent-orders?trashed=with')->assertStatus(422);

        // 4. Form GET strips undeclared credential keys (`password`, `api_token`, `two_factor_secret`).
        $recRes = $this->actingAs($staffA)->getJson('/admin/_pages/shift-ops/_forms/handover-note')->assertOk();
        $recBody = (string) $recRes->getContent();
        JsonSchema::assert('Record', $recBody);
        foreach (['password', 'api_token', 'two_factor_secret', 'LEAKED-'] as $secret) {
            $this->assertStringNotContainsString($secret, $recBody);
        }

        // 5. Admin (canSave = true, ping-kitchen.canRun = true):
        //    - Payload > 256 KB returns 413.
        //    - Invalid form returns 422 ValidationError.
        //    - Disabled field `locked_branch` ignores tampering and keeps "CN-Q1".
        //    - Relationship options endpoint returns scoped choices.
        //    - Valid PUT returns 200 ActionResult and updates state.
        //    - POST /_actions/ping-kitchen validates reason/fields (422) and runs handler (200).
        $this->actingAs($admin)->putJson('/admin/_pages/shift-ops/_forms/handover-note', [
            'shift' => 'morning',
            'note' => str_repeat('a', 265 * 1024),
        ])->assertStatus(413);

        $badPut = $this->actingAs($admin)->putJson('/admin/_pages/shift-ops/_forms/handover-note', [
            'shift' => '',
            'note' => '',
        ])->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $badPut->getContent());

        $optsRes = $this->actingAs($admin)->getJson('/admin/_pages/shift-ops/_forms/handover-note/_options/category_id')->assertOk();
        JsonSchema::assert('Options', (string) $optsRes->getContent());

        $okPut = $this->actingAs($admin)->putJson('/admin/_pages/shift-ops/_forms/handover-note', [
            'shift' => 'evening',
            'note' => 'Đã kiểm kho cuối ca chiều',
            'category_id' => (string) $cat->getKey(),
            'locked_branch' => 'TAMPERED-BRANCH',
        ])->assertOk();
        JsonSchema::assert('ActionResult', (string) $okPut->getContent());

        $reloadedRes = $this->actingAs($admin)->getJson('/admin/_pages/shift-ops/_forms/handover-note')->assertOk();
        $reloadedBody = (string) $reloadedRes->getContent();
        JsonSchema::assert('Record', $reloadedBody);
        /** @var array<string, mixed> $reloaded */
        $reloaded = json_decode($reloadedBody, true);
        $this->assertSame('evening', $reloaded['data']['shift']);
        $this->assertSame('CN-Q1', $reloaded['data']['locked_branch']);
        $this->assertSame('Bánh ngọt', $reloaded['labels']['category_id']);

        $this->actingAs($admin)->postJson('/admin/_pages/shift-ops/_actions/ping-kitchen', [])->assertStatus(400);
        $this->actingAs($admin)->postJson('/admin/_pages/shift-ops/_actions/ping-kitchen', [], [], JSON_FORCE_OBJECT)->assertStatus(422);
        $okAct = $this->actingAs($admin)->postJson('/admin/_pages/shift-ops/_actions/ping-kitchen', [
            'reason' => 'Đơn gấp bàn 4',
            'data' => ['station' => 'Quầy bánh nóng'],
        ])->assertOk();
        $okActBody = (string) $okAct->getContent();
        JsonSchema::assert('ActionResult', $okActBody);
        $this->assertStringContainsString('Đã nhắc Quầy bánh nóng (Đơn gấp bàn 4)', $okActBody);
    }

    public function test_custom_page_table_respects_target_resource_can_view_any_and_supports_cluster_navigation(): void
    {
        $admin = self::makeUser(1, self::ADMIN_EMAIL);
        $viewer = self::makeUser(4, self::VIEWER_EMAIL);
        CpHttpCategoryModel::query()->create(['name' => 'Bánh mì']);

        $this->registerPanel(
            Panel::make('admin')
                ->access(static fn (Authenticatable $u): bool => true)
                ->cluster('van-hanh', 'Vận hành', Icon::Activity)
                ->clusterSection('Theo dõi')
                ->resource(CpHttpCategoryResource::class)
                ->customPage(
                    CustomPage::make('cat-board', 'Bảng danh mục')
                        ->canAccess(static fn (Authenticatable $u): bool => true)
                        ->table(
                            PageTable::make('cat-table', 'Danh mục', CpHttpCategoryResource::class)
                                ->table(static fn (Table $t): Table => $t->column(TextColumn::make('name')->label('Tên'))),
                        ),
                ),
        );

        // Viewer has canAccess on cat-board, while CpHttpCategoryPolicy::viewAny denies viewer:
        // cat-table block is hidden from _schema, cluster nav lists only cat-board, and GET _tables/cat-table?sort=BAD returns 403 (not 422!).
        $viewerSchema = $this->actingAs($viewer)->getJson('/admin/_schema?page=cat-board')->assertOk();
        $viewerBody = (string) $viewerSchema->getContent();
        JsonSchema::assert('Page', $viewerBody);
        /** @var array<string, mixed> $decoded */
        $decoded = json_decode($viewerBody, true);
        $this->assertArrayNotHasKey('blocks', $decoded);
        $this->assertSame('van-hanh', $decoded['cluster']['slug']);
        $this->assertCount(1, $decoded['cluster']['sections'][0]['items']);
        $this->assertSame('cat-board', $decoded['cluster']['sections'][0]['items'][0]['page']);

        $this->actingAs($viewer)->getJson('/admin/_pages/cat-board/_tables/cat-table?sort=BAD_COL')->assertForbidden();

        // Admin gets 200 Rows on cat-table.
        $adminRows = $this->actingAs($admin)->getJson('/admin/_pages/cat-board/_tables/cat-table')->assertOk();
        JsonSchema::assert('Rows', (string) $adminRows->getContent());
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

final class CpHttpCategoryModel extends Model
{
    protected $table = 'cp_http_categories';

    protected $guarded = [];
}

final class CpHttpOrderModel extends Model
{
    use SoftDeletes;

    protected $table = 'cp_http_orders';

    protected $guarded = [];

    /** @return BelongsTo<CpHttpCategoryModel, $this> */
    public function category(): BelongsTo
    {
        return $this->belongsTo(CpHttpCategoryModel::class, 'category_id');
    }
}

final class CpHttpCategoryPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return (string) ($user->email ?? '') !== CustomPageHttpTest::VIEWER_EMAIL;
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return $this->viewAny($user);
    }

    public function create(Authenticatable $user): bool
    {
        return (string) ($user->email ?? '') === CustomPageHttpTest::ADMIN_EMAIL;
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        return $this->create($user);
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return $this->create($user);
    }
}

final class CpHttpOrderPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return (string) ($user->email ?? '') !== CustomPageHttpTest::VIEWER_EMAIL;
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return $this->viewAny($user);
    }

    public function create(Authenticatable $user): bool
    {
        return (string) ($user->email ?? '') === CustomPageHttpTest::ADMIN_EMAIL;
    }

    public function update(Authenticatable $user, Model $record): bool
    {
        return $this->create($user);
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return $this->create($user);
    }
}

final class CpHttpCategoryResource extends Resource
{
    protected static string $model = CpHttpCategoryModel::class;

    protected static ?string $policy = CpHttpCategoryPolicy::class;

    protected static ?string $slug = 'categories';

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }

    public static function query(Authenticatable $user): Builder
    {
        return CpHttpCategoryModel::query();
    }
}

final class CpHttpOrderResource extends Resource
{
    protected static string $model = CpHttpOrderModel::class;

    protected static ?string $policy = CpHttpOrderPolicy::class;

    protected static ?string $slug = 'orders';

    public static function softDeleteColumn(): ?string
    {
        return 'deleted_at';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('code')->label('Mã đơn'))
            ->column(MoneyColumn::make('total')->label('Tổng'));
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->section(InfolistSection::make('Đơn hàng')->entry(TextEntry::make('code')->label('Mã đơn')));
    }

    public static function query(Authenticatable $user): Builder
    {
        if ((string) ($user->email ?? '') === CustomPageHttpTest::ADMIN_EMAIL) {
            return CpHttpOrderModel::query();
        }

        return CpHttpOrderModel::query()->where('owner_id', (int) $user->getAuthIdentifier());
    }
}
