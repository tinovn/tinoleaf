<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Http;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use RuntimeException;
use Tinoleaf\Actions\Action;
use Tinoleaf\Actions\ActionOutcome;
use Tinoleaf\Actions\HeaderAction;
use Tinoleaf\Forms\Components\FileUpload;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Relations\BelongsToManyRelation;
use Tinoleaf\Relations\HasManyRelation;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\ImageColumn;
use Tinoleaf\Tables\Columns\NumberColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\CsvExport;
use Tinoleaf\Tables\CsvImport;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;
use Tinoleaf\Tinoleaf;
use Tinoleaf\Widgets\ChartData;
use Tinoleaf\Widgets\ChartWidget;
use Tinoleaf\Widgets\Stat;
use Tinoleaf\Widgets\StatsWidget;
use Tinoleaf\Widgets\TableWidget;

final class SchemaPageTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        SchemaPageCategoryResource::$badgeCalls = 0;
        SchemaPageHiddenCakeResource::$badgeCalls = 0;
        SchemaPageActionCakeResource::$deniedUrlCalls = 0;
    }

    public function test_schema_pages_list_create_edit_view_and_permission_ordering(): void
    {
        Schema::create('sp_shop_categories', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('sp_secrets', static function ($table): void {
            $table->id();
        });

        $this->registerPanels(
            Panel::make('admin')
                ->brand('Tiệm bánh Lá')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
                ->navigationGroup('Hàng hoá')
                ->resource(SchemaShopCategoryResource::class)
                ->navigationGroup('Kín')
                ->resource(SchemaSecretResource::class),
        );

        $cat1 = SchemaShopCategoryModel::query()->create(['name' => 'Bánh kem']);
        $cat2 = SchemaShopCategoryModel::query()->create(['name' => 'Bánh mì']);
        $cat3 = SchemaShopCategoryModel::query()->create(['name' => 'Ẩn']);
        $cat4 = SchemaShopCategoryModel::query()->create(['name' => 'Chỉ xem']);

        $id1 = (string) $cat1->getKey();
        $id2 = (string) $cat2->getKey();
        $id3 = (string) $cat3->getKey();
        $id4 = (string) $cat4->getKey();

        $admin = self::makeUser(1, 'admin@example.vn', isAdmin: true);

        // 1. Dashboard + navigation (Secrets omitted because nobody has viewAny; badge counts all 4 rows)
        $dashRes = $this->actingAs($admin)->getJson('/admin/_schema')->assertOk();
        JsonSchema::assert('Page', (string) $dashRes->getContent());
        $this->assertSame('dashboard', $dashRes->json('page.kind'));
        $this->assertSame('Tổng quan', $dashRes->json('page.title'));
        $this->assertSame([
            ['items' => [['label' => 'Tổng quan', 'page' => '', 'icon' => 'gauge']]],
            ['items' => [['label' => 'Danh mục', 'page' => 'categories', 'icon' => 'tag', 'badge' => 4]], 'label' => 'Hàng hoá'],
        ], $dashRes->json('navigation'));

        // 2. List page
        $listRes = $this->actingAs($admin)->getJson('/admin/_schema?page=categories')->assertOk();
        JsonSchema::assert('Page', (string) $listRes->getContent());
        $this->assertSame('list', $listRes->json('page.kind'));
        $this->assertSame('Danh mục', $listRes->json('page.title'));
        $this->assertSame('danh mục', $listRes->json('page.resource.singular_label'));
        $this->assertSame(['create' => true, 'update' => true, 'delete' => false], $listRes->json('page.can'));
        $this->assertNotNull($listRes->json('table'));

        // 3. Create page
        $createRes = $this->actingAs($admin)->getJson('/admin/_schema?page=categories/create')->assertOk();
        JsonSchema::assert('Page', (string) $createRes->getContent());
        $this->assertSame('create', $createRes->json('page.kind'));
        $this->assertSame('Thêm danh mục', $createRes->json('page.title'));
        $this->assertSame(['create' => true, 'update' => false, 'delete' => false], $createRes->json('page.can'));
        $this->assertNotNull($createRes->json('form'));

        // 4. Edit page (title comes from first TextColumn "Bánh kem")
        $editRes = $this->actingAs($admin)->getJson("/admin/_schema?page=categories/{$id1}/edit")->assertOk();
        JsonSchema::assert('Page', (string) $editRes->getContent());
        $this->assertSame('edit', $editRes->json('page.kind'));
        $this->assertSame($id1, $editRes->json('page.record_key'));
        $this->assertSame('Bánh kem', $editRes->json('page.title'));
        $this->assertSame(['create' => false, 'update' => true, 'delete' => false], $editRes->json('page.can'));
        $this->assertNotNull($editRes->json('form'));

        // 5. View page: resource has Infolist -> 200; read-only record (canView=true, canUpdate=false) opens view (can.update=false) and refuses edit (403)
        $viewReadOnly = $this->actingAs($admin)->getJson("/admin/_schema?page=categories/{$id4}")->assertOk();
        JsonSchema::assert('Page', (string) $viewReadOnly->getContent());
        $this->assertSame('view', $viewReadOnly->json('page.kind'));
        $this->assertSame('Chỉ xem', $viewReadOnly->json('page.title'));
        $this->assertSame(['create' => false, 'update' => false, 'delete' => false], $viewReadOnly->json('page.can'));
        $this->assertNotNull($viewReadOnly->json('infolist'));

        $editReadOnly = $this->actingAs($admin)->getJson("/admin/_schema?page=categories/{$id4}/edit")->assertForbidden();
        JsonSchema::assert('Error', (string) $editReadOnly->getContent());

        // 6. Strict status codes: non-canonical key 404, out-of-scope 404, CanView denied 403, CanViewAny denied 403 before key lookup
        foreach ([
            "categories/0{$id1}/edit" => 404,
            "categories/{$id3}/edit" => 404,
            'categories/999999/edit' => 404,
            "categories/{$id2}/edit" => 403,
            "categories/{$id2}" => 403,
            'secrets' => 403,
            'secrets/create' => 403,
            'secrets/1/edit' => 403,
            'nothing' => 404,
            "categories/{$id1}/show" => 404,
        ] as $queryPage => $status) {
            $errRes = $this->actingAs($admin)->getJson('/admin/_schema?page='.$queryPage)->assertStatus($status);
            JsonSchema::assert('Error', (string) $errRes->getContent());
        }

        // Non-admin denied by PanelAccess
        $regular = self::makeUser(2, 'user@example.vn', isAdmin: false);
        $this->actingAs($regular)->getJson('/admin/_schema')->assertForbidden();
    }

    public function test_resource_without_form_has_no_create_or_edit_page_and_no_infolist_returns_404_on_view(): void
    {
        Schema::create('sp_readonly_logs', static function ($table): void {
            $table->id();
            $table->integer('code');
        });

        $log = SchemaReadOnlyLogModel::query()->create(['code' => 200]);
        $logId = (string) $log->getKey();

        $this->registerPanels(
            Panel::make('admin')
                ->access(static fn (): bool => true)
                ->resource(SchemaReadOnlyLogResource::class)
                ->resource(SchemaViewOnlyLogResource::class),
        );

        $admin = self::makeUser(1, 'admin@example.vn', isAdmin: true);

        // No Form and no Infolist: list has can.create = false, create -> 403, view -> 404, edit -> 404
        $listRes = $this->actingAs($admin)->getJson('/admin/_schema?page=logs')->assertOk();
        JsonSchema::assert('Page', (string) $listRes->getContent());
        $this->assertFalse((bool) $listRes->json('page.can.create'));

        $this->actingAs($admin)->getJson('/admin/_schema?page=logs/create')->assertForbidden();
        $this->actingAs($admin)->getJson("/admin/_schema?page=logs/{$logId}")->assertNotFound();
        $this->actingAs($admin)->getJson("/admin/_schema?page=logs/{$logId}/edit")->assertNotFound();

        // Infolist without Form: view -> 200 with fallback title "nhật ký {id}" and can.update = false (even though Policy::update is true!)
        $viewRes = $this->actingAs($admin)->getJson("/admin/_schema?page=view-logs/{$logId}")->assertOk();
        JsonSchema::assert('Page', (string) $viewRes->getContent());
        $this->assertSame("nhật ký {$logId}", $viewRes->json('page.title'));
        $this->assertFalse((bool) $viewRes->json('page.can.update'));
    }

    public function test_page_actions_relations_trashed_csv_header_actions_and_widgets(): void
    {
        Schema::create('sp_action_cakes', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->string('cover')->nullable();
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('sp_action_slices', static function ($table): void {
            $table->id();
            $table->unsignedBigInteger('cake_id');
            $table->string('label');
            $table->integer('position')->default(0);
        });

        Schema::create('sp_action_tags', static function ($table): void {
            $table->id();
            $table->string('name');
        });

        $this->registerPanels(
            Panel::make('admin')
                ->access(static fn (): bool => true)
                ->resource(SchemaPageActionCakeResource::class)
                ->resource(SchemaPageActionSliceResource::class)
                ->resource(SchemaPageActionTagResource::class)
                ->widget(
                    StatsWidget::make('kpi')
                        ->canView(static fn (Authenticatable $u): bool => ($u->email ?? '') === 'admin@example.vn')
                        ->stat(Stat::number('Tổng bánh', static fn (): int => 5)),
                )
                ->widget(
                    TableWidget::make(
                        'recent-cakes',
                        SchemaPageActionCakeResource::class,
                        5,
                        static fn (): array => [TextColumn::make('name')->label('Tên')],
                    )->title('Bánh gần đây'),
                )
                ->widget(
                    TableWidget::make(
                        'secret-tags',
                        SchemaPageActionTagResource::class,
                        5,
                        static fn (): array => [TextColumn::make('name')],
                    ),
                )
                ->widget(
                    ChartWidget::make('revenue', 'Doanh thu')
                        ->load(static fn (): ChartData => ChartData::make([])),
                ),
        );

        $okCake = SchemaActionCakeModel::query()->create(['name' => 'ok_normal']);
        $deniedCake = SchemaActionCakeModel::query()->create(['name' => 'denied_row']);
        $emptyUrlCake = SchemaActionCakeModel::query()->create(['name' => 'empty_url']);
        $badUrlCake = SchemaActionCakeModel::query()->create(['name' => 'bad_js']);
        $trashedCake = SchemaActionCakeModel::query()->create(['name' => 'trashed_row', 'deleted_at' => now()]);

        $admin = self::makeUser(1, 'admin@example.vn', isAdmin: true);
        $viewer = self::makeUser(2, 'viewer@example.vn', isAdmin: true);

        // 1. Dashboard widgets: admin sees kpi, recent-cakes (resource emitted as slug 'cakes', NOT FQCN!), secret-tags, revenue;
        //    viewer (cannot view kpi or secret-tags) sees only recent-cakes and revenue.
        $adminDash = $this->actingAs($admin)->getJson('/admin/_schema')->assertOk();
        JsonSchema::assert('Page', (string) $adminDash->getContent());
        $this->assertSame(['kpi', 'recent-cakes', 'secret-tags', 'revenue'], array_column($adminDash->json('widgets'), 'id'));
        $this->assertSame('cakes', $adminDash->json('widgets.1.resource'));

        $viewerDash = $this->actingAs($viewer)->getJson('/admin/_schema')->assertOk();
        JsonSchema::assert('Page', (string) $viewerDash->getContent());
        $this->assertSame(['recent-cakes', 'revenue'], array_column($viewerDash->json('widgets'), 'id'));

        // 2. List page filters header_actions by canRun and gates csv_export / csv_import per user.
        $adminList = $this->actingAs($admin)->getJson('/admin/_schema?page=cakes')->assertOk();
        JsonSchema::assert('Page', (string) $adminList->getContent());
        $this->assertSame(['sync'], array_column($adminList->json('table.header_actions'), 'name'));
        $this->assertNotNull($adminList->json('table.csv_export'));
        $this->assertNotNull($adminList->json('table.csv_import'));
        $this->assertTrue((bool) $adminList->json('table.soft_deletes'));

        $viewerList = $this->actingAs($viewer)->getJson('/admin/_schema?page=cakes')->assertOk();
        JsonSchema::assert('Page', (string) $viewerList->getContent());
        $this->assertArrayNotHasKey('header_actions', $viewerList->json('table'));
        $this->assertArrayNotHasKey('csv_export', $viewerList->json('table'));
        $this->assertArrayNotHasKey('csv_import', $viewerList->json('table'));

        // 3. Edit & View pages: Page.actions (link action URLs, denied closure not called, empty omitted, unsafe logged & omitted, trashed record)
        //    and Page.relations (hiddenOnEdit omitted on edit & shown on view, dynamic emptyAction per parent, reorderable stripped when read-only).
        foreach (['', '/edit'] as $suffix) {
            $okId = (string) $okCake->getKey();
            $okRes = $this->actingAs($admin)->getJson("/admin/_schema?page=cakes/{$okId}{$suffix}")->assertOk();
            JsonSchema::assert('Page', (string) $okRes->getContent());

            // ImageColumn skipped for record title -> uses TextColumn 'name' ("ok_normal")
            $this->assertSame('ok_normal', $okRes->json('page.title'));

            $actionsByName = array_column($okRes->json('actions'), null, 'name');
            $this->assertSame('/admin/orders/1', $actionsByName['open-detail']['url']);
            $this->assertTrue($actionsByName['open-detail']['link']);
            $this->assertTrue($actionsByName['open-detail']['new_tab']);
            $this->assertArrayHasKey('plain-run', $actionsByName);

            $relsByName = array_column($okRes->json('relations'), null, 'name');
            $this->assertArrayHasKey('slices', $relsByName);
            $this->assertSame("/admin/slices/new?cake={$okId}", $relsByName['slices']['table']['empty_state']['action']['url']);

            if ($suffix === '/edit') {
                // tags relation is hiddenOnEdit() -> omitted on edit, slices is writable + reorderable
                $this->assertArrayNotHasKey('tags', $relsByName);
                $this->assertTrue((bool) $relsByName['slices']['can']['create']);
                $this->assertTrue((bool) $relsByName['slices']['table']['reorderable']);
            } else {
                // view page: tags relation has allowOnView() -> attach/detach true; slices has no allowOnView() -> create false & reorderable stripped
                $this->assertArrayHasKey('tags', $relsByName);
                $this->assertTrue((bool) $relsByName['tags']['can']['attach']);
                $this->assertFalse((bool) $relsByName['slices']['can']['create']);
                $this->assertArrayNotHasKey('reorderable', $relsByName['slices']['table']);
            }

            // Denied link action: omitted and URL closure NEVER called
            SchemaPageActionCakeResource::$deniedUrlCalls = 0;
            $deniedId = (string) $deniedCake->getKey();
            $deniedRes = $this->actingAs($admin)->getJson("/admin/_schema?page=cakes/{$deniedId}{$suffix}")->assertOk();
            JsonSchema::assert('Page', (string) $deniedRes->getContent());
            $this->assertSame(0, SchemaPageActionCakeResource::$deniedUrlCalls);
            $this->assertStringNotContainsString('"open-detail"', (string) $deniedRes->getContent());

            // Empty URL: omitted without warning
            $emptyId = (string) $emptyUrlCake->getKey();
            $emptyRes = $this->actingAs($admin)->getJson("/admin/_schema?page=cakes/{$emptyId}{$suffix}")->assertOk();
            JsonSchema::assert('Page', (string) $emptyRes->getContent());
            $this->assertStringNotContainsString('"open-detail"', (string) $emptyRes->getContent());

            // Unsafe URL: omitted and logged via Log::warning
            Log::spy();
            $badId = (string) $badUrlCake->getKey();
            $badRes = $this->actingAs($admin)->getJson("/admin/_schema?page=cakes/{$badId}{$suffix}")->assertOk();
            JsonSchema::assert('Page', (string) $badRes->getContent());
            $this->assertStringNotContainsString('"open-detail"', (string) $badRes->getContent());
            Log::shouldHaveReceived('warning')->atLeast()->once();

            // Trashed record: loads on edit & view with trashed=true, can.delete=false, and link action intact
            $trashedId = (string) $trashedCake->getKey();
            $trashedRes = $this->actingAs($admin)->getJson("/admin/_schema?page=cakes/{$trashedId}{$suffix}")->assertOk();
            JsonSchema::assert('Page', (string) $trashedRes->getContent());
            $this->assertTrue((bool) $trashedRes->json('page.trashed'));
            $this->assertFalse((bool) $trashedRes->json('page.can.delete'));
            $this->assertStringContainsString('"/admin/orders/777"', (string) $trashedRes->getContent());
        }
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

        Schema::create('sp_categories', static function ($table): void {
            $table->id();
            $table->string('name');
        });

        Schema::create('sp_cakes', static function ($table): void {
            $table->id();
            $table->string('name');
        });

        Schema::create('sp_products', static function ($table): void {
            $table->id();
            $table->string('name');
        });

        DB::table(Tinoleaf::NOTIFICATIONS_TABLE)->insert([
            ['panel_id' => 'admin', 'recipient_id' => '1', 'title' => 'Đơn mới #1', 'read_at' => null],
            ['panel_id' => 'admin', 'recipient_id' => '1', 'title' => 'Đơn mới #2', 'read_at' => now()],
            ['panel_id' => 'warehouse', 'recipient_id' => '1', 'title' => 'Kho #1', 'read_at' => null],
        ]);

        $catRow = SchemaPageCategoryModel::query()->create(['name' => 'Bánh ngọt']);
        $cakeRow = SchemaPageCakeModel::query()->create(['name' => 'Bánh ẩn']);
        $prodRow = SchemaPageProductModel::query()->create(['name' => 'Trà đào']);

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

        // 2b. Resource inside cluster carries Page.cluster on list, create, edit, and view (including hiddenInNavigation resource!),
        //     while resource outside cluster omits Page.cluster.
        $catId = (string) $catRow->getKey();
        foreach (['categories', 'categories/create', "categories/{$catId}", "categories/{$catId}/edit"] as $clusteredPage) {
            SchemaPageCategoryResource::$badgeCalls = 0;
            $cRes = $this->actingAs($owner)->getJson('/admin/_schema?page='.$clusteredPage)->assertOk();
            JsonSchema::assert('Page', (string) $cRes->getContent());
            $this->assertSame('cai-dat', $cRes->json('cluster.slug'));
            $this->assertSame(1, SchemaPageCategoryResource::$badgeCalls);
        }

        $cakeId = (string) $cakeRow->getKey();
        $hiddenList = $this->actingAs($owner)->getJson('/admin/_schema?page=hidden-in-cluster')->assertOk();
        JsonSchema::assert('Page', (string) $hiddenList->getContent());
        $this->assertSame('cai-dat', $hiddenList->json('cluster.slug'));

        $hiddenView = $this->actingAs($owner)->getJson("/admin/_schema?page=hidden-in-cluster/{$cakeId}")->assertOk();
        JsonSchema::assert('Page', (string) $hiddenView->getContent());
        $this->assertSame('cai-dat', $hiddenView->json('cluster.slug'));

        $prodId = (string) $prodRow->getKey();
        $outsideList = $this->actingAs($owner)->getJson('/admin/_schema?page=products')->assertOk();
        JsonSchema::assert('Page', (string) $outsideList->getContent());
        $this->assertArrayNotHasKey('cluster', $outsideList->json());

        $outsideEdit = $this->actingAs($owner)->getJson("/admin/_schema?page=products/{$prodId}/edit")->assertOk();
        JsonSchema::assert('Page', (string) $outsideEdit->getContent());
        $this->assertArrayNotHasKey('cluster', $outsideEdit->json());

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

final class SchemaShopCategoryModel extends Model
{
    protected $table = 'sp_shop_categories';

    protected $guarded = [];
}

final class SchemaSecretModel extends Model
{
    public $timestamps = false;

    protected $table = 'sp_secrets';

    protected $guarded = [];
}

final class SchemaReadOnlyLogModel extends Model
{
    public $timestamps = false;

    protected $table = 'sp_readonly_logs';

    protected $guarded = [];
}

final class SchemaActionCakeModel extends Model
{
    use SoftDeletes;

    protected $table = 'sp_action_cakes';

    protected $guarded = [];

    /** @return BelongsToMany<SchemaActionTagModel, $this> */
    public function tags(): BelongsToMany
    {
        return $this->belongsToMany(SchemaActionTagModel::class, 'sp_action_cake_tag');
    }
}

final class SchemaActionSliceModel extends Model
{
    public $timestamps = false;

    protected $table = 'sp_action_slices';

    protected $guarded = [];
}

final class SchemaActionTagModel extends Model
{
    public $timestamps = false;

    protected $table = 'sp_action_tags';

    protected $guarded = [];
}

final class SchemaPageProductModel extends Model
{
    public $timestamps = false;

    protected $table = 'sp_products';

    protected $guarded = [];
}

final class SchemaPageAlbumModel extends Model
{
    protected $table = 'sp_albums';
}

final class SchemaPageCategoryModel extends Model
{
    public $timestamps = false;

    protected $table = 'sp_categories';

    protected $guarded = [];
}

final class SchemaPageCakeModel extends Model
{
    public $timestamps = false;

    protected $table = 'sp_cakes';

    protected $guarded = [];
}

final class SchemaPageStaffModel extends Model
{
    protected $table = 'sp_staff';
}

final class SchemaPageSliceModel extends Model
{
    protected $table = 'sp_slices';
}

final class SchemaShopCategoryPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return (bool) ($user->is_admin ?? false);
    }

    public function view(Authenticatable $user, SchemaShopCategoryModel $record): bool
    {
        return $record->getAttribute('name') !== 'Bánh mì';
    }

    public function create(Authenticatable $user): bool
    {
        return (bool) ($user->is_admin ?? false);
    }

    public function update(Authenticatable $user, SchemaShopCategoryModel $record): bool
    {
        return (bool) ($user->is_admin ?? false) && $record->getAttribute('name') !== 'Chỉ xem';
    }

    public function delete(Authenticatable $user, SchemaShopCategoryModel $record): bool
    {
        return false;
    }
}

final class SchemaNobodyPolicy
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

        return in_array($email, ['owner@example.vn', 'admin@example.vn'], true);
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

final class SchemaShopCategoryResource extends Resource
{
    protected static string $model = SchemaShopCategoryModel::class;

    protected static ?string $slug = 'categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    protected static ?string $policy = SchemaShopCategoryPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return SchemaShopCategoryModel::query()->where('name', '<>', 'Ẩn');
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name')->label('Tên')->searchable())
            ->viewAction()
            ->editAction();
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('name')->label('Tên')->required());
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->entry(TextEntry::make('name')->label('Tên'));
    }

    public static function navigationBadge(Authenticatable $user): ?int
    {
        return SchemaShopCategoryModel::query()->count();
    }
}

