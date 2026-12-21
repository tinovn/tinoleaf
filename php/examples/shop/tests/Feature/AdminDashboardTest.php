<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Customer;
use App\Models\Order;
use App\Models\Product;
use App\Models\User;
use App\Tinoleaf\Admin\Widgets\DashboardWidgets;
use Carbon\CarbonTimeZone;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;
use Tinoleaf\Schema\Color;
use Tinoleaf\Schema\Json;
use Tinoleaf\Widgets\WidgetContext;

final class AdminDashboardTest extends TestCase
{
    use RefreshDatabase;

    public function test_dashboard_widgets_build_valid_schemas_and_compute_data(): void
    {
        $admin = User::factory()->create(['is_admin' => true, 'role' => 'owner']);
        $category = Category::factory()->create();
        $customer = Customer::factory()->create();

        Product::factory()->create(['category_id' => $category->id, 'stock' => 0]);
        Product::factory()->create(['category_id' => $category->id, 'stock' => 5]);
        Product::factory()->create(['category_id' => $category->id, 'stock' => 25]);

        Order::factory()->create([
            'customer_id' => $customer->id,
            'status' => Order::STATUS_NEW,
            'total' => 200_000,
            'placed_at' => now(),
        ]);
        Order::factory()->create([
            'customer_id' => $customer->id,
            'status' => Order::STATUS_PAID,
            'total' => 350_000,
            'placed_at' => now(),
        ]);
        Order::factory()->create([
            'customer_id' => $customer->id,
            'status' => Order::STATUS_CANCEL,
            'total' => 999_000,
            'placed_at' => now(),
        ]);

        $ctx = new WidgetContext(
            user: $admin,
            timezone: new CarbonTimeZone('Asia/Ho_Chi_Minh'),
        );

        $statsWidget = DashboardWidgets::numbers();
        $statsWidget->validate();
        $statsData = $statsWidget->load($ctx);
        Json::decode('StatsData', Json::encode($statsData));

        $this->assertCount(4, $statsData->stats);
        $this->assertSame('Doanh thu tháng', $statsData->stats[0]->label);
        $this->assertSame(550_000, $statsData->stats[0]->value);
        $this->assertSame('Đơn hàng', $statsData->stats[1]->label);
        $this->assertSame(3, $statsData->stats[1]->value);
        $this->assertSame('1 chờ xử lý', $statsData->stats[1]->description);
        $this->assertSame('Khách mới', $statsData->stats[2]->label);
        $this->assertSame(1, $statsData->stats[2]->value);
        $this->assertSame('Sắp hết hàng', $statsData->stats[3]->label);
        $this->assertSame(2, $statsData->stats[3]->value);
        $this->assertSame('1 hết hẳn', $statsData->stats[3]->description);
        $this->assertSame('Cần nhập', $statsData->stats[3]->badge?->label);
        $this->assertSame(Color::Warning, $statsData->stats[3]->badge?->color);

        $chartWidget = DashboardWidgets::revenueChart();
        $chartWidget->validate();
        $chartData = $chartWidget->data($ctx, '7d');
        Json::decode('ChartWidgetData', Json::encode($chartData));

        $this->assertCount(7, $chartData->labels);
        $this->assertSame('350.000 đ', $chartData->summary);
        $this->assertCount(1, $chartData->series);
        $this->assertSame('Doanh thu', $chartData->series[0]->name);
        $this->assertSame(350_000.0, array_sum($chartData->series[0]->values));

        $latestWidget = DashboardWidgets::latestOrders();
        $latestWidget->validate();
        $this->assertSame('don-moi', $latestWidget->getId());
        $this->assertSame(5, $latestWidget->getLimit());

        $pendingWidget = DashboardWidgets::pendingOrders();
        $pendingWidget->validate();
        $narrow = $pendingWidget->getQueryNarrow();
        $this->assertNotNull($narrow);
        $pendingCount = $narrow(Order::query(), $admin)->count();
        $this->assertSame(1, $pendingCount);
    }
}
