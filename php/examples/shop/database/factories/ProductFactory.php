<?php

declare(strict_types=1);

namespace Database\Factories;

use App\Models\Category;
use App\Models\Product;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Product>
 */
final class ProductFactory extends Factory
{
    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'category_id' => Category::factory(),
            'name' => fake()->words(3, true),
            'sku' => fake()->unique()->regexify('[A-Za-z0-9]{8}'),
            'price' => fake()->numberBetween(10, 2_000) * 1_000,
            'stock' => 0,
            'is_visible' => true,
            'on_sale' => false,
            'position' => 0,
            'options' => [],
            'allergens' => [],
            'channels' => [],
        ];
    }

    public function outOfStock(): static
    {
        return $this->state(fn (array $attributes): array => [
            'stock' => 0,
        ]);
    }
}
