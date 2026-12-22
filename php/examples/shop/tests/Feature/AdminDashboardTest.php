<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Order;
use App\Tinoleaf\Admin\Widgets\DashboardWidgets;
use Carbon\CarbonImmutable;
use Carbon\CarbonTimeZone;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;
use Tinoleaf\Widgets\WidgetContext;

final class AdminDashboardTest extends TestCase
{
    use RefreshDatabase;

    private function vn(int $month, int $day, int $hour, int $minute): CarbonImmutable
    {
        return CarbonImmutable::create(2026, $month, $day, $hour, $minute, 0, 'Asia/Ho_Chi_Minh');
    }

    private function createOrderAt(string $code, int $total, string $status, CarbonImmutable $placedAt): void
    {
        Order::query()->create([
            'code' => $code,
            'items_count' => 1,
            'total' => $total,
            'status' => $status,
            'placed_at' => $placedAt->setTimezone('UTC'),
        ]);
    }

    public function test_the_numbers_compare_this_month_with_the_last(): void
    {
        $this->travelTo($this->vn(12, 15, 10, 0));

        // Default dashboard period is 30d: [Nov 16, Dec 16), previous 30d: [Oct 17, Nov 16).
        // 00:30 on 1 December in Vietnam is still November in UTC: it counts for the current window.
        $this->createOrderAt('1001', 200_000, Order::STATUS_NEW, $this->vn(12, 1, 0, 30));
        $this->createOrderAt('1002', 500_000, Order::STATUS_PAID, $this->vn(12, 3, 10, 0));
        $this->createOrderAt('1003', 300_000, Order::STATUS_CANCEL, $this->vn(12, 5, 9, 0));
        // Previous 30d window [Oct 17, Nov 16).
        $this->createOrderAt('1004', 350_000, Order::STATUS_PAID, $this->vn(11, 10, 15, 0));
        $this->createOrderAt('1005', 100_000, Order::STATUS_REFUND, $this->vn(11, 1, 0, 10));
        // Older than previous 30d: must be ignored.
        $this->createOrderAt('1006', 900_000, Order::STATUS_PAID, $this->vn(10, 10, 9, 0));

        $cakes = $this->createCategory('Bánh kem', 'banh-kem');
        foreach (['BK-1' => 3, 'BK-2' => 0, 'BK-3' => 10] as $sku => $stock) {
            $this->createProduct($cakes, $sku, $sku, 100_000, $stock);
        }

        $boss = $this->createAdmin();
        $res = $this->actingAs($boss)->getJson('/admin/_widgets/so-lieu')->assertOk();
        $this->assertSchema('StatsData', $res);

        $stats = [];
        foreach ($res->json('stats') as $stat) {
            $stats[$stat['label']] = $stat;
        }

        $this->assertEquals(700_000, $stats['Doanh thu']['value']);
        $this->assertSame('+100,0%', $stats['Doanh thu']['badge']['label']);
        $this->assertSame('success', $stats['Doanh thu']['badge']['color']);
        $this->assertSame('350.000 đ', $stats['Doanh thu']['previous_value']);
        $this->assertCount(30, $stats['Doanh thu']['sparkline']);
        $this->assertEquals(700_000, array_sum($stats['Doanh thu']['sparkline']));

        $this->assertEquals(3, $stats['Đơn hàng']['value']);
        $this->assertSame('+50,0%', $stats['Đơn hàng']['badge']['label']);
        $this->assertSame('1 chờ xử lý', $stats['Đơn hàng']['description']);
        $this->assertSame('2', $stats['Đơn hàng']['previous_value']);
        $this->assertArrayNotHasKey('sparkline', $stats['Đơn hàng']);

        $this->assertEquals(350_000, $stats['Giá trị đơn trung bình']['value']);
        $this->assertSame('0,0%', $stats['Giá trị đơn trung bình']['badge']['label']);
        $this->assertSame('neutral', $stats['Giá trị đơn trung bình']['badge']['color']);
        $this->assertSame('350.000 đ', $stats['Giá trị đơn trung bình']['previous_value']);
        $this->assertEquals([200_000, 500_000], $stats['Giá trị đơn trung bình']['sparkline']);

        $this->assertEquals(2, $stats['Sắp hết hàng']['value']);
        $this->assertSame('Cần nhập', $stats['Sắp hết hàng']['badge']['label']);
        $this->assertSame('1 hết hẳn', $stats['Sắp hết hàng']['description']);

        $seven = $this->actingAs($boss)->getJson('/admin/_widgets/so-lieu?period=7d&compare=0')->assertOk();
        $this->assertSchema('StatsData', $seven);
        $this->assertEquals(0, $seven->json('stats.0.value'));
        $this->assertArrayNotHasKey('previous_value', (array) $seven->json('stats.0'));
        $this->assertArrayNotHasKey('badge', (array) $seven->json('stats.0'));

        $today = $this->actingAs($boss)->getJson('/admin/_widgets/so-lieu?period=today&compare=0')->assertOk();
        $this->assertSchema('StatsData', $today);
        $this->assertArrayNotHasKey('sparkline', (array) $today->json('stats.0'));
        $this->assertArrayNotHasKey('sparkline', (array) $today->json('stats.1'));
        $this->assertArrayNotHasKey('sparkline', (array) $today->json('stats.2'));

        $quarter = $this->actingAs($boss)->getJson('/admin/_widgets/so-lieu?period=quarter&compare=0')->assertOk();
        $this->assertSchema('StatsData', $quarter);
        $quarterSpark = $quarter->json('stats.0.sparkline');
        $this->assertIsArray($quarterSpark);
        $this->assertGreaterThanOrEqual(2, count($quarterSpark));
        $this->assertLessThanOrEqual(60, count($quarterSpark));
        $this->assertArrayNotHasKey('sparkline', (array) $quarter->json('stats.1'));
        $this->assertEquals([900_000, 350_000, 200_000, 500_000], $quarter->json('stats.2.sparkline'));

        $this->actingAs($boss)->getJson('/admin/_widgets/so-lieu?period=999d')->assertStatus(422);
    }

