<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Data;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Panel;
use Tinoleaf\Relations\HasManyRelation;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\NumberColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\CsvExport;
use Tinoleaf\Tables\SortDirection;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;
use Tinoleaf\TinoleafManager;

/**
 * Verifies belongsTo relationship column sorting and Vietnamese accent-insensitive searching across
 * `_schema`, `_rows`, `_relations/.../_rows`, and `_export`:
 * 1. NFC, NFD, `đ/Đ`, and `LIKE` wildcard escaping (`%`, `_`, `\`).
 * 2. `asc` / `desc` sorting with `NULL` foreign keys always last + primary-key tie-breaker + pagination.
 * 3. Security invariant 1: `!TargetResource::canViewAny($user)` hides `sortable`/`searchable`/`default_sort`
 *    in `_schema` and completely skips the relationship column in `?q=` and `?sort=` (no side-channel).
 * 4. Security invariant 2: `TargetResource::query($user)` and soft-delete filtering apply inside every
 *    search and sort subquery so out-of-scope or trashed related records behave identically to `NULL`.
 * 5. `_export` CSV, `_relations/.../_rows`, and self-referential `belongsTo` match `_rows`.
 */
final class RelationSortSearchTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Schema::create('rel_customers', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->string('branch')->default('A');
            $table->unsignedBigInteger('parent_id')->nullable();
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('rel_shops', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('rel_orders', static function ($table): void {
            $table->id();
            $table->string('code');
            $table->unsignedBigInteger('shop_id')->nullable();
            $table->unsignedBigInteger('customer_id')->nullable();
            $table->bigInteger('total')->default(0);
            $table->timestamps();
        });

        Gate::policy(RelCustomerModel::class, RelCustomerPolicy::class);
        Gate::policy(RelOrderModel::class, RelOrderPolicy::class);
        Gate::policy(RelShopModel::class, RelShopPolicy::class);

        $panel = Panel::make('admin')
            ->path('/admin')
            ->brand('Tiệm bánh Lá')
            ->access(static fn (Authenticatable $u): bool => in_array((string) ($u->role ?? ''), ['admin', 'branch_a', 'warehouse'], true))
            ->resources([
                RelOrderResource::class,
                RelCustomerResource::class,
                RelShopResource::class,
            ]);

        $manager = $this->app->make(TinoleafManager::class);
        $manager->registerPanel($panel);
        $manager->boot($this->app);
    }

    public function test_accentless_nfc_nfd_and_wildcard_escaped_search_on_belongs_to_column(): void
    {
        $admin = self::makeUser(1, 'admin');
        $mai = self::makeCustomer('Đặng Thị Mai', 'A');
        $nfdAn = self::makeCustomer("Nguye\u{0302}\u{0303}n Văn An", 'A');
        $pct = self::makeCustomer('Khách VIP 100%', 'A');
        $pctOther = self::makeCustomer('Khách VIP 1000', 'A');
        $under = self::makeCustomer('Nhóm A_B', 'A');
        $underOther = self::makeCustomer('Nhóm AXB', 'A');
        $slash = self::makeCustomer('Đường a\\b', 'A');
        $slashOther = self::makeCustomer('Đường ab', 'A');

        self::makeOrder('DH-MAI', $mai->id, null, 120000);
        self::makeOrder('DH-AN', $nfdAn->id, null, 150000);
        self::makeOrder('DH-PCT', $pct->id, null, 100000);
        self::makeOrder('DH-1000', $pctOther->id, null, 100000);
        self::makeOrder('DH-UND', $under->id, null, 100000);
        self::makeOrder('DH-AXB', $underOther->id, null, 100000);
        self::makeOrder('DH-SL', $slash->id, null, 100000);
        self::makeOrder('DH-AB', $slashOther->id, null, 100000);
        self::makeOrder('DH-GUEST', null, null, 90000);

        $cases = [
            'dang thi' => ['DH-MAI'],
            'ĐẶNG THỊ MAI' => ['DH-MAI'],
            'nguyen van an' => ['DH-AN'],
            '100%' => ['DH-PCT'],
            'A_B' => ['DH-UND'],
            'a\\b' => ['DH-SL'],
            'dh-guest' => ['DH-GUEST'],
        ];

        foreach ($cases as $q => $expected) {
            [$codes] = $this->orderCodes($admin, '/admin/_rows/rel-orders?q='.rawurlencode($q));
            $this->assertSame($expected, $codes, "query `{$q}`");
        }
    }

    public function test_sorting_belongs_to_keeps_null_foreign_keys_last_and_paginates_cleanly(): void
    {
        $admin = self::makeUser(1, 'admin');
        $an = self::makeCustomer('An Bình', 'A');
        $chau = self::makeCustomer('Châu Pha', 'A');
        $minh = self::makeCustomer('Minh Quân', 'A');

        self::makeOrder('DH-01', null, null, 10000);
        self::makeOrder('DH-02', $minh->id, null, 20000);
        self::makeOrder('DH-03', $an->id, null, 30000);
        self::makeOrder('DH-04', $chau->id, null, 40000);
        self::makeOrder('DH-05', $an->id, null, 50000);
        self::makeOrder('DH-06', null, null, 60000);

        $wantAsc = ['DH-03', 'DH-05', 'DH-04', 'DH-02', 'DH-01', 'DH-06'];
        $wantDesc = ['DH-02', 'DH-04', 'DH-03', 'DH-05', 'DH-01', 'DH-06'];

        [$defCodes, $defBody] = $this->orderCodes($admin, '/admin/_rows/rel-orders');
        $this->assertSame(6, $defBody['total']);
        $this->assertSame($wantAsc, $defCodes);

        foreach (['customer.name', 'customer_id'] as $param) {
            [$ascCodes] = $this->orderCodes($admin, "/admin/_rows/rel-orders?sort={$param}&dir=asc");
            $this->assertSame($wantAsc, $ascCodes, "asc via {$param}");

            [$descCodes] = $this->orderCodes($admin, "/admin/_rows/rel-orders?sort={$param}&dir=desc");
            $this->assertSame($wantDesc, $descCodes, "desc via {$param}");
        }

        for ($idx = 7; $idx <= 12; $idx++) {
            $cid = ($idx % 2 === 0) ? $chau->id : null;
            self::makeOrder('DH-'.$idx, $cid, null, 10000);
        }

        [$p1Codes, $p1] = $this->orderCodes($admin, '/admin/_rows/rel-orders?sort=customer.name&dir=asc&per_page=10&page=1');
        [$p2Codes, $p2] = $this->orderCodes($admin, '/admin/_rows/rel-orders?sort=customer.name&dir=asc&per_page=10&page=2');
        $this->assertSame(12, $p1['total']);
        $this->assertSame(12, $p2['total']);
        $this->assertCount(10, $p1Codes);
        $this->assertCount(2, $p2Codes);
        $this->assertCount(12, array_unique([...$p1Codes, ...$p2Codes]));
    }

    /**
     * PostgreSQL counts NULL as the largest value, the others as the smallest: largest first, empty cells come last
     * on all of them, in the order of the key.
     */
    public function test_empty_cells_come_last_in_descending_order(): void
    {
        $admin = self::makeUser(1, 'admin');
        foreach (['A' => null, 'B' => 1, 'C' => 2, 'D' => null, 'E' => 1] as $code => $shopId) {
            self::makeOrder($code, null, $shopId, 1);
        }
        [$codes] = $this->orderCodes($admin, '/admin/_rows/rel-orders?sort=shop_id&dir=desc');
        $this->assertSame(['C', 'E', 'B', 'D', 'A'], $codes);
    }

    public function test_security_denying_target_view_any_hides_schema_flags_and_blocks_oracles(): void
    {
        $warehouse = self::makeUser(2, 'warehouse');
        $admin = self::makeUser(1, 'admin');
        $shop = RelShopModel::query()->create(['name' => 'Chi nhánh Quận 1']);
        $mai = self::makeCustomer('Đặng Thị Mai', 'A');
        $an = self::makeCustomer('An Bình', 'A');

        self::makeOrder('DH-101', $mai->id, $shop->id, 100000);
        self::makeOrder('DH-102', $an->id, $shop->id, 200000);

        // 1. _schema on list page hides sortable/searchable on customer.name and clears default_sort.
        $wSchema = $this->actingAs($warehouse)->getJson('/admin/_schema?page=rel-orders');
        $wSchema->assertOk();
        JsonSchema::assert('Page', (string) $wSchema->getContent());
        $this->assertNull($wSchema->json('table.default_sort'));
        /** @var array<string, mixed> $wCustCol */
        $wCustCol = $wSchema->json('table.columns.1');
        $this->assertNotTrue($wCustCol['sortable'] ?? false);
        $this->assertNotTrue($wCustCol['searchable'] ?? false);

        // Admin still sees sortable=true, searchable=true, default_sort.column=customer.name.
        $aSchema = $this->actingAs($admin)->getJson('/admin/_schema?page=rel-orders');
        $aSchema->assertOk();
        $this->assertSame('customer.name', $aSchema->json('table.default_sort.column'));
        $this->assertTrue($aSchema->json('table.columns.1.sortable'));
        $this->assertTrue($aSchema->json('table.columns.1.searchable'));

        // Relation manager table on view page also gates customer.name.
        $shopView = $this->actingAs($warehouse)->getJson('/admin/_schema?page=rel-shops/'.$shop->id);
        $shopView->assertOk();
        JsonSchema::assert('Page', (string) $shopView->getContent());
        /** @var array<string, mixed> $relCustCol */
        $relCustCol = $shopView->json('relations.0.table.columns.1');
        $this->assertNotTrue($relCustCol['sortable'] ?? false);
        $this->assertNotTrue($relCustCol['searchable'] ?? false);

        // 2. ?q=Mai returns 0 rows (does not leak Mai's order), while ?q=DH-101 matches plain code column.
        [, $probe] = $this->orderCodes($warehouse, '/admin/_rows/rel-orders?q=Mai');
        $this->assertSame(0, $probe['total']);
        [$byCode] = $this->orderCodes($warehouse, '/admin/_rows/rel-orders?q=DH-101');
        $this->assertSame(['DH-101'], $byCode);

        // 3. ?sort=customer.name and ?sort=customer_id do not 403/422 and fall back to key DESC.
        foreach (['', '?sort=customer.name&dir=asc', '?sort=customer.name&dir=desc', '?sort=customer_id&dir=asc', '?sort=customer_id&dir=desc'] as $query) {
            [$codes, $body] = $this->orderCodes($warehouse, '/admin/_rows/rel-orders'.$query);
            $this->assertSame(['DH-102', 'DH-101'], $codes, "warehouse sort `{$query}`");
            $this->assertNull($body['data'][0]['customer.name']);
        }
    }

    public function test_security_out_of_scope_and_trashed_related_records_never_match_and_sort_as_null(): void
    {
        $branchA = self::makeUser(3, 'branch_a');
        $hiddenB = self::makeCustomer('Bùi Chi Nhánh B', 'B');
        $trashedA = self::makeCustomer('Vũ Đã Xóa', 'A', trashed: true);
        $anA = self::makeCustomer('An Chi Nhánh A', 'A');
        $yenA = self::makeCustomer('Yến Chi Nhánh A', 'A');

        self::makeOrder('DH-B', $hiddenB->id, null, 100000);
        self::makeOrder('DH-TRASH', $trashedA->id, null, 100000);
        self::makeOrder('DH-AN', $anA->id, null, 100000);
        self::makeOrder('DH-YEN', $yenA->id, null, 100000);
        self::makeOrder('DH-NULL', null, null, 100000);

        [, $bProbe] = $this->orderCodes($branchA, '/admin/_rows/rel-orders?q=Bui');
        $this->assertSame(0, $bProbe['total']);
        [, $trashProbe] = $this->orderCodes($branchA, '/admin/_rows/rel-orders?q=Vu');
        $this->assertSame(0, $trashProbe['total']);
        [$visibleCodes] = $this->orderCodes($branchA, '/admin/_rows/rel-orders?q=chi%20nhanh%20a');
        $this->assertSame(['DH-AN', 'DH-YEN'], $visibleCodes);

        [$ascCodes, $ascBody] = $this->orderCodes($branchA, '/admin/_rows/rel-orders?sort=customer.name&dir=asc');
        $this->assertSame(['DH-AN', 'DH-YEN', 'DH-B', 'DH-TRASH', 'DH-NULL'], $ascCodes);
        $this->assertNull($ascBody['data'][2]['customer.name']);
        $this->assertNull($ascBody['data'][3]['customer.name']);

        [$descCodes] = $this->orderCodes($branchA, '/admin/_rows/rel-orders?sort=customer.name&dir=desc');
        $this->assertSame(['DH-YEN', 'DH-AN', 'DH-B', 'DH-TRASH', 'DH-NULL'], $descCodes);
    }

    public function test_csv_export_relation_manager_rows_and_self_referential_belongs_to(): void
    {
        $admin = self::makeUser(1, 'admin');
        $shop = RelShopModel::query()->create(['name' => 'Cửa hàng trung tâm']);
        $ngBinh = self::makeCustomer('Nguyễn Bình', 'A');
        $ngAn = self::makeCustomer('Nguyễn An', 'A');
        $ngAn->parent_id = $ngBinh->id;
        $ngAn->save();
        $tran = self::makeCustomer('Trần Khoa', 'A');

        self::makeOrder('DH-201', $ngBinh->id, $shop->id, 110000);
        self::makeOrder('DH-202', $ngAn->id, $shop->id, 220000);
        self::makeOrder('DH-203', $tran->id, $shop->id, 330000);

        // 1. _export CSV matches _rows filter and sort order.
        [$rowsCodes] = $this->orderCodes($admin, '/admin/_rows/rel-orders?q=nguyen&sort=customer_id&dir=asc');
        $this->assertSame(['DH-202', 'DH-201'], $rowsCodes);

        $csvRes = $this->actingAs($admin)->get('/admin/_export/rel-orders?q=nguyen&sort=customer_id&dir=asc');
        $csvRes->assertOk();
        $csvBody = method_exists($csvRes->baseResponse, 'streamedContent')
            ? $csvRes->streamedContent()
            : (string) $csvRes->getContent();
        if (str_starts_with($csvBody, "\xEF\xBB\xBF")) {
            $csvBody = substr($csvBody, 3);
        }
        $lines = array_values(array_filter(
            preg_split("/\r\n|\n|\r/", $csvBody) ?: [],
            static fn (string $line): bool => $line !== '',
        ));
        $this->assertCount(3, $lines);
        $this->assertSame('Mã đơn,Khách hàng,Tổng,Mã cửa hàng', $lines[0]);
        $this->assertStringStartsWith('DH-202,Nguyễn An,', $lines[1]);
        $this->assertStringStartsWith('DH-201,Nguyễn Bình,', $lines[2]);

        // 2. _relations/rel-shops/{id}/orders/_rows searches and sorts by belongsTo column.
        [$relCodes] = $this->orderCodes(
            $admin,
            "/admin/_relations/rel-shops/{$shop->id}/orders/_rows?q=nguyen&sort=customer.name&dir=desc",
        );
        $this->assertSame(['DH-201', 'DH-202'], $relCodes);

        // 3. Self-referential belongsTo (rel_customers.parent_id -> rel_customers.id).
        $selfSearch = $this->actingAs($admin)->getJson('/admin/_rows/rel-customers?q=binh');
        $selfSearch->assertOk();
        JsonSchema::assert('Rows', (string) $selfSearch->getContent());
        $this->assertSame(2, $selfSearch->json('total'));

        $selfSort = $this->actingAs($admin)->getJson('/admin/_rows/rel-customers?sort=parent.name&dir=asc');
        $selfSort->assertOk();
        /** @var array<string, mixed> $firstCustomerRow */
        $firstCustomerRow = $selfSort->json('data.0');
        $this->assertSame('Nguyễn An', $firstCustomerRow['name']);
        $this->assertSame('Nguyễn Bình', $firstCustomerRow['parent.name']);
    }

    /**
     * @return array{0: list<string>, 1: array<string, mixed>}
     */
    private function orderCodes(Authenticatable $user, string $uri): array
    {
        $res = $this->actingAs($user)->getJson($uri);
        $res->assertOk();
        $raw = (string) $res->getContent();
        JsonSchema::assert('Rows', $raw);

        /** @var array<string, mixed> $decoded */
        $decoded = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
        /** @var list<array<string, mixed>> $rows */
        $rows = $decoded['data'];
        $codes = array_map(static fn (array $r): string => (string) $r['code'], $rows);

        return [$codes, $decoded];
    }

    private static function makeUser(int $id, string $role): RelTestUser
    {
        $u = new RelTestUser;
        $u->id = $id;
        $u->email = "{$role}@example.vn";
        $u->role = $role;

        return $u;
    }

    private static function makeCustomer(string $name, string $branch, bool $trashed = false): RelCustomerModel
    {
        /** @var RelCustomerModel $c */
        $c = RelCustomerModel::query()->create([
            'name' => $name,
            'branch' => $branch,
        ]);
        if ($trashed) {
            $c->delete();
        }

        return $c;
    }

    private static function makeOrder(string $code, ?int $customerId, ?int $shopId, int $total): RelOrderModel
    {
        /** @var RelOrderModel $o */
        $o = RelOrderModel::query()->create([
            'code' => $code,
            'customer_id' => $customerId,
            'shop_id' => $shopId,
            'total' => $total,
        ]);

        return $o;
    }
}

