<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Http;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Exceptions\PanelConfigurationException;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

final class GlobalSearchTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Schema::create('gs_cakes', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->unsignedBigInteger('owner_id')->nullable();
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('gs_categories', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });
    }

    public function test_search_finds_only_what_user_may_list_and_links_to_page_they_may_open(): void
    {
        $this->registerSearchPanel();

        $admin = self::makeUser(1, 'admin@example.vn', isAdmin: true);
        $staff = self::makeUser(2, 'staff@example.vn', isAdmin: true);
        $viewer = self::makeUser(3, 'viewer@example.vn', isAdmin: true);

        // Category 2 may not be viewed, category 3 is outside every user's scope.
        $cat1 = GsCategoryModel::query()->create(['name' => 'Bánh kem']);
        $cat2 = GsCategoryModel::query()->create(['name' => 'Bánh kem ẩn']);
        GsCategoryModel::query()->create(['name' => 'Bánh kem ngoài']);

        $strawberry = GsCakeModel::query()->create(['name' => 'Bánh kem dâu', 'owner_id' => $staff->getKey()]);
        $chocolate = GsCakeModel::query()->create(['name' => 'Bánh kem socola', 'owner_id' => null]);
        $trashed = GsCakeModel::query()->create(['name' => 'Bánh kem cũ', 'owner_id' => null]);
        $trashed->delete();

        $cakeHref = static fn (GsCakeModel $cake): string => '/admin/cakes/'.(string) $cake->getKey();

        // Without accents and in lower case, as typed; the trash is left out.
        $res = $this->actingAs($admin)->getJson('/admin/_search?q='.rawurlencode('banh kem'))->assertOk();
        $body = (string) $res->getContent();
        JsonSchema::assert('GlobalSearchResponse', $body);

        /** @var array{hits: list<array<string, mixed>>} $decoded */
        $decoded = json_decode($body, true, 512, JSON_THROW_ON_ERROR);
        $got = array_map(
            static fn (array $h): array => [$h['resource'], $h['title'], $h['href']],
            $decoded['hits'],
        );

        $this->assertSame([
            ['cakes', 'Bánh kem dâu', $cakeHref($strawberry)],
            ['cakes', 'Bánh kem socola', $cakeHref($chocolate)],
            ['categories', 'Bánh kem', '/admin/categories/'.(string) $cat1->getKey().'/edit'],
            ['categories', 'Bánh kem ẩn', '/admin/categories?q=banh%20kem'],
        ], $got);

        $first = $decoded['hits'][0];
        $second = $decoded['hits'][1];
        $this->assertSame('Có chủ', $first['subtitle']);
        $this->assertSame('Bánh', $first['resource_label']);
        $this->assertSame('cube', $first['icon']);
        $this->assertSame((string) $strawberry->getKey(), $first['key']);
        $this->assertArrayNotHasKey('subtitle', $second);

        // Query(user): staff sees their own cake; categories, which they may not list, are not searched.
        $staffRes = $this->actingAs($staff)->getJson('/admin/_search?q='.rawurlencode('Bánh kem'))->assertOk();
        JsonSchema::assert('GlobalSearchResponse', (string) $staffRes->getContent());
        $this->assertSame([
            ['cakes', 'Bánh kem dâu', $cakeHref($strawberry)],
        ], $this->hitTriples((string) $staffRes->getContent()));

        // Viewer may not view a cake without an owner, nor edit it: that hit opens the filtered list.
        $viewerRes = $this->actingAs($viewer)->getJson('/admin/_search?q=socola')->assertOk();
        JsonSchema::assert('GlobalSearchResponse', (string) $viewerRes->getContent());
        $this->assertSame([
            ['cakes', 'Bánh kem socola', '/admin/cakes?q=socola'],
        ], $this->hitTriples((string) $viewerRes->getContent()));

        $this->assertNotNull($cat2->getKey());
    }

    public function test_search_takes_five_records_per_resource_and_caps_total_at_twenty(): void
    {
        $this->registerSearchPanel();
        $admin = self::makeUser(1, 'admin@example.vn', isAdmin: true);

        for ($i = 1; $i <= 7; $i++) {
            GsCakeModel::query()->create(['name' => "Kem {$i}"]);
        }

        $res = $this->actingAs($admin)->getJson('/admin/_search?q=kem')->assertOk();
        $body = (string) $res->getContent();
        JsonSchema::assert('GlobalSearchResponse', $body);

        $triples = $this->hitTriples($body);
        $this->assertCount(5, $triples);
        $this->assertSame('Kem 1', $triples[0][1]);
        $this->assertSame('Kem 5', $triples[4][1]);

        // Cap across 5 searchable resources (5 * 5 = 25 matching rows -> 20 total hits).
        $this->registerPanels(
            Panel::make('multi')
                ->path('/multi')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resource(GsCapResource1::class)
                ->resource(GsCapResource2::class)
                ->resource(GsCapResource3::class)
                ->resource(GsCapResource4::class)
                ->resource(GsCapResource5::class),
        );

        $capRes = $this->actingAs($admin)->getJson('/multi/_search?q=kem')->assertOk();
        $capBody = (string) $capRes->getContent();
        JsonSchema::assert('GlobalSearchResponse', $capBody);
        $this->assertCount(20, $this->hitTriples($capBody));
    }

    public function test_long_query_is_refused_blank_finds_nothing_and_auth_is_enforced(): void
    {
        $this->registerSearchPanel();
        $admin = self::makeUser(1, 'admin@example.vn', isAdmin: true);

        $tooLong = str_repeat('a', 101);
        $refused = $this->actingAs($admin)->getJson('/admin/_search?q='.$tooLong)->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $refused->getContent());
        $this->assertSame('Từ khoá tìm kiếm dài tối đa 100 ký tự.', $refused->json('errors.q.0'));

        // Exactly 100 multibyte Unicode characters is accepted.
        $exactUnicode = str_repeat('á', 100);
        $okUnicode = $this->actingAs($admin)->getJson('/admin/_search?q='.rawurlencode($exactUnicode))->assertOk();
        JsonSchema::assert('GlobalSearchResponse', (string) $okUnicode->getContent());

        // Blank query returns empty hits immediately.
        $blank = $this->actingAs($admin)->getJson('/admin/_search?q=%20%20%20')->assertOk();
        JsonSchema::assert('GlobalSearchResponse', (string) $blank->getContent());
        $this->assertSame('{"hits":[]}', (string) $blank->getContent());

        // Non-panel user -> 403, guest -> 401.
        $outsider = self::makeUser(9, 'khach@example.vn', isAdmin: false);
        $this->actingAs($outsider)->getJson('/admin/_search?q=b')->assertForbidden();

        auth()->logout();
        $this->getJson('/admin/_search?q=b')->assertUnauthorized();
    }

    public function test_one_user_gets_sixty_searches_a_minute(): void
    {
        $this->registerSearchPanel();
        $admin = self::makeUser(1, 'admin@example.vn', isAdmin: true);
        $staff = self::makeUser(2, 'staff@example.vn', isAdmin: true);

        for ($i = 0; $i < 60; $i++) {
            $this->actingAs($admin)->getJson('/admin/_search?q=b')->assertOk();
        }

        $refused = $this->actingAs($admin)->getJson('/admin/_search?q=b')->assertStatus(429);
        $refused->assertHeader('Retry-After');
        JsonSchema::assert('Error', (string) $refused->getContent());

        // Another user keeps their own counter.
        $this->actingAs($staff)->getJson('/admin/_search?q=b')->assertOk();
    }

    public function test_search_bar_shows_when_a_searched_resource_is_listed(): void
    {
        $this->registerSearchPanel();
        $staff = self::makeUser(2, 'staff@example.vn', isAdmin: true);

        $res = $this->actingAs($staff)->getJson('/admin/_schema')->assertOk();
        JsonSchema::assert('Page', (string) $res->getContent());
        $this->assertSame(['placeholder' => 'Tìm bánh, danh mục'], $res->json('global_search'));
    }

    public function test_search_bar_is_left_out_when_no_searched_resource_is_listed(): void
    {
        // Plain cakes are listed by everyone but not searched; only categories are, which staff may not list.
        $this->registerPanels(
            Panel::make('admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resource(GsUnsearchedCakeResource::class)
                ->resource(GsSearchedCategoryResource::class),
        );

        $staff = self::makeUser(2, 'staff@example.vn', isAdmin: true);
        $staffPage = $this->actingAs($staff)->getJson('/admin/_schema')->assertOk();
        JsonSchema::assert('Page', (string) $staffPage->getContent());
        $this->assertArrayNotHasKey('global_search', $staffPage->json());

        $admin = self::makeUser(1, 'admin@example.vn', isAdmin: true);
        $adminPage = $this->actingAs($admin)->getJson('/admin/_schema')->assertOk();
        JsonSchema::assert('Page', (string) $adminPage->getContent());
        /** @var array<string, mixed> $decoded */
        $decoded = json_decode((string) $adminPage->getContent(), true, 512, JSON_THROW_ON_ERROR);
        $this->assertSame([], $decoded['global_search']);
        $this->assertStringContainsString('"global_search":{}', (string) $adminPage->getContent());
    }

    public function test_global_search_builder_defaults_and_overrides(): void
    {
        $this->assertSame([], GsUnsearchedCakeResource::globallySearchableColumns());
        $sample = new GsCakeModel(['name' => 'Lan Nguyễn', 'owner_id' => 1]);
        $this->assertNull(GsUnsearchedCakeResource::globalSearchSubtitle($sample));
        $this->assertSame('Có chủ', GsSearchedCakeResource::globalSearchSubtitle($sample));

        $panel = Panel::make('check-ok')
            ->path('/check-ok')
            ->access(static fn (Authenticatable $u): bool => true)
            ->globalSearchPlaceholder('Tìm đơn hàng, sản phẩm, khách hàng…')
            ->resource(GsSearchedCakeResource::class);
        $panel->check();

        $this->assertSame('Tìm đơn hàng, sản phẩm, khách hàng…', $panel->getGlobalSearchPlaceholder());
        $this->assertSame(['name'], GsSearchedCakeResource::globallySearchableColumns());
    }

    public function test_panel_check_rejects_empty_global_search_placeholder(): void
    {
        $panel = Panel::make('bad-placeholder')
            ->path('/bad-placeholder')
            ->access(static fn (Authenticatable $u): bool => true)
            ->globalSearchPlaceholder('   ')
            ->resource(GsUnsearchedCakeResource::class);

        try {
            $panel->check();
            $this->fail('Expected PanelConfigurationException for blank globalSearchPlaceholder');
        } catch (PanelConfigurationException $e) {
            $this->assertStringContainsString('globalSearchPlaceholder', $e->getMessage());
        }
    }

    public function test_panel_check_rejects_invalid_duplicate_and_sensitive_global_search_columns(): void
    {
        $cases = [
            'qualified name' => [['orders.code'], 'plain identifier'],
            'duplicate column' => [['email', 'email'], 'duplicate column `email`'],
            'password' => [['password'], 'sensitive column `password`'],
            'remember_token' => [['remember_token'], 'sensitive column `remember_token`'],
            'two_factor_secret' => [['two_factor_secret'], 'sensitive column `two_factor_secret`'],
            'recovery_codes' => [['recovery_codes'], 'sensitive column `recovery_codes`'],
            'api_token' => [['api_token'], 'sensitive column `api_token`'],
            'cccd' => [['cccd'], 'sensitive column `cccd`'],
            'hidden on model' => [['internal_secret'], 'hidden on model'],
        ];

        foreach ($cases as $name => [$cols, $want]) {
            GsDynamicColumnAccountResource::$columns = $cols;
            $panel = Panel::make('check-bad')
                ->path('/check-bad')
                ->access(static fn (Authenticatable $u): bool => true)
                ->resource(GsDynamicColumnAccountResource::class);

            try {
                $panel->check();
                $this->fail("Expected PanelConfigurationException for case: {$name}");
            } catch (PanelConfigurationException $e) {
                $this->assertStringContainsString($want, $e->getMessage(), "Case {$name}");
            }
        }
    }

    public function test_search_builds_resource_table_at_most_once_per_matching_resource(): void
    {
        $this->registerPanels(
            Panel::make('counting')
                ->path('/counting')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resource(GsCountingTableCakeResource::class),
        );

        $admin = self::makeUser(1, 'admin@example.vn', isAdmin: true);
        for ($i = 1; $i <= 5; $i++) {
            GsCakeModel::query()->create(['name' => "Kem đếm {$i}"]);
        }

        GsCountingTableCakeResource::$tableCalls = 0;
        $res = $this->actingAs($admin)->getJson('/counting/_search?q='.rawurlencode('Kem đếm'))->assertOk();
        JsonSchema::assert('GlobalSearchResponse', (string) $res->getContent());
        $this->assertCount(5, $res->json('hits'));
        $this->assertSame('Kem đếm 1', $res->json('hits.0.title'));
        $this->assertSame('Kem đếm 5', $res->json('hits.4.title'));
        $this->assertSame(1, GsCountingTableCakeResource::$tableCalls);

        GsCountingTableCakeResource::$tableCalls = 0;
        $empty = $this->actingAs($admin)->getJson('/counting/_search?q=khong-co-ket-qua')->assertOk();
        JsonSchema::assert('GlobalSearchResponse', (string) $empty->getContent());
        $this->assertSame([], $empty->json('hits'));
        $this->assertSame(0, GsCountingTableCakeResource::$tableCalls);
    }

    private function registerSearchPanel(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->globalSearchPlaceholder('Tìm bánh, danh mục')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->resource(GsSearchedCakeResource::class)
                ->resource(GsSearchedCategoryResource::class),
        );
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

    /** @return list<array{0: string, 1: string, 2: string}> */
    private function hitTriples(string $json): array
    {
        /** @var array{hits: list<array{resource: string, title: string, href: string}>} $decoded */
        $decoded = json_decode($json, true, 512, JSON_THROW_ON_ERROR);

        return array_map(
            static fn (array $h): array => [$h['resource'], $h['title'], $h['href']],
            $decoded['hits'],
        );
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

class GsCakeModel extends Model
{
    use SoftDeletes;

    protected $table = 'gs_cakes';

    protected $guarded = [];
}

final class GsCapModel1 extends GsCakeModel {}

final class GsCapModel2 extends GsCakeModel {}

final class GsCapModel3 extends GsCakeModel {}

final class GsCapModel4 extends GsCakeModel {}

final class GsCapModel5 extends GsCakeModel {}

final class GsCategoryModel extends Model
{
    protected $table = 'gs_categories';

    protected $guarded = [];
}

final class GsAccountModel extends Model
{
    protected $table = 'gs_accounts';

    protected $hidden = ['internal_secret'];

    protected $guarded = [];
}

final class GsCakePolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return true;
    }

    public function view(Authenticatable $user, GsCakeModel $cake): bool
    {
        $email = (string) ($user->email ?? '');

        return $email !== 'viewer@example.vn' || $cake->owner_id !== null;
    }

    public function create(Authenticatable $user): bool
    {
        return (string) ($user->email ?? '') === 'admin@example.vn';
    }

    public function update(Authenticatable $user, GsCakeModel $cake): bool
    {
        return (string) ($user->email ?? '') === 'admin@example.vn';
    }

    public function delete(Authenticatable $user, GsCakeModel $cake): bool
    {
        return (string) ($user->email ?? '') === 'admin@example.vn';
    }
}

