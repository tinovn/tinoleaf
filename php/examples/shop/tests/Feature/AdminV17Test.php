<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Order;
use App\Models\Product;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

final class AdminV17Test extends TestCase
{
    use RefreshDatabase;

    public function test_product_disabled_when_and_json_specs_work_in_shop(): void
    {
        $boss = $this->createAdmin();
        $cakes = $this->createCategory('Bánh kem', 'banh-kem');

        $formRes = $this->actingAs($boss)->getJson('/admin/_schema?page=products/create')->assertOk();
        $this->assertSchema('Page', $formRes);
        $formBody = (string) $formRes->getContent();
        $this->assertStringContainsString('"disabled_when":{"field":"on_sale","op":"eq","value":false}', $formBody);
        $this->assertStringContainsString('"type":"json"', $formBody);
        $this->assertStringContainsString('"name":"specs"', $formBody);

        $bad = $this->actingAs($boss)->postJson('/admin/_records/products', [
            'name' => 'Bánh JSON lỗi',
            'sku' => 'BK-V17-BAD',
            'price' => 300_000,
            'category_id' => $cakes->id,
            'specs' => '{broken',
        ])->assertStatus(422);
        $this->assertValidationField($bad, 'specs');

        $created = $this->actingAs($boss)->postJson('/admin/_records/products', [
            'name' => 'Bánh kem nhãn v17',
            'sku' => 'BK-V17-01',
            'price' => 390_000,
            'category_id' => $cakes->id,
            'on_sale' => false,
            'sale_price' => 250_000,
            'specs' => '{"khoi_luong_g":850,"bao_quan":"Ngăn mát"}',
        ])->assertStatus(201);
        $savedKey = (string) $created->json('key');

        $prod = Product::query()->where('sku', 'BK-V17-01')->firstOrFail();
        $this->assertFalse($prod->on_sale);
        $this->assertNull($prod->sale_price);
        $this->assertNotNull($prod->specs);

        $recRes = $this->actingAs($boss)->getJson("/admin/_records/products/{$savedKey}")->assertOk();
        $this->assertSchema('Record', $recRes);
        $formattedSpecs = $recRes->json('data.specs');
        $this->assertIsString($formattedSpecs);
        $this->assertStringContainsString("\n  \"", $formattedSpecs);

        $viewSchema = $this->actingAs($boss)->getJson("/admin/_schema?page=products/{$savedKey}")->assertOk();
        $this->assertSchema('Page', $viewSchema);
        $this->assertStringContainsString('"type":"json"', (string) $viewSchema->getContent());

        if (class_exists('Tinoleaf\\Http\\Controllers\\InfolistController')) {
            $infolistRes = $this->actingAs($boss)->getJson("/admin/_infolist/products/{$savedKey}")->assertOk();
            $this->assertSchema('InfolistRecord', $infolistRes);
            $this->assertSame($formattedSpecs, $infolistRes->json('data.specs'));
        }

        $this->actingAs($boss)->patchJson("/admin/_records/products/{$savedKey}", [
            'on_sale' => true,
            'sale_price' => 340_000,
        ])->assertOk();
        $unlocked = Product::query()->findOrFail($prod->id);
        $this->assertTrue($unlocked->on_sale);
        $this->assertSame(340_000, $unlocked->sale_price);

        $this->actingAs($boss)->patchJson("/admin/_records/products/{$savedKey}", [
            'on_sale' => false,
            'sale_price' => 199_000,
        ])->assertOk();
        $relocked = Product::query()->findOrFail($prod->id);
        $this->assertFalse($relocked->on_sale);
        $this->assertSame(340_000, $relocked->sale_price);

        $this->actingAs($boss)->patchJson("/admin/_records/products/{$savedKey}", [
            'sale_price' => 123_000,
        ])->assertOk();
        $this->assertSame(340_000, Product::query()->findOrFail($prod->id)->sale_price);
    }

    public function test_product_infolist_returns_formatted_json_specs(): void
    {
        if (! class_exists('Tinoleaf\\Http\\Controllers\\InfolistController')) {
            $this->markTestSkipped('Chờ gộp W2 (InfolistController: _infolist/products/{key}).');
        }

        $boss = $this->createAdmin();
        $cakes = $this->createCategory('Bánh kem', 'banh-kem');
        $created = $this->actingAs($boss)->postJson('/admin/_records/products', [
            'name' => 'Bánh infolist v17',
            'sku' => 'BK-V17-INFO',
            'price' => 390_000,
            'category_id' => $cakes->id,
            'specs' => '{"khoi_luong_g":850,"bao_quan":"Ngăn mát"}',
        ])->assertStatus(201);
        $savedKey = (string) $created->json('key');

        $recRes = $this->actingAs($boss)->getJson("/admin/_records/products/{$savedKey}")->assertOk();
        $infolistRes = $this->actingAs($boss)->getJson("/admin/_infolist/products/{$savedKey}")->assertOk();
        $this->assertSchema('InfolistRecord', $infolistRes);
        $this->assertSame($recRes->json('data.specs'), $infolistRes->json('data.specs'));
    }

