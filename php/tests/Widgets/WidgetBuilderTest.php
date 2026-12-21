<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Widgets;

use Carbon\CarbonTimeZone;
use Illuminate\Auth\GenericUser;
use InvalidArgumentException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use RuntimeException;
use stdClass;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tinoleaf\Schema\BadgeColumn;
use Tinoleaf\Schema\BadgeOption;
use Tinoleaf\Schema\Breakpoint;
use Tinoleaf\Schema\ChartValueFormat;
use Tinoleaf\Schema\ChartVariant;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Column as SchemaColumn;
use Tinoleaf\Schema\DateColumn;
use Tinoleaf\Schema\DateFormat;
use Tinoleaf\Schema\Icon;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Schema\MoneyColumn;
use Tinoleaf\Schema\TextColumn;
use Tinoleaf\Schema\WidgetSpan;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Widgets\ChartData;
use Tinoleaf\Widgets\ChartRange;
use Tinoleaf\Widgets\ChartSeries;
use Tinoleaf\Widgets\ChartWidget;
use Tinoleaf\Widgets\Stat;
use Tinoleaf\Widgets\StatsWidget;
use Tinoleaf\Widgets\StatValue;
use Tinoleaf\Widgets\TableWidget;
use Tinoleaf\Widgets\WidgetContext;

final class WidgetBuilderTest extends TestCase
{
    /** @return iterable<string, array{float, Locale, string, Color}> */
    public static function trendBadgeCases(): iterable
    {
        yield 'positive_vi' => [12.14, Locale::Vi, '+12,1%', Color::Success];
        yield 'negative_en' => [-3.0, Locale::En, '-3.0%', Color::Danger];
        yield 'near_zero_negative_vi' => [-0.04, Locale::Vi, '0,0%', Color::Neutral];
        yield 'positive_en' => [12.14, Locale::En, '+12.1%', Color::Success];
        yield 'negative_vi' => [-3.0, Locale::Vi, '-3,0%', Color::Danger];
        yield 'near_zero_negative_en' => [-0.04, Locale::En, '0.0%', Color::Neutral];
        yield 'zero_vi' => [0.0, Locale::Vi, '0,0%', Color::Neutral];
        yield 'zero_en' => [0.0, Locale::En, '0.0%', Color::Neutral];
        yield 'neg_zero_vi' => [-0.0, Locale::Vi, '0,0%', Color::Neutral];
        yield 'neg_zero_en' => [-0.0, Locale::En, '0.0%', Color::Neutral];
        yield 'near_zero_positive_vi' => [0.04, Locale::Vi, '0,0%', Color::Neutral];
        yield 'near_zero_positive_en' => [0.04, Locale::En, '0.0%', Color::Neutral];
        yield 'round_half_up_vi' => [12.05, Locale::Vi, '+12,1%', Color::Success];
        yield 'round_half_up_en' => [12.05, Locale::En, '+12.1%', Color::Success];
        yield 'round_half_down_vi' => [-12.05, Locale::Vi, '-12,1%', Color::Danger];
        yield 'round_half_down_en' => [-12.05, Locale::En, '-12.1%', Color::Danger];
        yield 'small_positive_half_vi' => [0.05, Locale::Vi, '+0,1%', Color::Success];
        yield 'small_negative_half_en' => [-0.05, Locale::En, '-0.1%', Color::Danger];
    }

    #[DataProvider('trendBadgeCases')]
    public function test_trend_badge_formatting(float $percent, Locale $locale, string $wantLabel, Color $wantColor): void
    {
        $badge = StatValue::trendBadge($percent, $locale);
        $this->assertSame($wantLabel, $badge->label);
        $this->assertSame($wantColor, $badge->color);
    }

