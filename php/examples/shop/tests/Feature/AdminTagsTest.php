<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Product;
use App\Models\Tag;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

final class AdminTagsTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @return list<int>
     */
    private function joinedTagIds(int $productId): array
    {
        /** @var list<int> $ids */
        $ids = Product::query()
            ->with('tags')
            ->findOrFail($productId)
            ->tags
            ->pluck('id')
            ->map(static fn (mixed $id): int => (int) $id)
            ->all();
        sort($ids);

        return $ids;
    }

    public function test_the_product_form_reads_and_saves_its_tags(): void
    {
        $admin = $this->createAdmin();
        $cakes = $this->createCategory('Bánh kem', 'banh-kem');
        $best = Tag::query()->create(['name' => 'Bán chạy']);
        $fresh = Tag::query()->create(['name' => 'Mới']);

        $created = $this->actingAs($admin)->postJson('/admin/_records/products', [
            'name' => 'Bánh kem dâu',
            'sku' => 'BK-0142',
            'price' => 390_000,
            'category_id' => $cakes->id,
            'tag_ids' => [(string) $best->id, (string) $fresh->id],
        ])->assertStatus(201);
        $this->assertSchema('Saved', $created);

        $savedKey = (string) $created->json('key');
        $productId = (int) $savedKey;
        $wantIds = [$best->id, $fresh->id];
        sort($wantIds);
        $this->assertSame($wantIds, $this->joinedTagIds($productId));

        $path = "/admin/_records/products/{$savedKey}";
        $res = $this->actingAs($admin)->getJson($path)->assertOk();
        $this->assertSchema('Record', $res);
        $multiLabels = $res->json('multi_labels.tag_ids');
        $this->assertSame('Bán chạy', $multiLabels[(string) $best->id] ?? null);

        $this->actingAs($admin)
            ->patchJson($path, ['tag_ids' => [(string) $fresh->id]])
            ->assertOk();
        $this->assertSame([$fresh->id], $this->joinedTagIds($productId));

        $this->actingAs($admin)
            ->patchJson($path, ['tag_ids' => ['999999']])
            ->assertStatus(422);
        $this->assertSame([$fresh->id], $this->joinedTagIds($productId));
    }

    public function test_deleting_a_tag_drops_its_joins(): void
    {
        $admin = $this->createAdmin();
        $cakes = $this->createCategory('Bánh kem', 'banh-kem');
        $strawberry = $this->createProduct($cakes, 'Bánh kem dâu', 'BK-0142', 390_000, 5);
        $best = Tag::query()->create(['name' => 'Bán chạy']);
        $strawberry->tags()->attach($best->id);

        $this->actingAs($admin)
            ->deleteJson("/admin/_records/tags/{$best->id}")
            ->assertNoContent();

        $this->assertDatabaseCount('product_tag', 0);
        $this->assertDatabaseCount('products', 1);
    }
}
