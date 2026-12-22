<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Tables;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Actions\Action;
use Tinoleaf\Actions\ActionContext;
use Tinoleaf\Actions\ActionOutcome;
use Tinoleaf\Exceptions\PanelConfigurationException;
use Tinoleaf\Infolists\Entries\MoneyEntry;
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
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

final class QuickViewTest extends TestCase
{
    public static int $actionCanRunCalls = 0;

    protected function setUp(): void
    {
        parent::setUp();

        self::$actionCanRunCalls = 0;

        Schema::dropIfExists('qv_slices');
        Schema::dropIfExists('qv_cakes');
        Schema::dropIfExists('qv_products');
        Schema::dropIfExists('qv_categories');

        Schema::create('qv_categories', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('qv_products', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->string('sku');
            $table->bigInteger('price')->default(0);
            $table->boolean('visible')->default(true);
            $table->unsignedBigInteger('owner_id')->nullable();
            $table->timestamps();
        });

        Schema::create('qv_cakes', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->unsignedBigInteger('owner_id')->nullable();
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('qv_slices', static function ($table): void {
            $table->id();
            $table->unsignedBigInteger('cake_id');
            $table->string('label');
            $table->timestamps();
        });

        Gate::policy(QvCategoryModel::class, QvDenyAllPolicy::class);
        Gate::policy(QvProductModel::class, QvDenyAllPolicy::class);
        Gate::policy(QvCakeModel::class, QvDenyAllPolicy::class);
        Gate::policy(QvSliceModel::class, QvDenyAllPolicy::class);
    }

    public function test_boot_check_rejects_quick_view_without_infolist(): void
    {
        Gate::policy(QvCategoryModel::class, QvDenyAllPolicy::class);

        $panel = Panel::make('admin')
            ->path('/admin')
            ->brand('Shop')
            ->access(static fn (): bool => true)
            ->resource(QvMissingInfolistResource::class);

        $this->expectException(PanelConfigurationException::class);
        $this->expectExceptionMessage('Resource `broken-quick` enables Table::quick_view() but declares no infolist()');

        $panel->check();
    }

    public function test_backwards_compat_schema_rows_permissions_masking_and_embedded_stripping(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->path('/admin')
                ->brand('Shop')
                ->access(static fn (Authenticatable $u): bool => ($u->getAttribute('email') ?? '') !== 'outsider@example.vn')
                ->resource(QvPlainCategoryResource::class)
                ->resource(QvQuickProductResource::class)
                ->resource(QvCakeResource::class)
                ->resource(QvSliceResource::class)
                ->customPage(
                    CustomPage::make('ops', 'Vận hành')
                        ->canAccess(static fn (): bool => true)
                        ->table(
                            PageTable::make('embedded-products', 'Sản phẩm nhúng', QvQuickProductResource::class)
                                ->table(static fn (Table $t): Table => $t
                                    ->column(TextColumn::make('name')->label('Tên'))
                                    ->quickView()),
                        ),
                ),
            Panel::make('secret')
                ->path('/secret')
                ->brand('Secret')
                ->access(static fn (): bool => true)
                ->resource(QvMaskedFirstColResource::class),
        );

        $admin = self::makeUser(1, 'admin@example.vn');
        $viewer = self::makeUser(2, 'viewer@example.vn');
        $staff = self::makeUser(3, 'staff@example.vn');
        $listOnly = self::makeUser(4, 'listonly@example.vn');
        $outsider = self::makeUser(5, 'outsider@example.vn');

        $cat = QvCategoryModel::query()->create(['name' => 'Bánh ngọt']);
        $visProd = QvProductModel::query()->create([
            'name' => 'Lan Nguyễn',
            'sku' => '0901234567',
            'price' => 100000,
            'visible' => true,
            'owner_id' => 1,
        ]);
        $hidProd = QvProductModel::query()->create([
            'name' => 'Trần Ẩn',
            'sku' => '0919876543',
            'price' => 100000,
            'visible' => false,
            'owner_id' => 1,
        ]);
        $staffProd = QvProductModel::query()->create([
            'name' => 'Khách Của Staff',
            'sku' => '0981112222',
            'price' => 300000,
            'visible' => true,
            'owner_id' => 3,
        ]);
        $secretProd = QvProductModel::query()->create([
            'name' => 'Nguyễn Văn A',
            'sku' => '079195001234',
            'price' => 50000,
            'visible' => true,
            'owner_id' => 1,
        ]);

        // A. Backwards compatibility without quickView().
        $plainSchema = $this->actingAs($admin)->getJson('/admin/_schema?page=plain-categories')->assertOk();
        JsonSchema::assert('Page', $plainSchema->getContent());
        $this->assertArrayNotHasKey('quick_view', $plainSchema->json('table'));
        $this->assertArrayNotHasKey('infolist', $plainSchema->json());

        $plainRows = $this->actingAs($admin)->getJson('/admin/_rows/plain-categories')->assertOk();
        $this->assertArrayNotHasKey('view', $plainRows->json('data.0._can'));

        $plainInfo = $this->actingAs($admin)->getJson('/admin/_infolist/plain-categories/'.$cat->getKey())->assertOk();
        JsonSchema::assert('InfolistRecord', $plainInfo->getContent());
        $this->assertArrayNotHasKey('title', $plainInfo->json());
        $this->assertArrayNotHasKey('actions', $plainInfo->json());
        $this->assertArrayNotHasKey('view', $plainInfo->json('can'));

        // B. List schema with quickView() emits table.quick_view=true and page.infolist.
        $qvSchema = $this->actingAs($admin)->getJson('/admin/_schema?page=quick-products')->assertOk();
        JsonSchema::assert('Page', $qvSchema->getContent());
        $this->assertTrue($qvSchema->json('table.quick_view'));
        $this->assertNotEmpty($qvSchema->json('infolist.sections'));

        // C. _rows computes _can.view per record even without viewAction() and keeps PII masked.
        $viewerRows = $this->actingAs($viewer)->getJson('/admin/_rows/quick-products')->assertOk();
        $this->assertStringNotContainsString('0901234567', (string) $viewerRows->getContent());
        $this->assertStringNotContainsString('0919876543', (string) $viewerRows->getContent());
        $rowsByKey = [];
        foreach ($viewerRows->json('data') as $row) {
            $rowsByKey[(string) $row['_key']] = $row;
        }
        $this->assertSame('090***4567', $rowsByKey[(string) $visProd->getKey()]['sku']);
        $this->assertTrue($rowsByKey[(string) $visProd->getKey()]['_can']['view']);
        $this->assertArrayNotHasKey('view', $rowsByKey[(string) $hidProd->getKey()]['_can']);

        $listOnlyRows = $this->actingAs($listOnly)->getJson('/admin/_rows/quick-products')->assertOk();
        foreach ($listOnlyRows->json('data') as $row) {
            $this->assertArrayNotHasKey('view', $row['_can']);
        }

        // D. _infolist enforces 401 -> 403 panel -> 404 out of scope -> 403 !canView before actions.
        $visPath = '/admin/_infolist/quick-products/'.$visProd->getKey();
        $hidPath = '/admin/_infolist/quick-products/'.$hidProd->getKey();
        Auth::logout();
        $this->getJson($visPath)->assertUnauthorized();
        $this->actingAs($outsider)->getJson($visPath)->assertForbidden();
        $this->actingAs($staff)->getJson($visPath)->assertNotFound();

        $callsBefore = self::$actionCanRunCalls;
        $this->actingAs($viewer)->getJson($hidPath)->assertForbidden();
        $this->actingAs($listOnly)->getJson($visPath)->assertForbidden();
        $this->assertSame($callsBefore, self::$actionCanRunCalls, 'Header actions must not run before canView passes.');

        // Authorized admin receives title, full infolist data, filtered actions (unsafe link dropped), version.
        $adminInfo = $this->actingAs($admin)->getJson($visPath)->assertOk();
        JsonSchema::assert('InfolistRecord', $adminInfo->getContent());
        $this->assertSame('Lan Nguyễn', $adminInfo->json('title'));
        $this->assertSame('0901234567', $adminInfo->json('data.sku'));
        $this->assertTrue($adminInfo->json('can.view'));
        $version = (string) $adminInfo->json('version');
        $this->assertStringStartsWith('v1:', $version);
        $this->assertSame(['promote', 'open-orders'], array_column($adminInfo->json('actions'), 'name'));
        $this->assertSame('/admin/orders?q='.$visProd->getKey(), $adminInfo->json('actions.1.url'));

        // Viewer sees only open-orders, not promote.
        $viewerInfo = $this->actingAs($viewer)->getJson($visPath)->assertOk();
        JsonSchema::assert('InfolistRecord', $viewerInfo->getContent());
        $this->assertSame(['open-orders'], array_column($viewerInfo->json('actions'), 'name'));

        // Staff sees own record with no permitted actions -> actions key omitted.
        $staffInfo = $this->actingAs($staff)->getJson('/admin/_infolist/quick-products/'.$staffProd->getKey())->assertOk();
        JsonSchema::assert('InfolistRecord', $staffInfo->getContent());
        $this->assertSame('Khách Của Staff', $staffInfo->json('title'));
        $this->assertArrayNotHasKey('actions', $staffInfo->json());

        // Running action with expected_version works, unauthorized returns 403, stale returns 409.
        $this->actingAs($viewer)->postJson('/admin/_action/quick-products/promote', [
            'key' => (string) $visProd->getKey(),
            'expected_version' => $version,
        ])->assertForbidden();
        $this->actingAs($admin)->postJson('/admin/_action/quick-products/promote', [
            'key' => (string) $visProd->getKey(),
            'expected_version' => $version,
        ])->assertOk();
        $this->actingAs($admin)->postJson('/admin/_action/quick-products/promote', [
            'key' => (string) $visProd->getKey(),
            'expected_version' => $version,
        ])->assertConflict();

        // E. Hidden/masked FIRST column never leaks anywhere in _infolist, including title!
        $secretRows = $this->actingAs($admin)->getJson('/secret/_rows/secret-items')->assertOk();
        $this->assertStringNotContainsString('079195001234', (string) $secretRows->getContent());
        $secretInfo = $this->actingAs($admin)->getJson('/secret/_infolist/secret-items/'.$secretProd->getKey())->assertOk();
        JsonSchema::assert('InfolistRecord', $secretInfo->getContent());
        $this->assertStringNotContainsString('079195001234', (string) $secretInfo->getContent());
        $this->assertSame('hồ sơ '.$secretProd->getKey(), $secretInfo->json('title'));
        $this->assertArrayNotHasKey('sku', $secretInfo->json('data'));
        $this->assertSame('Nguyễn Văn A', $secretInfo->json('data.name'));

        // F. Embedded tables strip quick_view and trashed records omit custom actions.
        $liveCake = QvCakeModel::query()->create(['name' => 'Bông lan', 'owner_id' => 1]);
        $trashedCake = QvCakeModel::query()->create(['name' => 'Su kem cũ', 'owner_id' => 1]);
        $trashedCake->delete();
        QvSliceModel::query()->create(['cake_id' => $liveCake->getKey(), 'label' => 'Miếng 1']);

        $cakeView = $this->actingAs($admin)->getJson('/admin/_schema?page=cakes/'.$liveCake->getKey())->assertOk();
        $this->assertArrayNotHasKey('quick_view', $cakeView->json('relations.0.table'));
        $relRows = $this->actingAs($admin)->getJson('/admin/_relations/cakes/'.$liveCake->getKey().'/slices/_rows')->assertOk();
        $this->assertArrayNotHasKey('view', $relRows->json('data.0._can'));

        $opsPage = $this->actingAs($admin)->getJson('/admin/_schema?page=ops')->assertOk();
        $this->assertArrayNotHasKey('quick_view', $opsPage->json('blocks.0.table'));

        $liveCakeInfo = $this->actingAs($admin)->getJson('/admin/_infolist/cakes/'.$liveCake->getKey())->assertOk();
        JsonSchema::assert('InfolistRecord', $liveCakeInfo->getContent());
        $this->assertSame(['bake'], array_column($liveCakeInfo->json('actions'), 'name'));

        $trashedCakeInfo = $this->actingAs($admin)->getJson('/admin/_infolist/cakes/'.$trashedCake->getKey())->assertOk();
        JsonSchema::assert('InfolistRecord', $trashedCakeInfo->getContent());
        $this->assertTrue($trashedCakeInfo->json('can.trashed'));
        $this->assertFalse($trashedCakeInfo->json('can.delete'));
        $this->assertArrayNotHasKey('actions', $trashedCakeInfo->json());

        $this->actingAs($staff)->getJson('/admin/_infolist/cakes/'.$liveCake->getKey())->assertNotFound();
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
        $user = new class extends User
        {
            protected $guarded = [];
        };
        $user->forceFill(['id' => $id, 'name' => $email, 'email' => $email]);
        $user->exists = true;

        return $user;
    }
}