final class GsCategoryPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return (string) ($user->email ?? '') === 'admin@example.vn';
    }

    public function view(Authenticatable $user, GsCategoryModel $category): bool
    {
        return $category->name !== 'Bánh kem ẩn';
    }

    public function create(Authenticatable $user): bool
    {
        return (string) ($user->email ?? '') === 'admin@example.vn';
    }

    public function update(Authenticatable $user, GsCategoryModel $category): bool
    {
        return (string) ($user->email ?? '') === 'admin@example.vn';
    }

    public function delete(Authenticatable $user, GsCategoryModel $category): bool
    {
        return false;
    }
}

final class GsAllowAllPolicy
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

final class GsSearchedCakeResource extends Resource
{
    protected static string $model = GsCakeModel::class;

    protected static ?string $slug = 'cakes';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'bánh';

    protected static string $pluralLabel = 'Bánh';

    protected static ?string $policy = GsCakePolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        $q = GsCakeModel::query();
        if ((string) ($user->email ?? '') === 'staff@example.vn') {
            $q->where('owner_id', '=', $user->getAuthIdentifier());
        }

        return $q;
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên')->searchable());
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->entry(TextEntry::make('name')->label('Tên'));
    }

    public static function globallySearchableColumns(): array
    {
        return ['name'];
    }

    public static function globalSearchSubtitle(Model $record): ?string
    {
        return $record->getAttribute('owner_id') !== null ? 'Có chủ' : null;
    }
}

