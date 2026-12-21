<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Widgets;

use Carbon\CarbonImmutable;
use Carbon\CarbonTimeZone;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Contracts\Foundation\Application;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Exceptions\PanelConfigurationException;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Schema\PeriodPresetKind;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;
use Tinoleaf\Widgets\ChartData;
use Tinoleaf\Widgets\ChartRange;
use Tinoleaf\Widgets\ChartSeries;
use Tinoleaf\Widgets\ChartWidget;
use Tinoleaf\Widgets\DashboardPeriod;
use Tinoleaf\Widgets\Stat;
use Tinoleaf\Widgets\StatsWidget;
use Tinoleaf\Widgets\StatValue;
use Tinoleaf\Widgets\WidgetContext;

final class DashboardPeriodTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        if (! Schema::hasTable('users')) {
            Schema::create('users', static function (Blueprint $table): void {
                $table->id();
                $table->string('name');
                $table->string('email')->unique();
                $table->string('password');
                $table->timestamps();
            });
        }
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        CarbonImmutable::setTestNow();
        parent::tearDown();
    }

    public function test_resolves_midnight_vietnam_and_month_start_boundaries_with_non_overlapping_previous(): void
    {
        $tz = new CarbonTimeZone('Asia/Ho_Chi_Minh');
        $vn = static fn (int $y, int $m, int $d, int $h, int $min): CarbonImmutable => CarbonImmutable::create($y, $m, $d, $h, $min, 0, $tz)->utc();

        $spec = DashboardPeriod::standard()
            ->preset(PeriodPresetKind::Year, 'Năm nay')
            ->defaultPeriod(PeriodPresetKind::Days30)
            ->allowCustom()
            ->allowCompare()
            ->maxDays(366);

        // 2026-12-21T18:30:00Z is 2026-12-22 01:30 in Asia/Ho_Chi_Minh (UTC+7).
        $nowAfterMidnight = CarbonImmutable::create(2026, 12, 21, 18, 30, 0, 'UTC');
        $today = $spec->resolve($nowAfterMidnight, $tz, Locale::Vi, period: 'today', compare: '1');

        $this->assertSame('today', $today->preset);
        $this->assertSame('2026-12-22', $today->from);
        $this->assertSame('2026-12-22', $today->to);
        $this->assertSame(1, $today->days);
        $this->assertTrue($today->start->equalTo($vn(2026, 12, 22, 0, 0)));
        $this->assertTrue($today->end->equalTo($vn(2026, 12, 23, 0, 0)));
        $this->assertTrue($nowAfterMidnight->greaterThanOrEqualTo($today->start) && $nowAfterMidnight->lessThan($today->end));
        $this->assertNotNull($today->previousStart);
        $this->assertNotNull($today->previousEnd);
        $this->assertTrue($today->previousStart->equalTo($vn(2026, 12, 21, 0, 0)));
        $this->assertTrue($today->previousEnd->equalTo($today->start));

        // 7d: [2026-12-16, 2026-12-22], prev: [2026-12-09, 2026-12-15].
        $seven = $spec->resolve($nowAfterMidnight, $tz, Locale::Vi, period: '7d', compare: '1');
        $this->assertSame('2026-12-16', $seven->from);
        $this->assertSame('2026-12-22', $seven->to);
        $this->assertSame(7, $seven->days);
        $this->assertNotNull($seven->previousStart);
        $this->assertNotNull($seven->previousEnd);
        $this->assertTrue($seven->previousStart->equalTo($vn(2026, 12, 9, 0, 0)));
        $this->assertTrue($seven->previousEnd->equalTo($seven->start));

        // Month start right after midnight VN: 2026-11-30T17:05:00Z = 2026-12-01 00:05 VN.
        $nowMonthStart = CarbonImmutable::create(2026, 11, 30, 17, 5, 0, 'UTC');
        $monthStartToday = $spec->resolve($nowMonthStart, $tz, Locale::Vi, period: 'today', compare: '1');
        $this->assertSame('2026-12-01', $monthStartToday->from);
        $this->assertNotNull($monthStartToday->previousStart);
        $this->assertTrue($monthStartToday->previousStart->equalTo($vn(2026, 11, 30, 0, 0)));

        // Quarter on 2026-12-01 -> Q4 starts 2026-10-01 (62 days); prev starts 2026-07-31.
        $quarter = $spec->resolve($nowMonthStart, $tz, Locale::Vi, period: 'quarter', compare: '1');
        $this->assertSame('2026-10-01', $quarter->from);
        $this->assertSame('2026-12-01', $quarter->to);
        $this->assertSame(62, $quarter->days);
        $this->assertNotNull($quarter->previousStart);
        $this->assertNotNull($quarter->previousEnd);
        $this->assertTrue($quarter->previousStart->equalTo($vn(2026, 7, 31, 0, 0)));
        $this->assertTrue($quarter->previousEnd->equalTo($quarter->start));

        // Custom across leap year (2024-02-28..2024-03-01 = 3 days).
        $custom = $spec->resolve(
            $nowAfterMidnight,
            $tz,
            Locale::Vi,
            period: 'custom',
            from: '2024-02-28',
            to: '2024-03-01',
            compare: '1',
        );
        $this->assertSame(3, $custom->days);
        $this->assertNotNull($custom->previousStart);
        $this->assertNotNull($custom->previousEnd);
        $this->assertTrue($custom->previousStart->equalTo($vn(2024, 2, 25, 0, 0)));
        $this->assertTrue($custom->previousEnd->equalTo($custom->start));
    }

    public function test_boot_check_rejects_invalid_dashboard_period_configs(): void
    {
        $invalid = [
            'empty presets' => DashboardPeriod::make(),
            'duplicate preset' => DashboardPeriod::make()
                ->preset(PeriodPresetKind::Today, 'Hôm nay')
                ->preset(PeriodPresetKind::Today, 'Trùng')
                ->defaultPeriod(PeriodPresetKind::Today),
            'default not in presets' => DashboardPeriod::make()
                ->preset(PeriodPresetKind::Today, 'Hôm nay')
                ->defaultPeriod(PeriodPresetKind::Days30),
            'max_days 0' => DashboardPeriod::standard()->maxDays(0),
            'max_days 732' => DashboardPeriod::standard()->maxDays(732),
            'default_compare without allow_compare' => DashboardPeriod::standard()->defaultCompare(),
        ];

        foreach ($invalid as $name => $period) {
            $panel = Panel::make('admin')
                ->access(static fn (Authenticatable $u): bool => true)
                ->dashboardPeriod($period);

            $threw = false;
            try {
                $panel->check();
            } catch (PanelConfigurationException) {
                $threw = true;
            }
            $this->assertTrue($threw, "Expected PanelConfigurationException for {$name}");
        }

        $valid = Panel::make('admin')
            ->access(static fn (Authenticatable $u): bool => true)
            ->dashboardPeriod(
                DashboardPeriod::standard()
                    ->defaultPeriod(PeriodPresetKind::Days30)
                    ->allowCustom()
                    ->allowCompare()
                    ->defaultCompare()
                    ->maxDays(366),
            );
        $valid->check();
        $this->addToAssertionCount(1);
    }

    public function test_http_period_schema_validation_and_widget_context(): void
    {
        $now = CarbonImmutable::create(2026, 12, 21, 18, 30, 0, 'UTC'); // 2026-12-22 01:30 VN
        Carbon::setTestNow($now);
        CarbonImmutable::setTestNow($now);

        $admin = $this->makeUser('admin@example.vn');

        $this->registerPanels(
            Panel::make('admin')
                ->path('/admin')
                ->locale(Locale::Vi)
                ->timezone('Asia/Ho_Chi_Minh')
                ->access(static fn (Authenticatable $u): bool => true)
                ->dashboardPeriod(
                    DashboardPeriod::standard()
                        ->defaultPeriod(PeriodPresetKind::Days30)
                        ->allowCustom()
                        ->allowCompare()
                        ->defaultCompare()
                        ->maxDays(366),
                )
                ->widget(
                    StatsWidget::make('period-stats')->stat(
                        Stat::money('Doanh thu', static function (WidgetContext $ctx): StatValue {
                            $p = $ctx->period;
                            self::assertNotNull($p);
                            $current = $p->days * 100_000;
                            $val = StatValue::of($current)->description("{$p->from}..{$p->to}");
                            if ($p->previousStart !== null && $p->previousEnd !== null) {
                                $val = $val->comparePrevious($current, 500_000);
                            }

                            return $val;
                        })->icon(Icon::Coins),
                    ),
                )
                ->widget(
                    StatsWidget::make('hidden-stats')
                        ->canView(static fn (Authenticatable $u): bool => false)
                        ->stat(Stat::number('Ẩn', static fn (): StatValue => StatValue::of(1))),
                )
                ->widget(
                    ChartWidget::make('rev-chart', 'Doanh thu')
                        ->bar()
                        ->ranges(
                            ChartRange::make('7d', '7 ngày'),
                            ChartRange::make('14d', '14 ngày'),
                        )
                        ->defaultRange('14d')
                        ->load(static function (WidgetContext $ctx): ChartData {
                            $days = match ($ctx->range) {
                                '7d' => 7,
                                '14d' => 14,
                                default => $ctx->period !== null ? $ctx->period->days : 14,
                            };
                            $labels = [];
                            $values = [];
                            for ($i = 1; $i <= $days; $i++) {
                                $labels[] = "D{$i}";
                                $values[] = 10;
                            }

                            return ChartData::make($labels)->series(ChartSeries::make('Doanh thu', $values));
                        }),
                ),
            Panel::make('strict')
                ->path('/strict')
                ->locale(Locale::En)
                ->timezone('Asia/Ho_Chi_Minh')
                ->access(static fn (Authenticatable $u): bool => true)
                ->dashboardPeriod(DashboardPeriod::standard()->defaultPeriod(PeriodPresetKind::Days7))
                ->widget(
                    StatsWidget::make('s')->stat(
                        Stat::number('Count', static fn (WidgetContext $ctx): StatValue => StatValue::of($ctx->period?->days ?? 0)),
                    ),
                ),
            Panel::make('plain')
                ->path('/plain')
                ->access(static fn (Authenticatable $u): bool => true)
                ->widget(
                    StatsWidget::make('s')->stat(
                        Stat::number('Count', static fn (WidgetContext $ctx): StatValue => StatValue::of($ctx->period !== null ? 1 : 0)),
                    ),
                ),
        );

        // 1. Dashboard page emits localized Page.period; plain panel omits it.
        $dashRes = $this->actingAs($admin)->getJson('/admin/_schema?page=')->assertOk();
        JsonSchema::assert('Page', (string) $dashRes->getContent());
        $dashRes->assertJsonPath('period.default_period', '30d');
        $dashRes->assertJsonPath('period.allow_custom', true);
        $dashRes->assertJsonPath('period.allow_compare', true);
        $dashRes->assertJsonPath('period.default_compare', true);
        $dashRes->assertJsonPath('period.max_days', 366);
        $dashRes->assertJsonPath('period.presets.0.label', 'Hôm nay');

        $strictRes = $this->actingAs($admin)->getJson('/strict/_schema?page=')->assertOk();
        JsonSchema::assert('Page', (string) $strictRes->getContent());
        $strictRes->assertJsonPath('period.presets.0.label', 'Today');
        $this->assertArrayNotHasKey('allow_custom', (array) $strictRes->json('period'));
        $this->assertArrayNotHasKey('allow_compare', (array) $strictRes->json('period'));

        $plainRes = $this->actingAs($admin)->getJson('/plain/_schema?page=')->assertOk();
        $this->assertArrayNotHasKey('period', (array) $plainRes->json());

        // 2. Default period (30d, compare=true) emits previous_value + badge.
        $resDefault = $this->actingAs($admin)->getJson('/admin/_widgets/period-stats')->assertOk();
        JsonSchema::assert('StatsData', (string) $resDefault->getContent());
        $resDefault->assertJsonPath('stats.0.value', 3_000_000);
        $resDefault->assertJsonPath('stats.0.previous_value', '500.000 đ');
        $resDefault->assertJsonPath('stats.0.badge.label', '+500,0%');

        // 3. Explicit compare=0 disables previous window.
        $resNoCmp = $this->actingAs($admin)->getJson('/admin/_widgets/period-stats?period=7d&compare=0')->assertOk();
        JsonSchema::assert('StatsData', (string) $resNoCmp->getContent());
        $resNoCmp->assertJsonPath('stats.0.value', 700_000);
        $resNoCmp->assertJsonPath('stats.0.description', '2026-12-16..2026-12-22');
        $this->assertArrayNotHasKey('previous_value', (array) $resNoCmp->json('stats.0'));
        $this->assertArrayNotHasKey('badge', (array) $resNoCmp->json('stats.0'));

        // 4. Custom range.
        $resCustom = $this->actingAs($admin)
            ->getJson('/admin/_widgets/period-stats?period=custom&from=2026-12-01&to=2026-12-10&compare=1')
            ->assertOk();
        $resCustom->assertJsonPath('stats.0.value', 1_000_000);
        $resCustom->assertJsonPath('stats.0.description', '2026-12-01..2026-12-10');

        // 5. ChartWidget follows dashboard period when ?range= is absent, and prioritizes explicit ?range=.
        $chartPeriod = $this->actingAs($admin)->getJson('/admin/_widgets/rev-chart?period=today')->assertOk();
        $this->assertCount(1, (array) $chartPeriod->json('labels'));

        $chartRange = $this->actingAs($admin)->getJson('/admin/_widgets/rev-chart?period=30d&range=7d')->assertOk();
        $this->assertCount(7, (array) $chartRange->json('labels'));

        // 6. 422 validation errors.
        $badRequests = [
            ['/admin/_widgets/period-stats?period=custom&from=2026-12-10&to=2026-12-01', 'to'],
            ['/admin/_widgets/period-stats?period=custom&from=2025-12-01&to=2026-12-02', 'to'],
            ['/admin/_widgets/period-stats?period=custom&from=2026-02-30&to=2026-03-01', 'from'],
            ['/admin/_widgets/period-stats?period=custom&from=2026-12-01', 'to'],
            ['/admin/_widgets/period-stats?period=999d', 'period'],
            ['/admin/_widgets/period-stats?period=7d%27%20OR%201%3D1--', 'period'],
            ['/admin/_widgets/period-stats?period=7d&compare=yes', 'compare'],
            ['/strict/_widgets/s?period=custom&from=2026-12-01&to=2026-12-05', 'period'],
            ['/strict/_widgets/s?period=7d&compare=1', 'compare'],
            ['/strict/_widgets/s?period=year', 'period'],
        ];
        foreach ($badRequests as [$url, $field]) {
            $res = $this->actingAs($admin)->getJson($url)->assertStatus(422);
            JsonSchema::assert('ValidationError', (string) $res->getContent());
            $errors = (array) $res->json('errors');
            $this->assertArrayHasKey($field, $errors, "Expected 422 error on `{$field}` for {$url}");
        }

        // 7. 403 widget visibility beats 422 period validation.
        $this->actingAs($admin)
            ->getJson('/admin/_widgets/hidden-stats?period=invalid&compare=yes')
            ->assertForbidden();

        // 8. Panel without dashboard_period ignores period query params.
        $plainWidget = $this->actingAs($admin)
            ->getJson('/plain/_widgets/s?period=invalid&from=bad&compare=1')
            ->assertOk();
        $plainWidget->assertJsonPath('stats.0.value', 0);
    }

    private function makeUser(string $email): User
    {
        $id = DB::table('users')->insertGetId([
            'name' => 'Admin',
            'email' => $email,
            'password' => bcrypt('secret123456'),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        /** @var User $user */
        $user = User::query()->findOrFail($id);

        return $user;
    }

    private function registerPanels(Panel ...$panels): void
    {
        foreach ($panels as $panel) {
            $provider = new class($this->app, $panel) extends PanelProvider
            {
                public function __construct(Application $app, private readonly Panel $configured)
                {
                    parent::__construct($app);
                }

                public function panel(Panel $panel): Panel
                {
                    return $this->configured;
                }
            };
            $provider->register();
            $provider->boot();
        }
    }
}
