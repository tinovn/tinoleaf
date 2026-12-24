<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Tables;

use Carbon\CarbonImmutable;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Exceptions\PanelConfigurationException;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Resource;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\Json;
use Tinoleaf\Tables\Columns\BadgeColumn;
use Tinoleaf\Tables\Columns\DateColumn;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\NumberColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Columns\ToggleColumn;
use Tinoleaf\Tables\CsvExport;
use Tinoleaf\Tables\CsvFormulaGuard;
use Tinoleaf\Tables\Filters\AdvancedFilterField;
use Tinoleaf\Tables\Filters\DateRangeFilter;
use Tinoleaf\Tables\Filters\SelectFilter;
use Tinoleaf\Tables\Filters\TernaryFilter;
use Tinoleaf\Tables\SortDirection;
use Tinoleaf\Tables\Table;
use Tinoleaf\Tests\Schema\JsonTreeAssert;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;

/**
 * Phase 04 (`v1.15`): `DateRangeFilter` and sentence-based `FilterQuery` (`?rules=`) across
 * SQLite, PostgreSQL 18, and MySQL 8.4.
 */
final class AdvancedFiltersTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        Schema::dropIfExists('af_orders');
        Schema::dropIfExists('af_customers');
        Schema::dropIfExists('af_plain_categories');

        Schema::create('af_customers', static function ($table): void {
            $table->id();
            $table->string('name');
            $table->string('branch')->default('HCM');
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('af_orders', static function ($table): void {
            $table->id();
            $table->string('code');
            $table->string('branch')->default('HCM');
            $table->unsignedBigInteger('customer_id')->nullable();
            $table->string('status')->default('new');
            $table->bigInteger('total')->nullable();
            $table->integer('items_count')->nullable();
            $table->boolean('is_priority')->default(false);
            $table->timestamp('placed_at');
            $table->date('delivery_date')->nullable();
            $table->text('note')->nullable();
            $table->string('internal_secret')->nullable();
            $table->string('hidden_code')->nullable();
            $table->softDeletes();
            $table->timestamps();
        });

        Schema::create('af_plain_categories', static function ($table): void {
            $table->id();
            $table->string('name');
        });

        $panel = Panel::make('admin')
            ->path('/admin')
            ->timezone('Asia/Ho_Chi_Minh')
            ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false))
            ->resources([
                AfOrderResource::class,
                AfCustomerResource::class,
                AfPlainCategoryResource::class,
            ]);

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

    public function test_all_kinds_fixture_filters_and_advanced_filters_match_contract(): void
    {
        $raw = (string) file_get_contents(JsonSchema::schemaDirectory().'/fixtures/page.all-kinds.json');
        /** @var array<string, mixed> $fixture */
        $fixture = json_decode($raw, true);
        /** @var array<string, mixed> $wantTable */
        $wantTable = $fixture['table'];

        $table = Table::make()
            ->column(TextColumn::make('title'))
            ->filter(
                SelectFilter::make('state')
                    ->option('on', 'On')
                    ->option('off', 'Off')
                    ->chips()
                    ->default('on'),
            )
            ->filter(SelectFilter::make('owner_id')->relationship(AfCustomerModel::class, 'name'))
            ->filter(TernaryFilter::make('enabled')->default(false))
            ->filter(
                DateRangeFilter::make('due_on')
                    ->label('Due range')
                    ->defaultRange('2026-12-01', '2026-12-31')
                    ->minDate('2026-01-01')
                    ->maxDate('2027-12-31')
                    ->presets(),
            )
            ->advancedFilters([
                AdvancedFilterField::text('title'),
                AdvancedFilterField::money('amount', 'USD'),
                AdvancedFilterField::select('state')->options(['on' => 'On', 'off' => 'Off']),
                AdvancedFilterField::boolean('enabled'),
            ]);

        $table->validate();
        $schema = $table->toSchema();
        $encoded = Json::encode($schema);
        JsonSchema::assert('Table', $encoded);

        /** @var array<string, mixed> $decoded */
        $decoded = json_decode($encoded, true);
        JsonTreeAssert::assertSameJson(
            $this,
            json_encode($wantTable['filters'], JSON_THROW_ON_ERROR),
            json_encode($decoded['filters'], JSON_THROW_ON_ERROR),
            'all-kinds filters mismatch',
        );
        JsonTreeAssert::assertSameJson(
            $this,
            json_encode($wantTable['advanced_filters'], JSON_THROW_ON_ERROR),
            json_encode($decoded['advanced_filters'], JSON_THROW_ON_ERROR),
            'all-kinds advanced_filters mismatch',
        );
    }

    public function test_panel_check_validates_date_range_bounds_and_advanced_filter_security(): void
    {
        $assertCheckFails = function (string $resourceClass, string $needle): void {
            try {
                Panel::make('check-panel')
                    ->path('/check')
                    ->access(static fn (): bool => true)
                    ->resource($resourceClass)
                    ->check();
                $this->fail("Expected Panel::check() to fail with '{$needle}'.");
            } catch (PanelConfigurationException $e) {
                $this->assertStringContainsString($needle, $e->getMessage());
            }
        };

        $assertCheckFails(AfBadRangeResource::class, 'default_from');
        $assertCheckFails(AfBadFebResource::class, '2026-02-30');
        $assertCheckFails(AfSensitiveAdvResource::class, 'sensitive');
        $assertCheckFails(AfHiddenAdvResource::class, 'hidden_code');
    }

    public function test_schema_exposes_v1_15_filters_and_gates_belongs_to_for_unauthorized_users(): void
    {
        [$admin, , $viewer] = $this->users();

        $adminRes = $this->actingAs($admin)->getJson('/admin/_schema?page=adv-orders');
        $adminRes->assertOk();
        JsonSchema::assert('Page', (string) $adminRes->getContent());

        /** @var list<array<string, mixed>> $advFields */
        $advFields = $adminRes->json('table.advanced_filters');
        $names = array_map(static fn (array $f): string => (string) $f['name'], $advFields);
        $this->assertSame([
            'code',
            'customer_id',
            'items_count',
            'total',
            'status',
            'is_priority',
            'placed_at',
            'delivery_date',
            'note',
        ], $names);

        $totalSpec = null;
        foreach ($advFields as $spec) {
            if ($spec['name'] === 'total') {
                $totalSpec = $spec;
                break;
            }
        }
        $this->assertNotNull($totalSpec);
        $this->assertSame('Tổng tiền', $totalSpec['label']);
        $this->assertSame('money', $totalSpec['kind']);
        $this->assertSame('VND', $totalSpec['currency']);

        // viewer cannot view AfCustomerResource: customer_id must be omitted from _schema.
        $viewerRes = $this->actingAs($viewer)->getJson('/admin/_schema?page=adv-orders');
        $viewerRes->assertOk();
        JsonSchema::assert('Page', (string) $viewerRes->getContent());
        /** @var list<array<string, mixed>> $viewerFields */
        $viewerFields = $viewerRes->json('table.advanced_filters');
        $viewerNames = array_map(static fn (array $f): string => (string) $f['name'], $viewerFields);
        $this->assertNotContains('customer_id', $viewerNames);
    }

    public function test_date_range_filter_honors_panel_timezone_midnight_boundaries_and_open_ranges(): void
    {
        [$admin] = $this->users();

        AfOrderModel::create([
            'code' => 'O-NOV30-END',
            'branch' => 'HCM',
            'status' => 'new',
            'is_priority' => false,
            'placed_at' => $this->tsHcm(2026, 11, 30, 23, 59, 59),
            'delivery_date' => '2026-12-01',
        ]);
        AfOrderModel::create([
            'code' => 'O-DEC01-START',
            'branch' => 'HCM',
            'status' => 'new',
            'is_priority' => false,
            'placed_at' => $this->tsHcm(2026, 12, 1, 0, 0, 0),
            'delivery_date' => '2026-12-02',
        ]);
        AfOrderModel::create([
            'code' => 'O-DEC02-END',
            'branch' => 'HCM',
            'status' => 'new',
            'is_priority' => false,
            'placed_at' => $this->tsHcm(2026, 12, 2, 23, 59, 59),
            'delivery_date' => '2026-12-05',
        ]);
        AfOrderModel::create([
            'code' => 'O-DEC03-START',
            'branch' => 'HCM',
            'status' => 'new',
            'is_priority' => false,
            'placed_at' => $this->tsHcm(2026, 12, 3, 0, 0, 0),
            'delivery_date' => null,
        ]);

        $this->assertSame(
            ['O-DEC01-START', 'O-DEC02-END'],
            $this->rowCodes($admin, 'filter[placed_at]=2026-12-01..2026-12-02'),
        );
        $this->assertSame(
            ['O-DEC01-START', 'O-DEC02-END'],
            $this->exportCodes($admin, 'filter[placed_at]=2026-12-01..2026-12-02'),
        );
        $this->assertSame(
            ['O-DEC02-END', 'O-DEC03-START'],
            $this->rowCodes($admin, 'filter[placed_at]=2026-12-02..'),
        );
        $this->assertSame(
            ['O-DEC01-START', 'O-NOV30-END'],
            $this->rowCodes($admin, 'filter[placed_at]=..2026-12-01'),
        );

        $this->assertCount(4, $this->rowCodes($admin, 'filter[placed_at]='));
        $this->assertCount(4, $this->rowCodes($admin, 'filter[placed_at]=..'));

        $this->assertSame(
            ['O-DEC01-START', 'O-NOV30-END'],
            $this->rowCodes($admin, 'filter[delivery_date]=2026-12-01..2026-12-02'),
        );

        foreach ([
            'filter[placed_at]=2026-12-05..2026-12-01',
            'filter[placed_at]=2026-02-30..2026-03-01',
            'filter[placed_at]=2026-12-01',
            'filter[placed_at]=not-a-date..2026-12-01',
        ] as $bad) {
            $res = $this->actingAs($admin)->getJson('/admin/_rows/adv-orders?'.$bad);
            $res->assertStatus(422);
            /** @var array<string, mixed> $errors */
            $errors = $res->json('errors');
            $this->assertArrayHasKey('filter.placed_at', $errors, $bad);
        }

        $outOfBounds = $this->actingAs($admin)->getJson('/admin/_rows/adv-orders?filter[delivery_date]=2025-12-31..2026-01-10');
        $outOfBounds->assertStatus(422);
        /** @var array<string, mixed> $boundsErrors */
        $boundsErrors = $outOfBounds->json('errors');
        $this->assertArrayHasKey('filter.delivery_date', $boundsErrors);
    }

    public function test_filter_query_evaluates_all_and_any_rules_and_matches_csv_export(): void
    {
        [$admin] = $this->users();

        $mai = AfCustomerModel::create(['name' => 'Đặng Thị Mai', 'branch' => 'HCM']);
        $an = AfCustomerModel::create(['name' => 'Nguyễn Văn An', 'branch' => 'HCM']);
        $trashedCust = AfCustomerModel::create([
            'name' => 'Khách đã xóa',
            'branch' => 'HCM',
            'deleted_at' => CarbonImmutable::now('UTC'),
        ]);

        AfOrderModel::create([
            'code' => 'ORD-1',
            'branch' => 'HCM',
            'customer_id' => $mai->id,
            'status' => 'new',
            'total' => 550_000,
            'items_count' => 3,
            'is_priority' => true,
            'placed_at' => $this->tsHcm(2026, 12, 10, 9, 30, 0),
            'delivery_date' => '2026-12-11',
            'note' => 'Giao gấp buổi sáng',
        ]);
        AfOrderModel::create([
            'code' => 'ORD-2',
            'branch' => 'HCM',
            'customer_id' => $an->id,
            'status' => 'paid',
            'total' => 250_000,
            'items_count' => 1,
            'is_priority' => false,
            'placed_at' => $this->tsHcm(2026, 12, 12, 22, 15, 0),
            'delivery_date' => null,
            'note' => '',
        ]);
        AfOrderModel::create([
            'code' => 'ORD-3',
            'branch' => 'HCM',
            'customer_id' => $trashedCust->id,
            'status' => 'ship',
            'total' => null,
            'items_count' => null,
            'is_priority' => false,
            'placed_at' => $this->tsHcm(2026, 12, 15, 14, 0, 0),
            'delivery_date' => null,
            'note' => null,
        ]);

        $allRules = json_encode([
            'match' => 'all',
            'rules' => [
                ['field' => 'total', 'op' => 'between', 'value' => 200_000, 'value_to' => 600_000],
                ['field' => 'note', 'op' => 'contains', 'value' => 'giao gap'],
                ['field' => 'customer_id', 'op' => 'contains', 'value' => 'dang thi'],
                ['field' => 'is_priority', 'op' => 'eq', 'value' => true],
            ],
        ], JSON_THROW_ON_ERROR);
        $qAll = 'rules='.rawurlencode($allRules);
        $this->assertSame(['ORD-1'], $this->rowCodes($admin, $qAll));
        $this->assertSame(['ORD-1'], $this->exportCodes($admin, $qAll));

        // is_empty on text catches both "" (ORD-2) and NULL (ORD-3).
        $emptyNote = json_encode([
            'match' => 'all',
            'rules' => [['field' => 'note', 'op' => 'is_empty']],
        ], JSON_THROW_ON_ERROR);
        $this->assertSame(['ORD-2', 'ORD-3'], $this->rowCodes($admin, 'rules='.rawurlencode($emptyNote)));

        // is_empty on money, number, date, and belongs_to (safe on PostgreSQL 18: no `= ''` on integer/date).
        foreach (['total', 'items_count', 'customer_id'] as $field) {
            $payload = json_encode([
                'match' => 'all',
                'rules' => [['field' => $field, 'op' => 'is_empty']],
            ], JSON_THROW_ON_ERROR);
            $this->assertSame(['ORD-3'], $this->rowCodes($admin, 'rules='.rawurlencode($payload)), "is_empty on {$field}");
        }
        $emptyDate = json_encode([
            'match' => 'all',
            'rules' => [['field' => 'delivery_date', 'op' => 'is_empty']],
        ], JSON_THROW_ON_ERROR);
        $this->assertSame(['ORD-2', 'ORD-3'], $this->rowCodes($admin, 'rules='.rawurlencode($emptyDate)));

        $anyRules = json_encode([
            'match' => 'any',
            'rules' => [
                ['field' => 'placed_at', 'op' => 'eq', 'value' => '2026-12-12'],
                ['field' => 'status', 'op' => 'eq', 'value' => 'ship'],
            ],
        ], JSON_THROW_ON_ERROR);
        $qAny = 'rules='.rawurlencode($anyRules);
        $this->assertSame(['ORD-2', 'ORD-3'], $this->rowCodes($admin, $qAny));
        $this->assertSame(['ORD-2', 'ORD-3'], $this->exportCodes($admin, $qAny));
    }

    public function test_security_any_match_never_escapes_resource_scope_or_soft_deletes_and_rejects_bad_rules(): void
    {
        [$admin, $staff, $viewer] = $this->users();

        AfOrderModel::create([
            'code' => 'HCM-LIVE',
            'branch' => 'HCM',
            'status' => 'new',
            'total' => 100_000,
            'is_priority' => false,
            'placed_at' => $this->tsHcm(2026, 12, 10, 10, 0, 0),
            'internal_secret' => 'top-secret',
            'hidden_code' => 'secret-hidden',
        ]);
        AfOrderModel::create([
            'code' => 'HCM-TRASHED',
            'branch' => 'HCM',
            'status' => 'new',
            'total' => 100_000,
            'is_priority' => false,
            'placed_at' => $this->tsHcm(2026, 12, 10, 11, 0, 0),
            'deleted_at' => CarbonImmutable::now('UTC'),
        ]);
        AfOrderModel::create([
            'code' => 'HN-OTHER-BRANCH',
            'branch' => 'HN',
            'status' => 'new',
            'total' => 100_000,
            'is_priority' => false,
            'placed_at' => $this->tsHcm(2026, 12, 10, 12, 0, 0),
        ]);

        // Broad OR query (status = new OR total >= 0) executed by staff (scoped to branch = HCM):
        // MUST return ONLY HCM-LIVE, never HN-OTHER-BRANCH or HCM-TRASHED!
        $broadOr = json_encode([
            'match' => 'any',
            'rules' => [
                ['field' => 'status', 'op' => 'eq', 'value' => 'new'],
                ['field' => 'total', 'op' => 'gte', 'value' => 0],
            ],
        ], JSON_THROW_ON_ERROR);
        $qBroad = 'rules='.rawurlencode($broadOr);
        $this->assertSame(['HCM-LIVE'], $this->rowCodes($staff, $qBroad));
        $this->assertSame(['HCM-LIVE'], $this->exportCodes($staff, $qBroad));

        // viewer cannot view AfCustomerResource: filtering on customer_id MUST fail with 422 on rules.
        $relProbe = json_encode([
            'match' => 'all',
            'rules' => [['field' => 'customer_id', 'op' => 'contains', 'value' => 'Mai']],
        ], JSON_THROW_ON_ERROR);
        $this->actingAs($viewer)
            ->getJson('/admin/_rows/adv-orders?rules='.rawurlencode($relProbe))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['rules']);

        $elevenRules = array_fill(0, 11, ['field' => 'status', 'op' => 'eq', 'value' => 'new']);
        $invalidPayloads = [
            json_encode(['match' => 'all', 'rules' => [['field' => 'internal_secret', 'op' => 'contains', 'value' => 'secret']]], JSON_THROW_ON_ERROR),
            json_encode(['match' => 'all', 'rules' => [['field' => 'hidden_code', 'op' => 'contains', 'value' => 'secret']]], JSON_THROW_ON_ERROR),
            json_encode(['match' => 'all', 'rules' => [['field' => 'deleted_at', 'op' => 'is_not_empty']]], JSON_THROW_ON_ERROR),
            json_encode(['match' => 'all', 'rules' => [['field' => 'total', 'op' => 'contains', 'value' => '100']]], JSON_THROW_ON_ERROR),
            json_encode(['match' => 'all', 'rules' => [['field' => 'is_priority', 'op' => 'neq', 'value' => true]]], JSON_THROW_ON_ERROR),
            json_encode(['match' => 'all', 'rules' => [['field' => 'status', 'op' => 'eq', 'value' => 'archived']]], JSON_THROW_ON_ERROR),
            json_encode(['match' => 'all', 'rules' => [['field' => 'total', 'op' => 'between', 'value' => 500, 'value_to' => 100]]], JSON_THROW_ON_ERROR),
            json_encode(['match' => 'all', 'rules' => $elevenRules], JSON_THROW_ON_ERROR),
            json_encode(['match' => 'all', 'rules' => [['field' => 'note', 'op' => 'eq', 'value' => str_repeat('a', 201)]]], JSON_THROW_ON_ERROR),
            json_encode(['match' => 'all', 'rules' => [['field' => 'note', 'op' => 'eq', 'value' => str_repeat('x', 2050)]]], JSON_THROW_ON_ERROR),
        ];

        foreach ($invalidPayloads as $payload) {
            $this->actingAs($admin)
                ->getJson('/admin/_rows/adv-orders?rules='.rawurlencode($payload))
                ->assertStatus(422)
                ->assertJsonValidationErrors(['rules']);
        }

        // Sending rules to a table without advancedFilters enabled -> 422 on rules.
        $plainRules = json_encode([
            'match' => 'all',
            'rules' => [['field' => 'name', 'op' => 'contains', 'value' => 'a']],
        ], JSON_THROW_ON_ERROR);
        $this->actingAs($admin)
            ->getJson('/admin/_rows/plain-categories?rules='.rawurlencode($plainRules))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['rules']);
    }

    public function test_rules_relative_to_today_follow_midnight_in_the_panels_timezone(): void
    {
        [$admin] = $this->users();
        foreach ([
            ['A-DAY-BEFORE', $this->tsHcm(2026, 12, 23, 23, 59, 59), '2026-12-23'],
            ['B-DAY-START', $this->tsHcm(2026, 12, 24, 0, 0, 0), '2026-12-24'],
            ['C-DAY-END', $this->tsHcm(2026, 12, 24, 23, 59, 59), '2026-12-24'],
            ['D-SEVEN-DAYS', $this->tsHcm(2026, 12, 31, 23, 59, 59), '2026-12-31'],
            ['E-EIGHT-DAYS', $this->tsHcm(2027, 1, 1, 0, 0, 0), '2027-01-01'],
            ['F-NO-DELIVERY', $this->tsHcm(2026, 12, 1, 9, 0, 0), null],
        ] as [$code, $placedAt, $deliveryDate]) {
            AfOrderModel::create([
                'code' => $code,
                'branch' => 'HCM',
                'status' => 'new',
                'is_priority' => false,
                'placed_at' => $placedAt,
                'delivery_date' => $deliveryDate,
            ]);
        }
        $query = static fn (array $rule): string => 'rules='.rawurlencode(
            json_encode(['match' => 'all', 'rules' => [$rule]], JSON_THROW_ON_ERROR),
        );
        $codes = fn (array $rule): string => implode('', array_map(
            static fn (string $code): string => $code[0],
            $this->rowCodes($admin, $query($rule)),
        ));

        // 01:30 on 24/12 in Vietnam, still 23/12 in UTC.
        $this->travelTo($this->tsHcm(2026, 12, 24, 1, 30, 0));
        foreach (['placed_at' => 'AF', 'delivery_date' => 'A'] as $field => $past) {
            $this->assertSame('BC', $codes(['field' => $field, 'op' => 'today']), $field);
            $this->assertSame($past, $codes(['field' => $field, 'op' => 'past']), $field);
            $this->assertSame('BCDE', $codes(['field' => $field, 'op' => 'upcoming']), $field);
            $this->assertSame('BCD', $codes(['field' => $field, 'op' => 'next_days', 'value' => 7]), $field);
            $this->assertSame('BCDE', $codes(['field' => $field, 'op' => 'next_days', 'value' => 8]), $field);
        }

        // One second before that midnight, on the same UTC day, today is 23/12.
        $this->travelTo($this->tsHcm(2026, 12, 23, 23, 59, 59));
        foreach (['placed_at', 'delivery_date'] as $field) {
            $this->assertSame('A', $codes(['field' => $field, 'op' => 'today']), $field);
            $this->assertSame('ABC', $codes(['field' => $field, 'op' => 'next_days', 'value' => 1]), $field);
        }

        foreach ([
            ['field' => 'placed_at', 'op' => 'next_days'],
            ['field' => 'placed_at', 'op' => 'next_days', 'value' => 0],
            ['field' => 'placed_at', 'op' => 'next_days', 'value' => -7],
            ['field' => 'placed_at', 'op' => 'next_days', 'value' => 1.5],
            ['field' => 'placed_at', 'op' => 'next_days', 'value' => 3651],
            ['field' => 'placed_at', 'op' => 'next_days', 'value' => '2026-12-24'],
            ['field' => 'placed_at', 'op' => 'next_days', 'value' => 1, 'value_to' => 2],
            ['field' => 'placed_at', 'op' => 'today', 'value' => '2026-12-24'],
            ['field' => 'total', 'op' => 'next_days', 'value' => 7],
            ['field' => 'items_count', 'op' => 'next_days', 'value' => 7],
            ['field' => 'items_count', 'op' => 'today'],
            ['field' => 'note', 'op' => 'past'],
            ['field' => 'status', 'op' => 'upcoming'],
            ['field' => 'is_priority', 'op' => 'today'],
        ] as $bad) {
            $this->actingAs($admin)
                ->getJson('/admin/_rows/adv-orders?'.$query($bad))
                ->assertStatus(422)
                ->assertJsonValidationErrors(['rules']);
        }
    }

    /** @return array{0: User, 1: User, 2: User} */
    private function users(): array
    {
        return [
            self::makeUser(1, 'admin@example.vn', 'admin', true),
            self::makeUser(2, 'staff@example.vn', 'staff', true),
            self::makeUser(3, 'viewer@example.vn', 'viewer', true),
        ];
    }

    private static function makeUser(int $id, string $email, string $role, bool $isAdmin): User
    {
        $user = new User;
        $user->forceFill([
            'id' => $id,
            'name' => $role,
            'role' => $role,
            'email' => $email,
            'is_admin' => $isAdmin,
        ]);

        return $user;
    }

    private function tsHcm(int $year, int $month, int $day, int $hour, int $min, int $sec): CarbonImmutable
    {
        $appTz = (string) config('app.timezone', 'UTC');

        return CarbonImmutable::create($year, $month, $day, $hour, $min, $sec, 'Asia/Ho_Chi_Minh')
            ->setTimezone($appTz);
    }

    /** @return list<string> */
    private function rowCodes(User $actor, string $query): array
    {
        $url = '/admin/_rows/adv-orders'.($query !== '' ? '?'.$query : '');
        $res = $this->actingAs($actor)->getJson($url);
        $res->assertOk();
        JsonSchema::assert('Rows', (string) $res->getContent());
        /** @var list<array<string, mixed>> $rows */
        $rows = $res->json('data');

        return array_map(static fn (array $row): string => (string) $row['code'], $rows);
    }

    /** @return list<string> */
    private function exportCodes(User $actor, string $query): array
    {
        $url = '/admin/_export/adv-orders'.($query !== '' ? '?'.$query : '');
        $res = $this->actingAs($actor)->get($url);
        $res->assertOk();
        $raw = (string) $res->getContent();
        if (str_starts_with($raw, CsvFormulaGuard::BOM)) {
            $raw = substr($raw, strlen(CsvFormulaGuard::BOM));
        }
        $lines = preg_split('/\r?\n/', trim($raw)) ?: [];
        if (count($lines) <= 1) {
            return [];
        }
        $codes = [];
        foreach (array_slice($lines, 1) as $line) {
            if ($line === '') {
                continue;
            }
            $parts = explode(',', $line, 2);
            $codes[] = trim($parts[0], '"');
        }

        return $codes;
    }
}

