<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Http;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Database\TinoleafMigrations;
use Tinoleaf\Exceptions\PanelConfigurationException;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Infolists\InfolistSection;
use Tinoleaf\Pages\CustomPage;
use Tinoleaf\Pages\PageTable;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Relations\HasManyRelation;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\BadgeColumn;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\CsvExport;
use Tinoleaf\Tables\Filters\DateRangeFilter;
use Tinoleaf\Tables\Filters\SelectFilter;
use Tinoleaf\Tables\SavedViews;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tables\TableTab;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

final class SavedViewsHttpTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        TinoleafMigrations::dropSavedViewsTable();
        $migration = require dirname(__DIR__, 2).'/database/migrations/0001_01_01_000004_create_tinoleaf_saved_views_table.php';
        $migration->up();

        Schema::dropIfExists('sv_orders');
        Schema::create('sv_orders', static function (Blueprint $table): void {
            $table->id();
            $table->string('code', 64);
            $table->string('branch', 32)->default('HCM');
            $table->string('status', 32)->default('new');
            $table->bigInteger('total')->default(0);
            $table->text('note')->nullable();
            $table->string('internal_secret')->nullable();
            $table->timestamp('placed_at')->nullable();
            $table->softDeletes();
            $table->timestamps();
        });

        Gate::policy(SvOrderModel::class, SvOrderPolicy::class);
        Gate::policy(SvPlainCategoryModel::class, SvPlainCategoryPolicy::class);
    }

    protected function tearDown(): void
    {
        Schema::dropIfExists('sv_orders');
        parent::tearDown();
    }

    public function test_package_migration_creates_and_drops_saved_views_table_idempotently(): void
    {
        $this->assertTrue(Schema::hasTable(TinoleafMigrations::SAVED_VIEWS_TABLE));
        $migration = require dirname(__DIR__, 2).'/database/migrations/0001_01_01_000004_create_tinoleaf_saved_views_table.php';
        $migration->up();
        $this->assertTrue(Schema::hasTable(TinoleafMigrations::SAVED_VIEWS_TABLE));
        $migration->down();
        $this->assertFalse(Schema::hasTable(TinoleafMigrations::SAVED_VIEWS_TABLE));
        $migration->up();
        $this->assertTrue(Schema::hasTable(TinoleafMigrations::SAVED_VIEWS_TABLE));
    }

    public function test_boot_check_rejects_invalid_tabs_and_saved_views_declarations(): void
    {
        // 1. Table savedViews() without panel savedViews()
        try {
            Panel::make('admin')
                ->access(static fn (Authenticatable $u): bool => true)
                ->resource(SvOrderResource::class)
                ->check();
            $this->fail('Expected PanelConfigurationException when panel lacks savedViews().');
        } catch (PanelConfigurationException $e) {
            $this->assertStringContainsString('enables ->savedViews(), but the panel did not enable', $e->getMessage());
        }

        // 2. Bad tab definitions
        $cases = [
            [SvBadTooManyTabsResource::class, 'at most 12 tabs are allowed per table'],
            [SvBadDuplicateTabResource::class, 'two tabs use the slug `all`'],
            [SvBadSlugTabResource::class, 'tab slug `Bad_Slug` must use lowercase letters, digits, and `-`'],
            [SvBadMissingQueryTabResource::class, 'tab `pending` needs ->query('],
            [SvBadAllWithQueryTabResource::class, 'is marked as `all` and must not also declare ->query(..)'],
            [SvBadDefaultTabResource::class, '`default_tab` `missing` does not match any declared tab'],
        ];

        foreach ($cases as [$resClass, $want]) {
            try {
                Panel::make('admin')
                    ->access(static fn (Authenticatable $u): bool => true)
                    ->savedViews()
                    ->resource($resClass)
                    ->check();
                $this->fail('Expected PanelConfigurationException containing: '.$want);
            } catch (PanelConfigurationException $e) {
                $this->assertStringContainsString($want, $e->getMessage());
            }
        }

        // 3. PageTable rejects shortcuts
        $badPage = CustomPage::make('ops', 'Vận hành')
            ->canAccess(static fn (Authenticatable $u): bool => true)
            ->table(
                PageTable::make('t1', 'Bảng', SvPlainCategoryResource::class)->table(
                    static fn (Table $t): Table => $t
                        ->column(TextColumn::make('name'))
                        ->tab(TableTab::all('Tất cả')),
                ),
            );
        try {
            Panel::make('admin')
                ->access(static fn (Authenticatable $u): bool => true)
                ->resource(SvPlainCategoryResource::class)
                ->customPage($badPage)
                ->check();
            $this->fail('Expected PageTable shortcut boot error.');
        } catch (PanelConfigurationException $e) {
            $this->assertStringContainsString('only supported on top-level resource list tables', $e->getMessage());
        }

        // 4. Inherited RelationManager strips shortcuts cleanly, while explicit RelationManager shortcuts fail
        Panel::make('admin')
            ->access(static fn (Authenticatable $u): bool => true)
            ->savedViews()
            ->resource(SvParentInheritingOrderRelationResource::class)
            ->resource(SvOrderResource::class)
            ->check();

        try {
            Panel::make('admin')
                ->access(static fn (Authenticatable $u): bool => true)
                ->savedViews()
                ->resource(SvParentExplicitShortcutRelationResource::class)
                ->resource(SvOrderResource::class)
                ->check();
            $this->fail('Expected explicit RelationManager shortcut boot error.');
        } catch (PanelConfigurationException $e) {
            $this->assertStringContainsString('only supported on top-level resource list tables', $e->getMessage());
        }
    }

    public function test_can_share_defaults_to_false_even_for_admins(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->path('/admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->savedViews(SavedViews::make())
                ->resource(SvOrderResource::class),
        );

        $admin = self::makeUser(1, 'admin@example.vn', isAdmin: true);

        $schema = $this->actingAs($admin)->getJson('/admin/_schema?page=orders')->assertOk();
        JsonSchema::assert('Page', (string) $schema->getContent());
        $this->assertFalse($schema->json('table.saved_views.can_share'));

        // Default deny: even admin gets 403 BEFORE 422 when posting is_shared: true with an empty name!
        $this->actingAs($admin)->postJson('/admin/_views/orders', [
            'name' => '',
            'is_shared' => true,
            'state' => (object) [],
        ])->assertStatus(403);
    }

    public function test_tab_counts_and_tab_filtering_respect_user_scope_and_exclude_trash(): void
    {
        $this->registerDefaultSavedViewsPanel();

        $admin = self::makeUser(1, 'admin@example.vn', isAdmin: true);
        $staffA = self::makeUser(2, 'staff-a@example.vn', isAdmin: true);
        $staffB = self::makeUser(3, 'staff-b@example.vn', isAdmin: true);
        $viewer = self::makeUser(4, 'viewer@example.vn', isAdmin: true);
        $customer = self::makeUser(5, 'customer@example.vn', isAdmin: false);

        $now = Carbon::parse('2026-12-20T10:00:00Z');
        self::seedOrder('A-NEW-1', 'HCM', 'new', 120_000, $now, null);
        self::seedOrder('A-NEW-2', 'HCM', 'new', 220_000, $now, null);
        self::seedOrder('A-NEW-TRASH', 'HCM', 'new', 300_000, $now, $now);
        self::seedOrder('A-PAID-1', 'HCM', 'paid', 400_000, $now, null);
        self::seedOrder('B-NEW-1', 'HN', 'new', 150_000, $now, null);
        self::seedOrder('B-PAID-1', 'HN', 'paid', 250_000, $now, null);
        self::seedOrder('B-CANCEL-1', 'HN', 'cancelled', 90_000, $now, null);

        // Status order: 401 -> 403 panel -> 404 unknown/no-badge -> 403 !canViewAny
        $this->getJson('/admin/_tab-counts/orders')->assertStatus(401);
        $this->actingAs($customer)->getJson('/admin/_tab-counts/orders')->assertStatus(403);
        $this->actingAs($admin)->getJson('/admin/_tab-counts/unknown')->assertStatus(404);
        $this->actingAs($admin)->getJson('/admin/_tab-counts/categories')->assertStatus(404);
        $this->actingAs($viewer)->getJson('/admin/_tab-counts/orders')->assertStatus(403);

        $aCounts = $this->actingAs($staffA)->getJson('/admin/_tab-counts/orders')->assertOk();
        JsonSchema::assert('TabCountsResponse', (string) $aCounts->getContent());
        $this->assertSame(['all' => 3, 'pending' => 2], $aCounts->json('counts'));

        $bCounts = $this->actingAs($staffB)->getJson('/admin/_tab-counts/orders')->assertOk();
        JsonSchema::assert('TabCountsResponse', (string) $bCounts->getContent());
        $this->assertSame(['all' => 3, 'pending' => 1], $bCounts->json('counts'));

        $allCounts = $this->actingAs($admin)->getJson('/admin/_tab-counts/orders')->assertOk();
        $this->assertSame(['all' => 6, 'pending' => 3], $allCounts->json('counts'));

        // ?tab=pending narrows _rows within Resource::query($user)
        $pendingRows = $this->actingAs($staffA)->getJson('/admin/_rows/orders?tab=pending&sort=code&dir=asc')->assertOk();
        JsonSchema::assert('Rows', (string) $pendingRows->getContent());
        $codes = array_map(static fn (array $r): string => (string) $r['code'], (array) $pendingRows->json('data'));
        $this->assertSame(['A-NEW-1', 'A-NEW-2'], $codes);

        // ?tab=paid narrows _export within Resource::query($user)
        $csv = $this->actingAs($staffA)->get('/admin/_export/orders?tab=paid')->assertOk();
        $csvBody = (string) $csv->getContent();
        $this->assertStringContainsString('A-PAID-1', $csvBody);
        $this->assertStringNotContainsString('B-PAID-1', $csvBody);
        $this->assertStringNotContainsString('A-NEW-1', $csvBody);

        // Unknown ?tab=bogus -> 422 at errors.tab
        $badTab = $this->actingAs($staffA)->getJson('/admin/_rows/orders?tab=bogus')->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $badTab->getContent());
        $this->assertArrayHasKey('tab', (array) $badTab->json('errors'));
    }

    public function test_personal_isolation_403_before_422_and_viewer_row_scoping_across_databases(): void
    {
        $this->registerDefaultSavedViewsPanel();

        $admin = self::makeUser(1, 'admin@example.vn', isAdmin: true);
        $staffA = self::makeUser(2, 'staff-a@example.vn', isAdmin: true);
        $staffB = self::makeUser(3, 'staff-b@example.vn', isAdmin: true);
        $viewer = self::makeUser(4, 'viewer@example.vn', isAdmin: true);
        $customer = self::makeUser(5, 'customer@example.vn', isAdmin: false);

        $now = Carbon::parse('2026-12-20T10:00:00Z');
        self::seedOrder('A-90K', 'HCM', 'new', 90_000, $now, null);
        self::seedOrder('A-250K', 'HCM', 'new', 250_000, $now, null);
        self::seedOrder('B-80K', 'HN', 'new', 80_000, $now, null);
        self::seedOrder('B-180K', 'HN', 'new', 180_000, $now, null);
        self::seedOrder('B-500K', 'HN', 'new', 500_000, $now, null);

        // Status order: 401 -> 403 panel -> 404 disabled/unknown -> 403 !canViewAny
        $this->getJson('/admin/_views/orders')->assertStatus(401);
        $this->actingAs($customer)->getJson('/admin/_views/orders')->assertStatus(403);
        $this->actingAs($admin)->getJson('/admin/_views/categories')->assertStatus(404);
        $this->actingAs($viewer)->getJson('/admin/_views/orders')->assertStatus(403);
        $this->actingAs($viewer)->postJson('/admin/_views/orders', ['bad' => 1])->assertStatus(403);

        $this->assertTrue($this->actingAs($admin)->getJson('/admin/_schema?page=orders')->assertOk()->json('table.saved_views.can_share'));
        $this->assertFalse($this->actingAs($staffA)->getJson('/admin/_schema?page=orders')->assertOk()->json('table.saved_views.can_share'));

        // 1. Staff A creates a personal shortcut (201). Neither Staff B nor Admin can see, PATCH, or DELETE it (404!).
        $personalRes = $this->actingAs($staffA)->postJson('/admin/_views/orders', [
            'name' => '  Đơn riêng chi nhánh A  ',
            'is_shared' => false,
            'state' => [
                'tab' => 'pending',
                'q' => 'A-',
                'sort' => 'total',
                'dir' => 'desc',
                'column_order' => ['code', 'status', 'total', 'note'],
                'hidden_columns' => ['note'],
            ],
        ])->assertStatus(201);
        JsonSchema::assert('SavedViewItem', (string) $personalRes->getContent());
        $personalId = (string) $personalRes->json('id');
        $this->assertSame('Đơn riêng chi nhánh A', $personalRes->json('name'));
        $this->assertFalse($personalRes->json('is_shared'));
        $this->assertTrue($personalRes->json('can_manage'));

        $this->assertSame([], $this->actingAs($staffB)->getJson('/admin/_views/orders')->assertOk()->json('items'));
        $this->assertSame([], $this->actingAs($admin)->getJson('/admin/_views/orders')->assertOk()->json('items'));
        foreach ([$staffB, $admin] as $other) {
            $this->actingAs($other)->patchJson('/admin/_views/orders/'.$personalId, ['name' => 'Hack'])->assertStatus(404);
            $this->actingAs($other)->deleteJson('/admin/_views/orders/'.$personalId)->assertStatus(404);
        }

        // 2. Staff A (can_share == false) gets 403 BEFORE 422 when posting is_shared: true (even with empty name)
        //    or promoting their own personal view to is_shared: true!
        $this->actingAs($staffA)->postJson('/admin/_views/orders', [
            'name' => '',
            'is_shared' => true,
            'state' => 'invalid',
        ])->assertStatus(403);
        $this->actingAs($staffA)->patchJson('/admin/_views/orders/'.$personalId, [
            'name' => '',
            'is_shared' => true,
        ])->assertStatus(403);

        // 3. Admin creates a team-shared shortcut filtering total >= 100_000.
        $sharedRes = $this->actingAs($admin)->postJson('/admin/_views/orders', [
            'name' => 'Đơn từ 100k',
            'is_shared' => true,
            'state' => [
                'tab' => 'all',
                'rules' => [
                    'match' => 'all',
                    'rules' => [
                        ['field' => 'total', 'op' => 'gte', 'value' => 100_000],
                    ],
                ],
                'sort' => 'total',
                'dir' => 'asc',
            ],
        ])->assertStatus(201);
        JsonSchema::assert('SavedViewItem', (string) $sharedRes->getContent());
        $sharedId = (string) $sharedRes->json('id');
        $this->assertTrue($sharedRes->json('is_shared'));
        $this->assertTrue($sharedRes->json('can_manage'));

        // Staff A sees shared shortcut first, then personal shortcut (is_shared DESC, position ASC, id ASC).
        $aListRes = $this->actingAs($staffA)->getJson('/admin/_views/orders')->assertOk();
        JsonSchema::assert('SavedViewsListResponse', (string) $aListRes->getContent());
        $aItems = (array) $aListRes->json('items');
        $this->assertCount(2, $aItems);
        $this->assertSame($sharedId, $aItems[0]['id']);
        $this->assertFalse($aItems[0]['can_manage']);
        $this->assertSame($personalId, $aItems[1]['id']);
        $this->assertTrue($aItems[1]['can_manage']);

        // Staff B sees shared shortcut with can_manage: false, gets 403 BEFORE 422 on PATCH/DELETE,
        // and when applying shared state to _rows ONLY sees HN branch orders >= 100k!
        $bListRes = $this->actingAs($staffB)->getJson('/admin/_views/orders')->assertOk();
        $bItems = (array) $bListRes->json('items');
        $this->assertCount(1, $bItems);
        $this->assertFalse($bItems[0]['can_manage']);
        $this->assertArrayNotHasKey('value_to', (array) $bItems[0]['state']['rules']['rules'][0]);
        $this->actingAs($staffB)->patchJson('/admin/_views/orders/'.$sharedId, ['name' => ''])->assertStatus(403);
        $this->actingAs($staffB)->deleteJson('/admin/_views/orders/'.$sharedId)->assertStatus(403);

        $encodedRules = rawurlencode((string) json_encode($bItems[0]['state']['rules']));
        $bRows = $this->actingAs($staffB)->getJson('/admin/_rows/orders?tab=all&sort=total&dir=asc&rules='.$encodedRules)->assertOk();
        $bCodes = array_map(static fn (array $r): string => (string) $r['code'], (array) $bRows->json('data'));
        $this->assertSame(['B-180K', 'B-500K'], $bCodes);

        // Staff A renames and deletes their own personal shortcut.
        $renamed = $this->actingAs($staffA)->patchJson('/admin/_views/orders/'.$personalId, [
            'name' => 'Đơn gấp chi nhánh A',
        ])->assertOk();
        $this->assertSame('Đơn gấp chi nhánh A', $renamed->json('name'));
        $this->actingAs($staffA)->deleteJson('/admin/_views/orders/'.$personalId)->assertStatus(204);
        $this->assertCount(1, (array) $this->actingAs($staffA)->getJson('/admin/_views/orders')->assertOk()->json('items'));
    }

    public function test_invalid_state_oversized_body_drift_sanitization_and_rate_limit(): void
    {
        $this->registerDefaultSavedViewsPanel();

        $admin = self::makeUser(1, 'admin@example.vn', isAdmin: true);
        $staffA = self::makeUser(2, 'staff-a@example.vn', isAdmin: true);
        $staffB = self::makeUser(3, 'staff-b@example.vn', isAdmin: true);

        $badCases = [
            ['name' => '   ', 'is_shared' => false, 'state' => (object) []],
            ['name' => str_repeat('a', 61), 'is_shared' => false, 'state' => (object) []],
            ['name' => 'X', 'is_shared' => false, 'state' => ['tab' => 'bogus']],
            ['name' => 'X', 'is_shared' => false, 'state' => ['q' => str_repeat('a', 101)]],
            ['name' => 'X', 'is_shared' => false, 'state' => ['filters' => ['branch' => 'HCM']]],
            ['name' => 'X', 'is_shared' => false, 'state' => ['filters' => ['status' => 'hacked']]],
            [
                'name' => 'X',
                'is_shared' => false,
                'state' => [
                    'rules' => [
                        'match' => 'all',
                        'rules' => [['field' => 'internal_secret', 'op' => 'contains', 'value' => 'x']],
                    ],
                ],
            ],
            ['name' => 'X', 'is_shared' => false, 'state' => ['sort' => 'note']],
            ['name' => 'X', 'is_shared' => false, 'state' => ['column_order' => ['internal_secret']]],
            ['name' => 'X', 'is_shared' => false, 'state' => ['hidden_columns' => ['code']]],
            ['name' => 'X', 'is_shared' => false, 'state' => (object) [], 'owner_id' => '999'],
            ['name' => 'X', 'is_shared' => false, 'state' => ['q' => str_repeat('x', 17_000)]],
        ];

        foreach ($badCases as $payload) {
            $res = $this->actingAs($admin)->postJson('/admin/_views/orders', $payload)->assertStatus(422);
            JsonSchema::assert('ValidationError', (string) $res->getContent());
        }

        // Deploy drift sanitization
        $created = $this->actingAs($staffA)->postJson('/admin/_views/orders', [
            'name' => 'Góc nhìn cũ',
            'is_shared' => false,
            'state' => ['tab' => 'pending'],
        ])->assertStatus(201);

        DB::table(TinoleafMigrations::SAVED_VIEWS_TABLE)
            ->where('id', (int) $created->json('id'))
            ->update([
                'state' => '{"tab":"removed-tab","filters":{"removed":"1","status":"new"},"sort":"removed_col","dir":"desc","column_order":["removed_col","code"],"hidden_columns":["code","note"]}',
            ]);

        $driftedRes = $this->actingAs($staffA)->getJson('/admin/_views/orders')->assertOk();
        JsonSchema::assert('SavedViewsListResponse', (string) $driftedRes->getContent());
        $driftedState = (array) $driftedRes->json('items.0.state');
        $this->assertArrayNotHasKey('tab', $driftedState);
        $this->assertArrayNotHasKey('sort', $driftedState);
        $this->assertSame(['status' => 'new'], $driftedState['filters']);
        $this->assertSame(['code'], $driftedState['column_order']);
        $this->assertSame(['note'], $driftedState['hidden_columns']);

        // Rate limit: 20 writes/min/user then 429 with Retry-After
        for ($i = 0; $i < 20; $i++) {
            $this->actingAs($staffB)->postJson('/admin/_views/orders', [
                'name' => 'View',
                'state' => ['tab' => 'bogus'],
            ])->assertStatus(422);
        }
        $limited = $this->actingAs($staffB)->postJson('/admin/_views/orders', [
            'name' => 'View',
            'state' => (object) [],
        ])->assertStatus(429);
        $this->assertNotEmpty($limited->headers->get('Retry-After'));
    }

    private function registerDefaultSavedViewsPanel(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->path('/admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->tablePreferences()
                ->savedViews(
                    SavedViews::make()->canShare(
                        static fn (Authenticatable $u): bool => ($u->email ?? '') === 'admin@example.vn',
                    ),
                )
                ->resource(SvOrderResource::class)
                ->resource(SvPlainCategoryResource::class),
        );
    }

    private function registerPanels(Panel ...$panels): void
    {
        foreach ($panels as $panel) {
            $this->app->register(new class($this->app, $panel) extends PanelProvider
            {
                public function __construct($app, private readonly Panel $configured)
                {
                    parent::__construct($app);
                }

                public function panel(Panel $panel): Panel
                {
                    return $this->configured;
                }
            }, true);
        }
    }

    private static function makeUser(int $id, string $email, bool $isAdmin): User
    {
        $user = new class extends User
        {
            protected $guarded = [];
        };
        $user->forceFill([
            'id' => $id,
            'name' => $email,
            'email' => $email,
            'is_admin' => $isAdmin,
        ]);

        return $user;
    }

    private static function seedOrder(
        string $code,
        string $branch,
        string $status,
        int $total,
        Carbon $placedAt,
        ?Carbon $deletedAt,
    ): void {
        DB::table('sv_orders')->insert([
            'code' => $code,
            'branch' => $branch,
            'status' => $status,
            'total' => $total,
            'placed_at' => $placedAt,
            'deleted_at' => $deletedAt,
            'created_at' => $placedAt,
            'updated_at' => $placedAt,
        ]);
    }
}

