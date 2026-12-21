<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Order;
use App\Models\Product;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Tests\TestCase;

final class AdminWarehouseTest extends TestCase
{
    use RefreshDatabase;

    private function createWaitingOrder(string $code, string $status): Order
    {
        return Order::query()->create([
            'code' => $code,
            'items_count' => 2,
            'total' => 300_000,
            'status' => $status,
            'placed_at' => now(),
        ]);
    }

    public function test_warehouse_shell_exposes_brand_and_colors(): void
    {
        $response = $this->get('/warehouse')->assertOk();
        $boot = $this->extractBootPayload($response);

        $this->assertSame('warehouse', $boot['panel']['id']);
        $this->assertSame('Bếp & Kho', $boot['panel']['brand']['name']);
        $this->assertSame('#0f766e', $boot['panel']['brand']['color']);
        $this->assertSame('#134e4a', $boot['panel']['brand']['chrome_color']);
        $this->assertTrue($boot['panel']['has_profile']);
        $this->assertArrayNotHasKey('login_hero', $boot['panel']['brand']);
        $this->assertArrayNotHasKey('context_picker', $boot['panel']);
        $this->assertArrayNotHasKey('compact_topbar', $boot['panel']);
    }

    public function test_kitchen_staff_reach_only_the_warehouse(): void
    {
        $staff = $this->createKitchen();
        $res = $this->actingAs($staff)->getJson('/warehouse/_schema?page=')->assertOk();
        $this->assertSchema('Page', $res);
        $this->assertSecurityHeaders($res);
        $this->assertEmpty($res->json('panels') ?? []);

        foreach (['/admin/_schema?page=', '/admin/_rows/orders', '/admin/_rows/products'] as $path) {
            $this->actingAs($staff)->getJson($path)->assertForbidden();
        }

        $shopper = $this->createShopper();
        $this->actingAs($shopper)->getJson('/warehouse/_schema?page=')->assertForbidden();

        Auth::forgetGuards();
        $this->getJson('/warehouse/_rows/orders')->assertUnauthorized();
    }

    public function test_an_admin_switches_between_both_panels(): void
    {
        $admin = $this->createAdmin('owner');

        foreach (['admin', 'warehouse'] as $current) {
            $res = $this->actingAs($admin)->getJson("/{$current}/_schema?page=")->assertOk();
            $this->assertSchema('Page', $res);
            $panels = $res->json('panels');
            $this->assertCount(2, $panels);
            $this->assertSame('admin', $panels[0]['id']);
            $this->assertSame($current === 'admin', (bool) ($panels[0]['current'] ?? false));
            $this->assertSame('warehouse', $panels[1]['id']);
            $this->assertSame($current === 'warehouse', (bool) ($panels[1]['current'] ?? false));
        }
    }

    public function test_staff_see_orders_to_prepare_and_cannot_change_them(): void
    {
        $staff = $this->createKitchen();
        $waiting = $this->createWaitingOrder('DH-NEW-01', Order::STATUS_NEW);
        $paid = $this->createWaitingOrder('DH-PAID-02', Order::STATUS_PAID);

        $rows = $this->actingAs($staff)->getJson('/warehouse/_rows/orders')->assertOk();
        $this->assertSchema('Rows', $rows);
        $data = $rows->json('data');
        $this->assertCount(1, $data);
        $this->assertSame('DH-NEW-01', $data[0]['code']);

        $this->actingAs($staff)->getJson("/warehouse/_schema?page=orders/{$waiting->id}")->assertOk();
        $this->actingAs($staff)->getJson("/warehouse/_schema?page=orders/{$paid->id}")->assertNotFound();

        $record = "/warehouse/_records/orders/{$waiting->id}";
        $this->actingAs($staff)->patchJson($record, [])->assertForbidden();
        $this->actingAs($staff)->deleteJson($record)->assertForbidden();
        $this->actingAs($staff)->postJson('/warehouse/_records/orders', [])->assertForbidden();

        $this->assertSame(Order::STATUS_NEW, Order::query()->findOrFail($waiting->id)->status);
    }

    public function test_staff_change_only_the_stock(): void
    {
        $staff = $this->createKitchen();
        $cakes = $this->createCategory('Bánh kem', 'banh-kem');
        $cake = $this->createProduct($cakes, 'Bánh kem dâu', 'BK-0001', 390_000, 10);
        $record = "/warehouse/_records/stock/{$cake->id}";

        $this->actingAs($staff)->patchJson($record, ['stock' => -1])->assertStatus(422);
        $this->actingAs($staff)
            ->patchJson($record, ['stock' => 12, 'price' => 1, 'name' => 'Đổi tên'])
            ->assertOk();

        $reloaded = Product::query()->findOrFail($cake->id);
        $this->assertSame(12, $reloaded->stock);
        $this->assertSame(390_000, $reloaded->price);
        $this->assertSame('Bánh kem dâu', $reloaded->name);

        $this->actingAs($staff)->deleteJson($record)->assertForbidden();
        $this->actingAs($staff)->postJson('/warehouse/_records/stock', ['stock' => 1])->assertForbidden();
    }
}
