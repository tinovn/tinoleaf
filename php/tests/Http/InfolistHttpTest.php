<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Http;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User;
use Illuminate\Log\Events\MessageLogged;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Forms\Components\FileUpload;
use Tinoleaf\Forms\Components\MoneyInput;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Infolists\Entries\BadgeEntry;
use Tinoleaf\Infolists\Entries\BooleanEntry;
use Tinoleaf\Infolists\Entries\DateEntry;
use Tinoleaf\Infolists\Entries\ImageEntry;
use Tinoleaf\Infolists\Entries\JsonEntry;
use Tinoleaf\Infolists\Entries\MoneyEntry;
use Tinoleaf\Infolists\Entries\NumberEntry;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Infolists\InfolistSection;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

/**
 * Ports `go/view_page_test.go` (4 cases), `go/infolist_test.go` (HTTP projection), and
 * `go/v1_9_links_test.go` (`_infolist` `_urls` & warn-once) against `InfolistController` and
 * `SchemaPageController`.
 */
final class InfolistHttpTest extends TestCase
{
    public const string STAFF_EMAIL = 'staff@example.vn';

    public const string LIMITED_EMAIL = 'limited@example.vn';

    protected function setUp(): void
    {
        parent::setUp();

        Schema::dropIfExists('il_link_items');
        Schema::dropIfExists('il_products');
        Schema::dropIfExists('il_categories');

        Schema::create('il_categories', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('il_products', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->string('sku');
            $table->unsignedBigInteger('category_id')->nullable();
            $table->bigInteger('price')->default(0);
            $table->boolean('visible')->default(false);
            $table->string('secret_internal_note')->nullable();
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('il_link_items', static function ($table): void {
            $table->id();
            $table->string('title');
            $table->string('kind')->default('plain');
            $table->string('status')->default('new');
            $table->boolean('paid')->default(false);
            $table->integer('items_count')->default(1);
            $table->bigInteger('total')->default(0);
            $table->date('due_on')->nullable();
            $table->timestamp('placed_at')->nullable();
            $table->text('specs')->nullable();
            $table->string('photo')->nullable();
            $table->json('gallery')->nullable();
            $table->timestamps();
        });
    }

    public function test_view_record_has_only_the_declared_entries(): void
    {
        [$admin, , , , $prods] = $this->seedViewShop();

        $res = $this->actingAs($admin)->getJson('/admin/_infolist/products/'.$prods[0]);
        $res->assertOk();
        $body = (string) $res->getContent();
        JsonSchema::assert('InfolistRecord', $body);

        // Undeclared / form-only columns and raw FK column never leak.
        foreach (['BK-0142', '"sku"', 'created_at', 'secret_internal_note', 'must-not-leak', '"category_id"'] as $hidden) {
            $this->assertStringNotContainsString($hidden, $body);
        }

        $this->assertSame('Bánh kem dâu 20 cm', $res->json('data.name'));
        $this->assertSame('Bánh kem', $res->json('data')['category.name']);
        $this->assertSame(390000, $res->json('data.price'));

        // Category 3 ("Kín") is outside CategoryResource::query($user): related title resolves to null.
        $hiddenCat = $this->actingAs($admin)->getJson('/admin/_infolist/products/'.$prods[1]);
        $hiddenCat->assertOk();
        $hiddenBody = (string) $hiddenCat->getContent();
        JsonSchema::assert('InfolistRecord', $hiddenBody);
        $this->assertStringNotContainsString('Kín', $hiddenBody);
        $this->assertNull($hiddenCat->json('data')['category.name']);

        // Null foreign key also produces null scalar.
        $nullFk = $this->actingAs($admin)->getJson('/admin/_infolist/products/'.$prods[3]);
        $nullFk->assertOk();
        JsonSchema::assert('InfolistRecord', (string) $nullFk->getContent());
        $this->assertNull($nullFk->json('data')['category.name']);
    }

    public function test_view_record_is_guarded_like_records(): void
    {
        [$admin, $staff, $limited, , $prods] = $this->seedViewShop();

        // Guest -> 401.
        $unauth = $this->getJson('/admin/_infolist/products/'.$prods[0]);
        $unauth->assertUnauthorized();
        JsonSchema::assert('Error', (string) $unauth->getContent());

        // Outside Resource::query($user), missing key, or non-canonical key -> 404.
        foreach ([$prods[2], '999999', 'abc', '0'.$prods[0], $prods[0].'.0'] as $badKey) {
            $notFound = $this->actingAs($admin)->getJson('/admin/_infolist/products/'.$badKey);
            $notFound->assertNotFound();
            JsonSchema::assert('Error', (string) $notFound->getContent());
        }

        // User denied Policy::viewAny gets 403 for both existing and non-existing keys (no key existence oracle).
        foreach ([$prods[0], '999999'] as $probeKey) {
            $forbidden = $this->actingAs($staff)->getJson('/admin/_infolist/products/'.$probeKey);
            $forbidden->assertForbidden();
            JsonSchema::assert('Error', (string) $forbidden->getContent());
        }
        $this->actingAs($staff)->getJson('/admin/_schema?page=products/'.$prods[0])->assertForbidden();

        // User passing viewAny + query($user) but denied Policy::view($record) -> 403.
        $deniedView = $this->actingAs($limited)->getJson('/admin/_infolist/products/'.$prods[1]);
        $deniedView->assertForbidden();
        JsonSchema::assert('Error', (string) $deniedView->getContent());
    }

    public function test_no_infolist_no_view_page(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->access(static fn (): bool => true)
                ->resource(IlNoInfolistProductResource::class)
                ->resource(IlEmptyInfolistCategoryResource::class),
        );

        $prod = IlProductModel::query()->create([
            'name' => 'Bánh quy',
            'sku' => 'BQ-1',
            'price' => 15000,
        ]);
        $cat = IlCategoryModel::query()->create(['name' => 'Bánh kem']);

        $admin = self::makeUser(1, 'admin@example.vn');
        $staff = self::makeUser(2, self::STAFF_EMAIL);

        foreach ([
            'no-infolist' => (string) $prod->getKey(),
            'empty-infolist' => (string) $cat->getKey(),
        ] as $slug => $id) {
            $this->actingAs($admin)->getJson("/admin/_infolist/{$slug}/{$id}")->assertNotFound();
            $this->actingAs($admin)->getJson("/admin/_schema?page={$slug}/{$id}")->assertNotFound();
            // Even a user without Policy::viewAny receives 404 before DB or policy lookup on _infolist.
            $this->actingAs($staff)->getJson("/admin/_infolist/{$slug}/{$id}")->assertNotFound();
        }
    }

    public function test_view_page_schema_and_trashed_record(): void
    {
        [$admin, , , $cats, $prods] = $this->seedViewShop();

        $res = $this->actingAs($admin)->getJson('/admin/_schema?page=products/'.$prods[0]);
        $res->assertOk();
        $body = (string) $res->getContent();
        JsonSchema::assert('Page', $body);
        $this->assertSame('view', $res->json('page.kind'));
        $this->assertSame($prods[0], $res->json('page.record_key'));
        $this->assertSame('Bánh kem dâu 20 cm', $res->json('page.title'));
        $this->assertNotNull($res->json('infolist'));

        // Out-of-scope record -> 404 on view _schema.
        $this->actingAs($admin)->getJson('/admin/_schema?page=products/'.$prods[2])->assertNotFound();

        // List _rows emits _can.view: true because table declares viewAction().
        $rows = $this->actingAs($admin)->getJson('/admin/_rows/products')->assertOk();
        JsonSchema::assert('Rows', (string) $rows->getContent());
        $this->assertStringContainsString('"view":true', (string) $rows->getContent());

        // Soft-deleted record still opens on _infolist and view _schema with trashed: true and delete: false.
        $trashed = IlProductModel::query()->create([
            'name' => 'Bánh cũ',
            'sku' => 'CU-1',
            'category_id' => (int) $cats[0],
            'price' => 12000,
            'deleted_at' => now(),
        ]);
        $trashedId = (string) $trashed->getKey();

        $trashedInfo = $this->actingAs($admin)->getJson('/admin/_infolist/products/'.$trashedId)->assertOk();
        JsonSchema::assert('InfolistRecord', (string) $trashedInfo->getContent());
        $this->assertTrue((bool) $trashedInfo->json('can.trashed'));
        $this->assertFalse((bool) $trashedInfo->json('can.delete'));

        $trashedSchema = $this->actingAs($admin)->getJson('/admin/_schema?page=products/'.$trashedId)->assertOk();
        JsonSchema::assert('Page', (string) $trashedSchema->getContent());
        $this->assertTrue((bool) $trashedSchema->json('page.trashed'));
        $this->assertFalse((bool) $trashedSchema->json('page.can.delete'));
    }

    public function test_infolist_entry_types_and_safe_urls_with_warn_once(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->timezone('Asia/Ho_Chi_Minh')
                ->access(static fn (): bool => true)
                ->resource(IlLinkItemResource::class)
                ->resource(IlPlainCategoryResource::class),
        );

        $admin = self::makeUser(1, 'admin@example.vn');

        $urlByTitle = IlLinkItemResource::urlMap();
        /** @var array<string, string> $idsByTitle */
        $idsByTitle = [];
        foreach (array_keys($urlByTitle) as $title) {
            $rec = IlLinkItemModel::query()->create([
                'title' => $title,
                'kind' => $title === 'ok_order' ? 'dl' : 'plain',
                'status' => 'done',
                'paid' => true,
                'items_count' => 3,
                'total' => 450000,
                'due_on' => '2026-12-25',
                'placed_at' => '2026-12-21 05:30:00',
                'specs' => '{"weight":500," layers ":2}',
                'photo' => 'tinoleaf/link-items/photo/'.str_repeat('a', 40).'.png',
                'gallery' => [
                    'tinoleaf/link-items/gallery/'.str_repeat('b', 40).'.png',
                    'tinoleaf/link-items/gallery/'.str_repeat('c', 40).'.jpg',
                ],
            ]);
            $idsByTitle[$title] = (string) $rec->getKey();
        }

        $plainCat = IlCategoryModel::query()->create(['name' => 'Thuần chữ']);

        // 1. Plain infolist without URL entries omits `_urls` completely.
        $plainInfo = $this->actingAs($admin)->getJson('/admin/_infolist/plain-categories/'.$plainCat->getKey())->assertOk();
        $plainBody = (string) $plainInfo->getContent();
        JsonSchema::assert('InfolistRecord', $plainBody);
        $this->assertStringNotContainsString('"_urls"', $plainBody);

        // 2. Full entry types & safe URLs (`ok_order`, `ok_root`, `ok_max_len`).
        /** @var list<string> $warnings */
        $warnings = [];
        Log::listen(static function (MessageLogged $event) use (&$warnings): void {
            if ($event->level === 'warning') {
                $warnings[] = $event->message;
            }
        });
        $okId = $idsByTitle['ok_order'];
        $okRes = $this->actingAs($admin)->getJson('/admin/_infolist/link-items/'.$okId)->assertOk();
        $okBody = (string) $okRes->getContent();
        JsonSchema::assert('InfolistRecord', $okBody);

        $this->assertSame('ok_order', $okRes->json('data.title'));
        $this->assertSame('dl', $okRes->json('data.kind'));
        $this->assertSame('done', $okRes->json('data.status'));
        $this->assertTrue($okRes->json('data.paid'));
        $this->assertSame(3, $okRes->json('data.items_count'));
        $this->assertSame(450000, $okRes->json('data.total'));
        $this->assertSame('2026-12-25', $okRes->json('data.due_on'));
        $this->assertIsString($okRes->json('data.placed_at'));
        $this->assertSame("{\n  \"weight\": 500,\n  \" layers \": 2\n}", $okRes->json('data.specs'));
        $this->assertIsString($okRes->json('data.gallery'));
        $this->assertSame([
            'title' => '/admin/orders/1',
            'kind' => "/admin/_files/link-items/{$okId}/file",
        ], $okRes->json('_urls'));
        $this->assertSame([], $warnings);

        $rootRes = $this->actingAs($admin)->getJson('/admin/_infolist/link-items/'.$idsByTitle['ok_root'])->assertOk();
        JsonSchema::assert('InfolistRecord', (string) $rootRes->getContent());
        $this->assertSame(['title' => '/'], $rootRes->json('_urls'));

        $maxRes = $this->actingAs($admin)->getJson('/admin/_infolist/link-items/'.$idsByTitle['ok_max_len'])->assertOk();
        JsonSchema::assert('InfolistRecord', (string) $maxRes->getContent());
        $this->assertSame(2048, strlen((string) $maxRes->json('_urls.title')));

        // 3. Empty URL is omitted without warning.
        $warnings = [];
        $emptyRes = $this->actingAs($admin)->getJson('/admin/_infolist/link-items/'.$idsByTitle['empty_url'])->assertOk();
        $emptyBody = (string) $emptyRes->getContent();
        JsonSchema::assert('InfolistRecord', $emptyBody);
        $this->assertStringNotContainsString('"_urls"', $emptyBody);
        $this->assertSame([], $warnings);

        // 4. Every unsafe URL class is dropped from `_urls` and warns once per entry per request.
        foreach ([
            'bad_js',
            'bad_proto_rel',
            'bad_backslash',
            'bad_space',
            'bad_http',
            'bad_too_long',
            'bad_tab',
            'bad_newline',
            'bad_nul',
            'bad_del',
        ] as $unsafeTitle) {
            $warnings = [];
            $badRes = $this->actingAs($admin)->getJson('/admin/_infolist/link-items/'.$idsByTitle[$unsafeTitle])->assertOk();
            $badBody = (string) $badRes->getContent();
            JsonSchema::assert('InfolistRecord', $badBody);
            $this->assertStringNotContainsString('"_urls"', $badBody);
            $this->assertSame(['tinoleaf: ignored unsafe entry URL'], $warnings);
        }
    }