    public function test_the_latest_orders_come_first(): void
    {
        $this->travelTo($this->vn(12, 15, 10, 0));
        foreach (['1001', '1002', '1003', '1004', '1005', '1006'] as $idx => $code) {
            $this->createOrderAt($code, 100_000, Order::STATUS_PAID, $this->vn(12, $idx + 1, 9, 0));
        }

        $boss = $this->createAdmin();
        $res = $this->actingAs($boss)->getJson('/admin/_widgets/don-moi')->assertOk();
        $this->assertSchema('TableWidgetData', $res);

        $codes = array_column($res->json('data'), 'code');
        $this->assertSame(['1006', '1005', '1004', '1003', '1002'], $codes);
    }

    public function test_the_menu_counts_waiting_orders(): void
    {
        $this->createOrderAt('1001', 100_000, Order::STATUS_NEW, $this->vn(12, 1, 9, 0));
        $this->createOrderAt('1002', 100_000, Order::STATUS_NEW, $this->vn(12, 2, 9, 0));
        $this->createOrderAt('1003', 100_000, Order::STATUS_PAID, $this->vn(12, 3, 9, 0));

        $boss = $this->createAdmin('owner');
        $res = $this->actingAs($boss)->getJson('/admin/_schema?page=')->assertOk();
        $this->assertSchema('Page', $res);

        $navigation = $res->json('navigation');
        $groups = [];
        foreach ($navigation as $group) {
            $label = $group['label'] ?? '';
            $groups[] = $label;
            if ($label !== 'Bán hàng') {
                continue;
            }
            $this->assertSame('orders', $group['items'][0]['page']);
            $this->assertSame(2, $group['items'][0]['badge']);
            $this->assertSame('customers', $group['items'][1]['page']);
            $this->assertArrayNotHasKey('badge', $group['items'][1]);
        }

        $this->assertSame(['', 'Bán hàng', 'Hàng hoá', ''], $groups);
        $last = $navigation[count($navigation) - 1];
        $this->assertCount(1, $last['items']);
        $this->assertSame('cai-dat', $last['items'][0]['page']);
    }