final class AfCustomerModel extends Model
{
    use SoftDeletes;

    protected $table = 'af_customers';

    protected $guarded = [];
}

final class AfOrderModel extends Model
{
    use SoftDeletes;

    protected $table = 'af_orders';

    protected $guarded = [];

    /** @var list<string> */
    protected $hidden = ['hidden_code'];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return [
            'customer_id' => 'integer',
            'total' => 'integer',
            'items_count' => 'integer',
            'is_priority' => 'boolean',
            'placed_at' => 'datetime',
            'delivery_date' => 'date',
        ];
    }

    /** @return BelongsTo<AfCustomerModel, $this> */
    public function customer(): BelongsTo
    {
        return $this->belongsTo(AfCustomerModel::class, 'customer_id');
    }
}

final class AfPlainCategoryModel extends Model
{
    public $timestamps = false;

    protected $table = 'af_plain_categories';

    protected $guarded = [];
}

final class AfCustomerPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return in_array(($user->role ?? ''), ['admin', 'staff'], true);
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return $this->viewAny($user);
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

final class AfAllowReadPolicy
{
    public function viewAny(Authenticatable $user): bool
    {
        return (bool) ($user->is_admin ?? true);
    }

    public function view(Authenticatable $user, Model $record): bool
    {
        return $this->viewAny($user);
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
        return ($user->role ?? '') === 'admin';
    }