final class QvCategoryModel extends Model
{
    protected $table = 'qv_categories';

    protected $guarded = [];
}

final class QvDenyAllPolicy
{
    public function viewAny(): bool
    {
        return false;
    }

    public function view(): bool
    {
        return false;
    }

    public function create(): bool
    {
        return false;
    }

    public function update(): bool
    {
        return false;
    }

    public function delete(): bool
    {
        return false;
    }
}

final class QvProductModel extends Model
{
    protected $table = 'qv_products';

    protected $guarded = [];

    protected function casts(): array
    {
        return ['visible' => 'bool', 'price' => 'int'];
    }
}

final class QvCakeModel extends Model
{
    use SoftDeletes;

    protected $table = 'qv_cakes';

    protected $guarded = [];
}

final class QvSliceModel extends Model
{
    protected $table = 'qv_slices';

    protected $guarded = [];
}

final class QvMissingInfolistResource extends Resource
{
    protected static string $model = QvCategoryModel::class;

    protected static ?string $slug = 'broken-quick';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'lỗi';

    protected static string $pluralLabel = 'Lỗi';

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'))->quickView();
    }

    public static function query(Authenticatable $user): Builder
    {
        return QvCategoryModel::query();
    }

    public static function canViewAny(Authenticatable $user): bool
    {
        return true;
    }

    public static function canView(Authenticatable $user, Model $record): bool
    {
        return true;
    }
}