    public function test_stats_widget_matches_shop_fixture(): void
    {
        $widget = StatsWidget::make('so-lieu')
            ->stats([
                Stat::money('Doanh thu tháng', static fn (): StatValue => StatValue::of(128_400_000)->trend(12.1))
                    ->icon(Icon::Coins)
                    ->color(Color::Success)
                    ->description('so với tháng trước'),
                Stat::number('Đơn hàng', static fn (): StatValue => StatValue::of(1_204))
                    ->icon(Icon::Clipboard)
                    ->color(Color::Info),
                Stat::number('Khách mới', static fn (): StatValue => StatValue::of(86))
                    ->icon(Icon::Users)
                    ->color(Color::Neutral),
                Stat::percent('Tỉ lệ huỷ', static fn (): StatValue => StatValue::of(2.5)->badge('Cần xem', Color::Warning))
                    ->decimals(1)
                    ->icon(Icon::Warning)
                    ->color(Color::Warning),
            ]);

        $data = $widget->load($this->makeContext(), Locale::Vi);
        $json = Json::encode($data);
        JsonSchema::assert('StatsData', $json);

        $rawFixture = file_get_contents(JsonSchema::schemaDirectory().'/fixtures/stats-data.shop.json');
        $this->assertIsString($rawFixture);
        $this->assertEquals(json_decode($rawFixture, true, 512, JSON_THROW_ON_ERROR), json_decode($json, true));
    }

    public function test_stats_widget_overrides_non_finite_trends_empty_and_errors(): void
    {
        $ctx = $this->makeContext('Asia/Ho_Chi_Minh');

        // Badge wins over trend, value description wins over stat description, explicit decimals: 0, -0.0 normalized.
        $widget = StatsWidget::make('overrides')
            ->stat(
                Stat::money('Revenue USD', static fn (): StatValue => StatValue::of(199_950)
                    ->trend(12.14)
                    ->badge('Override', Color::Info)
                    ->description('from value'))
                    ->currency('USD')
                    ->decimals(2)
                    ->description('from stat'),
            )
            ->stat(
                Stat::number('Orders', static fn (): StatValue => StatValue::of(42)->trend(12.05))
                    ->decimals(0)
                    ->description('fallback description'),
            )
            ->stat(
                Stat::number('NegZero', static fn (): StatValue => StatValue::of(-0.0)->trend(NAN)),
            )
            ->stat(
                Stat::number('InfTrend', static fn (): StatValue => StatValue::of(10)->trend(INF)),
            );

        $data = $widget->load($ctx, Locale::En);
        $json = Json::encode($data);
        JsonSchema::assert('StatsData', $json);

        $this->assertSame('Override', $data->stats[0]->badge?->label);
        $this->assertSame('from value', $data->stats[0]->description);
        $this->assertSame('+12.1%', $data->stats[1]->badge?->label);
        $this->assertSame('fallback description', $data->stats[1]->description);
        $this->assertStringContainsString('"decimals":0', $json);
        $this->assertStringNotContainsString('"value":-0', $json);
        $this->assertNull($data->stats[2]->badge);
        $this->assertNull($data->stats[3]->badge);

        // Empty stats widget emits {"stats":[]}.
        $emptyJson = Json::encode(StatsWidget::make('empty')->load($ctx));
        JsonSchema::assert('StatsData', $emptyJson);
        $this->assertSame('{"stats":[]}', $emptyJson);

        // Minimal node.
        $nodeJson = Json::encode(StatsWidget::make('so-lieu')->toSchema());
        JsonSchema::assert('StatsWidget', $nodeJson);
        JsonSchema::assert('Widget', $nodeJson);
        $this->assertSame('{"type":"stats","id":"so-lieu"}', $nodeJson);

        // Non-finite stat value throws.
        foreach ([NAN, INF, -INF] as $bad) {
            $badWidget = StatsWidget::make('bad-num')
                ->stat(Stat::percent('Tỉ lệ huỷ', static fn (): StatValue => StatValue::of($bad)));
            try {
                $badWidget->load($ctx);
                $this->fail('Expected non-finite stat exception');
            } catch (InvalidArgumentException $e) {
                $this->assertSame('the stat "Tỉ lệ huỷ" is not a finite number', $e->getMessage());
            }
        }
    }