    public function restore(Authenticatable $user, Model $record): bool
    {
        return ($user->role ?? '') === 'admin';
    }
}

final class AfCustomerResource extends Resource
{
    protected static string $model = AfCustomerModel::class;

    protected static ?string $slug = 'adv-customers';

    protected static Icon $icon = Icon::User;

    protected static string $label = 'khách hàng';

    protected static string $pluralLabel = 'Khách hàng';

    protected static ?string $policy = AfCustomerPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        $query = AfCustomerModel::query();
        if (($user->role ?? '') === 'staff') {
            $query->where('branch', '=', 'HCM');
        }

        return $query;
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('name')->label('Tên'));
    }
}

final class AfOrderResource extends Resource
{
    protected static string $model = AfOrderModel::class;

    protected static ?string $slug = 'adv-orders';

    protected static Icon $icon = Icon::Clipboard;

    protected static string $label = 'đơn hàng';

    protected static string $pluralLabel = 'Đơn hàng';

    protected static ?string $policy = AfAllowReadPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        $query = AfOrderModel::query();
        if (($user->role ?? '') === 'staff') {
            $query->where('branch', '=', 'HCM');
        }

        return $query;
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('code')->label('Mã đơn')->sortable()->searchable())
            ->column(
                TextColumn::make('customer_id')
                    ->label('Khách hàng')
                    ->belongsTo(AfCustomerModel::class, 'name')
                    ->sortable()
                    ->searchable(),
            )
            ->column(NumberColumn::make('items_count')->label('Số món')->sortable())
            ->column(MoneyColumn::make('total')->label('Tổng')->sortable())
            ->column(
                BadgeColumn::make('status')
                    ->label('Trạng thái')
                    ->option('new', 'Mới', Color::Warning)
                    ->option('ship', 'Đang giao', Color::Info)
                    ->option('paid', 'Đã thanh toán', Color::Success)
                    ->option('cancel', 'Đã huỷ', Color::Neutral),
            )
            ->column(ToggleColumn::make('is_priority')->label('Ưu tiên'))
            ->column(DateColumn::make('placed_at')->label('Lúc đặt')->sortable())
            ->column(DateColumn::make('delivery_date')->label('Ngày giao')->date())
            ->filter(DateRangeFilter::make('placed_at')->label('Ngày đặt')->presets())
            ->filter(
                DateRangeFilter::make('delivery_date')
                    ->label('Ngày giao')
                    ->date()
                    ->minDate('2026-01-01')
                    ->maxDate('2026-12-31'),
            )
            ->advancedFilters()
            ->advancedFilterField(AdvancedFilterField::money('total')->label('Tổng tiền'))
            ->advancedFilterField(AdvancedFilterField::text('note')->label('Ghi chú'))
            ->defaultSort('code', SortDirection::Asc)
            ->deleteAction()
            ->restoreAction()
            ->exportCsv(
                CsvExport::make()
                    ->filename('adv-orders.csv')
                    ->canExport(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false)),
            );
    }

    public static function form(Form $form): Form
    {
        return $form->field(TextInput::make('code')->label('Mã đơn'));
    }
}