final class RelTestUser extends User
{
    public int $id = 1;

    public string $email = 'admin@example.vn';

    public string $role = 'admin';
}

final class RelCustomerModel extends Model
{
    use SoftDeletes;

    protected $table = 'rel_customers';

    protected $guarded = [];

    /** @return BelongsTo<self, $this> */
    public function parent(): BelongsTo
    {
        return $this->belongsTo(self::class, 'parent_id');
    }
}

final class RelShopModel extends Model
{
    protected $table = 'rel_shops';

    protected $guarded = [];
}

final class RelOrderModel extends Model
{
    protected $table = 'rel_orders';

    protected $guarded = [];

    protected $casts = [
        'total' => 'integer',
    ];

    /** @return BelongsTo<RelCustomerModel, $this> */
    public function customer(): BelongsTo
    {
        return $this->belongsTo(RelCustomerModel::class, 'customer_id');
    }
}

final class RelCustomerPolicy
{
    public function viewAny(Authenticatable $u): bool
    {
        return in_array((string) ($u->role ?? ''), ['admin', 'branch_a'], true);
    }

    public function view(Authenticatable $u, RelCustomerModel $m): bool
    {
        return $this->viewAny($u);
    }

    public function create(Authenticatable $u): bool
    {
        return ($u->role ?? '') === 'admin';
    }