final class QvPlainCategoryResource extends Resource
{
    protected static string $model = QvCategoryModel::class;

    protected static ?string $slug = 'plain-categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->entry(TextEntry::make('name')->label('Tên'));
    }

    public static function headerActions(): array
    {
        return [
            Action::make('noop', 'Không làm gì')
                ->canRun(static fn (Authenticatable $u): bool => ($u->getAttribute('email') ?? '') === 'admin@example.vn')
                ->handle(static fn (ActionContext $ctx, Model $m): ActionOutcome => ActionOutcome::success('Xong.')),
        ];
    }

    public static function query(Authenticatable $user): Builder
    {
        return QvCategoryModel::query();
    }

    public static function canViewAny(Authenticatable $user): bool
    {
        return true;
    }

    public static function canView(Authenticatable $user, Model $record): bool
    {
        return true;
    }
}

final class QvQuickProductResource extends Resource
{
    protected static string $model = QvProductModel::class;

    protected static ?string $slug = 'quick-products';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'sản phẩm';

    protected static string $pluralLabel = 'Sản phẩm';

    protected static bool $conflictCheck = true;

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name')->label('Sản phẩm')->sortable())
            ->column(TextColumn::make('sku')->label('Điện thoại')->mono()->maskVnPhone())
            ->column(MoneyColumn::make('price')->label('Giá'))
            ->quickView()
            ->editAction()
            ->deleteAction();
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist
            ->columns(2)
            ->section(
                InfolistSection::make('Thông tin')
                    ->entry(TextEntry::make('name')->label('Tên'))
                    ->entry(TextEntry::make('sku')->label('Điện thoại')->mono()->copyable())
                    ->entry(MoneyEntry::make('price')->label('Giá')),
            );
    }

    public static function headerActions(): array
    {
        return [
            Action::make('promote', 'Nâng hạng Thân thiết')
                ->icon(Icon::Crown)
                ->color(Color::Success)
                ->canRun(static function (Authenticatable $u): bool {
                    QuickViewTest::$actionCanRunCalls++;

                    return ($u->getAttribute('email') ?? '') === 'admin@example.vn';
                })
                ->handle(static function (ActionContext $ctx, QvProductModel $p): ActionOutcome {
                    $p->forceFill(['price' => ((int) $p->getAttribute('price')) + 50000])->save();

                    return ActionOutcome::success('Đã nâng hạng.');
                }),
            Action::make('open-orders', 'Xem đơn hàng')
                ->icon(Icon::Clipboard)
                ->canRun(static fn (Authenticatable $u): bool => in_array($u->getAttribute('email'), ['admin@example.vn', 'viewer@example.vn'], true))
                ->url(static fn (QvProductModel $p): string => '/admin/orders?q='.$p->getKey()),
            Action::make('bad-link', 'Link lỗi')
                ->canRun(static fn (Authenticatable $u): bool => ($u->getAttribute('email') ?? '') === 'admin@example.vn')
                ->url(static fn (): string => 'https://evil.example/steal'),
        ];
    }

    public static function query(Authenticatable $user): Builder
    {
        if (($user->getAttribute('email') ?? '') === 'staff@example.vn') {
            return QvProductModel::query()->where('owner_id', $user->getAuthIdentifier());
        }

        return QvProductModel::query();
    }

    public static function canViewAny(Authenticatable $user): bool
    {
        return in_array($user->getAttribute('email'), [
            'admin@example.vn',
            'viewer@example.vn',
            'staff@example.vn',
            'listonly@example.vn',
        ], true);
    }

    public static function canView(Authenticatable $user, Model $record): bool
    {
        $email = (string) ($user->getAttribute('email') ?? '');
        if ($email === 'admin@example.vn' || $email === 'staff@example.vn') {
            return true;
        }
        if ($email === 'viewer@example.vn') {
            return (bool) $record->getAttribute('visible');
        }

        return false;
    }

    public static function canUpdate(Authenticatable $user, Model $record): bool
    {
        return ($user->getAttribute('email') ?? '') === 'admin@example.vn';
    }

    public static function canDelete(Authenticatable $user, Model $record): bool
    {
        return ($user->getAttribute('email') ?? '') === 'admin@example.vn';
    }
}

