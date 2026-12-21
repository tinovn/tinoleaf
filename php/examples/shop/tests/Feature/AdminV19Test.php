<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Product;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

final class AdminV19Test extends TestCase
{
    use RefreshDatabase;

    public function test_shop_v19_product_dependent_options(): void
    {
        $this->seed(DatabaseSeeder::class);
        $boss = $this->createAdmin();

        $cake = Product::query()->where('sku', 'BK-0142')->firstOrFail();
        $cakeKey = (string) $cake->id;

        $editSchema = $this->actingAs($boss)->getJson("/admin/_schema?page=products/{$cakeKey}/edit")->assertOk();
        $this->assertSchema('Page', $editSchema);
        $editBody = (string) $editSchema->getContent();
        foreach ([
            '"name":"show_if_group"',
            '"name":"show_if_value"',
            '"options_from_server":true',
            '"depends_on":["show_if_group"]',
        ] as $want) {
            $this->assertStringContainsString($want, $editBody);
        }

        $recRes = $this->actingAs($boss)->getJson("/admin/_records/products/{$cakeKey}")->assertOk();
        $this->assertSchema('Record', $recRes);
        $groups = $recRes->json('data.option_groups');
        $this->assertCount(3, $groups);
        $this->assertSame('g_1', $groups[1]['show_if_group']);
        $this->assertSame('v_2', $groups[1]['show_if_value']);

        $formOptionGroups = [
            [
                'code' => 'g_1',
                'name' => 'Kích cỡ',
                'display' => 'buttons',
                'values' => [
                    ['code' => 'v_1', 'label' => 'S (16 cm)'],
                    ['code' => 'v_2', 'label' => 'M (20 cm)'],
                    ['code' => 'v_3', 'label' => 'L (24 cm)'],
                ],
            ],
            [
                'code' => 'g_2',
                'name' => 'Màu kem phủ',
                'display' => 'swatch',
                'show_if_group' => 'g_1',
                'show_if_value' => 'v_2',
                'swatch_note' => 'Màu thực phẩm tự nhiên',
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
        ];

        $opt0 = $this->actingAs($boss)->postJson('/admin/_options/products/option_groups.show_if_group', [
            'record' => $cakeKey,
            'form' => ['option_groups' => $formOptionGroups],
            'item' => $formOptionGroups[0],
            'item_index' => [0],
        ])->assertOk();
        $this->assertSchema('Options', $opt0);
        $this->assertSame([], $opt0->json('data'));

        $opt1 = $this->actingAs($boss)->postJson('/admin/_options/products/option_groups.show_if_group', [
            'record' => $cakeKey,
            'form' => ['option_groups' => $formOptionGroups],
            'item' => $formOptionGroups[1],
            'item_index' => [1],
            'q' => 'kich co',
        ])->assertOk();
        $this->assertSchema('Options', $opt1);
        $this->assertSame([['value' => 'g_1', 'label' => 'Kích cỡ']], $opt1->json('data'));

        $valOpt = $this->actingAs($boss)->postJson('/admin/_options/products/option_groups.show_if_value', [
            'record' => $cakeKey,
            'form' => ['option_groups' => $formOptionGroups],
            'item' => $formOptionGroups[1],
            'item_index' => [1],
            'q' => '20 cm',
        ])->assertOk();
        $this->assertSchema('Options', $valOpt);
        $this->assertCount(1, $valOpt->json('data'));
        $this->assertSame('v_2', $valOpt->json('data.0.value'));

        $badGroup = $this->actingAs($boss)->patchJson("/admin/_records/products/{$cakeKey}", [
            'option_groups' => [
                $formOptionGroups[0],
                [
                    'code' => 'g_2',
                    'name' => 'Màu kem phủ',
                    'display' => 'swatch',
                    'show_if_group' => 'g_3',
                    'show_if_value' => 'v_4',
                ],
                $formOptionGroups[2],
            ],
        ])->assertStatus(422);
        $this->assertSchema('ValidationError', $badGroup);
        $this->assertStringContainsString('"option_groups.1.show_if_group"', (string) $badGroup->getContent());

        $badValue = $this->actingAs($boss)->patchJson("/admin/_records/products/{$cakeKey}", [
            'option_groups' => [
                $formOptionGroups[0],
                [
                    'code' => 'g_2',
                    'name' => 'Màu kem phủ',
                    'display' => 'swatch',
                    'show_if_group' => 'g_1',
                    'show_if_value' => 'v_4',
                ],
                $formOptionGroups[2],
            ],
        ])->assertStatus(422);
        $this->assertSchema('ValidationError', $badValue);
        $this->assertStringContainsString('"option_groups.1.show_if_value"', (string) $badValue->getContent());

        $this->actingAs($boss)->patchJson("/admin/_records/products/{$cakeKey}", [
            'option_groups' => [
                $formOptionGroups[0],
                [
                    'code' => 'g_2',
                    'name' => 'Màu kem phủ',
                    'display' => 'swatch',
                    'show_if_group' => 'g_1',
                    'show_if_value' => 'v_3',
                    'swatch_note' => 'Màu thực phẩm tự nhiên',
                ],
                $formOptionGroups[2],
            ],
        ])->assertOk();

        $afterRes = $this->actingAs($boss)->getJson("/admin/_records/products/{$cakeKey}")->assertOk();
        $this->assertSame('v_3', $afterRes->json('data.option_groups.1.show_if_value'));
    }

    public function test_shop_v19_order_code_link_in_schema_and_rows(): void
    {
        $this->seed(DatabaseSeeder::class);
        $boss = $this->createAdmin();

        $ordersSchema = $this->actingAs($boss)->getJson('/admin/_schema?page=orders')->assertOk();
        $this->assertSchema('Page', $ordersSchema);
        $this->assertStringContainsString('"name":"code"', (string) $ordersSchema->getContent());
        $this->assertStringContainsString('"link":"page"', (string) $ordersSchema->getContent());

        $ordersRowsRes = $this->actingAs($boss)->getJson('/admin/_rows/orders?per_page=10')->assertOk();
        $this->assertSchema('Rows', $ordersRowsRes);
        $first = $ordersRowsRes->json('data.0');
        $this->assertIsArray($first);
        $this->assertSame('/admin/orders/'.$first['_key'], $first['_urls']['code'] ?? null);

        $cake = Product::query()->where('sku', 'BK-0142')->firstOrFail();
        $viewSchema = $this->actingAs($boss)->getJson("/admin/_schema?page=products/{$cake->id}")->assertOk();
        $this->assertSchema('Page', $viewSchema);
        $this->assertStringContainsString('"label":"Tải ảnh gốc"', (string) $viewSchema->getContent());
        $this->assertStringContainsString('"link":"download"', (string) $viewSchema->getContent());
    }

    public function test_shop_v19_order_csv_plain_text_and_product_download_entry(): void
    {
        if (
            ! class_exists('Tinoleaf\\Http\\Controllers\\CsvController')
            || ! class_exists('Tinoleaf\\Http\\Controllers\\InfolistController')
            || ! class_exists('Tinoleaf\\Http\\Controllers\\UploadsController')
        ) {
            $this->markTestSkipped('Chờ gộp W2/W3 phần 2 (_infolist, _export, _files).');
        }

        Storage::fake('local');
        $this->seed(DatabaseSeeder::class);
        $boss = $this->createAdmin();

        $csvRes = $this->actingAs($boss)->get('/admin/_export/orders')->assertOk();
        $csvBody = $csvRes->streamedContent() !== '' ? $csvRes->streamedContent() : (string) $csvRes->getContent();
        $this->assertStringNotContainsString('/admin/orders/', $csvBody);

        $cake = Product::query()->where('sku', 'BK-0142')->firstOrFail();
        $cakeKey = (string) $cake->id;

        $infoRes = $this->actingAs($boss)->getJson("/admin/_infolist/products/{$cakeKey}")->assertOk();
        $this->assertSchema('InfolistRecord', $infoRes);
        $wantImgUrl = "/admin/_files/products/{$cakeKey}/image_path";
        $this->assertSame($wantImgUrl, $infoRes->json('_urls.image_path'));

        $this->actingAs($boss)->get($wantImgUrl)->assertOk()->assertHeader('Content-Type', 'image/webp');

        $noImg = Product::query()->where('sku', 'BK-0036')->firstOrFail();
        $noImgInfo = $this->actingAs($boss)->getJson("/admin/_infolist/products/{$noImg->id}")->assertOk();
        $this->assertSchema('InfolistRecord', $noImgInfo);
        $this->assertStringNotContainsString('"_urls"', (string) $noImgInfo->getContent());
    }
}
