<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Http;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Auth\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Pages\CustomPage;
use Tinoleaf\Pages\PageTable;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Relations\HasManyRelation;
use Tinoleaf\Relations\RelationManager;
use Tinoleaf\Resource;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\CsvExport;
use Tinoleaf\Tables\CsvFormulaGuard;
use Tinoleaf\Tables\CsvImport;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;
use Tinoleaf\Widgets\TableWidget;

final class MaskedCsvExportTest extends TestCase
{
    public const string ADMIN_EMAIL = 'admin@shop.vn';

    public const string STAFF_EMAIL = 'staff@shop.vn';

    public const string RAW_ID = '079201001234';

    public const string MASKED_ID = '********1234';

    public const string RAW_PHONE = '0901234567';

    public const string MASKED_PHONE = '090***4567';

    protected function setUp(): void
    {
        parent::setUp();

        Schema::dropIfExists('vn_http_customers');
        Schema::dropIfExists('vn_http_groups');

        Schema::create('vn_http_groups', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('vn_http_customers', static function (Blueprint $table): void {
            $table->id();
            $table->unsignedBigInteger('group_id')->nullable();
            $table->string('name');
            $table->string('phone')->nullable();
            $table->string('id_card')->nullable();
            $table->string('tax_code')->nullable();
            $table->string('note')->nullable();
            $table->timestamps();
        });
    }

    public function test_masking_covers_all_read_and_export_paths_and_enforces_unmasked_403_before_422_and_429(): void
    {
        $admin = self::makeUser(1, self::ADMIN_EMAIL);
        $staff = self::makeUser(2, self::STAFF_EMAIL);

        $group = VnHttpGroupModel::query()->create(['name' => 'Khách VIP']);
        $cust1 = VnHttpCustomerModel::query()->create([
            'group_id' => $group->getKey(),
            'name' => 'Nguyễn Văn An',
            'phone' => self::RAW_PHONE,
            'id_card' => self::RAW_ID,
            'tax_code' => '0100109106',
            'note' => '=SUM(1,2)',
        ]);
        $cust2 = VnHttpCustomerModel::query()->create([
            'group_id' => $group->getKey(),
            'name' => 'Trần Thị Bình',
            'phone' => '+84987654321',
            'id_card' => '001195009876',
            'tax_code' => '0101248141',
            'note' => 'Khách thân thiết',
        ]);

        $opsPage = CustomPage::make('ops', 'Vận hành khách hàng')
            ->canAccess(static fn (Authenticatable $u): bool => true)
            ->table(
                PageTable::make('vip-customers', 'Danh sách khách', VnHttpCustomerResource::class)
                    ->table(static fn (Table $t): Table => $t->columns([
                        TextColumn::make('name')->description('phone'),
                        TextColumn::make('phone')->mono()->maskVnPhone(),
                        TextColumn::make('id_card')->mono()->maskVnId(),
                    ])),
            );

        $this->registerPanel(
            Panel::make('admin')
                ->access(static fn (Authenticatable $u): bool => true)
                ->resource(VnHttpGroupResource::class)
                ->resource(VnHttpCustomerResource::class)
                ->customPage($opsPage)
                ->widget(
                    TableWidget::make('recent-customers', VnHttpCustomerResource::class, 5)
                        ->columns([
                            TextColumn::make('name')->description('phone'),
                            TextColumn::make('phone')->mono()->maskVnPhone(),
                            TextColumn::make('id_card')->mono()->maskVnId(),
                        ]),
                ),
        );

        // 1. _schema gates csv_export.can_export_unmasked per user.
        $adminSchema = (string) $this->actingAs($admin)->getJson('/admin/_schema?page=customers')->assertOk()->getContent();
        JsonSchema::assert('Page', $adminSchema);
        /** @var array<string, mixed> $adminPage */
        $adminPage = json_decode($adminSchema, true, 512, JSON_THROW_ON_ERROR);
        $this->assertTrue($adminPage['table']['csv_export']['can_export_unmasked'] ?? false);

        $staffSchema = (string) $this->actingAs($staff)->getJson('/admin/_schema?page=customers')->assertOk()->getContent();
        JsonSchema::assert('Page', $staffSchema);
        /** @var array<string, mixed> $staffPage */
        $staffPage = json_decode($staffSchema, true, 512, JSON_THROW_ON_ERROR);
        $this->assertArrayNotHasKey('can_export_unmasked', $staffPage['table']['csv_export']);

        // 2. Path A: GET /admin/_rows/customers (including description('phone')) is masked.
        $rowsBody = (string) $this->actingAs($admin)->getJson('/admin/_rows/customers')->assertOk()->getContent();
        JsonSchema::assert('Rows', $rowsBody);
        $this->assertStringContainsString(self::MASKED_ID, $rowsBody);
        $this->assertStringContainsString(self::MASKED_PHONE, $rowsBody);
        $this->assertStringContainsString('+8498***4321', $rowsBody);
        $this->assertStringNotContainsString(self::RAW_ID, $rowsBody);
        $this->assertStringNotContainsString(self::RAW_PHONE, $rowsBody);
        $this->assertStringNotContainsString('+84987654321', $rowsBody);

        // 3. Path B: GET /admin/_search?q=090123 returns masked subtitle/title.
        $searchBody = (string) $this->actingAs($admin)->getJson('/admin/_search?q=090123')->assertOk()->getContent();
        JsonSchema::assert('GlobalSearchResponse', $searchBody);
        $this->assertStringContainsString(self::MASKED_PHONE, $searchBody);
        $this->assertStringNotContainsString(self::RAW_PHONE, $searchBody);
        $this->assertStringNotContainsString(self::RAW_ID, $searchBody);

        // 4. Path C: GET /admin/_pages/ops/_tables/vip-customers returns masked values.
        $cpBody = (string) $this->actingAs($admin)->getJson('/admin/_pages/ops/_tables/vip-customers')->assertOk()->getContent();
        JsonSchema::assert('Rows', $cpBody);
        $this->assertStringContainsString(self::MASKED_ID, $cpBody);
        $this->assertStringContainsString(self::MASKED_PHONE, $cpBody);
        $this->assertStringNotContainsString(self::RAW_ID, $cpBody);
        $this->assertStringNotContainsString(self::RAW_PHONE, $cpBody);

        // 5. Path D: GET /admin/_widgets/recent-customers returns masked values.
        $widgetBody = (string) $this->actingAs($admin)->getJson('/admin/_widgets/recent-customers')->assertOk()->getContent();
        JsonSchema::assert('TableWidgetData', $widgetBody);
        $this->assertStringContainsString(self::MASKED_ID, $widgetBody);
        $this->assertStringContainsString(self::MASKED_PHONE, $widgetBody);
        $this->assertStringNotContainsString(self::RAW_ID, $widgetBody);
        $this->assertStringNotContainsString(self::RAW_PHONE, $widgetBody);

        // 6. Path E: GET /admin/_relations/groups/{key}/customers/_rows returns masked values.
        $relBody = (string) $this->actingAs($admin)
            ->getJson('/admin/_relations/groups/'.$group->getKey().'/customers/_rows')
            ->assertOk()
            ->getContent();
        JsonSchema::assert('Rows', $relBody);
        $this->assertStringContainsString(self::MASKED_ID, $relBody);
        $this->assertStringContainsString(self::MASKED_PHONE, $relBody);
        $this->assertStringNotContainsString(self::RAW_ID, $relBody);
        $this->assertStringNotContainsString(self::RAW_PHONE, $relBody);

        // 7. Path F1: Default CSV export (GET /admin/_export/customers) is masked EVEN for Admin!
        $defaultCsv = (string) $this->actingAs($admin)->get('/admin/_export/customers')->assertOk()->getContent();
        $this->assertTrue(str_starts_with($defaultCsv, CsvFormulaGuard::BOM));
        $this->assertStringContainsString(self::MASKED_ID, $defaultCsv);
        $this->assertStringContainsString(self::MASKED_PHONE, $defaultCsv);
        $this->assertStringNotContainsString(self::RAW_ID, $defaultCsv);
        $this->assertStringNotContainsString(self::RAW_PHONE, $defaultCsv);

        // 8. Path F2: Selected-rows CSV export (?ids[]=...) is masked by default!
        $selectedCsv = (string) $this->actingAs($admin)
            ->get('/admin/_export/customers?ids[]='.$cust1->getKey())
            ->assertOk()
            ->getContent();
        $this->assertStringContainsString(self::MASKED_ID, $selectedCsv);
        $this->assertStringContainsString(self::MASKED_PHONE, $selectedCsv);
        $this->assertStringNotContainsString(self::RAW_ID, $selectedCsv);
        $this->assertStringNotContainsString(self::RAW_PHONE, $selectedCsv);
        $this->assertStringNotContainsString('Trần Thị Bình', $selectedCsv);

        // 9. Staff without canExportUnmasked: ?unmasked=1 -> 403; ?unmasked=foo -> 403 BEFORE 422!
        $this->actingAs($staff)->getJson('/admin/_export/customers?unmasked=1')->assertForbidden();
        $this->actingAs($staff)->getJson('/admin/_export/customers?unmasked=invalid')->assertForbidden();

        // Exhaust staff's 10/min CSV rate limit, then confirm ?unmasked=1 STILL returns 403 BEFORE 429!
        for ($attempt = 0; $attempt < 10; $attempt++) {
            $this->actingAs($staff)->get('/admin/_export/customers')->assertOk();
        }
        $this->actingAs($staff)->getJson('/admin/_export/customers')->assertStatus(429);
        $this->actingAs($staff)->getJson('/admin/_export/customers?unmasked=1')->assertForbidden();

        // 10. Admin with canExportUnmasked: ?unmasked=invalid -> 422; ?unmasked=1 -> raw values + BOM + formula defusing!
        $badUnmasked = $this->actingAs($admin)->getJson('/admin/_export/customers?unmasked=invalid')->assertStatus(422);
        $badUnmasked->assertJsonPath('errors.unmasked.0', 'Tham số unmasked chỉ nhận 0, 1, true hoặc false.');

        $unmaskedCsv = (string) $this->actingAs($admin)->get('/admin/_export/customers?unmasked=1')->assertOk()->getContent();
        $this->assertTrue(str_starts_with($unmaskedCsv, CsvFormulaGuard::BOM));
        $this->assertStringContainsString(self::RAW_ID, $unmaskedCsv);
        $this->assertStringContainsString(self::RAW_PHONE, $unmaskedCsv);
        $this->assertStringContainsString("'=SUM(1,2)", $unmaskedCsv);

        // 11. GET /admin/_records/customers/{id} returns raw values for Edit form (guarded by canView + canUpdate).
        $recBody = (string) $this->actingAs($admin)
            ->getJson('/admin/_records/customers/'.$cust2->getKey())
            ->assertOk()
            ->getContent();
        JsonSchema::assert('Record', $recBody);
        $this->assertStringContainsString('001195009876', $recBody);
        $this->assertStringContainsString('+84987654321', $recBody);
    }

    public function test_write_paths_validate_and_normalize_vn_formats_without_echoing_raw_values(): void
    {
        $admin = self::makeUser(1, self::ADMIN_EMAIL);

        $this->registerPanel(
            Panel::make('admin')
                ->access(static fn (Authenticatable $u): bool => true)
                ->resource(VnHttpGroupResource::class)
                ->resource(VnHttpCustomerResource::class),
        );

        // 1. Invalid inputs return localized 422 and NEVER echo raw submitted secrets/PII.
        $badRes = $this->actingAs($admin)->postJson('/admin/_records/customers', [
            'name' => 'Khách lỗi',
            'phone' => '0123456789',
            'id_card' => '123456789',
            'tax_code' => '0100000050',
        ])->assertStatus(422);
        $badBody = (string) $badRes->getContent();
        $this->assertStringNotContainsString('0123456789', $badBody);
        $this->assertStringNotContainsString('123456789', $badBody);
        $this->assertStringNotContainsString('0100000050', $badBody);
        $badRes->assertJsonPath('errors.phone.0', 'Trường Điện thoại không phải số điện thoại Việt Nam hợp lệ.');
        $badRes->assertJsonPath('errors.id_card.0', 'Trường Số căn cước phải là số căn cước hợp lệ gồm 12 chữ số.');
        $badRes->assertJsonPath('errors.tax_code.0', 'Trường Mã số thuế không phải mã số thuế Việt Nam hợp lệ.');

        // 2. Messy formatted valid inputs normalize cleanly on POST _records.
        $createRes = $this->actingAs($admin)->postJson('/admin/_records/customers', [
            'name' => 'Công ty Ánh Dương',
            'phone' => '+84 90 123-4567',
            'id_card' => '032 201 001234',
            'tax_code' => ' 0100109106 - 001 ',
        ])->assertCreated();
        $createdKey = (string) $createRes->json('key');
        $saved = VnHttpCustomerModel::query()->findOrFail($createdKey);
        $this->assertSame('0901234567', $saved->phone);
        $this->assertSame('032201001234', $saved->id_card);
        $this->assertSame('0100109106-001', $saved->tax_code);

        // 3. Inline cell edit on non-masked `tax_code` normalizes and validates `vn_tax_code`.
        $badCell = $this->actingAs($admin)->patchJson('/admin/_records/customers/'.$createdKey.'/_cell', [
            'column' => 'tax_code',
            'value' => '0100109109',
        ])->assertStatus(422);
        $this->assertStringNotContainsString('0100109109', (string) $badCell->getContent());

        $this->actingAs($admin)->patchJson('/admin/_records/customers/'.$createdKey.'/_cell', [
            'column' => 'tax_code',
            'value' => '032 201 001234',
        ])->assertOk();
        $saved->refresh();
        $this->assertSame('032201001234', $saved->tax_code);

        // 4. CSV import normalizes valid rows and rejects invalid rows atomically.
        $csvContent = "Họ tên,Điện thoại,Mã số thuế\n"
            ."Lê Văn Cường,(098) 765-4321, 0101248141 \n";
        $file = UploadedFile::fake()->createWithContent('khach.csv', $csvContent);
        $this->actingAs($admin)->post('/admin/_import/customers', ['file' => $file])->assertOk();

        $imported = VnHttpCustomerModel::query()->where('name', 'Lê Văn Cường')->firstOrFail();
        $this->assertSame('0987654321', $imported->phone);
        $this->assertSame('0101248141', $imported->tax_code);
    }

    public function test_masked_column_drops_urls_leaking_raw_encoded_or_digits_only_values(): void
    {
        $admin = self::makeUser(1, self::ADMIN_EMAIL);

        $this->registerPanel(
            Panel::make('admin')
                ->access(static fn (Authenticatable $u): bool => true)
                ->resource(VnHttpLeakingUrlCustomerResource::class),
        );

        $rTel = VnHttpCustomerModel::query()->create(['name' => 'tel', 'phone' => '0901234567']);
        $rEnc = VnHttpCustomerModel::query()->create(['name' => 'enc', 'phone' => '0912345678']);
        $rRaw = VnHttpCustomerModel::query()->create(['name' => 'raw', 'phone' => '0987654321']);
        $rSafe = VnHttpCustomerModel::query()->create(['name' => 'safe', 'phone' => '0934567890']);

        $res = $this->actingAs($admin)->getJson('/admin/_rows/leak-url-customers')->assertOk();
        $body = (string) $res->getContent();
        foreach (['0901234567', '912345678', '0987654321', '0934567890'] as $secret) {
            $this->assertStringNotContainsString($secret, $body);
        }

        /** @var list<array<string, mixed>> $data */
        $data = $res->json('data');
        $byKey = [];
        foreach ($data as $row) {
            $byKey[(string) $row['_key']] = $row;
        }

        foreach ([
            [(string) $rTel->id, false],
            [(string) $rEnc->id, false],
            [(string) $rRaw->id, false],
            [(string) $rSafe->id, true],
        ] as [$id, $expectPhoneUrl]) {
            $row = $byKey[$id];
            $this->assertSame("/admin/leak-url-customers/{$id}", $row['_urls']['name'] ?? null);
            if ($expectPhoneUrl) {
                $this->assertSame("/admin/leak-url-customers/{$id}", $row['_urls']['phone'] ?? null);
            } else {
                $this->assertArrayNotHasKey('phone', $row['_urls'] ?? []);
            }
        }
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

final class VnHttpGroupModel extends Model
{
    protected $table = 'vn_http_groups';

    protected $guarded = [];
}

final class VnHttpCustomerModel extends Model
{
    protected $table = 'vn_http_customers';

    protected $guarded = [];
}

final class VnHttpOpenPolicy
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

final class VnHttpLeakingUrlCustomerResource extends Resource
{
    protected static string $model = VnHttpCustomerModel::class;

    protected static ?string $slug = 'leak-url-customers';

    protected static ?string $policy = VnHttpOpenPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return VnHttpCustomerModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(
                TextColumn::make('name')
                    ->label('Tên')
                    ->url(static fn (VnHttpCustomerModel $m): string => "/admin/leak-url-customers/{$m->id}"),
            )
            ->column(
                TextColumn::make('phone')
                    ->label('Điện thoại')
                    ->maskVnPhone()
                    ->url(static fn (VnHttpCustomerModel $m): string => match ($m->name) {
                        'tel' => "tel:{$m->phone}",
                        'enc' => '/admin/call?to=%2B84'.ltrim((string) $m->phone, '0'),
                        'raw' => "/admin/lookup/{$m->phone}",
                        default => "/admin/leak-url-customers/{$m->id}",
                    }),
            );
    }
}

final class VnHttpGroupResource extends Resource
{
    protected static string $model = VnHttpGroupModel::class;

    protected static ?string $policy = VnHttpOpenPolicy::class;

    protected static ?string $slug = 'groups';

    /** @return Builder<Model> */
    public static function query(Authenticatable $user): Builder
    {
        return VnHttpGroupModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name'))->viewAction();
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist->entry(TextEntry::make('name'));
    }

    /** @return list<RelationManager> */
    public static function relations(): array
    {
        return [
            HasManyRelation::make('customers', VnHttpCustomerResource::class, 'group_id'),
        ];
    }
}

final class VnHttpCustomerResource extends Resource
{
    protected static string $model = VnHttpCustomerModel::class;

    protected static ?string $policy = VnHttpOpenPolicy::class;

    protected static ?string $slug = 'customers';

    /** @return Builder<Model> */
    public static function query(Authenticatable $user): Builder
    {
        return VnHttpCustomerModel::query();
    }

    /** @return list<string> */
    public static function globallySearchableColumns(): array
    {
        return ['name', 'phone'];
    }

    public static function globalSearchSubtitle(Model $record): ?string
    {
        $phone = (string) ($record->getAttribute('phone') ?? '');

        return $phone !== '' ? "SĐT: {$phone}" : null;
    }

    public static function table(Table $table): Table
    {
        return $table
            ->columns([
                TextColumn::make('name')->label('Họ tên')->description('phone')->searchable()->sortable(),
                TextColumn::make('phone')->label('Điện thoại')->mono()->maskVnPhone()->searchable(),
                TextColumn::make('id_card')->label('Số căn cước')->mono()->maskVnId(),
                TextColumn::make('tax_code')->label('Mã số thuế')->mono()->editable(),
                TextColumn::make('note')->label('Ghi chú'),
            ])
            ->exportCsv(
                CsvExport::make()
                    ->filename('khach-hang.csv')
                    ->canExport(static fn (Authenticatable $u): bool => true)
                    ->canExportUnmasked(static fn (Authenticatable $u): bool => (string) ($u->email ?? '') === MaskedCsvExportTest::ADMIN_EMAIL),
            )
            ->importCsv(
                CsvImport::make()
                    ->column('name', 'Họ tên', true)
                    ->column('phone', 'Điện thoại')
                    ->column('tax_code', 'Mã số thuế')
                    ->canImport(static fn (Authenticatable $u): bool => true),
            );
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('name')->label('Họ tên')->required())
            ->field(TextInput::make('phone')->label('Điện thoại')->vnPhone())
            ->field(TextInput::make('id_card')->label('Số căn cước')->vnIdCard())
            ->field(TextInput::make('tax_code')->label('Mã số thuế')->vnTaxCode())
            ->field(TextInput::make('note')->label('Ghi chú'));
    }
}
