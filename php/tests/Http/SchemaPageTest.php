<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Http;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;
use Tinoleaf\Tinoleaf;

final class SchemaPageTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        SchemaPageCategoryResource::$badgeCalls = 0;
        SchemaPageHiddenCakeResource::$badgeCalls = 0;
    }

    public function test_v112_cluster_navigation_badges_caching_and_access_gating(): void
    {
        Schema::create(Tinoleaf::NOTIFICATIONS_TABLE, static function ($table): void {
            $table->id();
            $table->string('panel_id');
            $table->string('recipient_id');
            $table->string('title');
            $table->timestamp('read_at')->nullable();
        });

        DB::table(Tinoleaf::NOTIFICATIONS_TABLE)->insert([
            ['panel_id' => 'admin', 'recipient_id' => '1', 'title' => 'Đơn mới #1', 'read_at' => null],
            ['panel_id' => 'admin', 'recipient_id' => '1', 'title' => 'Đơn mới #2', 'read_at' => now()],
            ['panel_id' => 'warehouse', 'recipient_id' => '1', 'title' => 'Kho #1', 'read_at' => null],
        ]);

        $this->registerPanels(
            Panel::make('admin')
                ->brand('Tiệm bánh Lá')
                ->databaseNotifications()
                ->notificationsPollSeconds(60)
                ->globalSearchPlaceholder('Tìm nhanh...')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->navigationGroup('Hàng hoá')
                ->resource(SchemaPageProductResource::class)
                ->cluster('cai-dat', 'Cài đặt', Icon::Gear)
                ->resource(SchemaPageAlbumResource::class)
                ->clusterSection('Phân loại')
                ->resource(SchemaPageCategoryResource::class)
                ->resource(SchemaPageHiddenCakeResource::class)
                ->clusterSection('Cửa hàng')
                ->resource(SchemaPageStaffResource::class)
                ->navigationGroup('Khác')
                ->resource(SchemaPageSliceResource::class),
        );

        $owner = self::makeUser(1, 'owner@example.vn', isAdmin: true);
        $manager = self::makeUser(2, 'manager@example.vn', isAdmin: true);
        $viewer = self::makeUser(3, 'viewer@example.vn', isAdmin: true);
        $shopper = self::makeUser(4, 'shopper@example.vn', isAdmin: false);

        // 1. Owner dashboard navigation: cluster closes "Hàng hoá", aggregates badge 2 + 5 + 3 = 10, skips hidden resource.
        $dashRes = $this->actingAs($owner)->getJson('/admin/_schema?page=')->assertOk();
        $dashJson = (string) $dashRes->getContent();
        JsonSchema::assert('Page', $dashJson);
        $dash = json_decode($dashJson, true, 512, JSON_THROW_ON_ERROR);

        $this->assertSame('dashboard', $dash['page']['kind']);
        $this->assertSame('Tổng quan', $dash['page']['title']);
        $this->assertArrayNotHasKey('cluster', $dash);
        $this->assertSame(['placeholder' => 'Tìm nhanh...'], $dash['global_search']);
        $this->assertSame(['unread_count' => 1, 'poll_seconds' => 60], $dash['notifications']);
        $this->assertSame([
            ['items' => [['label' => 'Tổng quan', 'page' => '', 'icon' => 'gauge']]],
            ['items' => [['label' => 'Sản phẩm', 'page' => 'products', 'icon' => 'cube']], 'label' => 'Hàng hoá'],
            ['items' => [['label' => 'Cài đặt', 'page' => 'cai-dat', 'icon' => 'gear', 'badge' => 10]]],
            ['items' => [['label' => 'Miếng bánh', 'page' => 'slices', 'icon' => 'doc']], 'label' => 'Khác'],
        ], $dash['navigation']);
        $this->assertSame(0, SchemaPageHiddenCakeResource::$badgeCalls);

        // 2. Owner on cluster root page: kind=cluster, title="Cài đặt", badge evaluated once (cached across cluster + navigation).
        SchemaPageCategoryResource::$badgeCalls = 0;
        $rootRes = $this->actingAs($owner)->getJson('/admin/_schema?page=cai-dat')->assertOk();
        $rootJson = (string) $rootRes->getContent();
        JsonSchema::assert('Page', $rootJson);
        $root = json_decode($rootJson, true, 512, JSON_THROW_ON_ERROR);

        $this->assertSame('cluster', $root['page']['kind']);
        $this->assertSame('Cài đặt', $root['page']['title']);
        $this->assertSame(['create' => false, 'update' => false, 'delete' => false], $root['page']['can']);
        $this->assertSame([
            'slug' => 'cai-dat',
            'label' => 'Cài đặt',
            'sections' => [
                ['items' => [['label' => 'Chung', 'page' => 'general', 'icon' => 'sliders', 'badge' => 2]]],
                ['items' => [['label' => 'Danh mục', 'page' => 'categories', 'icon' => 'tag', 'badge' => 5]], 'label' => 'Phân loại'],
                ['items' => [['label' => 'Nhân viên', 'page' => 'staff', 'icon' => 'users', 'badge' => 3]], 'label' => 'Cửa hàng'],
            ],
            'icon' => 'gear',
        ], $root['cluster']);
        $this->assertSame(1, SchemaPageCategoryResource::$badgeCalls);

        // 3. Manager (cannot view "staff"): "Cửa hàng" section dropped and cluster badge becomes 2 + 5 = 7.
        $mgrRes = $this->actingAs($manager)->getJson('/admin/_schema?page=cai-dat')->assertOk();
        $mgrJson = (string) $mgrRes->getContent();
        JsonSchema::assert('Page', $mgrJson);
        $mgr = json_decode($mgrJson, true, 512, JSON_THROW_ON_ERROR);

        $this->assertSame(7, $mgr['navigation'][2]['items'][0]['badge']);
        $this->assertCount(2, $mgr['cluster']['sections']);

        // 4. Viewer (cannot view any resource in cluster): cluster omitted from navigation and root returns 404.
        $viewerDashRes = $this->actingAs($viewer)->getJson('/admin/_schema?page=')->assertOk();
        JsonSchema::assert('Page', (string) $viewerDashRes->getContent());
        $this->assertSame([
            ['items' => [['label' => 'Tổng quan', 'page' => '', 'icon' => 'gauge']]],
            ['items' => [['label' => 'Sản phẩm', 'page' => 'products', 'icon' => 'cube']], 'label' => 'Hàng hoá'],
            ['items' => [['label' => 'Miếng bánh', 'page' => 'slices', 'icon' => 'doc']], 'label' => 'Khác'],
        ], $viewerDashRes->json('navigation'));

        $notFound = $this->actingAs($viewer)->getJson('/admin/_schema?page=cai-dat')->assertNotFound();
        JsonSchema::assert('Error', (string) $notFound->getContent());

        // 5. Sub-paths under a cluster slug return 404.
        foreach (['cai-dat/create', 'cai-dat/1', 'cai-dat/1/edit', 'nothing'] as $bad) {
            $badRes = $this->actingAs($owner)->getJson('/admin/_schema?page='.$bad)->assertNotFound();
            JsonSchema::assert('Error', (string) $badRes->getContent());
        }

        // 6. Access gating: guest -> 401, non-panel shopper -> 403.
        $this->refreshApplication();
        $this->registerPanels(
            Panel::make('admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->cluster('cai-dat', 'Cài đặt', Icon::Gear)
                ->resource(SchemaPageAlbumResource::class),
        );
        $this->getJson('/admin/_schema?page=cai-dat')->assertUnauthorized();
        $this->actingAs($shopper)->getJson('/admin/_schema?page=cai-dat')->assertForbidden();

        // 7. HTML shell GET /admin/cai-dat returns 200 with valid Boot payload.
        $shell = $this->get('/admin/cai-dat')->assertOk();
        $matched = preg_match('/<div id="tinoleaf" data-boot="([^"]*)"><\/div>/', (string) $shell->getContent(), $m);
        $this->assertSame(1, $matched);
        JsonSchema::assert('Boot', html_entity_decode($m[1], ENT_QUOTES | ENT_HTML5, 'UTF-8'));
    }

    public function test_v112_cluster_badge_absent_error_no_icon_and_all_hidden(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->access(static fn (): bool => true)
                ->cluster('he-thong', 'Hệ thống')
                ->resource(SchemaPageNoBadgeCategoryResource::class)
                ->resource(SchemaPageBrokenBadgeResource::class)
                ->cluster('chi-an', 'Chỉ ẩn', Icon::Lock)
                ->resource(SchemaPageHiddenCakeResource::class),
        );

        $boss = self::makeUser(1, 'owner@example.vn', isAdmin: true);

        // Cluster "he-thong": icon omitted, broken badge swallowed safely, "chi-an" omitted from navigation.
        $rootRes = $this->actingAs($boss)->getJson('/admin/_schema?page=he-thong')->assertOk();
        $rootJson = (string) $rootRes->getContent();
        JsonSchema::assert('Page', $rootJson);
        $root = json_decode($rootJson, true, 512, JSON_THROW_ON_ERROR);

        $this->assertSame([
            ['items' => [['label' => 'Tổng quan', 'page' => '', 'icon' => 'gauge']]],
            ['items' => [['label' => 'Hệ thống', 'page' => 'he-thong']]],
        ], $root['navigation']);

        $this->assertSame([
            'slug' => 'he-thong',
            'label' => 'Hệ thống',
            'sections' => [
                [
                    'items' => [
                        ['label' => 'Danh mục', 'page' => 'categories', 'icon' => 'tag'],
                        ['label' => 'Lỗi đếm', 'page' => 'broken-badge', 'icon' => 'users'],
                    ],
                ],
            ],
        ], $root['cluster']);

        // All-hidden cluster root returns 404.
        $this->actingAs($boss)->getJson('/admin/_schema?page=chi-an')->assertNotFound();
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

final class SchemaPageProductModel extends Model
{
    protected $table = 'sp_products';
}

final class SchemaPageAlbumModel extends Model
{
    protected $table = 'sp_albums';
}

final class SchemaPageCategoryModel extends Model
{
    protected $table = 'sp_categories';
}

final class SchemaPageCakeModel extends Model
{
    protected $table = 'sp_cakes';
}

final class SchemaPageStaffModel extends Model
{
    protected $table = 'sp_staff';
}

final class SchemaPageSliceModel extends Model
{
    protected $table = 'sp_slices';
}

final class SchemaPageAllowAllPolicy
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

final class SchemaPageAdminOrOwnerPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        $email = $user instanceof Model ? (string) $user->getAttribute('email') : '';

        return in_array($email, ['owner@example.vn', 'manager@example.vn'], true);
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
        return $this->viewAny($user);
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return $this->viewAny($user);
    }
}

final class SchemaPageOwnerOnlyPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        $email = $user instanceof Model ? (string) $user->getAttribute('email') : '';

        return $email === 'owner@example.vn';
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
        return $this->viewAny($user);
    }

    public function delete(Authenticatable $user, Model $record): bool
    {
        return $this->viewAny($user);
    }
}

final class SchemaPageProductResource extends Resource
{
    protected static string $model = SchemaPageProductModel::class;

    protected static ?string $slug = 'products';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'sản phẩm';

    protected static string $pluralLabel = 'Sản phẩm';

    protected static ?string $policy = SchemaPageAllowAllPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return SchemaPageProductModel::query();
    }

    public static function globallySearchableColumns(): array
    {
        return ['name', 'sku'];
    }
}

final class SchemaPageAlbumResource extends Resource
{
    protected static string $model = SchemaPageAlbumModel::class;

    protected static ?string $slug = 'general';

    protected static Icon $icon = Icon::Sliders;

    protected static string $label = 'album';

    protected static string $pluralLabel = 'Chung';

    protected static ?string $policy = SchemaPageAdminOrOwnerPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return SchemaPageAlbumModel::query();
    }

    public static function navigationBadge(Authenticatable $user): ?int
    {
        return 2;
    }
}

final class SchemaPageCategoryResource extends Resource
{
    public static int $badgeCalls = 0;

