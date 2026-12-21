<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\Order;
use App\Models\Tag;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

final class AdminRelationsTest extends TestCase
{
    use RefreshDatabase;

    private function requireRelationsController(): void
    {
        if (! class_exists('Tinoleaf\\Http\\Controllers\\RelationsController')) {
            $this->markTestSkipped('Chờ gộp W2 (RelationsController: _relations).');
        }
    }

    /**
     * @param  list<array<string, mixed>>  $rows
     * @return list<string>
     */
    private function relationKeys(array $rows): array
    {
        $keys = array_map(static fn (array $row): string => (string) $row['_key'], $rows);
        sort($keys);

        return $keys;
    }

    public function test_an_order_created_under_a_customer_belongs_to_that_customer(): void
    {
        $this->requireRelationsController();

        $admin = $this->createAdmin();
        $ngan = Customer::query()->create(['name' => 'Nguyễn Kim Ngân', 'email' => 'ngan@example.vn', 'tier' => 'regular']);
        $other = Customer::query()->create(['name' => 'Trần Bình', 'email' => 'binh@example.vn', 'tier' => 'regular']);
        $theirs = Order::query()->create([
            'code' => 'DH-1',
            'customer_id' => $other->id,
            'items_count' => 1,
            'total' => 1000,
            'status' => Order::STATUS_NEW,
            'placed_at' => now(),
        ]);

        $editRes = $this->actingAs($admin)->getJson("/admin/_schema?page=customers/{$ngan->id}/edit")->assertOk();
        $this->assertSchema('Page', $editRes);
        $this->assertStringNotContainsString('"relations"', (string) $editRes->getContent());

        $viewRes = $this->actingAs($admin)->getJson("/admin/_schema?page=customers/{$ngan->id}")->assertOk();
        $this->assertSchema('Page', $viewRes);
        $viewRes->assertJsonPath('relations.0.name', 'orders')
            ->assertJsonPath('relations.0.can.create', true);

        $created = $this->actingAs($admin)
            ->postJson("/admin/_relations/customers/{$ngan->id}/orders/_records", [
                'code' => 'DH-2',
                'status' => 'new',
                'placed_at' => '2026-12-15T09:30:00+07:00',
                'items_count' => 2,
                'total' => 780_000,
                'customer_id' => $other->id,
            ])
            ->assertStatus(201);
        $this->assertSchema('Saved', $created);
        $key = (string) $created->json('key');

        $order = Order::query()->findOrFail((int) $key);
        $this->assertSame($ngan->id, $order->customer_id);

        $rows = $this->actingAs($admin)
            ->getJson("/admin/_relations/customers/{$ngan->id}/orders/_rows")
            ->assertOk();
        $this->assertSame([$key], $this->relationKeys($rows->json('data')));

        $this->actingAs($admin)
            ->deleteJson("/admin/_relations/customers/{$ngan->id}/orders/_records/{$theirs->id}")
            ->assertStatus(404);
    }

    public function test_a_category_lists_its_products_and_a_product_takes_tags(): void
    {
        $this->requireRelationsController();

        $admin = $this->createAdmin();
        $cakes = $this->createCategory('Bánh kem', 'banh-kem');
        $breads = $this->createCategory('Bánh mì', 'banh-mi');
        $strawberry = $this->createProduct($cakes, 'Bánh kem dâu', 'BK-0142', 390_000, 10);
        $this->createProduct($breads, 'Bánh mì bơ', 'BM-0001', 25_000, 10);

        $rows = $this->actingAs($admin)
            ->getJson("/admin/_relations/categories/{$cakes->id}/products/_rows")
            ->assertOk();
        $this->assertSame([(string) $strawberry->id], $this->relationKeys($rows->json('data')));

        $birthday = Tag::query()->create(['name' => 'Sinh nhật']);
        $tagsBase = "/admin/_relations/products/{$strawberry->id}/tags";

        $this->actingAs($admin)
            ->postJson("{$tagsBase}/_attach", ['id' => (string) $birthday->id])
            ->assertOk()
            ->assertJsonPath('notification.title', 'Đã thêm nhãn');

        $afterAttach = $this->actingAs($admin)->getJson("{$tagsBase}/_rows")->assertOk();
        $this->assertSame([(string) $birthday->id], $this->relationKeys($afterAttach->json('data')));

        $this->actingAs($admin)
            ->postJson("{$tagsBase}/_detach", ['ids' => [(string) $birthday->id]])
            ->assertOk();

        $afterDetach = $this->actingAs($admin)->getJson("{$tagsBase}/_rows")->assertOk();
        $this->assertSame([], $this->relationKeys($afterDetach->json('data')));
    }
}