    public function update(Authenticatable $u, RelCustomerModel $m): bool
    {
        return ($u->role ?? '') === 'admin';
    }

    public function delete(Authenticatable $u, RelCustomerModel $m): bool
    {
        return ($u->role ?? '') === 'admin';
    }
}

final class RelOrderPolicy
{
    public function viewAny(Authenticatable $u): bool
    {
        return in_array((string) ($u->role ?? ''), ['admin', 'branch_a', 'warehouse'], true);
    }

    public function view(Authenticatable $u, RelOrderModel $m): bool
    {
        return $this->viewAny($u);
    }

    public function create(Authenticatable $u): bool
    {
        return ($u->role ?? '') === 'admin';
    }

    public function update(Authenticatable $u, RelOrderModel $m): bool
    {
        return ($u->role ?? '') === 'admin';
    }

    public function delete(Authenticatable $u, RelOrderModel $m): bool
    {
        return ($u->role ?? '') === 'admin';
    }
}

final class RelShopPolicy
{
    public function viewAny(Authenticatable $u): bool
    {
        return in_array((string) ($u->role ?? ''), ['admin', 'branch_a', 'warehouse'], true);
    }

    public function view(Authenticatable $u, RelShopModel $m): bool
    {
        return $this->viewAny($u);
    }

