<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Data;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Auth\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Forms\Components\MoneyInput;
use Tinoleaf\Forms\Components\MultiSelect;
use Tinoleaf\Forms\Components\NumberInput;
use Tinoleaf\Forms\Components\TagsInput;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Infolists\Entries\MoneyEntry;
use Tinoleaf\Infolists\Entries\NumberEntry;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Support\Values;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\NumberColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\CsvExport;
use Tinoleaf\Tables\CsvImport;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

final class ProtocolBoundsTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Schema::dropIfExists('pb_items');
        Schema::create('pb_items', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->bigInteger('price');
            $table->bigInteger('adjustment')->nullable();
            $table->bigInteger('stock')->default(0);
            $table->longText('tags')->nullable();
            $table->longText('channels')->nullable();
        });

        $panel = Panel::make('admin')
            ->path('/admin')
            ->access(static fn (): bool => true)
            ->resource(PbItemResource::class);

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

    public function test_writes_enforce_safe_integer_and_string_list_bounds_with_vietnamese_messages(): void
    {
        $admin = self::makeAdmin();

        // Exact boundary values (±(2^53 - 1) and 100 tags) succeed.
        $hundredTags = array_map(static fn (int $i): string => "tag-{$i}", range(1, 100));
        $ok = $this->actingAs($admin)->postJson('/admin/_records/items', [
            'name' => 'Biên hợp lệ',
            'price' => Values::MAX_SAFE_INTEGER,
            'adjustment' => -Values::MAX_SAFE_INTEGER,
            'stock' => Values::MAX_SAFE_INTEGER,
            'tags' => $hundredTags,
            'channels' => ['web'],
        ]);
        $ok->assertStatus(201);
        JsonSchema::assert('Saved', (string) $ok->getContent());

        // Above 2^53 - 1 on MoneyInput & integer NumberInput, below -(2^53 - 1), and > 100 items -> 422.
        $tooManyTags = array_map(static fn (int $i): string => "tag-{$i}", range(1, 101));
        $bad = $this->actingAs($admin)->postJson('/admin/_records/items', [
            'name' => 'Vượt trần',
            'price' => Values::MAX_SAFE_INTEGER + 1,
            'adjustment' => -Values::MAX_SAFE_INTEGER - 1,
            'stock' => Values::MAX_SAFE_INTEGER + 1,
            'tags' => $tooManyTags,
            'channels' => $tooManyTags,
        ]);
        $bad->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $bad->getContent());
        $this->assertSame(['Giá bán không được lớn hơn 9007199254740991.'], $bad->json('errors.price'));
        $this->assertSame(['Điều chỉnh phải lớn hơn hoặc bằng -9007199254740991.'], $bad->json('errors.adjustment'));
        $this->assertSame(['Tồn kho không được lớn hơn 9007199254740991.'], $bad->json('errors.stock'));
        $this->assertSame(['Thẻ có tối đa 100 mục.'], $bad->json('errors.tags'));
        $this->assertSame(['Kênh bán có tối đa 100 mục.'], $bad->json('errors.channels'));

        // Non-string array element and PATCH overflow also return 422 with Vietnamese messages.
        $savedKey = (string) $ok->json('key');
        $badPatch = $this->actingAs($admin)->patchJson('/admin/_records/items/'.$savedKey, [
            'price' => Values::MAX_SAFE_INTEGER + 1,
            'stock' => -Values::MAX_SAFE_INTEGER - 1,
            'tags' => ['ok', 123],
        ]);
        $badPatch->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $badPatch->getContent());
        $this->assertSame(['Giá bán không được lớn hơn 9007199254740991.'], $badPatch->json('errors.price'));
        $this->assertSame(['Tồn kho phải lớn hơn hoặc bằng -9007199254740991.'], $badPatch->json('errors.stock'));
        $this->assertSame(['Thẻ phải là chuỗi ký tự.'], $badPatch->json('errors')['tags.1'] ?? null);

        // CSV import also rejects MoneyInput values exceeding 2^53 - 1 with 422.
        $csvContent = "name,price,stock\nBánh vượt trần,9007199254740992,9007199254740992\n";
        $csvFile = UploadedFile::fake()->createWithContent('items.csv', $csvContent);
        $importRes = $this->actingAs($admin)->post('/admin/_import/items', ['file' => $csvFile], [
            'Accept' => 'application/json',
        ]);
        $importRes->assertStatus(422);
        $this->assertSame(
            ['Giá bán không được lớn hơn 9007199254740991.'],
            $importRes->json('row_errors.0.errors.price'),
        );
        $this->assertSame(
            ['Tồn kho không được lớn hơn 9007199254740991.'],
            $importRes->json('row_errors.0.errors.stock'),
        );
    }

    public function test_legacy_out_of_range_database_values_do_not_500_on_rows_records_infolist_or_export(): void
    {
        $admin = self::makeAdmin();
        $legacyPrice = 9_007_199_254_740_993; // 2^53 + 1
        $legacyAdj = -9_007_199_254_740_993;
        $legacyTags = array_map(static fn (int $i): string => "legacy-{$i}", range(1, 105));

        $id = DB::table('pb_items')->insertGetId([
            'name' => 'Dữ liệu cũ vượt trần',
            'price' => $legacyPrice,
            'adjustment' => $legacyAdj,
            'stock' => $legacyPrice,
            'tags' => json_encode($legacyTags, JSON_THROW_ON_ERROR),
            'channels' => json_encode(array_fill(0, 105, 'web'), JSON_THROW_ON_ERROR),
        ]);
        $key = (string) $id;

        // 1. GET _rows
        $rowsRes = $this->actingAs($admin)->getJson('/admin/_rows/items');
        $rowsRes->assertOk();
        $rowsBody = (string) $rowsRes->getContent();
        JsonSchema::assert('Rows', $rowsBody);
        $this->assertStringContainsString('9007199254740993', $rowsBody);

        // 2. GET _records/{key}
        $recRes = $this->actingAs($admin)->getJson('/admin/_records/items/'.$key);
        $recRes->assertOk();
        $recBody = (string) $recRes->getContent();
        JsonSchema::assert('Record', $recBody);
        $this->assertStringContainsString('"price":9007199254740993', $recBody);
        $this->assertStringContainsString('"adjustment":-9007199254740993', $recBody);
        $this->assertCount(105, $recRes->json('data.tags'));

        // 3. GET _infolist/{key}
        $infoRes = $this->actingAs($admin)->getJson('/admin/_infolist/items/'.$key);
        $infoRes->assertOk();
        $infoBody = (string) $infoRes->getContent();
        JsonSchema::assert('InfolistRecord', $infoBody);
        $this->assertStringContainsString('"price":9007199254740993', $infoBody);
        $this->assertStringContainsString('"adjustment":-9007199254740993', $infoBody);

        // 4. GET _export
        $exportRes = $this->actingAs($admin)->get('/admin/_export/items');
        $exportRes->assertOk();
        $this->assertStringContainsString('9007199254740993', (string) $exportRes->getContent());

        // 5. PATCH _records/{key} updating an unrelated field does not 500 when building heldState.
        $patchRes = $this->actingAs($admin)->patchJson('/admin/_records/items/'.$key, [
            'name' => 'Đã đổi tên',
        ]);
        $patchRes->assertOk();
    }

    private static function makeAdmin(): User
    {
        $user = new User;
        $user->forceFill(['id' => 1, 'name' => 'Admin', 'email' => 'admin@example.vn']);

        return $user;
    }
}

