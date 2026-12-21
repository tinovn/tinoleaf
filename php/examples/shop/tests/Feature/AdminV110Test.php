<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\Order;
use App\Models\Product;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

final class AdminV110Test extends TestCase
{
    use RefreshDatabase;

    public function test_shop_v110_warehouse_chrome_color(): void
    {
        $boss = $this->createAdmin();

        $whShell = $this->get('/warehouse')->assertOk();
        $whBoot = $this->extractBootPayload($whShell);
        $this->assertSame('#0f766e', $whBoot['panel']['brand']['color']);
        $this->assertSame('#134e4a', $whBoot['panel']['brand']['chrome_color']);

        $whPage = $this->actingAs($boss)->getJson('/warehouse/_schema?page=')->assertOk();
        $this->assertSchema('Page', $whPage);
        $this->assertSame('#0f766e', $whPage->json('panel.brand.color'));
        $this->assertSame('#134e4a', $whPage->json('panel.brand.chrome_color'));

        $adminPage = $this->actingAs($boss)->getJson('/admin/_schema?page=')->assertOk();
        $this->assertSchema('Page', $adminPage);
        $this->assertStringNotContainsString('"chrome_color"', (string) $adminPage->getContent());
    }

    public function test_shop_v110_link_actions_relations_and_empty_action(): void
    {
        Storage::fake('local');
        $this->seed(DatabaseSeeder::class);
        $boss = $this->createAdmin();

        $croissant = Product::query()->where('sku', 'BN-0007')->firstOrFail();
        $croissantKey = (string) $croissant->id;
        $wantCatUrl = "/admin/categories/{$croissant->category_id}/edit";

        foreach (['/edit', ''] as $suffix) {
            $res = $this->actingAs($boss)
                ->getJson("/admin/_schema?page=products/{$croissantKey}{$suffix}")
                ->assertOk();
            $this->assertSchema('Page', $res);

            $viewCat = null;
            foreach ($res->json('actions') ?? [] as $action) {
                if (($action['name'] ?? '') === 'view-category') {
                    $viewCat = $action;
                }
            }
            $this->assertIsArray($viewCat);
            $this->assertTrue((bool) ($viewCat['link'] ?? false));
            $this->assertFalse((bool) ($viewCat['new_tab'] ?? false));
            $this->assertSame('tag', $viewCat['icon'] ?? null);
            $this->assertSame('Xem danh mục', $viewCat['label'] ?? null);
            $this->assertSame($wantCatUrl, $viewCat['url'] ?? null);

            $relations = $res->json('relations');
            $this->assertCount(1, $relations);
            $this->assertSame('tags', $relations[0]['name']);

            $emptyState = $relations[0]['table']['empty_state'] ?? null;
            $this->assertIsArray($emptyState);
            $this->assertSame('Sản phẩm chưa có nhãn', $emptyState['title']);
            $this->assertSame('Gắn nhãn để lọc sản phẩm nhanh hơn.', $emptyState['description']);
            $this->assertSame('Xem danh sách nhãn', $emptyState['action']['label'] ?? null);
            $this->assertSame('/admin/tags', $emptyState['action']['url'] ?? null);
        }

        // POST _action for link action returns 404.
        $this->actingAs($boss)
            ->postJson('/admin/_action/products/view-category', ['key' => $croissantKey])
            ->assertStatus(404);

        // Orders table row link action "view-customer" (new_tab).
        $ordersSchema = $this->actingAs($boss)->getJson('/admin/_schema?page=orders')->assertOk();
        $this->assertSchema('Page', $ordersSchema);
        $viewCust = null;
        foreach ($ordersSchema->json('table.actions') ?? [] as $ra) {
            if (($ra['type'] ?? '') === 'custom' && ($ra['name'] ?? '') === 'view-customer') {
                $viewCust = $ra;
            }
        }
        $this->assertIsArray($viewCust);
        $this->assertTrue((bool) ($viewCust['link'] ?? false));
        $this->assertTrue((bool) ($viewCust['new_tab'] ?? false));
        $this->assertSame('user', $viewCust['icon'] ?? null);
        $this->assertSame('Xem khách hàng', $viewCust['label'] ?? null);
        $this->assertArrayNotHasKey('url', $viewCust);

        $ordersRows = $this->actingAs($boss)->getJson('/admin/_rows/orders?per_page=50')->assertOk();
        $this->assertSchema('Rows', $ordersRows);
        $sawWithCustomer = false;
        $sawGuest = false;
        foreach ($ordersRows->json('data') as $row) {
            if (($row['customer.name'] ?? null) === null) {
                $sawGuest = true;
                $this->assertFalse((bool) ($row['_can']['actions']['view-customer'] ?? false));
                $this->assertArrayNotHasKey('view-customer', $row['_action_urls'] ?? []);
            } else {
                $sawWithCustomer = true;
                $this->assertTrue((bool) ($row['_can']['actions']['view-customer'] ?? false));
                $this->assertStringStartsWith('/admin/customers/', (string) ($row['_action_urls']['view-customer'] ?? ''));
            }
        }
        $this->assertTrue($sawWithCustomer && $sawGuest);

        $firstOrderKey = (string) $ordersRows->json('data.0._key');
        $this->actingAs($boss)
            ->postJson('/admin/_action/orders/view-customer', ['key' => $firstOrderKey])
            ->assertStatus(404);

        // Customer "orders" relation hidden on edit page, shown with can.create=true on view page.
        $cust = Customer::query()->orderBy('id')->firstOrFail();
        $custEdit = $this->actingAs($boss)->getJson("/admin/_schema?page=customers/{$cust->id}/edit")->assertOk();
        $this->assertSchema('Page', $custEdit);
        $this->assertStringNotContainsString('"relations"', (string) $custEdit->getContent());

        $custView = $this->actingAs($boss)->getJson("/admin/_schema?page=customers/{$cust->id}")->assertOk();
        $this->assertSchema('Page', $custView);
        $custView->assertJsonPath('relations.0.name', 'orders')
            ->assertJsonPath('relations.0.can.create', true);
    }

