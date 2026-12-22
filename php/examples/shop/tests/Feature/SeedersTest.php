<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Customer;
use App\Models\Order;
use App\Models\Product;
use App\Models\User;
use Database\Seeders\CatalogSeeder;
use Database\Seeders\DatabaseSeeder;
use Database\Seeders\OrderSeeder;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

final class SeedersTest extends TestCase
{
    use RefreshDatabase;

    public function test_database_seeder_populates_fixed_shop_data(): void
    {
        Storage::fake('local');
        $this->freezeSecond();
        $seededAt = Carbon::now('UTC');

        $this->seed(DatabaseSeeder::class);

        // 1. Counts match Go Shop: 1 test user, 6 categories, 4 tags, 60 active + 2 trashed products,
        // 25 product_tag pivots, 150 customers, 300 orders.
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseHas('users', ['name' => 'Test User', 'email' => 'test@example.com']);
        $this->assertDatabaseCount('categories', 6);
        $this->assertDatabaseCount('tags', 4);
        $this->assertDatabaseCount('products', 62);
        $this->assertDatabaseCount('product_tag', 25);
        $this->assertDatabaseCount('customers', 150);
        $this->assertDatabaseCount('orders', 300);

        // Anchor categories & products, including compare price, description, zero stock, hidden items, and images.
        $this->assertDatabaseHas('categories', ['name' => 'Bánh kem', 'slug' => 'banh-kem', 'position' => 1]);
        $this->assertDatabaseHas('categories', ['name' => 'Đồ uống', 'slug' => 'do-uong', 'position' => 5]);

        $strawberry = Product::query()->with('tags')->where('sku', 'BK-0142')->firstOrFail();
        $this->assertSame('Bánh kem dâu 20 cm', $strawberry->name);
        $this->assertSame(390_000, $strawberry->price);
        $this->assertSame(450_000, $strawberry->compare_price);
        $this->assertTrue($strawberry->on_sale);
        $this->assertSame(370_000, $strawberry->sale_price);
        $this->assertSame(32, $strawberry->stock);
        $this->assertTrue($strawberry->is_visible);
        $this->assertSame('Cốt bông lan vani, kem tươi và dâu Đà Lạt. Đặt trước 6 giờ.', $strawberry->description);
        $this->assertSame(CatalogSeeder::STRAWBERRY_CAKE_PATH, $strawberry->image_path);
        $this->assertSame(['Ghi chữ', 'Nến'], $strawberry->options);
        $this->assertSame(['milk', 'egg', 'gluten'], $strawberry->allergens);
        $this->assertSame(['web', 'pos'], $strawberry->channels);
        $this->assertSame(20, $strawberry->specs['duong_kinh_cm'] ?? null);
        $this->assertCount(3, $strawberry->option_groups ?? []);
        $this->assertEqualsCanonicalizing(['Bán chạy', 'Đặt trước'], $strawberry->tags->pluck('name')->all());
        Storage::disk('local')->assertExists(CatalogSeeder::STRAWBERRY_CAKE_PATH);

        $chocolate = Product::query()->where('sku', 'BK-0023')->firstOrFail();
        $this->assertSame('Bánh kem socola 20 cm', $chocolate->name);
        $this->assertSame(CatalogSeeder::CHOCOLATE_CAKE_PATH, $chocolate->image_path);
        Storage::disk('local')->assertExists(CatalogSeeder::CHOCOLATE_CAKE_PATH);

        $matcha = Product::query()->where('sku', 'BK-0036')->firstOrFail();
        $this->assertNull($matcha->image_path);

        $this->assertDatabaseHas('products', [
            'sku' => 'BK-0188',
            'name' => 'Tiramisu hộp',
            'price' => 120_000,
            'compare_price' => null,
            'stock' => 0,
            'is_visible' => true,
            'description' => null,
        ]);
        $this->assertDatabaseHas('products', [
            'sku' => 'BT-0001',
            'name' => 'Bánh trung thu 2026',
            'price' => 85_000,
            'stock' => 15,
            'is_visible' => false,
            'hidden_reason' => 'Hết mùa bán hàng, tạm ẩn khỏi cửa hàng.',
        ]);

        $this->assertSame(3, Product::query()->where('is_visible', false)->count());
        $this->assertSame(2, Product::onlyTrashed()->count());
        $this->assertEqualsCanonicalizing(
            ['BT-2025-TC', 'BT-2025-HS'],
            Product::onlyTrashed()->pluck('sku')->all(),
        );

        $cakes = Category::query()->with('products')->where('slug', 'banh-kem')->firstOrFail();
        $this->assertCount(10, $cakes->products);

        // 2. Customer emails, masked phones, tiers, and distinct names.
        $customers = Customer::query()->get();
        $this->assertCount(150, $customers);
        $names = [];
        foreach ($customers as $customer) {
            $this->assertArrayNotHasKey($customer->name, $names, "Duplicate customer name: {$customer->name}");
            $names[$customer->name] = true;

            $this->assertStringEndsWith('@example.vn', $customer->email);
            $this->assertMatchesRegularExpression('/^[a-z0-9.@_-]+$/', $customer->email);
            $this->assertContains($customer->tier, ['vip', 'new', 'regular']);
            $this->assertNotNull($customer->phone);
            $this->assertMatchesRegularExpression('/^0\d{9}$/', $customer->phone);
            if ($customer->tax_code !== null) {
                $this->assertMatchesRegularExpression('/^\d{10}$/', $customer->tax_code);
            }
            if ($customer->id_card !== null) {
                $this->assertMatchesRegularExpression('/^\d{12}$/', $customer->id_card);
            }
        }

        // 3. Newest order 10482, status new, total 515 000, customer Lan Nguyễn, placed 34m before seeding.
        $this->assertDatabaseHas('orders', [
            'code' => '10482',
            'status' => Order::STATUS_NEW,
            'total' => 515_000,
        ]);

        $newest = Order::query()->with('customer')->orderByDesc('placed_at')->firstOrFail();
        $this->assertSame('10482', $newest->code);
        $this->assertSame(Order::STATUS_NEW, $newest->status);
        $this->assertSame(515_000, $newest->total);
        $this->assertSame('Lan Nguyễn', $newest->customer?->name);
        $this->assertTrue($newest->placed_at->equalTo($seededAt->copy()->subMinutes(34)));

        // 4. New orders within last 48h, every status present, at least 10 guest orders.
        $orders = Order::query()->get();
        $this->assertCount(300, $orders);

        $cutoff = $seededAt->copy()->subHours(48);
        $statusCounts = [
            Order::STATUS_NEW => 0,
            Order::STATUS_SHIP => 0,
            Order::STATUS_PAID => 0,
            Order::STATUS_CANCEL => 0,
            Order::STATUS_REFUND => 0,
        ];
        $guestCount = 0;

        foreach ($orders as $order) {
            if ($order->customer_id === null) {
                $guestCount++;
            }
            $this->assertArrayHasKey($order->status, $statusCounts);
            if ($order->status === Order::STATUS_NEW) {
                $this->assertFalse($order->placed_at->lt($cutoff));
                $this->assertFalse($order->placed_at->gt($seededAt));
            }
            $statusCounts[$order->status]++;
        }

        foreach ($statusCounts as $status => $count) {
            $this->assertGreaterThanOrEqual(1, $count, "Expected at least one order with status {$status}");
        }
        $this->assertGreaterThanOrEqual(10, $guestCount);

        // 5. At least one order placed in the previous calendar month.
        $prevMonth = $seededAt->copy()->subMonthNoOverflow();
        $hasPrevMonth = $orders->contains(
            static fn (Order $order): bool => $order->placed_at->utc()->year === $prevMonth->year
                && $order->placed_at->utc()->month === $prevMonth->month,
        );
        $this->assertTrue($hasPrevMonth);
    }