final class PbItemModel extends Model
{
    protected $table = 'pb_items';

    public $timestamps = false;

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'price' => 'integer',
            'adjustment' => 'integer',
            'stock' => 'integer',
            'tags' => 'array',
            'channels' => 'array',
        ];
    }
}

final class PbItemPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return true;
    }

    public function view(Authenticatable $user, PbItemModel $record): bool
    {
        return true;
    }

    public function create(Authenticatable $user): bool
    {
        return true;
    }

    public function update(Authenticatable $user, PbItemModel $record): bool
    {
        return true;
    }

    public function delete(Authenticatable $user, PbItemModel $record): bool
    {
        return true;
    }
}

final class PbItemResource extends Resource
{
    protected static string $model = PbItemModel::class;

    protected static ?string $policy = PbItemPolicy::class;

    protected static ?string $slug = 'items';

    protected static Icon $icon = Icon::Cube;

    protected static string $label = 'mặt hàng';

    protected static string $pluralLabel = 'Mặt hàng';

    public static function query(Authenticatable $user): Builder
    {
        return PbItemModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('name')->label('Tên'))
            ->column(MoneyColumn::make('price')->label('Giá bán'))
            ->column(MoneyColumn::make('adjustment')->label('Điều chỉnh'))
            ->column(NumberColumn::make('stock')->label('Tồn kho'))
            ->viewAction()
            ->editAction()
            ->exportCsv(CsvExport::make()->filename('items.csv')->canExport(static fn (): bool => true))
            ->importCsv(
                CsvImport::make()
                    ->canImport(static fn (): bool => true)
                    ->column('name', 'Tên', true)
                    ->column('price', 'Giá bán', true)
                    ->column('stock', 'Tồn kho', false),
            );
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('name')->label('Tên')->required())
            ->field(MoneyInput::make('price')->label('Giá bán')->required())
            ->field(MoneyInput::make('adjustment')->label('Điều chỉnh')->min(-PHP_INT_MAX))
            ->field(NumberInput::make('stock')->label('Tồn kho'))
            ->field(TagsInput::make('tags')->label('Thẻ'))
            ->field(MultiSelect::make('channels')->label('Kênh bán')->option('web', 'Web')->option('pos', 'POS'));
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist
            ->entry(TextEntry::make('name')->label('Tên'))
            ->entry(MoneyEntry::make('price')->label('Giá bán'))
            ->entry(MoneyEntry::make('adjustment')->label('Điều chỉnh'))
            ->entry(NumberEntry::make('stock')->label('Tồn kho'));
    }

    public static function rules(?Model $record = null): array
    {
        // Intentionally omits max bounds on `price` and omits rules on `adjustment`, `stock`, `tags`, `channels`.
        return [
            'name' => ['required', 'string', 'max:255'],
            'price' => ['required', 'integer', 'min:0'],
        ];
    }
}