final class GsUnsearchedCakeResource extends Resource
{
    protected static string $model = GsCakeModel::class;

    protected static ?string $slug = 'cakes';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'bánh';

    protected static string $pluralLabel = 'Bánh';

    protected static ?string $policy = GsCakePolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return GsCakeModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }
}

final class GsSearchedCategoryResource extends Resource
{
    protected static string $model = GsCategoryModel::class;

    protected static ?string $slug = 'categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    protected static ?string $policy = GsCategoryPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return GsCategoryModel::query()->where('name', '<>', 'Bánh kem ngoài');
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên')->searchable());
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('name')->label('Tên')->required());
    }

    public static function globallySearchableColumns(): array
    {
        return ['name'];
    }
}

final class GsDynamicColumnAccountResource extends Resource
{
    protected static string $model = GsAccountModel::class;

    protected static ?string $slug = 'accounts';

    protected static ?string $policy = GsAllowAllPolicy::class;

    /** @var list<string> */
    public static array $columns = [];

    public static function query(Authenticatable $user): Builder
    {
        return GsAccountModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }

    public static function globallySearchableColumns(): array
    {
        return self::$columns;
    }
}

abstract class GsCapResourceBase extends Resource
{
    protected static ?string $policy = GsAllowAllPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        $modelClass = static::$model;