final class SchemaSecretResource extends Resource
{
    protected static string $model = SchemaSecretModel::class;

    protected static ?string $slug = 'secrets';

    protected static string $label = 'bí mật';

    protected static string $pluralLabel = 'Bí mật';

    protected static ?string $policy = SchemaNobodyPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return SchemaSecretModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(NumberColumn::make('id'));
    }
}

final class SchemaReadOnlyLogResource extends Resource
{
    protected static string $model = SchemaReadOnlyLogModel::class;

    protected static ?string $slug = 'logs';

    protected static string $label = 'nhật ký';

    protected static string $pluralLabel = 'Nhật ký';

    protected static ?string $policy = SchemaPageAllowAllPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return SchemaReadOnlyLogModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(NumberColumn::make('code'));
    }
}

final class SchemaViewOnlyLogResource extends Resource
{
    protected static string $model = SchemaViewOnlyLogSubModel::class;

    protected static ?string $slug = 'view-logs';

    protected static string $label = 'nhật ký';

    protected static string $pluralLabel = 'Nhật ký xem';

    protected static ?string $policy = SchemaPageAllowAllPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return SchemaViewOnlyLogSubModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(NumberColumn::make('code'))->viewAction();
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->entry(TextEntry::make('code'));
    }
}

final class SchemaViewOnlyLogSubModel extends Model
{
    public $timestamps = false;

