<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Http;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Database\TinoleafMigrations;
use Tinoleaf\Exceptions\PanelConfigurationException;
use Tinoleaf\Pages\CustomPage;
use Tinoleaf\Pages\PageTable;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\DateColumn;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Columns\ToggleColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

final class TablePreferencesHttpTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        TinoleafMigrations::dropTablePreferencesTable();
        $migration = require dirname(__DIR__, 2).'/database/migrations/0001_01_01_000003_create_tinoleaf_table_preferences_table.php';
        $migration->up();

        Gate::policy(TpProductModel::class, TpProductPolicy::class);
        Gate::policy(TpCategoryModel::class, TpCategoryPolicy::class);
    }

    public function test_package_migration_creates_and_drops_table_idempotently(): void
    {
        $this->assertTrue(Schema::hasTable(TinoleafMigrations::TABLE_PREFERENCES_TABLE));
        $migration = require dirname(__DIR__, 2).'/database/migrations/0001_01_01_000003_create_tinoleaf_table_preferences_table.php';
        // Re-running up() when table already exists does not throw.
        $migration->up();
        $this->assertTrue(Schema::hasTable(TinoleafMigrations::TABLE_PREFERENCES_TABLE));
        $migration->down();
        $this->assertFalse(Schema::hasTable(TinoleafMigrations::TABLE_PREFERENCES_TABLE));
        $migration->up();
        $this->assertTrue(Schema::hasTable(TinoleafMigrations::TABLE_PREFERENCES_TABLE));
    }

    public function test_boot_check_rejects_invalid_customizable_and_default_hidden_declarations(): void
    {
        $cases = [
            [
                'resource' => TpBadUnknownHiddenResource::class,
                'want' => '`default_hidden` names unknown column `ghost_col`; declare the column on this table first.',
            ],
            [
                'resource' => TpBadHiddenWithoutCustomizableResource::class,
                'want' => '`default_hidden` requires `customizable()` on the same table.',
            ],
            [
                'resource' => TpBadDuplicateHiddenResource::class,
                'want' => '`default_hidden` lists column `created_at` more than once; remove duplicate names.',
            ],
            [
                'resource' => TpBadLockedAndHiddenResource::class,
                'want' => 'column `name` cannot be both locked and in `default_hidden`.',
            ],
            [
                'resource' => TpBadUnknownLockedResource::class,
                'want' => '`locked_columns` names unknown column `missing`; declare the column on this table first.',
            ],
        ];

        foreach ($cases as $case) {
            $panel = Panel::make('admin')
                ->access(static fn (Authenticatable $u): bool => true)
                ->resource($case['resource']);

            try {
                $panel->check();
                $this->fail('Expected PanelConfigurationException containing: '.$case['want']);
            } catch (PanelConfigurationException $e) {
                $this->assertStringContainsString($case['want'], $e->getMessage());
            }
        }

        // Custom page PageTable also checks defaultHidden.
        $badPage = CustomPage::make('bad-ops', 'Lỗi')
            ->canAccess(static fn (Authenticatable $u): bool => true)
            ->table(
                PageTable::make('t1', 'Bảng', TpProductResource::class)->table(
                    static fn (Table $t): Table => $t
                        ->customizable()
                        ->column(TextColumn::make('name')->label('Tên'))
                        ->defaultHidden('nope'),
                ),
            );

        $panel = Panel::make('admin')
            ->access(static fn (Authenticatable $u): bool => true)
            ->resource(TpProductResource::class)
            ->customPage($badPage);

        try {
            $panel->check();
            $this->fail('Expected custom page PageTable boot check failure.');
        } catch (PanelConfigurationException $e) {
            $this->assertStringContainsString(
                '`default_hidden` names unknown column `nope`; declare the column on this table first.',
                $e->getMessage(),
            );
        }
    }

    public function test_access_control_isolation_validation_drift_custom_page_and_rate_limit(): void
    {
        $opsPage = CustomPage::make('ops-board', 'Vận hành')
            ->canAccess(static fn (Authenticatable $u): bool => ($u->email ?? '') === 'admin@example.vn')
            ->table(
                PageTable::make('featured', 'Sản phẩm nổi bật', TpProductResource::class)->table(
                    static fn (Table $t): Table => $t
                        ->customizableCompact()
                        ->column(TextColumn::make('name')->label('Tên'))
                        ->column(TextColumn::make('sku')->label('SKU'))
                        ->column(MoneyColumn::make('price')->label('Giá'))
                        ->defaultHidden('sku'),
                ),
            );

        $this->registerPanels(
            Panel::make('admin')
                ->path('/admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->tablePreferences()
                ->resource(TpProductResource::class)
                ->resource(TpCategoryResource::class)
                ->customPage($opsPage),
            Panel::make('warehouse')
                ->path('/warehouse')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resource(TpProductResource::class),
            Panel::make('branch')
                ->path('/branch')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->tablePreferences()
                ->resource(TpProductResource::class),
        );

        $admin = self::makeUser(1, 'admin@example.vn', isAdmin: true);
        $staff = self::makeUser(2, 'staff@example.vn', isAdmin: true);
        $viewer = self::makeUser(3, 'viewer@example.vn', isAdmin: true);
        $customer = self::makeUser(4, 'customer@example.vn', isAdmin: false);

        // 401 guest, 403 customer
        $this->getJson('/admin/_table-preferences/products')->assertStatus(401);
        $this->actingAs($customer)->getJson('/admin/_table-preferences/products')->assertStatus(403);

        // Panel without tablePreferences() -> 404 and schema omits persisted
        $this->actingAs($admin)->getJson('/warehouse/_table-preferences/products')->assertStatus(404);
        $whSchema = $this->actingAs($admin)->getJson('/warehouse/_schema?page=products')->assertOk();
        JsonSchema::assert('Page', (string) $whSchema->getContent());
        $this->assertArrayNotHasKey('persisted', (array) $whSchema->json('table.customizable'));
        $this->assertSame(['name'], $whSchema->json('table.customizable.locked_columns'));
        $this->assertSame(['sku'], $whSchema->json('table.customizable.default_hidden_columns'));

        // Panel with tablePreferences() -> schema emits persisted: true
        $adminSchema = $this->actingAs($admin)->getJson('/admin/_schema?page=products')->assertOk();
        JsonSchema::assert('Page', (string) $adminSchema->getContent());
        $this->assertTrue($adminSchema->json('table.customizable.persisted'));

        // Unknown / non-customizable -> 404
        $this->actingAs($admin)->getJson('/admin/_table-preferences/unknown')->assertStatus(404);
        $this->actingAs($admin)->getJson('/admin/_table-preferences/categories')->assertStatus(404);

        // 403 beats 422 when canViewAny denies
        $this->actingAs($viewer)->getJson('/admin/_table-preferences/products')->assertStatus(403);
        $this->actingAs($viewer)->putJson('/admin/_table-preferences/products', ['bad' => true])->assertStatus(403);
        $this->actingAs($viewer)->deleteJson('/admin/_table-preferences/products')->assertStatus(403);

        // Initial GET returns table defaults
        $init = $this->actingAs($admin)->getJson('/admin/_table-preferences/products')->assertOk();
        JsonSchema::assert('TablePreferencePayload', (string) $init->getContent());
        $this->assertSame([
            'column_order' => ['name', 'sku', 'price', 'visible'],
            'hidden_columns' => ['sku'],
            'density' => 'default',
        ], $init->json());

        // PUT saves and returns 200
        $saved = $this->actingAs($admin)->putJson('/admin/_table-preferences/products', [
            'column_order' => ['name', 'price', 'visible', 'sku'],
            'hidden_columns' => ['price'],
            'density' => 'compact',
        ])->assertOk();
        JsonSchema::assert('TablePreferencePayload', (string) $saved->getContent());
        $this->assertSame('compact', $saved->json('density'));
        $this->assertSame(['price'], $saved->json('hidden_columns'));

        // User isolation + panel isolation
        $staffRes = $this->actingAs($staff)->getJson('/admin/_table-preferences/products')->assertOk();
        $this->assertSame('default', $staffRes->json('density'));
        $branchRes = $this->actingAs($admin)->getJson('/branch/_table-preferences/products')->assertOk();
        $this->assertSame('default', $branchRes->json('density'));

        // Deploy drift: stale column filtered out, locked column removed from hidden, new columns appended
        DB::table(TinoleafMigrations::TABLE_PREFERENCES_TABLE)
            ->where('panel_id', 'admin')
            ->where('user_id', '1')
            ->where('table_key', 'products')
            ->update([
                'column_order' => '["legacy_col","price","name"]',
                'hidden_columns' => '["legacy_col","name","price"]',
            ]);

        $drifted = $this->actingAs($admin)->getJson('/admin/_table-preferences/products')->assertOk();
        JsonSchema::assert('TablePreferencePayload', (string) $drifted->getContent());
        $this->assertSame(['price', 'name', 'sku', 'visible'], $drifted->json('column_order'));
        $this->assertSame(['price'], $drifted->json('hidden_columns'));
        $this->assertSame('compact', $drifted->json('density'));

        // Validation 422 cases
        $badPayloads = [
            ['column_order' => ['name'], 'hidden_columns' => ['name'], 'density' => 'default'],
            ['column_order' => ['name', 'password'], 'hidden_columns' => [], 'density' => 'default'],
            ['column_order' => ['name', 'name'], 'hidden_columns' => [], 'density' => 'default'],
            ['column_order' => ['name'], 'hidden_columns' => [], 'density' => 'dense'],
            ['column_order' => ['name'], 'hidden_columns' => [], 'density' => 'default', 'user_id' => '999'],
            ['column_order' => [str_repeat('a', 17 * 1024)], 'hidden_columns' => [], 'density' => 'default'],
        ];
        foreach ($badPayloads as $bad) {
            $this->actingAs($admin)->putJson('/admin/_table-preferences/products', $bad)->assertStatus(422);
        }

        // Custom page table block
        $this->actingAs($staff)->getJson('/admin/_table-preferences/page--ops-board--featured')->assertStatus(403);
        $cpRes = $this->actingAs($admin)->getJson('/admin/_table-preferences/page--ops-board--featured')->assertOk();
        JsonSchema::assert('TablePreferencePayload', (string) $cpRes->getContent());
        $this->assertSame('compact', $cpRes->json('density'));

        // DELETE resets and is idempotent
        $this->actingAs($admin)->deleteJson('/admin/_table-preferences/products')->assertStatus(204);
        $this->actingAs($admin)->deleteJson('/admin/_table-preferences/products')->assertStatus(204);
        $afterReset = $this->actingAs($admin)->getJson('/admin/_table-preferences/products')->assertOk();
        $this->assertSame('default', $afterReset->json('density'));

        // Rate limit: 30 PUTs/min/user then 429
        $okBody = [
            'column_order' => ['name', 'sku', 'price', 'visible'],
            'hidden_columns' => ['sku'],
            'density' => 'default',
        ];
        for ($i = 0; $i < 30; $i++) {
            $this->actingAs($staff)->putJson('/admin/_table-preferences/products', $okBody)->assertOk();
        }
        $limited = $this->actingAs($staff)->putJson('/admin/_table-preferences/products', $okBody)->assertStatus(429);
        $this->assertNotEmpty($limited->headers->get('Retry-After'));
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
}

final class TpProductModel extends Model
{
    protected $table = 'tp_products';
}

final class TpCategoryModel extends Model
{
    protected $table = 'tp_categories';
}

final class TpProductPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return ($user->email ?? '') !== 'viewer@example.vn';
    }

    public function view(Authenticatable $user, TpProductModel $record): bool
    {
        return true;
    }

    public function create(Authenticatable $user): bool
    {
        return false;
    }

    public function update(Authenticatable $user, TpProductModel $record): bool
    {
        return false;
    }

    public function delete(Authenticatable $user, TpProductModel $record): bool
    {
        return false;
    }
}