        return $modelClass::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }

    public static function globallySearchableColumns(): array
    {
        return ['name'];
    }
}

final class GsCapResource1 extends GsCapResourceBase
{
    protected static string $model = GsCapModel1::class;

    protected static ?string $slug = 'cap-1';
}

final class GsCapResource2 extends GsCapResourceBase
{
    protected static string $model = GsCapModel2::class;

    protected static ?string $slug = 'cap-2';
}

final class GsCapResource3 extends GsCapResourceBase
{
    protected static string $model = GsCapModel3::class;

    protected static ?string $slug = 'cap-3';
}

final class GsCapResource4 extends GsCapResourceBase
{
    protected static string $model = GsCapModel4::class;

    protected static ?string $slug = 'cap-4';
}

final class GsCapResource5 extends GsCapResourceBase
{
    protected static string $model = GsCapModel5::class;

    protected static ?string $slug = 'cap-5';
}

final class GsCountingTableCakeResource extends Resource
{
    protected static string $model = GsCakeModel::class;

    protected static ?string $slug = 'counting-cakes';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'bánh';

    protected static string $pluralLabel = 'Bánh';

    protected static ?string $policy = GsAllowAllPolicy::class;

    public static int $tableCalls = 0;

    public static function query(Authenticatable $user): Builder
    {
        return GsCakeModel::query();
    }

    public static function table(Table $table): Table
    {
        self::$tableCalls++;

        return $table->column(TextColumn::make('name')->label('Tên')->searchable());
    }

    public static function globallySearchableColumns(): array
    {
        return ['name'];
    }
}