    protected $table = 'sp_readonly_logs';

    protected $guarded = [];
}

final class SchemaPageActionCakeResource extends Resource
{
    public static int $deniedUrlCalls = 0;

    protected static string $model = SchemaActionCakeModel::class;

    protected static ?string $slug = 'cakes';

    protected static string $label = 'bánh';

    protected static string $pluralLabel = 'Bánh';

    protected static ?string $policy = SchemaPageAllowAllPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return SchemaActionCakeModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(ImageColumn::make('cover')->circular())
            ->column(TextColumn::make('name')->label('Tên'))
            ->viewAction()
            ->editAction()
            ->deleteAction()
            ->restoreAction()
            ->headerAction(
                HeaderAction::make('sync', 'Đồng bộ')
                    ->canRun(static fn (Authenticatable $u): bool => ($u->email ?? '') === 'admin@example.vn')
                    ->handle(static fn (): ActionOutcome => ActionOutcome::success('Synced')),
            )
            ->exportCsv(
                CsvExport::make()
                    ->canExport(static fn (Authenticatable $u): bool => ($u->email ?? '') === 'admin@example.vn'),
            )
            ->importCsv(
                CsvImport::make()
                    ->canImport(static fn (Authenticatable $u): bool => ($u->email ?? '') === 'admin@example.vn')
                    ->column('name', 'Tên', true),
            );
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(FileUpload::make('cover')->image())
            ->field(TextInput::make('name')->label('Tên')->required());
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->entry(TextEntry::make('name')->label('Tên'));
    }

    public static function headerActions(): array
    {
        return [
            Action::make('open-detail', 'Mở chi tiết')
                ->icon(Icon::User)
                ->newTab()
                ->canRun(static fn (Authenticatable $u, SchemaActionCakeModel $c): bool => $c->getAttribute('name') !== 'denied_row')
                ->url(static function (SchemaActionCakeModel $c): string {
                    $name = (string) $c->getAttribute('name');
                    if ($name === 'denied_row') {
                        self::$deniedUrlCalls++;
                    }

                    return match ($name) {
                        'ok_normal' => '/admin/orders/1',
                        'trashed_row' => '/admin/orders/777',
                        'bad_js' => 'javascript:alert(1)',
                        default => '',
                    };
                }),
            Action::make('plain-run', 'Chạy thường')
                ->canRun(static fn (): bool => true)
                ->handle(static fn (): ActionOutcome => ActionOutcome::success('OK')),
        ];
    }

    public static function relations(): array
    {
        return [
            HasManyRelation::make('slices', SchemaPageActionSliceResource::class, 'cake_id')
                ->title('Miếng bánh')
                ->table(
                    static fn (Table $t): Table => $t
                        ->column(TextColumn::make('label')->label('Nhãn'))
                        ->reorderable('position')
                        ->emptyState('Chưa có miếng', 'Thêm miếng đầu tiên.')
                        ->emptyAction(' Tĩnh', '/admin/static'),
                )
                ->emptyAction(
                    'Thêm miếng',
                    static fn (SchemaActionCakeModel $c): string => $c->getAttribute('name') === 'bad_js'
                        ? '//evil.example/new'
                        : '/admin/slices/new?cake='.(string) $c->getKey(),
                )
                ->form(static fn (Form $f): Form => $f->field(TextInput::make('label')->required())),
            BelongsToManyRelation::make('tags', 'tags', SchemaPageActionTagResource::class, 'name')
                ->hiddenOnEdit()
                ->allowOnView(),
        ];
    }
}

