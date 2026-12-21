<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Order;
use App\Models\Product;
use App\Models\User;
use App\Tinoleaf\Warehouse\Resources\PreparingOrderResource;
use App\Tinoleaf\Warehouse\Resources\StockResource;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;
use Tinoleaf\Schema\Json;

final class AdminWarehouseTest extends TestCase
{
    use RefreshDatabase;

    public function test_warehouse_shell_exposes_brand_and_colors(): void
    {
        $response = $this->get('/warehouse');
        $response->assertOk();

        $html = (string) $response->getContent();
        preg_match('/data-boot="([^"]+)"/', $html, $matches);
        $this->assertNotEmpty($matches[1] ?? '');

        $decodedJson = html_entity_decode($matches[1], ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        Json::decode('Boot', $decodedJson);
        $boot = json_decode($decodedJson, true, 512, JSON_THROW_ON_ERROR);

        $this->assertSame('warehouse', $boot['panel']['id']);
        $this->assertSame('Bếp & Kho', $boot['panel']['brand']['name']);
        $this->assertSame('#0f766e', $boot['panel']['brand']['color']);
        $this->assertSame('#134e4a', $boot['panel']['brand']['chrome_color']);
        $this->assertTrue($boot['panel']['has_profile']);
        $this->assertArrayNotHasKey('login_hero', $boot['panel']['brand']);
        $this->assertArrayNotHasKey('context_picker', $boot['panel']);
        $this->assertArrayNotHasKey('compact_topbar', $boot['panel']);
    }

    public function test_kitchen_staff_reach_only_warehouse_and_see_no_panel_switcher(): void
    {
        $staff = User::factory()->create([
            'is_admin' => false,
            'is_warehouse' => true,
            'role' => 'kitchen',
        ]);
        $shopper = User::factory()->create([
            'is_admin' => false,
            'is_warehouse' => false,
        ]);

        Order::factory()->create(['status' => Order::STATUS_NEW]);
        Order::factory()->create(['status' => Order::STATUS_PAID]);

        $schemaResponse = $this->actingAs($staff)->getJson('/warehouse/_schema?page=');
        $schemaResponse->assertOk();
        Json::decode('Page', (string) $schemaResponse->getContent());

        $data = $schemaResponse->json();
        $this->assertSame('dashboard', $data['page']['kind']);
        $this->assertArrayNotHasKey('panels', $data);

        $navItems = [];
        foreach ($data['navigation'] as $group) {
            foreach ($group['items'] as $item) {
                $navItems[$item['page']] = $item;
            }
        }
        $this->assertArrayHasKey('orders', $navItems);
        $this->assertSame(1, $navItems['orders']['badge']);
        $this->assertArrayHasKey('stock', $navItems);

        // Kitchen staff can open preparing-orders, stock, and profile schemas.
        foreach (['orders', 'stock', 'profile'] as $page) {
            $res = $this->actingAs($staff)->getJson("/warehouse/_schema?page={$page}")->assertOk();
            Json::decode('Page', (string) $res->getContent());
        }

        // Kitchen staff cannot reach /admin; shopper cannot reach /warehouse; guest gets 401.
        $this->actingAs($staff)->getJson('/admin/_me')->assertForbidden();
        $this->actingAs($shopper)->getJson('/warehouse/_schema?page=')->assertForbidden();
        auth()->logout();
        $this->getJson('/warehouse/_schema?page=')->assertUnauthorized();
    }

    public function test_admin_sees_panel_switcher_on_warehouse(): void
    {
        $admin = User::factory()->create([
            'is_admin' => true,
            'role' => 'owner',
        ]);

        $response = $this->actingAs($admin)->getJson('/warehouse/_schema?page=');
        $response->assertOk();

        $panels = $response->json('panels');
        $this->assertCount(2, $panels);
        $this->assertSame('admin', $panels[0]['id']);
        $this->assertFalse($panels[0]['current'] ?? false);
        $this->assertSame('warehouse', $panels[1]['id']);
        $this->assertTrue($panels[1]['current'] ?? false);
    }

    public function test_warehouse_resources_scope_queries_policies_and_stock_updates(): void
    {
        $staff = User::factory()->create(['is_warehouse' => true]);
        $waiting = Order::factory()->create(['code' => 'DH-NEW-01', 'status' => Order::STATUS_NEW]);
        Order::factory()->create(['code' => 'DH-PAID-02', 'status' => Order::STATUS_PAID]);

        $preparingIds = PreparingOrderResource::query($staff)->pluck('id')->all();
        $this->assertSame([$waiting->id], $preparingIds);
        $this->assertSame(1, PreparingOrderResource::navigationBadge($staff));
        $this->assertTrue(PreparingOrderResource::canViewAny($staff));
        $this->assertTrue(PreparingOrderResource::canView($staff, $waiting));
        $this->assertFalse(PreparingOrderResource::canCreate($staff));
        $this->assertFalse(PreparingOrderResource::canUpdate($staff, $waiting));
        $this->assertFalse(PreparingOrderResource::canDelete($staff, $waiting));

        $category = Category::factory()->create();
        $live = Product::factory()->create(['category_id' => $category->id, 'name' => 'Bánh kem dâu', 'price' => 390_000, 'stock' => 10]);
        $trashed = Product::factory()->create(['category_id' => $category->id]);
        $trashed->delete();

        $stockIds = StockResource::query($staff)->pluck('id')->all();
        $this->assertSame([$live->id], $stockIds);
        $this->assertTrue(StockResource::canViewAny($staff));
        $this->assertTrue(StockResource::canView($staff, $live));
        $this->assertTrue(StockResource::canUpdate($staff, $live));
        $this->assertFalse(StockResource::canCreate($staff));
        $this->assertFalse(StockResource::canDelete($staff, $live));

        StockResource::updateRecord($live, ['stock' => 12, 'price' => 1, 'name' => 'Đổi tên'], $staff);
        $live->refresh();
        $this->assertSame(12, $live->stock);
        $this->assertSame(390_000, $live->price);
        $this->assertSame('Bánh kem dâu', $live->name);
    }
}