final class QvMaskedFirstColResource extends Resource
{
    protected static string $model = QvProductModel::class;

    protected static ?string $slug = 'secret-items';

    protected static Icon $icon = Icon::Shield;

    protected static string $label = 'hồ sơ';

    protected static string $pluralLabel = 'Hồ sơ';

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('sku')->label('Số căn cước')->maskVnId())
            ->column(TextColumn::make('name')->label('Tên'))
            ->quickView();
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->entry(TextEntry::make('name')->label('Tên'));
    }

    public static function query(Authenticatable $user): Builder
    {
        return QvProductModel::query();
    }

    public static function canViewAny(Authenticatable $user): bool
    {
        return true;
    }

    public static function canView(Authenticatable $user, Model $record): bool
    {
        return true;
    }
}

final class QvCakeResource extends Resource
{
    protected static string $model = QvCakeModel::class;

    protected static ?string $slug = 'cakes';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'bánh';

    protected static string $pluralLabel = 'Bánh';

    public static function softDeleteColumn(): ?string
    {
        return 'deleted_at';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name')->label('Bánh'))
            ->quickView()
            ->deleteAction()
            ->restoreAction()
            ->forceDeleteAction();
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->entry(TextEntry::make('name')->label('Tên'));
    }

    public static function headerActions(): array
    {
        return [
            Action::make('bake', 'Nướng ngay')
                ->canRun(static fn (Authenticatable $u): bool => ($u->getAttribute('email') ?? '') === 'admin@example.vn')
                ->handle(static fn (ActionContext $ctx, Model $m): ActionOutcome => ActionOutcome::success('Đã nướng.')),
        ];
    }