final class TpCategoryPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return true;
    }

    public function view(Authenticatable $user, TpCategoryModel $record): bool
    {
        return true;
    }

    public function create(Authenticatable $user): bool
    {
        return false;
    }

    public function update(Authenticatable $user, TpCategoryModel $record): bool
    {
        return false;
    }

    public function delete(Authenticatable $user, TpCategoryModel $record): bool
    {
        return false;
    }
}

final class TpProductResource extends Resource
{
    protected static string $model = TpProductModel::class;

    protected static ?string $slug = 'products';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'sản phẩm';

    protected static string $pluralLabel = 'Sản phẩm';

    public static function query(Authenticatable $user): Builder
    {
        return TpProductModel::query();
    }

    public static function canViewAny(Authenticatable $user): bool
    {
        return ($user->email ?? '') !== 'viewer@example.vn';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->customizable()
            ->columns([
                TextColumn::make('name')->label('Tên')->searchable()->sortable(),
                TextColumn::make('sku')->label('SKU')->mono(),
                MoneyColumn::make('price')->label('Giá')->sortable(),
                ToggleColumn::make('visible')->label('Hiện'),
            ])
            ->defaultHidden('sku');
    }
}

final class TpCategoryResource extends Resource
{
    protected static string $model = TpCategoryModel::class;