    public function test_pending_orders_widget_limit_filter_default_and_hidden_tags_work(): void
    {
        $boss = $this->createAdmin();
        $staff = $this->createKitchen();
        $shopper = $this->createShopper();

        $longNote = 'Giao trước 17 giờ, gọi điện trước khi tới cổng chung cư toà B và viết chữ Chúc mừng sinh nhật.';
        Order::query()->create([
            'code' => 'DH-WAIT-1',
            'items_count' => 2,
            'total' => 420_000,
            'status' => Order::STATUS_NEW,
            'note' => $longNote,
            'placed_at' => now(),
        ]);
        Order::query()->create([
            'code' => 'DH-PAID-1',
            'items_count' => 1,
            'total' => 180_000,
            'status' => Order::STATUS_PAID,
            'note' => 'Đơn đã thanh toán',
            'placed_at' => now(),
        ]);

        $dashSchema = $this->actingAs($boss)->getJson('/admin/_schema?page=')->assertOk();
        $this->assertSchema('Page', $dashSchema);
        $dashBody = (string) $dashSchema->getContent();
        $this->assertStringContainsString('"id":"don-cho-xac-nhan"', $dashBody);
        $this->assertStringContainsString('"limit":40', $dashBody);

        $widgetRes = $this->actingAs($boss)->getJson('/admin/_widgets/don-cho-xac-nhan')->assertOk();
        $this->assertSchema('TableWidgetData', $widgetRes);
        $widgetData = $widgetRes->json('data');
        $this->assertCount(1, $widgetData);
        $this->assertSame('DH-WAIT-1', $widgetData[0]['code']);
        $this->assertSame($longNote, $widgetData[0]['note']);

        $whOrdersSchema = $this->actingAs($staff)->getJson('/warehouse/_schema?page=orders')->assertOk();
        $this->assertSchema('Page', $whOrdersSchema);
        $this->assertStringContainsString('"limit":40', (string) $whOrdersSchema->getContent());

        $whRows = $this->actingAs($staff)->getJson('/warehouse/_rows/orders')->assertOk();
        $this->assertSame($longNote, $whRows->json('data.0.note'));

        $cakes = $this->createCategory('Bánh kem', 'banh-kem');
        $this->createProduct($cakes, 'Bánh đang hiện', 'WH-VIS-1', 100_000, 5, true);
        $this->createProduct($cakes, 'Bánh đang ẩn', 'WH-HID-1', 100_000, 3, false);

        $stockSchema = $this->actingAs($staff)->getJson('/warehouse/_schema?page=stock')->assertOk();
        $this->assertSchema('Page', $stockSchema);
        $this->assertStringContainsString('"default":true', (string) $stockSchema->getContent());

        foreach (['' => 2, '?filter[is_visible]=' => 2, '?filter[is_visible]=true' => 1] as $query => $want) {
            $res = $this->actingAs($staff)->getJson('/warehouse/_rows/stock'.$query)->assertOk();
            $this->assertSame($want, $res->json('total'));
        }

        foreach ($dashSchema->json('navigation') as $group) {
            foreach ($group['items'] as $item) {
                $this->assertNotSame('tags', $item['page']);
            }
        }

        $tagsSchema = $this->actingAs($boss)->getJson('/admin/_schema?page=tags')->assertOk();
        $this->assertSchema('Page', $tagsSchema);
        $this->actingAs($shopper)->getJson('/admin/_schema?page=tags')->assertForbidden();
    }

    public function test_seeders_populate_v17_product_and_order_fields(): void
    {
        $this->seed(DatabaseSeeder::class);

        $cake = Product::query()->where('sku', 'BK-0142')->firstOrFail();
        $this->assertTrue($cake->on_sale);
        $this->assertSame(370_000, $cake->sale_price);
        $this->assertIsArray($cake->specs);
        $this->assertEquals(20, $cake->specs['duong_kinh_cm'] ?? null);

        $newest = Order::query()->where('code', '10482')->firstOrFail();
        $this->assertIsString($newest->note);
        $this->assertGreaterThan(40, mb_strlen($newest->note));
    }
}