    public function test_dashboard_widgets_match_shop_dashboard_chart_fixture(): void
    {
        $stats = StatsWidget::make('tong-quan')->span(WidgetSpan::Full);

        $chart = ChartWidget::make('doanh-thu-ngay', 'Doanh thu theo ngày')
            ->subtitle('Đơn đã thanh toán theo múi giờ cửa hàng')
            ->bar()
            ->span(WidgetSpan::Main)
            ->money('VND')
            ->yAxis(true)
            ->highlightLast(true)
            ->every(2)
            ->ranges(
                ChartRange::make('7d', '7 ngày'),
                new ChartRange('14d', '14 ngày'),
                ChartRange::make('30d', '30 ngày'),
            )
            ->defaultRange('14d')
            ->load(static fn (): ChartData => ChartData::make());

        $codeColBuilder = new class
        {
            public function toSchema(): SchemaColumn
            {
                return new TextColumn(name: 'code', label: 'Đơn', description: 'items_label', mono: true);
            }
        };

        $table = TableWidget::make('don-moi-nhat', 'App\\Resources\\OrderResource', 5, static fn (): array => [
            $codeColBuilder,
            new TextColumn(name: 'customer.name', label: 'Khách', hide_below: Breakpoint::Md),
            new MoneyColumn(name: 'total', label: 'Tổng', currency: 'VND'),
            new BadgeColumn(
                name: 'status',
                label: 'Trạng thái',
                options: [
                    new BadgeOption('new', 'Chờ xác nhận', Color::Warning),
                    new BadgeOption('ship', 'Đang giao', Color::Info),
                    new BadgeOption('paid', 'Đã thanh toán', Color::Success),
                    new BadgeOption('cancel', 'Đã huỷ', Color::Neutral),
                    new BadgeOption('refund', 'Hoàn tiền', Color::Danger),
                ],
                hide_below: Breakpoint::Md,
            ),
        ])
            ->column(new DateColumn(name: 'placed_at', label: 'Lúc đặt', format: DateFormat::Datetime, hide_below: Breakpoint::Lg))
            ->title('Đơn mới nhất')
            ->span(WidgetSpan::Side)
            ->query(static fn (object $q): object => $q);

        $stats->validate();
        $chart->validate();
        $table->validate();

        $rawFixture = file_get_contents(JsonSchema::schemaDirectory().'/fixtures/page.shop-dashboard-chart.json');
        $this->assertIsString($rawFixture);
        /** @var array{widgets: list<array<string, mixed>>} $fixture */
        $fixture = json_decode($rawFixture, true, 512, JSON_THROW_ON_ERROR);

        $statsJson = Json::encode($stats->toSchema());
        $chartJson = Json::encode($chart->toSchema());
        $tableJson = Json::encode($table->toSchema('orders'));

        JsonSchema::assert('Widget', $statsJson);
        JsonSchema::assert('Widget', $chartJson);
        JsonSchema::assert('Widget', $tableJson);

        $this->assertEquals($fixture['widgets'][0], json_decode($statsJson, true));
        $this->assertEquals($fixture['widgets'][1], json_decode($chartJson, true));
        $this->assertEquals($fixture['widgets'][2], json_decode($tableJson, true));
    }

    public function test_table_widget_validation(): void
    {
        $this->assertThrows(
            static fn () => TableWidget::make('t', 'App\\OrderResource', 0)->column(new TextColumn('id', 'ID'))->validate(),
            'limit is 1 to 100',
        );
        $this->assertThrows(
            static fn () => TableWidget::make('t', 'App\\OrderResource', 101)->column(new TextColumn('id', 'ID'))->validate(),
            'limit is 1 to 100',
        );
        $this->assertThrows(
            static fn () => TableWidget::make('t', 'App\\OrderResource', 5)->validate(),
            'has no column',
        );
        $this->assertThrows(
            static fn () => TableWidget::make('t', 'App\\OrderResource', 5)->column(new stdClass),
            'column builder',
        );
    }

    public function test_chart_widget_variants_and_revenue_data_fixture(): void
    {
        $grouped = ChartWidget::make('c1', 'Cột nhóm')->groupedBar()->number();
        $line = ChartWidget::make('c2', 'Đường')->line()->percent();
        $hero = ChartWidget::make('c3', 'Hero')->areaHero()->format(ChartValueFormat::Money)->currency('USD');

        $this->assertSame(ChartVariant::GroupedBar, $grouped->toSchema()->variant);
        $this->assertSame(ChartVariant::Line, $line->toSchema()->variant);
        $this->assertSame(ChartVariant::AreaHero, $hero->toSchema()->variant);

        foreach ([$grouped, $line, $hero] as $w) {
            JsonSchema::assert('ChartWidget', Json::encode($w->toSchema()));
        }

        $revenue = ChartWidget::make('doanh-thu-ngay', 'Doanh thu theo ngày')
            ->bar()
            ->money('VND')
            ->ranges(ChartRange::make('7d', '7 ngày'), ChartRange::make('14d', '14 ngày'))
            ->defaultRange('14d')
            ->load(static fn (): ChartData => ChartData::make([
                '02/12', '03/12', '04/12', '05/12', '06/12', '07/12', '08/12',
                '09/12', '10/12', '11/12', '12/12', '13/12', '14/12', '15/12',
            ])
                ->series(
                    ChartSeries::make('Doanh thu', [
                        7800000, 8450000, 6900000, 9120000, 10400000, 12800000, 11500000,
                        8200000, 8950000, 9600000, 10150000, 11200000, 13400000, 12100000,
                    ])->color(Color::Success),
                )
                ->summary('140.570.000 đ')
                ->delta('+14,2%')
                ->deltaTone(Color::Success));

        $dataJson = Json::encode($revenue->data($this->makeContext()));
        JsonSchema::assert('ChartWidgetData', $dataJson);

        $rawFixture = file_get_contents(JsonSchema::schemaDirectory().'/fixtures/widget-data.chart-revenue.json');
        $this->assertIsString($rawFixture);
        $this->assertEquals(json_decode($rawFixture, true, 512, JSON_THROW_ON_ERROR), json_decode($dataJson, true));
    }