    public function test_shop_v110_croissant_tags_relation_rows_are_empty(): void
    {
        if (! class_exists('Tinoleaf\\Http\\Controllers\\RelationsController')) {
            $this->markTestSkipped('Chờ gộp W2 (RelationsController: _relations/products/*/tags/_rows).');
        }

        Storage::fake('local');
        $this->seed(DatabaseSeeder::class);
        $boss = $this->createAdmin();
        $croissant = Product::query()->where('sku', 'BN-0007')->firstOrFail();

        $tagRows = $this->actingAs($boss)
            ->getJson("/admin/_relations/products/{$croissant->id}/tags/_rows")
            ->assertOk();
        $this->assertSchema('Rows', $tagRows);
        $this->assertSame([], $tagRows->json('data'));
    }

    public function test_shop_v110_subpath_admin_path_prefix(): void
    {
        $this->rebootWithEnv(['ADMIN_PATH' => '/go/admin']);

        $boss = $this->createAdmin();
        $cakes = $this->createCategory('Bánh kem', 'banh-kem');
        $cake = $this->createProduct($cakes, 'Bánh dâu', 'BK-9901', 350_000, 5);
        $cust = Customer::query()->create(['name' => 'Lan Nguyễn', 'email' => 'lan-subpath@example.vn', 'tier' => 'vip']);
        Order::query()->create([
            'code' => '99001',
            'customer_id' => $cust->id,
            'items_count' => 1,
            'total' => 350_000,
            'status' => Order::STATUS_NEW,
            'placed_at' => now(),
        ]);

        $prodEdit = $this->actingAs($boss)
            ->getJson("/go/admin/_schema?page=products/{$cake->id}/edit")
            ->assertOk();
        $this->assertSchema('Page', $prodEdit);
        $prodBody = (string) $prodEdit->getContent();
        $this->assertStringContainsString("\"url\":\"/go/admin/categories/{$cakes->id}/edit\"", $prodBody);
        $this->assertStringContainsString('"url":"/go/admin/tags"', $prodBody);

        $orderRows = $this->actingAs($boss)->getJson('/go/admin/_rows/orders')->assertOk();
        $this->assertSchema('Rows', $orderRows);
        $this->assertStringContainsString(
            "\"view-customer\":\"/go/admin/customers/{$cust->id}\"",
            (string) $orderRows->getContent(),
        );
    }
}