    /**
     * @return array{0: User, 1: User, 2: User, 3: list<string>, 4: list<string>}
     */
    private function seedViewShop(): array
    {
        $this->registerPanels(
            Panel::make('admin')
                ->access(static fn (): bool => true)
                ->resource(IlCategoryResource::class)
                ->resource(IlProductResource::class),
        );

        $c0 = (string) IlCategoryModel::query()->create(['name' => 'Bánh kem'])->getKey();
        $c1 = (string) IlCategoryModel::query()->create(['name' => 'Bánh mì'])->getKey();
        $c2 = (string) IlCategoryModel::query()->create(['name' => 'Kín'])->getKey();

        $p0 = (string) IlProductModel::query()->create([
            'name' => 'Bánh kem dâu 20 cm',
            'sku' => 'BK-0142',
            'category_id' => (int) $c0,
            'price' => 390000,
            'visible' => true,
            'secret_internal_note' => 'must-not-leak',
        ])->getKey();

        $p1 = (string) IlProductModel::query()->create([
            'name' => 'Giảm 50%_off',
            'sku' => 'KM-0001',
            'category_id' => (int) $c2,
            'price' => 10000,
            'visible' => true,
        ])->getKey();

        $p2 = (string) IlProductModel::query()->create([
            'name' => 'Ẩn đi',
            'sku' => 'AN-0001',
            'category_id' => (int) $c0,
            'price' => 1,
        ])->getKey();

        $p3 = (string) IlProductModel::query()->create([
            'name' => 'Khách lẻ',
            'sku' => 'KL-0001',
            'category_id' => null,
            'price' => 20000,
            'visible' => true,
        ])->getKey();

        return [
            self::makeUser(1, 'admin@example.vn'),
            self::makeUser(2, self::STAFF_EMAIL),
            self::makeUser(3, self::LIMITED_EMAIL),
            [$c0, $c1, $c2],
            [$p0, $p1, $p2, $p3],
        ];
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

final class IlCategoryModel extends Model
{
    use SoftDeletes;

    protected $table = 'il_categories';

    protected $guarded = [];
}

final class IlProductModel extends Model
{
    use SoftDeletes;

    protected $table = 'il_products';

    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'category_id' => 'integer',
            'price' => 'integer',
            'visible' => 'boolean',
        ];
    }
}

