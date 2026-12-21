<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\Order;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

final class AdminGlobalSearchTest extends TestCase
{
    use RefreshDatabase;

    public function test_the_topbar_search_opens_orders_products_and_customers(): void
    {
        $admin = $this->createAdmin();
        $ngan = Customer::query()->create([
            'name' => 'Nguyễn Kim Ngân',
            'email' => 'ngan@example.vn',
            'tier' => 'regular',
        ]);
        $order = Order::query()->create([
            'code' => 'DH-24017',
            'customer_id' => $ngan->id,
            'items_count' => 1,
            'total' => 390_000,
            'status' => Order::STATUS_PAID,
            'placed_at' => now(),
        ]);
        $cakes = $this->createCategory('Bánh kem', 'banh-kem');
        $strawberry = $this->createProduct($cakes, 'Bánh kem dâu', 'BK-0142', 390_000, 10);

        $orderRes = $this->actingAs($admin)->getJson('/admin/_search?q=dh-24017')->assertOk();
        $this->assertSchema('GlobalSearchResponse', $orderRes);
        $this->assertEquals([
            [
                'resource' => 'orders',
                'resource_label' => 'Đơn hàng',
                'icon' => 'clipboard',
                'key' => (string) $order->id,
                'title' => 'DH-24017',
                'subtitle' => 'Đã thanh toán',
                'href' => "/admin/orders/{$order->id}",
            ],
        ], $orderRes->json('hits'));

        $productRes = $this->actingAs($admin)->getJson('/admin/_search?q=bk-0142')->assertOk();
        $this->assertSchema('GlobalSearchResponse', $productRes);
        $this->assertCount(1, $productRes->json('hits'));
        $this->assertSame("/admin/products/{$strawberry->id}", $productRes->json('hits.0.href'));

        $customerRes = $this->actingAs($admin)->getJson('/admin/_search?q=kim%20ngan')->assertOk();
        $this->assertSchema('GlobalSearchResponse', $customerRes);
        $this->assertCount(1, $customerRes->json('hits'));
        $this->assertSame("/admin/customers/{$ngan->id}", $customerRes->json('hits.0.href'));
        $this->assertSame('ngan@example.vn', $customerRes->json('hits.0.subtitle'));
    }

    public function test_the_bar_shows_on_every_page_of_the_panel_only(): void
    {
        $admin = $this->createAdmin();
        $page = $this->actingAs($admin)->getJson('/admin/_schema?page=orders')->assertOk();
        $this->assertSchema('Page', $page);
        $this->assertSame('Tìm đơn hàng, sản phẩm, khách hàng', $page->json('global_search.placeholder'));

        $shopper = $this->createShopper();
        $this->actingAs($shopper)->getJson('/admin/_search?q=a')->assertForbidden();
    }
}