final class SvOrderModel extends Model
{
    use SoftDeletes;

    protected $table = 'sv_orders';

    protected $guarded = [];

    protected $hidden = ['internal_secret'];

    protected function casts(): array
    {
        return [
            'total' => 'integer',
            'placed_at' => 'datetime',
        ];
    }
}

final class SvPlainCategoryModel extends Model
{
    protected $table = 'sv_plain_categories';
}

final class SvOrderPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return ($user->email ?? '') !== 'viewer@example.vn';
    }

    public function view(Authenticatable $user, SvOrderModel $record): bool
    {
        return true;
    }

    public function create(Authenticatable $user): bool
    {
        return false;
    }

    public function update(Authenticatable $user, SvOrderModel $record): bool
    {
        return false;
    }

    public function delete(Authenticatable $user, SvOrderModel $record): bool
    {
        return false;
    }
}

final class SvPlainCategoryPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return true;
    }

    public function view(Authenticatable $user, SvPlainCategoryModel $record): bool
    {
        return true;
    }

    public function create(Authenticatable $user): bool
    {
        return false;
    }

    public function update(Authenticatable $user, SvPlainCategoryModel $record): bool
    {
        return false;
    }

    public function delete(Authenticatable $user, SvPlainCategoryModel $record): bool
    {
        return false;
    }
}