final class IlLinkItemModel extends Model
{
    protected $table = 'il_link_items';

    protected $guarded = [];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'paid' => 'boolean',
            'items_count' => 'integer',
            'total' => 'integer',
            'due_on' => 'date',
            'placed_at' => 'datetime',
            'gallery' => 'array',
        ];
    }
}

final class IlCategoryPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return true;
    }

    public function view(Authenticatable $user, IlCategoryModel $record): bool
    {
        return true;
    }

    public function create(Authenticatable $user): bool
    {
        return true;
    }

    public function update(Authenticatable $user, IlCategoryModel $record): bool
    {
        return true;
    }

    public function delete(Authenticatable $user, IlCategoryModel $record): bool
    {
        return true;
    }
}

final class IlProductPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return ($user->email ?? '') !== InfolistHttpTest::STAFF_EMAIL;
    }

    public function view(Authenticatable $user, IlProductModel $record): bool
    {
        if (($user->email ?? '') === InfolistHttpTest::LIMITED_EMAIL && $record->getAttribute('sku') === 'KM-0001') {
            return false;
        }

        return $this->viewAny($user);
    }

    public function create(Authenticatable $user): bool
    {
        return ($user->email ?? '') === 'admin@example.vn';
    }

    public function update(Authenticatable $user, IlProductModel $record): bool
    {
        return ($user->email ?? '') === 'admin@example.vn';
    }

    public function delete(Authenticatable $user, IlProductModel $record): bool
    {
        return ($user->email ?? '') === 'admin@example.vn';
    }
}