    public function test_the_revenue_chart_buckets_paid_orders_in_vietnam_timezone(): void
    {
        $this->travelTo($this->vn(12, 15, 10, 0));

        $this->createOrderAt('2001', 400_000, Order::STATUS_PAID, $this->vn(12, 8, 23, 30));
        $this->createOrderAt('2002', 250_000, Order::STATUS_PAID, $this->vn(12, 9, 0, 30));
        $this->createOrderAt('2003', 600_000, Order::STATUS_PAID, $this->vn(12, 14, 23, 30));
        $this->createOrderAt('2004', 350_000, Order::STATUS_PAID, $this->vn(12, 15, 0, 30));
        $this->createOrderAt('2005', 999_000, Order::STATUS_NEW, $this->vn(12, 15, 1, 0));
        $this->createOrderAt('2006', 888_000, Order::STATUS_SHIP, $this->vn(12, 15, 2, 0));
        $this->createOrderAt('2007', 777_000, Order::STATUS_CANCEL, $this->vn(12, 14, 10, 0));
        $this->createOrderAt('2008', 666_000, Order::STATUS_REFUND, $this->vn(12, 14, 11, 0));

        $boss = $this->createAdmin();

        // 7d page period: [09/12, 15/12] -> 7 labels, total = 1.200.000 đ, prev 7d = 400k -> +200,0%.
        $http7d = $this->actingAs($boss)->getJson('/admin/_widgets/revenue-chart?period=7d')->assertOk();
        $this->assertSchema('ChartWidgetData', $http7d);
        $this->assertSame(['09/12', '10/12', '11/12', '12/12', '13/12', '14/12', '15/12'], $http7d->json('labels'));
        $this->assertCount(1, $http7d->json('series'));
        $this->assertSame('Doanh thu', $http7d->json('series.0.name'));
        $this->assertEquals([250_000, 0, 0, 0, 0, 600_000, 350_000], $http7d->json('series.0.values'));
        $this->assertSame('1.200.000 đ', $http7d->json('summary'));
        $this->assertSame('+200,0%', $http7d->json('delta'));

        // compare=0 omits delta.
        $http7dNoCmp = $this->actingAs($boss)->getJson('/admin/_widgets/revenue-chart?period=7d&compare=0')->assertOk();
        $this->assertSchema('ChartWidgetData', $http7dNoCmp);
        $this->assertSame('1.200.000 đ', $http7dNoCmp->json('summary'));
        $this->assertArrayNotHasKey('delta', (array) $http7dNoCmp->json());

        // Default dashboard period (30d) includes 08/12 (400k) as well -> total = 1.600.000 đ.
        $http30d = $this->actingAs($boss)->getJson('/admin/_widgets/revenue-chart')->assertOk();
        $this->assertSchema('ChartWidgetData', $http30d);
        $labels30d = $http30d->json('labels');
        $this->assertCount(30, $labels30d);
        $this->assertSame('16/11', $labels30d[0]);
        $this->assertSame('15/12', $labels30d[29]);
        $byLabel = array_combine($labels30d, $http30d->json('series.0.values'));
        $this->assertEquals(400_000, $byLabel['08/12']);
        $this->assertEquals(250_000, $byLabel['09/12']);
        $this->assertEquals(600_000, $byLabel['14/12']);
        $this->assertEquals(350_000, $byLabel['15/12']);
        $this->assertSame('1.600.000 đ', $http30d->json('summary'));

        // Direct call without page period falls back to 14 daily labels.
        $chart = DashboardWidgets::revenueChart();
        $ctx = new WidgetContext(user: $boss, timezone: new CarbonTimeZone('Asia/Ho_Chi_Minh'));
        $data14d = $chart->data($ctx, '');
        $this->assertCount(14, $data14d->labels);
        $this->assertSame('02/12', $data14d->labels[0]);
        $this->assertSame('15/12', $data14d->labels[13]);
        $this->assertSame('1.600.000 đ', $data14d->summary);

        $donut7d = $this->actingAs($boss)->getJson('/admin/_widgets/orders-by-status?period=7d')->assertOk();
        $this->assertSchema('ChartWidgetData', $donut7d);
        $this->assertSame(['Đã thanh toán', 'Đang giao', 'Chờ xử lý', 'Đã huỷ', 'Hoàn tiền'], $donut7d->json('labels'));
        $this->assertEquals([3, 1, 1, 1, 1], $donut7d->json('series.0.values'));
        $this->assertSame('7', $donut7d->json('summary'));

        $res = $this->actingAs($boss)->getJson('/admin/_schema?page=')->assertOk();
        $this->assertSchema('Page', $res);
        $widgets = $res->json('widgets');
        $this->assertCount(5, $widgets);
        $this->assertSame('so-lieu', $widgets[0]['id']);
        $this->assertSame('full', $widgets[0]['span']);
        $this->assertSame('revenue-chart', $widgets[1]['id']);
        $this->assertSame('chart', $widgets[1]['type']);
        $this->assertSame('main', $widgets[1]['span']);
        $this->assertTrue($widgets[1]['table_view']);
        $this->assertTrue($widgets[1]['csv_download']);
        $this->assertArrayNotHasKey('ranges', $widgets[1]);
        $this->assertArrayNotHasKey('default_range', $widgets[1]);
        $this->assertSame('orders-by-status', $widgets[2]['id']);
        $this->assertSame('chart', $widgets[2]['type']);
        $this->assertSame('donut', $widgets[2]['variant']);
        $this->assertSame('side', $widgets[2]['span']);
        $this->assertTrue($widgets[2]['table_view']);
        $this->assertTrue($widgets[2]['csv_download']);
        $this->assertSame('don-moi', $widgets[3]['id']);
        $this->assertSame('full', $widgets[3]['span']);
        $this->assertSame('don-cho-xac-nhan', $widgets[4]['id']);
        $this->assertSame('full', $widgets[4]['span']);
    }
}
