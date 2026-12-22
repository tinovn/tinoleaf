<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Widgets;

use Carbon\CarbonTimeZone;
use Illuminate\Auth\GenericUser;
use InvalidArgumentException;
use PHPUnit\Framework\TestCase;
use Tinoleaf\Schema\ChartVariant;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\WidgetSpan;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Widgets\ChartData;
use Tinoleaf\Widgets\ChartSeries;
use Tinoleaf\Widgets\ChartWidget;
use Tinoleaf\Widgets\Stat;
use Tinoleaf\Widgets\StatsWidget;
use Tinoleaf\Widgets\StatValue;
use Tinoleaf\Widgets\WidgetContext;

final class DonutAndSparklineTest extends TestCase
{
    private function context(): WidgetContext
    {
        return new WidgetContext(
            user: new GenericUser(['id' => 1]),
            timezone: new CarbonTimeZone('Asia/Ho_Chi_Minh'),
        );
    }

    public function test_default_off_chart_and_stat_omit_v1_19_keys(): void
    {
        $chart = ChartWidget::make('legacy-bar', 'Doanh thu cũ')
            ->bar()
            ->money('VND')
            ->load(static fn (): ChartData => ChartData::make(['01/12', '02/12'])
                ->series(ChartSeries::make('Doanh thu', [100_000, 200_000])));

        $chartJson = Json::encode($chart->toSchema());
        JsonSchema::assert('ChartWidget', $chartJson);
        $decodedChart = json_decode($chartJson, true, 512, JSON_THROW_ON_ERROR);
        $this->assertSame('bar', $decodedChart['variant']);
        $this->assertArrayNotHasKey('table_view', $decodedChart);
        $this->assertArrayNotHasKey('csv_download', $decodedChart);

        $stats = StatsWidget::make('legacy-stats')
            ->stat(Stat::number('Đơn hàng', static fn (): StatValue => StatValue::of(100)));
        $statsJson = Json::encode($stats->load($this->context()));
        JsonSchema::assert('StatsData', $statsJson);
        $decodedStats = json_decode($statsJson, true, 512, JSON_THROW_ON_ERROR);
        $this->assertArrayNotHasKey('sparkline', $decodedStats['stats'][0]);
    }

    public function test_donut_schema_and_valid_data(): void
    {
        $chart = ChartWidget::make('orders-by-status', 'Tỷ trọng đơn theo trạng thái')
            ->donut()
            ->span(WidgetSpan::Side)
            ->number()
            ->tableView()
            ->csvDownload()
            ->load(static fn (): ChartData => ChartData::make(['Đã thanh toán', 'Đang giao', 'Chờ xử lý'])
                ->summary('120')
                ->series(ChartSeries::make('Số đơn', [80, 25, 15])));

        $chart->validate();
        $schema = $chart->toSchema();
        $this->assertSame(ChartVariant::Donut, $schema->variant);
        $this->assertTrue($schema->table_view);
        $this->assertTrue($schema->csv_download);

        $schemaJson = Json::encode($schema);
        JsonSchema::assert('ChartWidget', $schemaJson);
        $decoded = json_decode($schemaJson, true, 512, JSON_THROW_ON_ERROR);
        $this->assertSame('donut', $decoded['variant']);
        $this->assertTrue($decoded['table_view']);
        $this->assertTrue($decoded['csv_download']);

        $dataJson = Json::encode($chart->data($this->context()));
        JsonSchema::assert('ChartWidgetData', $dataJson);
        $data = json_decode($dataJson, true, 512, JSON_THROW_ON_ERROR);
        $this->assertSame('120', $data['summary']);
        $this->assertSame([80, 25, 15], $data['series'][0]['values']);
    }

    public function test_donut_rejects_multiple_series(): void
    {
        $chart = ChartWidget::make('donut-multi', 'Donut hai chuỗi')
            ->donut()
            ->load(static fn (): ChartData => ChartData::make(['A', 'B'])
                ->series(
                    ChartSeries::make('S1', [10, 20]),
                    ChartSeries::make('S2', [5, 15]),
                ));

        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage('at most 1 is allowed');
        $chart->data($this->context());
    }

    public function test_donut_rejects_negative_values(): void
    {
        $chart = ChartWidget::make('donut-neg', 'Donut số âm')
            ->donut()
            ->load(static fn (): ChartData => ChartData::make(['A', 'B'])
                ->series(ChartSeries::make('S1', [10, -1])));

        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage('negative value');
        $chart->data($this->context());
    }

    public function test_sparkline_emits_valid_points_and_omits_short_arrays(): void
    {
        $widget = StatsWidget::make('stats-spark')
            ->stat(
                Stat::money(
                    'Doanh thu',
                    static fn (): StatValue => StatValue::of(140_570_000)
                        ->sparkline([12_500_000, 18_400_000, 15_200_000, 22_100_000]),
                )->color(Color::Success),
            )
            ->stat(
                Stat::number('Một điểm', static fn (): StatValue => StatValue::of(5)->sparkline([5])),
            )
            ->stat(
                Stat::number('Rỗng', static fn (): StatValue => StatValue::of(0)->sparkline([])),
            );

        $json = Json::encode($widget->load($this->context()));
        JsonSchema::assert('StatsData', $json);
        $decoded = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
        $this->assertSame([12_500_000, 18_400_000, 15_200_000, 22_100_000], $decoded['stats'][0]['sparkline']);
        $this->assertArrayNotHasKey('sparkline', $decoded['stats'][1]);
        $this->assertArrayNotHasKey('sparkline', $decoded['stats'][2]);
    }

    public function test_sparkline_rejects_more_than_60_points(): void
    {
        $points = range(1, 61);
        $stat = Stat::number('Quá dài', static fn (): StatValue => StatValue::of(61)->sparkline($points));

        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage('maximum is 60');
        $stat->load($this->context());
    }

    public function test_sparkline_rejects_nan_and_infinity(): void
    {
        $nanStat = Stat::number('NaN', static fn (): StatValue => StatValue::of(10)->sparkline([1.0, NAN, 3.0]));
        try {
            $nanStat->load($this->context());
            $this->fail('Expected NAN sparkline to fail');
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('non-finite', $e->getMessage());
        }

        $infStat = Stat::number('Inf', static fn (): StatValue => StatValue::of(10)->sparkline([1.0, INF]));
        $this->expectException(InvalidArgumentException::class);
        $this->expectExceptionMessage('non-finite');
        $infStat->load($this->context());
    }
}