final class IlLinkItemPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return true;
    }

    public function view(Authenticatable $user, IlLinkItemModel $record): bool
    {
        return true;
    }

    public function create(Authenticatable $user): bool
    {
        return true;
    }

    public function update(Authenticatable $user, IlLinkItemModel $record): bool
    {
        return true;
    }

    public function delete(Authenticatable $user, IlLinkItemModel $record): bool
    {
        return true;
    }
}

final class IlCategoryResource extends Resource
{
    protected static string $model = IlCategoryModel::class;

    protected static ?string $slug = 'categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    protected static ?string $policy = IlCategoryPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return IlCategoryModel::query()->where('il_categories.name', '!=', 'Kín');
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }
}

final class IlPlainCategoryResource extends Resource
{
    protected static string $model = IlCategoryModel::class;

    protected static ?string $slug = 'plain-categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    protected static ?string $policy = IlCategoryPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return IlCategoryModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'))->viewAction();
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->entry(TextEntry::make('name')->label('Tên'));
    }
}

final class IlProductResource extends Resource
{
    protected static string $model = IlProductModel::class;

    protected static ?string $slug = 'products';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'sản phẩm';

    protected static string $pluralLabel = 'Sản phẩm';

    protected static ?string $policy = IlProductPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return IlProductModel::query()->where('il_products.name', '!=', 'Ẩn đi');
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name')->label('Tên'))
            ->viewAction()
            ->editAction()
            ->deleteAction();
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('name')->label('Tên')->required())
            ->field(TextInput::make('sku')->label('SKU')->required())
            ->field(MoneyInput::make('price')->label('Giá'));
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist
            ->entry(TextEntry::make('name')->label('Tên'))
            ->entry(
                TextEntry::make('category_id')
                    ->label('Danh mục')
                    ->relationship(IlCategoryModel::class, 'name'),
            )
            ->entry(MoneyEntry::make('price')->label('Giá'));
    }
}