    /** @return iterable<string, array{callable(): ChartWidget, string}> */
    public static function invalidChartConfigCases(): iterable
    {
        $dummy = static fn (string $id): ChartWidget => ChartWidget::make($id, 'Doanh thu')
            ->load(static fn (): ChartData => ChartData::make(['01/12']));

        yield 'empty title' => [
            static fn (): ChartWidget => ChartWidget::make('c', '  ')->load(static fn (): ChartData => ChartData::make()),
            'non-empty title',
        ];
        yield 'missing load handler' => [
            static fn (): ChartWidget => ChartWidget::make('no-load', 'Biểu đồ'),
            'no load(..) handler',
        ];
        yield 'more than 6 ranges' => [
            static fn (): ChartWidget => $dummy('seven')->ranges(
                ChartRange::make('r1', '1'),
                ChartRange::make('r2', '2'),
                ChartRange::make('r3', '3'),
                ChartRange::make('r4', '4'),
                ChartRange::make('r5', '5'),
                ChartRange::make('r6', '6'),
                ChartRange::make('r7', '7'),
            ),
            'at most 6',
        ];
        yield 'default_range not in ranges' => [
            static fn (): ChartWidget => $dummy('bad-default')->ranges(
                ChartRange::make('7d', '7 ngày'),
                ChartRange::make('14d', '14 ngày'),
            )->defaultRange('30d'),
            'default_range `30d` is not listed in ranges',
        ];
        yield 'default_range with empty ranges' => [
            static fn (): ChartWidget => $dummy('empty-ranges')->defaultRange('7d'),
            'default_range `7d` is not listed in ranges',
        ];
        yield 'duplicate range key' => [
            static fn (): ChartWidget => $dummy('dup-key')->ranges(
                ChartRange::make('7d', '7 ngày'),
                ChartRange::make('7d', 'Một tuần'),
            ),
            'duplicate range key `7d`',
        ];
        yield 'invalid range slug' => [
            static fn (): ChartWidget => $dummy('bad-slug')->ranges(ChartRange::make('7 Ngày', '7 ngày')),
            'range key `7 Ngày`',
        ];
        yield 'empty range label' => [
            static fn (): ChartWidget => $dummy('empty-label')->ranges(ChartRange::make('7d', '  ')),
            'non-empty label',
        ];
        yield 'every zero' => [
            static fn (): ChartWidget => $dummy('every-zero')->every(0),
            'every(0)',
        ];
        yield 'every above 31' => [
            static fn (): ChartWidget => $dummy('every-high')->every(32),
            'every(32)',
        ];
        yield 'invalid currency' => [
            static fn (): ChartWidget => $dummy('bad-cur')->money('vnd'),
            'ISO 4217',
        ];
    }

    #[DataProvider('invalidChartConfigCases')]
    public function test_chart_widget_rejects_invalid_configs(callable $build, string $expected): void
    {
        $widget = $build();

        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage($expected);
        $widget->validate();
    }