    public function test_database_seeder_is_idempotent_and_deterministic(): void
    {
        Storage::fake('local');

        $this->seed(DatabaseSeeder::class);
        $first = Order::query()
            ->orderBy('code')
            ->get(['code', 'total', 'status'])
            ->map(static fn (Order $order): array => [$order->code, $order->total, $order->status])
            ->all();

        $this->seed(DatabaseSeeder::class);
        $second = Order::query()
            ->orderBy('code')
            ->get(['code', 'total', 'status'])
            ->map(static fn (Order $order): array => [$order->code, $order->total, $order->status])
            ->all();

        $this->assertSame($first, $second);
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('categories', 6);
        $this->assertDatabaseCount('tags', 4);
        $this->assertDatabaseCount('products', 62);
        $this->assertDatabaseCount('product_tag', 25);
        $this->assertDatabaseCount('customers', 150);
        $this->assertDatabaseCount('orders', 300);
    }

    public function test_order_seeder_seeds_customers_when_run_standalone(): void
    {
        $this->seed(OrderSeeder::class);

        $this->assertDatabaseCount('customers', 150);
        $this->assertDatabaseCount('orders', 300);
    }

    public function test_order_factory_supports_paid_and_guest_states(): void
    {
        $defaultOrder = Order::factory()->create();
        $this->assertNotNull($defaultOrder->customer_id);
        $this->assertSame(Order::STATUS_NEW, $defaultOrder->status);
        $this->assertGreaterThanOrEqual(1, $defaultOrder->items_count);
        $this->assertLessThanOrEqual(5, $defaultOrder->items_count);
        $this->assertSame(0, $defaultOrder->total % 1_000);

        $paidOrder = Order::factory()->paid()->create();
        $this->assertSame(Order::STATUS_PAID, $paidOrder->status);
        $this->assertDatabaseHas('orders', ['id' => $paidOrder->id, 'status' => 'paid']);

        $customersBefore = Customer::query()->count();
        $guestOrder = Order::factory()->guest()->create();
        $this->assertNull($guestOrder->customer_id);
        $this->assertSame($customersBefore, Customer::query()->count());

        $paidGuest = Order::factory()->guest()->paid()->create();
        $this->assertNull($paidGuest->customer_id);
        $this->assertSame(Order::STATUS_PAID, $paidGuest->status);
        $this->assertSame($customersBefore, Customer::query()->count());
    }