final class IlNoInfolistProductResource extends Resource
{
    protected static string $model = IlProductModel::class;

    protected static ?string $slug = 'no-infolist';

    protected static ?string $policy = IlProductPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return IlProductModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }
}

final class IlEmptyInfolistCategoryResource extends Resource
{
    protected static string $model = IlCategoryModel::class;

    protected static ?string $slug = 'empty-infolist';

    protected static ?string $policy = IlProductPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return IlCategoryModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist;
    }
}

final class IlLinkItemResource extends Resource
{
    protected static string $model = IlLinkItemModel::class;

    protected static ?string $slug = 'link-items';

    protected static ?string $policy = IlLinkItemPolicy::class;

    /**
     * @return array<string, string>
     */
    public static function urlMap(): array
    {
        return [
            'ok_order' => '/admin/orders/1',
            'ok_root' => '/',
            'ok_max_len' => '/'.str_repeat('a', 2047),
            'empty_url' => '',
            'bad_js' => 'javascript:alert(1)',
            'bad_proto_rel' => '//evil.example',
            'bad_backslash' => '/a\\b',
            'bad_space' => '/a b',
            'bad_http' => 'http://x',
            'bad_too_long' => '/'.str_repeat('a', 2048),
            'bad_tab' => "/a\tb",
            'bad_newline' => "/a\nb",
            'bad_nul' => "/a\x00b",
            'bad_del' => "/a\x7fb",
        ];
    }