final class SvOrderResource extends Resource
{
    protected static string $model = SvOrderModel::class;

    protected static ?string $slug = 'orders';

    protected static Icon $icon = Icon::Clipboard;

    protected static string $label = 'đơn hàng';

    protected static string $pluralLabel = 'Đơn hàng';

    public static function query(Authenticatable $user): Builder
    {
        $email = (string) ($user->email ?? '');
        if (str_starts_with($email, 'staff-a@')) {
            return SvOrderModel::query()->where('sv_orders.branch', 'HCM');
        }
        if (str_starts_with($email, 'staff-b@')) {
            return SvOrderModel::query()->where('sv_orders.branch', 'HN');
        }

        return SvOrderModel::query();
    }

    public static function canViewAny(Authenticatable $user): bool
    {
        return ($user->email ?? '') !== 'viewer@example.vn';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->customizable()
            ->savedViews()
            ->tabs([
                TableTab::all('Tất cả')->badge(),
                TableTab::make('pending', 'Chờ xử lý')
                    ->query(static fn (Builder $q, Authenticatable $user): Builder => $q->where('sv_orders.status', 'new'))
                    ->badge()
                    ->badgeColor(Color::Warning),
                TableTab::make('paid', 'Đã thanh toán')
                    ->query(static fn (Builder $q, Authenticatable $user): Builder => $q->where('sv_orders.status', 'paid')),
            ])
            ->columns([
                TextColumn::make('code')->label('Mã')->searchable()->sortable(),
                MoneyColumn::make('total')->label('Tổng')->sortable(),
                BadgeColumn::make('status')
                    ->label('Trạng thái')
                    ->option('new', 'Chờ xử lý', Color::Warning)
                    ->option('paid', 'Đã thanh toán', Color::Success)
                    ->option('cancelled', 'Đã huỷ', Color::Neutral),
                TextColumn::make('note')->label('Ghi chú'),
            ])
            ->defaultHidden('note')
            ->filter(
                SelectFilter::make('status')
                    ->label('Trạng thái')
                    ->option('new', 'Chờ xử lý')
                    ->option('paid', 'Đã thanh toán')
                    ->option('cancelled', 'Đã huỷ'),
            )
            ->filter(DateRangeFilter::make('placed_at')->label('Ngày đặt'))
            ->advancedFilters()
            ->exportCsv(
                CsvExport::make()
                    ->filename('orders.csv')
                    ->canExport(static fn (Authenticatable $u): bool => ($u->email ?? '') !== 'viewer@example.vn'),
            );
    }
}