    protected static string $model = SchemaPageCategoryModel::class;

    protected static ?string $slug = 'categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    protected static ?string $policy = SchemaPageAdminOrOwnerPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return SchemaPageCategoryModel::query();
    }

    public static function navigationBadge(Authenticatable $user): ?int
    {
        self::$badgeCalls++;

        return 5;
    }
}

final class SchemaPageNoBadgeCategoryResource extends Resource
{
    protected static string $model = SchemaPageCategoryModel::class;

    protected static ?string $slug = 'categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    protected static ?string $policy = SchemaPageAllowAllPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return SchemaPageCategoryModel::query();
    }
}

final class SchemaPageBrokenBadgeResource extends Resource
{
    protected static string $model = SchemaPageStaffModel::class;

    protected static ?string $slug = 'broken-badge';

    protected static Icon $icon = Icon::Users;

    protected static string $label = 'lỗi';

    protected static string $pluralLabel = 'Lỗi đếm';

    protected static ?string $policy = SchemaPageAllowAllPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return SchemaPageStaffModel::query();
    }

    public static function navigationBadge(Authenticatable $user): ?int
    {
        throw new RuntimeException('db hiccup');
    }
}

final class SchemaPageHiddenCakeResource extends Resource
{
    public static int $badgeCalls = 0;

    protected static string $model = SchemaPageCakeModel::class;

    protected static ?string $slug = 'hidden-in-cluster';

    protected static Icon $icon = Icon::Layers;

    protected static string $label = 'bánh';

    protected static string $pluralLabel = 'Ẩn trong cụm';

    protected static bool $hiddenInNavigation = true;

    protected static ?string $policy = SchemaPageAdminOrOwnerPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return SchemaPageCakeModel::query();
    }

    public static function navigationBadge(Authenticatable $user): ?int
    {
        self::$badgeCalls++;

        return 99;
    }
}

final class SchemaPageStaffResource extends Resource
{
    protected static string $model = SchemaPageStaffModel::class;

    protected static ?string $slug = 'staff';

    protected static Icon $icon = Icon::Users;

    protected static string $label = 'nhân viên';

    protected static string $pluralLabel = 'Nhân viên';

    protected static ?string $policy = SchemaPageOwnerOnlyPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return SchemaPageStaffModel::query();
    }

    public static function navigationBadge(Authenticatable $user): ?int
    {
        return 3;
    }
}

final class SchemaPageSliceResource extends Resource
{
    protected static string $model = SchemaPageSliceModel::class;

    protected static ?string $slug = 'slices';

    protected static Icon $icon = Icon::Doc;

    protected static string $label = 'miếng';

    protected static string $pluralLabel = 'Miếng bánh';

    protected static ?string $policy = SchemaPageAllowAllPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return SchemaPageSliceModel::query();
    }
}
