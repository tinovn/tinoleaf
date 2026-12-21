<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Product;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

final class AdminV18Test extends TestCase
{
    use RefreshDatabase;

    public function test_shop_v18_product_repeater_and_visible_when(): void
    {
        $this->seed(DatabaseSeeder::class);
        $boss = $this->createAdmin();

        $cake = Product::query()->where('sku', 'BK-0142')->firstOrFail();
        $cakeKey = (string) $cake->id;

        $editSchema = $this->actingAs($boss)->getJson("/admin/_schema?page=products/{$cakeKey}/edit")->assertOk();
        $this->assertSchema('Page', $editSchema);
        $editBody = (string) $editSchema->getContent();
        foreach ([
            '"type":"repeater"',
            '"name":"option_groups"',
            '"item_key":"code"',
            '"lock_field":"locked"',
            '"name":"hidden_reason"',
            '"visible_when":{"field":"is_visible","op":"eq","value":false}',
            '"name":"draft-description"',
        ] as $want) {
            $this->assertStringContainsString($want, $editBody);
        }

        $recRes = $this->actingAs($boss)->getJson("/admin/_records/products/{$cakeKey}")->assertOk();
        $this->assertSchema('Record', $recRes);
        $groups = $recRes->json('data.option_groups');
        $this->assertCount(3, $groups);
        $this->assertSame('g_1', $groups[0]['code']);
        $this->assertTrue($groups[0]['locked']);
        $this->assertSame('Kích cỡ', $groups[0]['name']);
        $this->assertCount(3, $groups[0]['values']);
        $this->assertSame('v_1', $groups[0]['values'][0]['code']);
        $this->assertTrue($groups[0]['values'][0]['locked']);
        $this->assertSame('S (16 cm)', $groups[0]['values'][0]['label']);
        $this->assertSame('g_2', $groups[1]['code']);
        $this->assertSame('Màu kem phủ', $groups[1]['name']);
        $this->assertSame('swatch', $groups[1]['display']);
        $this->assertSame('g_3', $groups[2]['code']);
        $this->assertSame('Màu sắc hộp', $groups[2]['name']);
        $this->assertSame('dropdown', $groups[2]['display']);
        $this->assertSame('v_4', $groups[2]['values'][0]['code']);
        $this->assertSame('v_6', $groups[2]['values'][2]['code']);

        $choco = Product::query()->where('sku', 'BK-0023')->firstOrFail();
        $this->assertCount(2, $choco->option_groups ?? []);
        $this->assertSame('g_1', $choco->option_groups[0]['code']);
        $this->assertTrue($choco->option_groups[0]['locked']);
        $this->assertSame('swatch', $choco->option_groups[1]['display']);

        $gift = Product::query()->where('sku', 'QT-0035')->firstOrFail();
        $this->assertCount(1, $gift->option_groups ?? []);
        $this->assertSame('g_1', $gift->option_groups[0]['code']);
        $this->assertFalse($gift->option_groups[0]['locked']);
        $this->assertSame('Màu sắc', $gift->option_groups[0]['name']);

        $matcha = Product::query()->where('sku', 'BK-0036')->firstOrFail();
        $this->assertNull($matcha->option_groups);

        // Removing locked group g_1 fails with 422.
        $delLocked = $this->actingAs($boss)->patchJson("/admin/_records/products/{$cakeKey}", [
            'option_groups' => [
                ['code' => 'g_2', 'name' => 'Màu kem phủ', 'display' => 'swatch', 'swatch_note' => 'Màu thực phẩm tự nhiên'],
            ],
        ])->assertStatus(422);
        $this->assertStringContainsString('Không xoá được «Kích cỡ» vì đã khoá.', (string) $delLocked->getContent());

        // Adding a new value to g_1 and a new group stamps g_4 and global v_7 / v_8.
        $this->actingAs($boss)->patchJson("/admin/_records/products/{$cakeKey}", [
            'option_groups' => [
                [
                    'code' => 'g_1',
                    'name' => 'Kích cỡ',
                    'display' => 'buttons',
                    'values' => [
                        ['code' => 'v_1', 'label' => 'S (16 cm)'],
                        ['code' => 'v_2', 'label' => 'M (20 cm)'],
                        ['code' => 'v_3', 'label' => 'L (24 cm)'],
                        ['label' => 'XL (28 cm)'],
                    ],
                ],
                [
                    'code' => 'g_2',
                    'name' => 'Màu kem phủ',
                    'display' => 'swatch',
                    'swatch_note' => 'Màu thực phẩm tự nhiên — nhóm Kích cỡ đã có đơn hàng dùng nên được khoá.',
                ],
                [
                    'code' => 'g_3',
                    'name' => 'Màu sắc hộp',
                    'display' => 'dropdown',
                    'values' => [
                        ['code' => 'v_4', 'label' => 'Đỏ'],
                        ['code' => 'v_5', 'label' => 'Xanh rêu'],
                        ['code' => 'v_6', 'label' => 'Kem sữa'],
                    ],
                ],
                [
                    'name' => 'Lời chúc',
                    'display' => 'dropdown',
                    'values' => [
                        ['label' => 'Chúc mừng sinh nhật'],
                    ],
                ],
            ],
        ])->assertOk();

        $updatedRec = $this->actingAs($boss)->getJson("/admin/_records/products/{$cakeKey}")->assertOk();
        $groupsAfter = $updatedRec->json('data.option_groups');
        $this->assertCount(4, $groupsAfter);
        $this->assertSame('g_4', $groupsAfter[3]['code']);
        $this->assertSame('v_7', $groupsAfter[0]['values'][3]['code']);
        $this->assertSame('v_8', $groupsAfter[3]['values'][0]['code']);

        // Creating a product with multiple new groups stamps g_1 / g_2 and global v_1..v_3, ignoring client fake code/lock.
        $created = $this->actingAs($boss)->postJson('/admin/_records/products', [
            'name' => 'Bánh kem thử mã v18',
            'sku' => 'BK-V18-01',
            'price' => 380_000,
            'category_id' => $cake->category_id,
            'is_visible' => true,
            'option_groups' => [
                [
                    'code' => 'client_fake',
                    'locked' => true,
                    'name' => 'Kích cỡ',
                    'display' => 'buttons',
                    'values' => [
                        ['label' => 'S'],
                        ['label' => 'M'],
                    ],
                ],
                [
                    'name' => 'Hộp bánh',
                    'display' => 'dropdown',
                    'values' => [
                        ['label' => 'Đỏ'],
                    ],
                ],
            ],
        ])->assertStatus(201);
        $createdRec = $this->actingAs($boss)
            ->getJson('/admin/_records/products/'.$created->json('key'))
            ->assertOk();
        $createdGroups = $createdRec->json('data.option_groups');
        $this->assertCount(2, $createdGroups);
        $this->assertSame('g_1', $createdGroups[0]['code']);
        $this->assertFalse($createdGroups[0]['locked']);
        $this->assertSame('g_2', $createdGroups[1]['code']);
        $this->assertSame('v_1', $createdGroups[0]['values'][0]['code']);
        $this->assertSame('v_2', $createdGroups[0]['values'][1]['code']);
        $this->assertSame('v_3', $createdGroups[1]['values'][0]['code']);

        // Form-level visible_when on hidden_reason.
        $this->actingAs($boss)->patchJson("/admin/_records/products/{$cakeKey}", [
            'is_visible' => true,
            'hidden_reason' => 'should-be-ignored',
        ])->assertOk();
        $this->assertNull(Product::query()->findOrFail($cake->id)->hidden_reason);

        $this->actingAs($boss)->patchJson("/admin/_records/products/{$cakeKey}", [
            'is_visible' => false,
            'hidden_reason' => 'Tạm hết dâu Đà Lạt',
        ])->assertOk();
        $this->assertSame('Tạm hết dâu Đà Lạt', Product::query()->findOrFail($cake->id)->hidden_reason);
    }