    public static function relations(): array
    {
        return [
            HasManyRelation::make('slices', QvSliceResource::class, 'cake_id')
                ->title('Miếng bánh'),
        ];
    }

    public static function query(Authenticatable $user): Builder
    {
        if (($user->getAttribute('email') ?? '') === 'staff@example.vn') {
            return QvCakeModel::query()->where('owner_id', $user->getAuthIdentifier());
        }

        return QvCakeModel::query();
    }

    public static function canViewAny(Authenticatable $user): bool
    {
        return true;
    }

    public static function canView(Authenticatable $user, Model $record): bool
    {
        return true;
    }

    public static function canDelete(Authenticatable $user, Model $record): bool
    {
        return ($user->getAttribute('email') ?? '') === 'admin@example.vn';
    }

    public static function canRestore(Authenticatable $user, Model $record): bool
    {
        return ($user->getAttribute('email') ?? '') === 'admin@example.vn';
    }

    public static function canForceDelete(Authenticatable $user, Model $record): bool
    {
        return ($user->getAttribute('email') ?? '') === 'admin@example.vn';
    }
}

final class QvSliceResource extends Resource
{
    protected static string $model = QvSliceModel::class;

    protected static ?string $slug = 'slices';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'miếng';

    protected static string $pluralLabel = 'Miếng';

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('label')->label('Miếng'))->quickView();
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->entry(TextEntry::make('label')->label('Miếng'));
    }

    public static function query(Authenticatable $user): Builder
    {
        return QvSliceModel::query();
    }

    public static function canViewAny(Authenticatable $user): bool
    {
        return true;
    }

    public static function canView(Authenticatable $user, Model $record): bool
    {
        return true;
    }
}
