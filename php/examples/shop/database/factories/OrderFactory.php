<?php

declare(strict_types=1);

namespace Database\Factories;

use App\Models\Customer;
use App\Models\Order;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Order>
 */
final class OrderFactory extends Factory
{
    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'code' => fake()->unique()->regexify('[A-Za-z0-9]{8}'),
            'customer_id' => Customer::factory(),
            'items_count' => fake()->numberBetween(1, 5),
            'total' => fake()->numberBetween(10, 2_000) * 1_000,
            'status' => Order::STATUS_NEW,
            'placed_at' => now(),
        ];
    }

    public function paid(): static
    {
        return $this->state(fn (array $attributes): array => [
            'status' => Order::STATUS_PAID,
        ]);
    }

    public function guest(): static
    {
        return $this->state(fn (array $attributes): array => [
            'customer_id' => null,
        ]);
    }
}