    public function create(Authenticatable $u): bool
    {
        return ($u->role ?? '') === 'admin';
    }

    public function update(Authenticatable $u, RelShopModel $m): bool
    {
        return ($u->role ?? '') === 'admin';
    }

    public function delete(Authenticatable $u, RelShopModel $m): bool
    {
        return ($u->role ?? '') === 'admin';
    }
}

final class RelCustomerResource extends Resource
{
    protected static string $model = RelCustomerModel::class;

    protected static ?string $slug = 'rel-customers';

    protected static Icon $icon = Icon::Tag;

    public static function label(): string
    {
        return 'khách hàng';
    }

    public static function pluralLabel(): string
    {
        return 'Khách hàng';
    }

    public static function softDeleteColumn(): ?string
    {
        return 'deleted_at';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name')->label('Tên')->searchable()->sortable())
            ->column(TextColumn::make('parent_id')->label('Người giới thiệu')->belongsTo('parent', 'name')->sortable()->searchable());
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('name')->label('Tên')->required());
    }

    public static function query(Authenticatable $user): Builder
    {
        $q = RelCustomerModel::query();
        if (($user->role ?? '') === 'branch_a') {
            $q->where('rel_customers.branch', '=', 'A');
        }

        return $q;
    }
}

final class RelOrderResource extends Resource
{
    protected static string $model = RelOrderModel::class;

