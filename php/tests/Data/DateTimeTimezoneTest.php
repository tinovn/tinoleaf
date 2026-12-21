<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Data;

use Carbon\CarbonImmutable;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Auth\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Forms\Components\DateTimePicker;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Infolists\Entries\DateEntry;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Support\Values;
use Tinoleaf\Tables\Columns\DateColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\CsvExport;
use Tinoleaf\Tables\CsvImport;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

final class DateTimeTimezoneTest extends TestCase
{
    private string $previousPhpTimezone = 'UTC';

    private string $previousAppTimezone = 'UTC';

    protected function setUp(): void
    {
        parent::setUp();

        $this->previousPhpTimezone = date_default_timezone_get();
        $this->previousAppTimezone = (string) config('app.timezone', 'UTC');

        Schema::dropIfExists('dt_tz_events');
        Schema::create('dt_tz_events', static function ($table): void {
            $table->id();
            $table->string('code');
            $table->dateTime('placed_at');
            $table->dateTime('shipped_at')->nullable();
        });

        $panel = Panel::make('admin')
            ->path('/admin')
            ->timezone('Asia/Ho_Chi_Minh')
            ->access(static fn (): bool => true)
            ->resource(DtTzEventResource::class);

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

    protected function tearDown(): void
    {
        config(['app.timezone' => $this->previousAppTimezone]);
        date_default_timezone_set($this->previousPhpTimezone);

        parent::tearDown();
    }

    public function test_utc_app_timezone_preserves_instant_for_cast_and_uncast_columns(): void
    {
        config(['app.timezone' => 'UTC']);
        date_default_timezone_set('UTC');

        $admin = self::makeAdmin();
        $wantUtc = CarbonImmutable::parse('2026-12-21T06:00:00Z');

        $created = $this->actingAs($admin)->postJson('/admin/_records/events', [
            'code' => 'EV-UTC-1',
            'placed_at' => '2026-12-21T13:00:00+07:00',
            'shipped_at' => '2026-12-21T01:00:00-05:00',
        ]);
        $created->assertStatus(201);
        $key = (string) $created->json('key');

        $rawRow = DB::table('dt_tz_events')->where('id', (int) $key)->first();
        $this->assertNotNull($rawRow);
        $this->assertSame('2026-12-21 06:00:00', (string) $rawRow->placed_at);
        $this->assertSame('2026-12-21 06:00:00', (string) $rawRow->shipped_at);
        $this->assertSame('2026-12-21T06:00:00Z', Values::datetime('2026-12-21 06:00:00'));

        $this->assertAllReadEndpointsMatchInstant($admin, $key, $wantUtc, '2026-12-21T06:00:00Z');

        // Re-submitting +07:00 on PATCH must not accumulate +7h drift.
        $this->actingAs($admin)->patchJson('/admin/_records/events/'.$key, [
            'placed_at' => '2026-12-21T13:00:00+07:00',
            'shipped_at' => '2026-12-21T13:00:00+07:00',
        ])->assertOk();

        $this->assertAllReadEndpointsMatchInstant($admin, $key, $wantUtc, '2026-12-21T06:00:00Z');
    }

    public function test_ho_chi_minh_app_timezone_with_foreign_client_offsets_across_write_csv_and_read(): void
    {
        config(['app.timezone' => 'Asia/Ho_Chi_Minh']);
        date_default_timezone_set('Asia/Ho_Chi_Minh');

        $admin = self::makeAdmin();
        $wantUtc = CarbonImmutable::parse('2026-12-21T06:00:00Z');

        // Client submits +02:00 and -05:00 offsets representing 2026-12-21T06:00:00Z (13:00:00+07:00).
        $created = $this->actingAs($admin)->postJson('/admin/_records/events', [
            'code' => 'EV-HCM-1',
            'placed_at' => '2026-12-21T08:00:00+02:00',
            'shipped_at' => '2026-12-21T01:00:00-05:00',
        ]);
        $created->assertStatus(201);
        $key = (string) $created->json('key');

        $rawRow = DB::table('dt_tz_events')->where('id', (int) $key)->first();
        $this->assertNotNull($rawRow);
        $this->assertSame('2026-12-21 13:00:00', (string) $rawRow->placed_at);
        $this->assertSame('2026-12-21 13:00:00', (string) $rawRow->shipped_at);
        $this->assertSame('2026-12-21T13:00:00+07:00', Values::datetime('2026-12-21 13:00:00'));

        $eloquent = DtTzEventModel::query()->findOrFail((int) $key);
        $this->assertTrue($eloquent->placed_at->utc()->equalTo($wantUtc));

        $this->assertAllReadEndpointsMatchInstant($admin, $key, $wantUtc, '2026-12-21T13:00:00+07:00');

        // CSV import with +02:00 offset also stores in app.timezone without drift.
        $csv = "code,placed_at,shipped_at\nEV-CSV-1,2026-12-21T08:00:00+02:00,2026-12-21T06:00:00Z\n";
        $file = UploadedFile::fake()->createWithContent('events.csv', $csv);
        $importRes = $this->actingAs($admin)->post('/admin/_import/events', ['file' => $file], [
            'Accept' => 'application/json',
        ]);
        $importRes->assertOk();

        $csvModel = DtTzEventModel::query()->where('code', 'EV-CSV-1')->firstOrFail();
        $this->assertAllReadEndpointsMatchInstant(
            $admin,
            (string) $csvModel->getKey(),
            $wantUtc,
            '2026-12-21T13:00:00+07:00',
        );
    }

    private function assertAllReadEndpointsMatchInstant(
        User $admin,
        string $key,
        CarbonImmutable $wantUtc,
        string $wantFormatted,
    ): void {
        $recRes = $this->actingAs($admin)->getJson('/admin/_records/events/'.$key);
        $recRes->assertOk();
        JsonSchema::assert('Record', (string) $recRes->getContent());
        $this->assertSame($wantFormatted, $recRes->json('data.placed_at'));
        $this->assertSame($wantFormatted, $recRes->json('data.shipped_at'));
        $this->assertTrue(CarbonImmutable::parse((string) $recRes->json('data.placed_at'))->utc()->equalTo($wantUtc));
        $this->assertTrue(CarbonImmutable::parse((string) $recRes->json('data.shipped_at'))->utc()->equalTo($wantUtc));

        $infoRes = $this->actingAs($admin)->getJson('/admin/_infolist/events/'.$key);
        $infoRes->assertOk();
        JsonSchema::assert('InfolistRecord', (string) $infoRes->getContent());
        $this->assertSame($wantFormatted, $infoRes->json('data.placed_at'));
        $this->assertSame($wantFormatted, $infoRes->json('data.shipped_at'));

        $rowsRes = $this->actingAs($admin)->getJson('/admin/_rows/events');
        $rowsRes->assertOk();
        JsonSchema::assert('Rows', (string) $rowsRes->getContent());
        /** @var list<array<string, mixed>> $rows */
        $rows = $rowsRes->json('data');
        $matched = null;
        foreach ($rows as $row) {
            if (($row['_key'] ?? null) === $key) {
                $matched = $row;
                break;
            }
        }
        $this->assertNotNull($matched);
        $this->assertSame($wantFormatted, $matched['placed_at'] ?? null);
        $this->assertSame($wantFormatted, $matched['shipped_at'] ?? null);

        $exportRes = $this->actingAs($admin)->get('/admin/_export/events?ids[]='.$key);
        $exportRes->assertOk();
        $this->assertStringContainsString($wantFormatted, (string) $exportRes->getContent());
    }

    private static function makeAdmin(): User
    {
        $user = new User;
        $user->forceFill(['id' => 1, 'name' => 'Admin', 'email' => 'admin@example.vn']);

        return $user;
    }
}

/**
 * @property Carbon $placed_at
 * @property string|null $shipped_at
 */
final class DtTzEventModel extends Model
{
    protected $table = 'dt_tz_events';