    public static function query(Authenticatable $user): Builder
    {
        return IlLinkItemModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('title')->label('Tiêu đề'))->viewAction();
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('title')->label('Tiêu đề')->required())
            ->field(FileUpload::make('photo')->label('Ảnh')->image())
            ->field(FileUpload::make('gallery')->label('Thư viện')->image()->multiple());
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        $map = self::urlMap();

        return $infolist
            ->columns(2)
            ->section(
                InfolistSection::make('Chi tiết')
                    ->columns(2)
                    ->entry(
                        TextEntry::make('title')
                            ->label('Tiêu đề')
                            ->url(static fn (IlLinkItemModel $rec): string => $map[(string) $rec->getAttribute('title')] ?? ''),
                    )
                    ->entry(
                        TextEntry::make('kind')
                            ->label('Tải về')
                            ->url(static fn (IlLinkItemModel $rec): string => $rec->getAttribute('kind') === 'dl'
                                ? '/admin/_files/link-items/'.$rec->getKey().'/file'
                                : '')
                            ->download(),
                    )
                    ->entry(
                        BadgeEntry::make('status')
                            ->label('Trạng thái')
                            ->option('done', 'Hoàn tất', Color::Success),
                    )
                    ->entry(BooleanEntry::make('paid')->label('Thanh toán'))
                    ->entry(NumberEntry::make('items_count')->label('Số món')->suffix('món'))
                    ->entry(MoneyEntry::make('total')->label('Tổng'))
                    ->entry(DateEntry::make('due_on')->label('Hạn')->date())
                    ->entry(DateEntry::make('placed_at')->label('Đặt lúc')->datetime())
                    ->entry(JsonEntry::make('specs')->label('Thông số')->columnSpanFull())
                    ->entry(ImageEntry::make('photo')->label('Ảnh'))
                    ->entry(ImageEntry::make('gallery')->label('Thư viện')->multiple()),
            );
    }
}
