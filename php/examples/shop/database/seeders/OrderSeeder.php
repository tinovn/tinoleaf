<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Models\Customer;
use App\Models\Order;
use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Database\TinoleafMigrations;

final class OrderSeeder extends Seeder
{
    use WithoutModelEvents;

    private const int ORDER_COUNT = 300;

    private const int FIRST_ORDER_CODE = 10_183;

    /**
     * @var list<string>
     */
    private const array ORDER_NOTES = [
        'Giao giờ hành chính, gửi tại lễ tân toà nhà nếu khách đang họp và giữ lạnh bánh.',
        'Viết chữ Chúc mừng sinh nhật lên mặt bánh, kèm bộ 5 nến nhỏ và dao cắt bánh.',
        'Khách nhận tại tiệm lúc 18 giờ, đóng hộp quà kèm ruy băng đỏ.',
        'Ít ngọt, không rắc hạt.',
    ];

    public function run(): void
    {
        if (! Customer::query()->exists()) {
            $this->call(CustomerSeeder::class);
        }

        /** @var list<int> $customerIds */
        $customerIds = Customer::query()->orderBy('id')->pluck('id')->all();
        $customerCount = count($customerIds);
        $now = Carbon::now('UTC');
        $noteCount = count(self::ORDER_NOTES);
        $rows = [];

        for ($i = 0; $i < self::ORDER_COUNT; $i++) {
            $code = (string) (self::FIRST_ORDER_CODE + $i);
            $offsetMinutes = (self::ORDER_COUNT - 1 - $i) * 4 * 60 + ($i % 3) * 17;
            $placedAt = $now->copy()->subMinutes($offsetMinutes);

            $customerId = match (true) {
                $i === 299 => $customerIds[0],
                $i === 298 => $customerIds[1],
                $i === 297 => $customerIds[2],
                $i === 296 => $customerIds[3],
                $i % 25 === 24 => null,
                default => $customerIds[($i * 7) % $customerCount],
            };

            $itemsCount = 1 + ($i * 3) % 5;

            $total = match ($i) {
                299 => 515_000,
                298 => 390_000,
                297 => 268_000,
                default => (($i * 53) % 40 + 5) * 10_000 + 20_000,
            };

            $status = match (true) {
                $i === 299 => Order::STATUS_NEW,
                $i === 298 => Order::STATUS_PAID,
                $i === 297 => Order::STATUS_SHIP,
                $offsetMinutes < 48 * 60 => $i % 2 === 0 ? Order::STATUS_NEW : Order::STATUS_SHIP,
                $i % 15 === 0 => Order::STATUS_CANCEL,
                $i % 40 === 7 => Order::STATUS_REFUND,
                default => Order::STATUS_PAID,
            };

            $note = match (true) {
                $i === 299 => 'Giao trước 17 giờ, gọi điện trước khi tới cổng chung cư toà B và viết chữ Chúc mừng sinh nhật.',
                $status === Order::STATUS_NEW || $i % 5 === 0 => self::ORDER_NOTES[$i % $noteCount],
                default => null,
            };

            $rows[] = [
                'code' => $code,
                'customer_id' => $customerId,
                'items_count' => $itemsCount,
                'total' => $total,
                'status' => $status,
                'note' => $note,
                'placed_at' => $placedAt,
                'created_at' => $placedAt,
                'updated_at' => $placedAt,
            ];
        }

        Order::query()->upsert($rows, ['code'], [
            'customer_id',
            'items_count',
            'total',
            'status',
            'note',
            'placed_at',
            'created_at',
            'updated_at',
        ]);

        if (Schema::hasTable(TinoleafMigrations::SAVED_VIEWS_TABLE)) {
            $exists = DB::table(TinoleafMigrations::SAVED_VIEWS_TABLE)
                ->where('panel_id', 'admin')
                ->where('resource', 'orders')
                ->where('is_shared', true)
                ->where('name', 'Đơn lớn từ 500k')
                ->exists();

            if (! $exists) {
                DB::table(TinoleafMigrations::SAVED_VIEWS_TABLE)->insert([
                    'panel_id' => 'admin',
                    'resource' => 'orders',
                    'owner_id' => 'system',
                    'name' => 'Đơn lớn từ 500k',
                    'is_shared' => true,
                    'state' => '{"rules":{"match":"all","rules":[{"field":"total","op":"gte","value":500000}]},"sort":"total","dir":"desc"}',
                    'position' => 0,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }
        }
    }
}