final class SvPlainCategoryResource extends Resource
{
    protected static string $model = SvPlainCategoryModel::class;

    protected static ?string $slug = 'categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    public static function query(Authenticatable $user): Builder
    {
        return SvPlainCategoryModel::query();
    }

    public static function canViewAny(Authenticatable $user): bool
    {
        return true;
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->section(
            InfolistSection::make('Chi tiết')->entry(TextEntry::make('name')->label('Tên')),
        );
    }
}

final class SvParentInheritingOrderRelationResource extends Resource
{
    protected static string $model = SvPlainCategoryModel::class;

    protected static ?string $slug = 'cats';

    public static function query(Authenticatable $user): Builder
    {
        return SvPlainCategoryModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name'));
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->section(
            InfolistSection::make('Chi tiết')->entry(TextEntry::make('name')),
        );
    }

    public static function relations(): array
    {
        return [
            HasManyRelation::make('orders', SvOrderResource::class, 'branch'),
        ];
    }
}

final class SvParentExplicitShortcutRelationResource extends Resource
{
    protected static string $model = SvPlainCategoryModel::class;

    protected static ?string $slug = 'cats';

    public static function query(Authenticatable $user): Builder
    {
        return SvPlainCategoryModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name'));
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->section(
            InfolistSection::make('Chi tiết')->entry(TextEntry::make('name')),
        );
    }

