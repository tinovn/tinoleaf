<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Product;
use App\Models\User;
use Database\Seeders\CatalogSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

final class AdminImagesTest extends TestCase
{
    use RefreshDatabase;

    private function pngHeader(int $width, int $height): string
    {
        return "\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
            .pack('NN', $width, $height)
            ."\x08\x06\x00\x00\x00\x00\x00\x00\x00";
    }

    private function requireUploadsController(bool $withInfolist = false): void
    {
        if (! class_exists('Tinoleaf\\Http\\Controllers\\UploadsController')) {
            $this->markTestSkipped('Chờ gộp W3 phần 2 (UploadsController: _uploads / _files).');
        }
        if ($withInfolist && ! class_exists('Tinoleaf\\Http\\Controllers\\InfolistController')) {
            $this->markTestSkipped('Chờ gộp W2 (InfolistController: _infolist).');
        }
    }

    public function test_an_admin_uploads_a_product_png_and_reads_it_from_rows_and_files(): void
    {
        $this->requireUploadsController(withInfolist: true);

        Storage::fake('local');
        $boss = $this->createAdmin();
        $cakes = $this->createCategory('Bánh kem', 'banh-kem');
        $png = $this->pngHeader(256, 256);

        $staged = $this->actingAs($boss)
            ->withHeader('Accept', 'application/json')
            ->post('/admin/_uploads/products/image_path', [
                'file' => UploadedFile::fake()->createWithContent('banh-dau.png', $png),
            ])
            ->assertOk();
        $this->assertSchema('FileItem', $staged);
        $stagedVal = (string) $staged->json('value');
        $this->assertStringStartsWith('upload:', $stagedVal);

        $created = $this->actingAs($boss)->postJson('/admin/_records/products', [
            'name' => 'Bánh kem việt quất mới',
            'sku' => 'BK-IMG-01',
            'price' => 320_000,
            'category_id' => $cakes->id,
            'image_path' => $stagedVal,
        ])->assertStatus(201);
        $this->assertSchema('Saved', $created);
        $savedKey = (string) $created->json('key');

        $rows = $this->actingAs($boss)->getJson('/admin/_rows/products?q=BK-IMG-01')->assertOk();
        $this->assertSchema('Rows', $rows);
        $wantUrl = "/admin/_files/products/{$savedKey}/image_path";
        $rows->assertJsonPath('data.0.media.image_path', $wantUrl);

        $storedPath = (string) $rows->json('data.0.image_path');
        $this->assertStringStartsWith('products/', $storedPath);
        $this->assertStringEndsWith('.png', $storedPath);
        Storage::disk('local')->assertExists($storedPath);

        $file = $this->actingAs($boss)->get($wantUrl)
            ->assertOk()
            ->assertHeader('Content-Type', 'image/png')
            ->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->assertStringContainsString('sandbox', (string) $file->headers->get('Content-Security-Policy'));
        $this->assertStringStartsWith('inline', (string) $file->headers->get('Content-Disposition'));
        $fileBody = $file->streamedContent() !== '' ? $file->streamedContent() : (string) $file->getContent();
        $this->assertSame($png, $fileBody);

        $infolist = $this->actingAs($boss)->getJson("/admin/_infolist/products/{$savedKey}")->assertOk();
        $this->assertSchema('InfolistRecord', $infolist);
        $infolist->assertJsonPath('data.image_path', $storedPath);

        foreach (["products/{$savedKey}", "products/{$savedKey}/edit"] as $page) {
            $this->actingAs($boss)
                ->getJson("/admin/_schema?page={$page}")
                ->assertOk()
                ->assertJsonPath('page.title', 'Bánh kem việt quất mới');
        }
    }

    public function test_catalog_seeder_sets_readable_images_on_the_first_two_products(): void
    {
        $this->requireUploadsController();

        Storage::fake('local');
        $boss = $this->createAdmin();
        $this->seed(CatalogSeeder::class);

        foreach ([
            ['BK-0142', 'Bánh kem dâu 20 cm'],
            ['BK-0023', 'Bánh kem socola 20 cm'],
        ] as [$sku, $name]) {
            $prod = Product::query()->where('sku', $sku)->firstOrFail();
            $this->assertSame($name, $prod->name);
            $this->assertIsString($prod->image_path);
            $this->assertStringStartsWith('products/', $prod->image_path);
            $this->assertStringEndsWith('.webp', $prod->image_path);
            Storage::disk('local')->assertExists($prod->image_path);

            $file = $this->actingAs($boss)
                ->get("/admin/_files/products/{$prod->id}/image_path")
                ->assertOk()
                ->assertHeader('Content-Type', 'image/webp')
                ->assertHeader('X-Content-Type-Options', 'nosniff');
            $fileBody = $file->streamedContent() !== '' ? $file->streamedContent() : (string) $file->getContent();
            $this->assertNotSame('', $fileBody);
        }

        $third = Product::query()->where('sku', 'BK-0036')->firstOrFail();
        $this->assertNull($third->image_path);
    }

    public function test_non_admin_gets_403_and_guest_gets_401_on_product_files(): void
    {
        $this->requireUploadsController();

        Storage::fake('local');
        $this->seed(CatalogSeeder::class);

        $cake = Product::query()->where('sku', 'BK-0142')->firstOrFail();
        $url = "/admin/_files/products/{$cake->id}/image_path";

        $guest = $this->getJson($url)->assertUnauthorized();
        $this->assertSecurityHeaders($guest);

        $user = User::factory()->create(['email' => 'user@example.com', 'is_admin' => false]);
        $forbidden = $this->actingAs($user)->getJson($url)->assertForbidden();
        $this->assertSecurityHeaders($forbidden);
    }
}