final class AfPlainCategoryResource extends Resource
{
    protected static string $model = AfPlainCategoryModel::class;

    protected static ?string $slug = 'plain-categories';

    protected static Icon $icon = Icon::Tag;

    protected static string $label = 'danh mục';

    protected static string $pluralLabel = 'Danh mục';

    protected static ?string $policy = AfAllowReadPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return AfPlainCategoryModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table->column(TextColumn::make('name')->label('Tên'));
    }
}

final class AfBadRangeResource extends Resource
{
    protected static string $model = AfOrderModel::class;

    protected static ?string $slug = 'bad-range';

    protected static Icon $icon = Icon::Clipboard;

    protected static string $label = 'đơn';

    protected static string $pluralLabel = 'Đơn';

    protected static ?string $policy = AfAllowReadPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return AfOrderModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('code'))
            ->filter(DateRangeFilter::make('placed_at')->defaultRange('2026-12-20', '2026-12-01'));
    }
}

final class AfBadFebResource extends Resource
{
    protected static string $model = AfOrderModel::class;

    protected static ?string $slug = 'bad-feb';

    protected static Icon $icon = Icon::Clipboard;

    protected static string $label = 'đơn';

    protected static string $pluralLabel = 'Đơn';

    protected static ?string $policy = AfAllowReadPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return AfOrderModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('code'))
            ->filter(DateRangeFilter::make('placed_at')->minDate('2026-02-30'));
    }
}

final class AfSensitiveAdvResource extends Resource
{
    protected static string $model = AfOrderModel::class;

    protected static ?string $slug = 'bad-sensitive';

    protected static Icon $icon = Icon::Clipboard;

    protected static string $label = 'đơn';

    protected static string $pluralLabel = 'Đơn';

    protected static ?string $policy = AfAllowReadPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return AfOrderModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('code'))
            ->advancedFilterField(AdvancedFilterField::text('internal_secret')->label('Bí mật'));
    }
}

final class AfHiddenAdvResource extends Resource
{
    protected static string $model = AfOrderModel::class;

    protected static ?string $slug = 'bad-hidden';

    protected static Icon $icon = Icon::Clipboard;

    protected static string $label = 'đơn';

    protected static string $pluralLabel = 'Đơn';

    protected static ?string $policy = AfAllowReadPolicy::class;

    public static function query(Authenticatable $user): Builder
    {
        return AfOrderModel::query();
    }

    public static function table(Table $table): Table
    {
        return $table
            ->column(TextColumn::make('code'))
            ->advancedFilterField(AdvancedFilterField::text('hidden_code')->label('Ẩn'));
    }
}