    public static function relations(): array
    {
        return [
            HasManyRelation::make('orders', SvOrderResource::class, 'branch')
                ->table(static fn (Table $t): Table => $t->column(TextColumn::make('code'))->savedViews()),
        ];
    }
}

final class SvBadTooManyTabsResource extends Resource
{
    protected static string $model = SvPlainCategoryModel::class;

    protected static ?string $slug = 'cats';

    public static function query(Authenticatable $user): Builder
    {
        return SvPlainCategoryModel::query();
    }

    public static function table(Table $table): Table
    {
        $table = $table->column(TextColumn::make('name'));
        for ($i = 1; $i <= 13; $i++) {
            $table->tab(
                TableTab::make('tab-'.$i, 'Tab '.$i)
                    ->query(static fn (Builder $q, Authenticatable $u): Builder => $q),
            );
        }

        return $table;
    }
}

final class SvBadDuplicateTabResource extends Resource
{
    protected static string $model = SvPlainCategoryModel::class;

    protected static ?string $slug = 'cats';

    public static function query(Authenticatable $user): Builder
    {
        return SvPlainCategoryModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name'))
            ->tab(TableTab::all('Tất cả'))
            ->tab(TableTab::all('Mọi dòng'));
    }
}

final class SvBadSlugTabResource extends Resource
{
    protected static string $model = SvPlainCategoryModel::class;