    public function test_shop_v18_product_draft_description_fill_form_action(): void
    {
        if (! class_exists('Tinoleaf\\Http\\Controllers\\CustomActionController')) {
            $this->markTestSkipped('Chờ gộp W2 (CustomActionController: _action/products/draft-description).');
        }

        $this->seed(DatabaseSeeder::class);
        $boss = $this->createAdmin();
        $cake = Product::query()->where('sku', 'BK-0142')->firstOrFail();
        $origDesc = $cake->description;

        $actRes = $this->actingAs($boss)->postJson('/admin/_action/products/draft-description', [
            'key' => (string) $cake->id,
        ])->assertOk();
        $this->assertSchema('ActionResult', $actRes);

        $draft = (string) $actRes->json('fill_form.description');
        $this->assertStringContainsString('Bánh kem dâu 20 cm', $draft);
        $this->assertStringContainsString('Bánh kem', $draft);
        $this->assertSame($origDesc, Product::query()->findOrFail($cake->id)->description);
    }

    public function test_shop_v18_categories_table_reorder(): void
    {
        $this->seed(DatabaseSeeder::class);
        $boss = $this->createAdmin();

        $catSchema = $this->actingAs($boss)->getJson('/admin/_schema?page=categories')->assertOk();
        $this->assertSchema('Page', $catSchema);
        $this->assertTrue((bool) $catSchema->json('table.reorderable'));

        $catRows = $this->actingAs($boss)->getJson('/admin/_rows/categories')->assertOk();
        $this->assertCount(6, $catRows->json('data'));
        $keys = array_map(static fn (array $row): string => (string) $row['_key'], $catRows->json('data'));

        $reordered = [$keys[5], ...array_slice($keys, 0, 5)];
        $this->actingAs($boss)
            ->postJson('/admin/_records/categories/_reorder', ['keys' => $reordered])
            ->assertStatus(204);

        $catRowsAfter = $this->actingAs($boss)->getJson('/admin/_rows/categories')->assertOk();
        $gotKeys = array_map(static fn (array $row): string => (string) $row['_key'], $catRowsAfter->json('data'));
        $this->assertSame($reordered, $gotKeys);
    }