    protected static ?string $slug = 'rel-orders';

    protected static Icon $icon = Icon::Cube;

    public static function query(Authenticatable $user): Builder
    {
        return RelOrderModel::query();
    }

    public static function label(): string
    {
        return 'đơn hàng';
    }

    public static function pluralLabel(): string
    {
        return 'Đơn hàng';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('code')->label('Mã đơn')->mono()->searchable()->sortable())
            ->column(TextColumn::make('customer_id')->label('Khách hàng')->belongsTo('customer', 'name')->sortable()->searchable())
            ->column(MoneyColumn::make('total')->label('Tổng')->sortable())
            ->column(NumberColumn::make('shop_id')->label('Mã cửa hàng')->sortable())
            ->defaultSort('customer_id', SortDirection::Asc)
            ->exportCsv(CsvExport::make()->filename('orders.csv')->canExport(static fn (): bool => true));
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('code')->label('Mã đơn')->required());
    }
}

final class RelShopResource extends Resource
{
    protected static string $model = RelShopModel::class;

    protected static ?string $slug = 'rel-shops';

    protected static Icon $icon = Icon::Cube;

    public static function query(Authenticatable $user): Builder
    {
        return RelShopModel::query();
    }

    public static function label(): string
    {
        return 'cửa hàng';
    }

    public static function pluralLabel(): string
    {
        return 'Cửa hàng';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name')->label('Cửa hàng'))
            ->viewAction();
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('name')->label('Cửa hàng')->required());
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->entry(TextEntry::make('name')->label('Cửa hàng'));
    }

    public static function relations(): array
    {
        return [
            HasManyRelation::make('orders', RelOrderResource::class, 'shop_id'),
        ];
    }
}