    protected static ?string $slug = 'categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    public static function query(Authenticatable $user): Builder
    {
        return TpCategoryModel::query();
    }

    public static function canViewAny(Authenticatable $user): bool
    {
        return true;
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }
}

final class TpBadUnknownHiddenResource extends Resource
{
    protected static string $model = TpCategoryModel::class;

    protected static ?string $slug = 'cats';

    public static function query(Authenticatable $user): Builder
    {
        return TpCategoryModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->customizable()
            ->column(TextColumn::make('name')->label('Tên'))
            ->defaultHidden('ghost_col');
    }
}

final class TpBadHiddenWithoutCustomizableResource extends Resource
{
    protected static string $model = TpCategoryModel::class;

    protected static ?string $slug = 'cats';

    public static function query(Authenticatable $user): Builder
    {
        return TpCategoryModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name')->label('Tên'))
            ->defaultHidden('name');
    }
}

final class TpBadDuplicateHiddenResource extends Resource
{
    protected static string $model = TpCategoryModel::class;

    protected static ?string $slug = 'cats';

    public static function query(Authenticatable $user): Builder
    {
        return TpCategoryModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->customizable()
            ->column(TextColumn::make('name')->label('Tên'))
            ->column(DateColumn::make('created_at')->label('Ngày tạo'))
            ->defaultHidden('created_at', 'created_at');
    }
}

final class TpBadLockedAndHiddenResource extends Resource
{
    protected static string $model = TpCategoryModel::class;

    protected static ?string $slug = 'cats';

    public static function query(Authenticatable $user): Builder
    {
        return TpCategoryModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->customizable()
            ->column(TextColumn::make('name')->label('Tên'))
            ->column(DateColumn::make('created_at')->label('Ngày tạo'))
            ->defaultHidden('name');
    }
}

final class TpBadUnknownLockedResource extends Resource
{
    protected static string $model = TpCategoryModel::class;

    protected static ?string $slug = 'cats';

    public static function query(Authenticatable $user): Builder
    {
        return TpCategoryModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->customizable()
            ->column(TextColumn::make('name')->label('Tên'))
            ->lockedColumns('missing');
    }
}