    protected static ?string $slug = 'cats';

    public static function query(Authenticatable $user): Builder
    {
        return SvPlainCategoryModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name'))
            ->tab(
                TableTab::make('Bad_Slug', 'Lỗi')
                    ->query(static fn (Builder $q, Authenticatable $u): Builder => $q),
            );
    }
}

final class SvBadMissingQueryTabResource extends Resource
{
    protected static string $model = SvPlainCategoryModel::class;

    protected static ?string $slug = 'cats';

    public static function query(Authenticatable $user): Builder
    {
        return SvPlainCategoryModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name'))
            ->tab(TableTab::make('pending', 'Chờ xử lý'));
    }
}

final class SvBadAllWithQueryTabResource extends Resource
{
    protected static string $model = SvPlainCategoryModel::class;

    protected static ?string $slug = 'cats';

    public static function query(Authenticatable $user): Builder
    {
        return SvPlainCategoryModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name'))
            ->tab(
                TableTab::all('Tất cả')
                    ->query(static fn (Builder $q, Authenticatable $u): Builder => $q),
            );
    }
}

final class SvBadDefaultTabResource extends Resource
{
    protected static string $model = SvPlainCategoryModel::class;

    protected static ?string $slug = 'cats';

    public static function query(Authenticatable $user): Builder
    {
        return SvPlainCategoryModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name'))
            ->tab(TableTab::all('Tất cả'))
            ->defaultTab('missing');
    }
}