final class SchemaPageActionSliceResource extends Resource
{
    protected static string $model = SchemaActionSliceModel::class;

    protected static ?string $slug = 'slices';

    protected static string $label = 'miếng';

    protected static string $pluralLabel = 'Miếng bánh';

    protected static ?string $policy = SchemaPageAllowAllPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return SchemaActionSliceModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('label'));
    }
}

final class SchemaPageActionTagResource extends Resource
{
    protected static string $model = SchemaActionTagModel::class;

    protected static ?string $slug = 'tags';

    protected static string $label = 'nhãn';

    protected static string $pluralLabel = 'Nhãn';

    protected static ?string $policy = SchemaPageOwnerOnlyPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return SchemaActionTagModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name'));
    }
}

abstract class SchemaClusterBaseResource extends Resource
{
    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name')->label('Tên'))
            ->viewAction()
            ->editAction();
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('name')->label('Tên'));
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->entry(TextEntry::make('name')->label('Tên'));
    }
}

final class SchemaPageProductResource extends SchemaClusterBaseResource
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

final class SchemaPageAlbumResource extends SchemaClusterBaseResource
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

final class SchemaPageCategoryResource extends SchemaClusterBaseResource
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

final class SchemaPageNoBadgeCategoryResource extends SchemaClusterBaseResource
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

final class SchemaPageBrokenBadgeResource extends SchemaClusterBaseResource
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

final class SchemaPageHiddenCakeResource extends SchemaClusterBaseResource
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

final class SchemaPageStaffResource extends SchemaClusterBaseResource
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

final class SchemaPageSliceResource extends SchemaClusterBaseResource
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