    public function test_shop_v18_category_products_relation_reorder(): void
    {
        if (! class_exists('Tinoleaf\\Http\\Controllers\\RelationsController')) {
            $this->markTestSkipped('Chờ gộp W2 (RelationsController: _relations/categories/*/products/_reorder).');
        }

        $this->seed(DatabaseSeeder::class);
        $boss = $this->createAdmin();

        $seasonalCat = Category::query()->where('slug', 'theo-mua')->firstOrFail();
        $seasonalKey = (string) $seasonalCat->id;

        $relRows = $this->actingAs($boss)
            ->getJson("/admin/_relations/categories/{$seasonalKey}/products/_rows")
            ->assertOk();
        $data = $relRows->json('data');
        $this->assertCount(10, $data);

        $prodKeys = [];
        $firstHiddenIdx = -1;
        foreach ($data as $i => $row) {
            $prodKeys[] = (string) $row['_key'];
            $vis = (bool) $row['is_visible'];
            if (! $vis && $firstHiddenIdx < 0) {
                $firstHiddenIdx = $i;
            }
            if ($vis && $firstHiddenIdx >= 0) {
                $this->fail("Seeded visible product {$row['_key']} appeared after hidden product at index {$i}");
            }
        }
        $this->assertSame(7, $firstHiddenIdx);

        $hiddenProds = Product::query()
            ->where('category_id', $seasonalCat->id)
            ->where('is_visible', false)
            ->get();
        foreach ($hiddenProds as $hp) {
            $this->assertSame('Hết mùa bán hàng, tạm ẩn khỏi cửa hàng.', $hp->hidden_reason);
        }

        $badOrder = [$prodKeys[$firstHiddenIdx]];
        foreach ($prodKeys as $i => $k) {
            if ($i !== $firstHiddenIdx) {
                $badOrder[] = $k;
            }
        }

        $badRes = $this->actingAs($boss)
            ->postJson("/admin/_relations/categories/{$seasonalKey}/products/_reorder", ['keys' => $badOrder])
            ->assertStatus(422);
        $this->assertStringContainsString(
            'Sản phẩm đang ẩn phải đứng sau sản phẩm đang hiện.',
            (string) $badRes->getContent(),
        );

        $goodOrder = $prodKeys;
        [$goodOrder[0], $goodOrder[1]] = [$goodOrder[1], $goodOrder[0]];
        $this->actingAs($boss)
            ->postJson("/admin/_relations/categories/{$seasonalKey}/products/_reorder", ['keys' => $goodOrder])
            ->assertStatus(204);

        $afterRes = $this->actingAs($boss)
            ->getJson("/admin/_relations/categories/{$seasonalKey}/products/_rows")
            ->assertOk();
        $gotProdKeys = array_map(static fn (array $row): string => (string) $row['_key'], $afterRes->json('data'));
        $this->assertSame($goodOrder, $gotProdKeys);
    }
}