    public function test_chart_widget_data_ranges_and_limits(): void
    {
        $chart = ChartWidget::make('revenue-chart', 'Doanh thu theo ngày')
            ->ranges(ChartRange::make('7d', '7 ngày'), ChartRange::make('14d', '14 ngày'))
            ->defaultRange('14d')
            ->load(static fn (WidgetContext $ctx): ChartData => ChartData::make(['01/12', '02/12'])
                ->summary($ctx->timezone->getName().':'.$ctx->range)
                ->series(ChartSeries::make('Doanh thu', [100_000, 250_000])->color(Color::Success)));

        $defaultData = $chart->data($this->makeContext('Asia/Ho_Chi_Minh'));
        $this->assertSame('Asia/Ho_Chi_Minh:14d', $defaultData->summary);

        $explicitData = $chart->data($this->makeContext('UTC'), '7d');
        $this->assertSame('UTC:7d', $explicitData->summary);

        // Unknown range throws 422 HttpException.
        try {
            $chart->data($this->makeContext(), '999d');
            $this->fail('Expected 422 HttpException for unknown range');
        } catch (HttpException $e) {
            $this->assertSame(422, $e->getStatusCode());
        }

        // Missing load handler throws RuntimeException.
        try {
            ChartWidget::make('no-load', 'T')->data($this->makeContext());
            $this->fail('Expected RuntimeException');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString('has no load handler', $e->getMessage());
        }

        // 366 labels x 8 series succeeds.
        $labels366 = array_fill(0, 366, 'd');
        $vals366 = array_fill(0, 366, 1);
        $maxOk = ChartWidget::make('max-ok', 'Tối đa')->load(static function () use ($labels366, $vals366): ChartData {
            $d = ChartData::make($labels366);
            for ($i = 0; $i < 8; $i++) {
                $d->series(ChartSeries::make('S'.$i, $vals366));
            }

            return $d;
        });
        $gotMax = $maxOk->data($this->makeContext());
        $this->assertCount(366, $gotMax->labels);
        $this->assertCount(8, $gotMax->series);
        JsonSchema::assert('ChartWidgetData', Json::encode($gotMax));

        $ctx = $this->makeContext();

        // Empty chart data serializes as valid non-null arrays.
        $emptyJson = Json::encode(ChartWidget::make('empty', 'Trống')->load(static fn (): ChartData => ChartData::make())->data($ctx));
        JsonSchema::assert('ChartWidgetData', $emptyJson);
        $this->assertSame('{"labels":[],"series":[]}', $emptyJson);

        // 367 labels fail.
        $this->assertThrows(
            static fn () => ChartWidget::make('too-many-labels', 'Quá')->load(static fn (): ChartData => ChartData::make(array_fill(0, 367, 'd')))->data($ctx),
            '366',
        );

        // 9 series fail.
        $this->assertThrows(
            static fn () => ChartWidget::make('too-many-series', 'Quá')->load(static function (): ChartData {
                $d = ChartData::make(['01/12']);
                for ($i = 0; $i < 9; $i++) {
                    $d->series(ChartSeries::make('S', [1]));
                }

                return $d;
            })->data($ctx),
            'maximum is 8',
        );

        // Mismatch length fails.
        $this->assertThrows(
            static fn () => ChartWidget::make('mismatch', 'Lệch')->load(static fn (): ChartData => ChartData::make(['01/12', '02/12'])->series(ChartSeries::make('S', [1])))->data($ctx),
            'expected 2',
        );

        // NaN, +Inf, -Inf fail.
        foreach ([NAN, INF, -INF] as $bad) {
            $this->assertThrows(
                static fn () => ChartWidget::make('non-finite', 'X')->load(static fn (): ChartData => ChartData::make(['01/12', '02/12'])->series(ChartSeries::make('S', [1, $bad])))->data($ctx),
                'non-finite',
            );
        }

        // area_hero rejects > 1 series.
        $this->assertThrows(
            static fn () => ChartWidget::make('hero', 'Hero')->areaHero()->load(static fn (): ChartData => ChartData::make(['01/12'])
                ->series(ChartSeries::make('A', [1]), ChartSeries::make('B', [2])))->data($ctx),
            'at most 1',
        );

        // Empty series name fails.
        $this->assertThrows(
            static fn () => ChartWidget::make('empty-name', 'Tên')->load(static fn (): ChartData => ChartData::make(['01/12'])->series(ChartSeries::make('   ', [1])))->data($ctx),
            'empty name',
        );
    }

    private function makeContext(string $tz = 'UTC'): WidgetContext
    {
        return new WidgetContext(
            user: new GenericUser(['id' => 7]),
            timezone: new CarbonTimeZone($tz),
        );
    }

    private function assertThrows(callable $fn, string $expected): void
    {
        try {
            $fn();
            $this->fail("Expected InvalidArgumentException containing '{$expected}'");
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString($expected, $e->getMessage());
        }
    }
}