    public $timestamps = false;

    protected $guarded = [];

    protected function casts(): array
    {
        // `placed_at` uses Eloquent's datetime cast; `shipped_at` is intentionally uncast raw string.
        return [
            'placed_at' => 'datetime',
        ];
    }
}

final class DtTzEventPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return true;
    }

    public function view(Authenticatable $user, DtTzEventModel $record): bool
    {
        return true;
    }

    public function create(Authenticatable $user): bool
    {
        return true;
    }

    public function update(Authenticatable $user, DtTzEventModel $record): bool
    {
        return true;
    }

    public function delete(Authenticatable $user, DtTzEventModel $record): bool
    {
        return true;
    }
}

final class DtTzEventResource extends Resource
{
    protected static string $model = DtTzEventModel::class;

    protected static ?string $policy = DtTzEventPolicy::class;

    protected static ?string $slug = 'events';

    protected static Icon $icon = Icon::Clock;

    protected static string $label = 'sự kiện';

    protected static string $pluralLabel = 'Sự kiện';

    public static function query(Authenticatable $user): Builder
    {
        return DtTzEventModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('code')->label('Mã'))
            ->column(DateColumn::make('placed_at')->label('Đặt lúc')->datetime())
            ->column(DateColumn::make('shipped_at')->label('Giao lúc')->datetime())
            ->viewAction()
            ->editAction()
            ->exportCsv(CsvExport::make()->filename('events.csv')->canExport(static fn (): bool => true))
            ->importCsv(
                CsvImport::make()
                    ->canImport(static fn (): bool => true)
                    ->column('code', 'Mã', true)
                    ->column('placed_at', 'Đặt lúc', true)
                    ->column('shipped_at', 'Giao lúc', false),
            );
    }

    public static function form(Form $form): Form
    {
        return $form
            ->field(TextInput::make('code')->label('Mã')->required())
            ->field(DateTimePicker::make('placed_at')->label('Đặt lúc')->required())
            ->field(DateTimePicker::make('shipped_at')->label('Giao lúc'));
    }

    public static function infolist(Infolist $infolist): Infolist
    {
        return $infolist
            ->entry(TextEntry::make('code')->label('Mã'))
            ->entry(DateEntry::make('placed_at')->label('Đặt lúc')->datetime())
            ->entry(DateEntry::make('shipped_at')->label('Giao lúc')->datetime());
    }

    public static function rules(?Model $record = null): array
    {
        return [
            'code' => ['required', 'string', 'max:64'],
            'placed_at' => ['required', 'date'],
            'shipped_at' => ['nullable', 'date'],
        ];
    }
}