    public function test_shop_schema_constraints_and_catalog_factories(): void
    {
        $product = Product::factory()->create();
        $this->assertNotNull($product->category);
        $this->assertSame($product->category_id, $product->category->id);
        $this->assertSame(0, $product->stock);
        $this->assertTrue($product->is_visible);

        $outOfStock = Product::factory()->state(['stock' => 12])->outOfStock()->create();
        $this->assertSame(0, $outOfStock->stock);

        // Deleting a category that still has products is refused by foreign key RESTRICT.
        try {
            $product->category->delete();
            $this->fail('Deleting a category with existing products must fail with a foreign key error.');
        } catch (QueryException) {
            $this->assertDatabaseHas('categories', ['id' => $product->category->id]);
        }

        // Deleting a customer nulls customer_id on its orders (ON DELETE SET NULL).
        $order = Order::factory()->create();
        $this->assertNotNull($order->customer);
        $order->customer->delete();
        $order->refresh();
        $this->assertNull($order->customer_id);
        $this->assertSame(1, DB::table('orders')->where('id', $order->id)->count());
    }

    public function test_user_model_hides_password_and_remember_token(): void
    {
        $user = User::factory()->create([
            'is_admin' => true,
            'is_warehouse' => false,
            'role' => 'owner',
        ]);

        $serialized = $user->toArray();
        $this->assertArrayNotHasKey('password', $serialized);
        $this->assertArrayNotHasKey('remember_token', $serialized);
        $this->assertTrue($serialized['is_admin']);
        $this->assertFalse($serialized['is_warehouse']);
        $this->assertSame('owner', $serialized['role']);
    }
}
