<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\Order;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cache;
use Tests\TestCase;

final class AdminShiftOpsTest extends TestCase
{
    use RefreshDatabase;

    private function vn(int $month, int $day, int $hour, int $minute): CarbonImmutable
    {
        return CarbonImmutable::create(2026, $month, $day, $hour, $minute, 0, 'Asia/Ho_Chi_Minh');
    }

    public function test_shift_ops_custom_page_enforces_access_and_serves_widgets_table_form_and_action(): void
    {
        Cache::forget('shop:shift_handover');
        $this->travelTo($this->vn(12, 22, 14, 0));

        $boss = $this->createAdmin('owner');
        $guestShopper = $this->createShopper();

        $cakes = $this->createCategory('Bánh ngọt', 'banh-ngot');
        $this->createProduct($cakes, 'Bánh sừng bò', 'SB-01', 45_000, 4);
        $this->createProduct($cakes, 'Bánh mì bơ tỏi', 'BT-02', 35_000, 25);

        $lan = Customer::query()->create([
            'name' => 'Nguyễn Thị Lan',
            'email' => 'lan@example.vn',
            'tier' => 'vip',
        ]);

        Order::query()->create([
            'code' => 'DH-9001',
            'customer_id' => $lan->id,
            'items_count' => 2,
            'total' => 320_000,
            'status' => Order::STATUS_NEW,
            'placed_at' => $this->vn(12, 22, 9, 30)->setTimezone('UTC'),
        ]);
        Order::query()->create([
            'code' => 'DH-9002',
            'customer_id' => null,
            'items_count' => 1,
            'total' => 180_000,
            'status' => Order::STATUS_NEW,
            'placed_at' => $this->vn(12, 21, 18, 0)->setTimezone('UTC'),
        ]);
        Order::query()->create([
            'code' => 'DH-9003',
            'customer_id' => $lan->id,
            'items_count' => 3,
            'total' => 450_000,
            'status' => Order::STATUS_PAID,
            'placed_at' => $this->vn(12, 22, 11, 0)->setTimezone('UTC'),
        ]);

        // 1. Guests get 401 and shoppers get 403 everywhere (403 beats 422 on empty PUT/POST body).
        $readPaths = [
            '/admin/_schema?page=shift-ops',
            '/admin/_widgets/shift-summary',
            '/admin/_pages/shift-ops/_tables/urgent-orders',
            '/admin/_pages/shift-ops/_forms/handover-note',
        ];
        foreach ($readPaths as $path) {
            Auth::forgetGuards();
            $g = $this->getJson($path)->assertUnauthorized();
            $this->assertSchema('Error', $g);

            $s = $this->actingAs($guestShopper)->getJson($path)->assertForbidden();
            $this->assertSchema('Error', $s);
        }

        $this->actingAs($guestShopper)
            ->putJson('/admin/_pages/shift-ops/_forms/handover-note', [], [], JSON_FORCE_OBJECT)
            ->assertForbidden();
        $this->actingAs($guestShopper)
            ->postJson('/admin/_pages/shift-ops/_actions/ping-kitchen', [], [], JSON_FORCE_OBJECT)
            ->assertForbidden();

        // 2. SPA HTML shell at /admin/shift-ops returns 200.
        Auth::forgetGuards();
        $shell = $this->get('/admin/shift-ops')->assertOk();
        $this->assertSecurityHeaders($shell);

        // 3. Schema page emits kind = "custom", 3 blocks, header action, and navigation badge = 2.
        $pageRes = $this->actingAs($boss)->getJson('/admin/_schema?page=shift-ops')->assertOk();
        $this->assertSchema('Page', $pageRes);
        $this->assertSecurityHeaders($pageRes);
        $this->assertSame('custom', $pageRes->json('page.kind'));
        $this->assertSame('Vận hành ca', $pageRes->json('page.title'));
        $this->assertSame(
            'Đơn cần xử lý ngay trong ca và sổ bàn giao giữa các ca trực.',
            $pageRes->json('description'),
        );
        $this->assertSame('ping-kitchen', $pageRes->json('actions.0.name'));
        $this->assertCount(3, $pageRes->json('blocks'));

        $foundShiftBadge = false;
        foreach ($pageRes->json('navigation') as $group) {
            if (($group['label'] ?? '') !== 'Bán hàng') {
                continue;
            }
            foreach ($group['items'] as $item) {
                if (($item['page'] ?? '') === 'shift-ops') {
                    $foundShiftBadge = true;
                    $this->assertSame(2, $item['badge'] ?? null);
                }
            }
        }
        $this->assertTrue($foundShiftBadge, 'shift-ops item missing from Bán hàng navigation group');

        // 4. Widget `shift-summary`: 2 new orders, 1 low-stock product, today's revenue = 320k + 450k = 770k.
        $widgetRes = $this->actingAs($boss)->getJson('/admin/_widgets/shift-summary')->assertOk();
        $this->assertSchema('StatsData', $widgetRes);
        $this->assertEquals(2, $widgetRes->json('stats.0.value'));
        $this->assertEquals(1, $widgetRes->json('stats.1.value'));
        $this->assertEquals(770_000, $widgetRes->json('stats.2.value'));

        // 5. Embedded PageTable `urgent-orders` narrows strictly to `status = new` orders (excluding DH-9003 Paid).
        $rowsRes = $this->actingAs($boss)->getJson('/admin/_pages/shift-ops/_tables/urgent-orders')->assertOk();
        $this->assertSchema('Rows', $rowsRes);
        $rows = $rowsRes->json('data');
        $this->assertCount(2, $rows);
        $codes = array_column($rows, 'code');
        $this->assertContains('DH-9001', $codes);
        $this->assertContains('DH-9002', $codes);
        foreach ($rows as $row) {
            if ($row['code'] === 'DH-9001') {
                $this->assertSame('Nguyễn Thị Lan', $row['customer.name'] ?? null);
            }
        }

        // 6. Header action `ping-kitchen` returns ActionResult toast.
        $actRes = $this->actingAs($boss)
            ->postJson('/admin/_pages/shift-ops/_actions/ping-kitchen', [], [], JSON_FORCE_OBJECT)
            ->assertOk();
        $this->assertSchema('ActionResult', $actRes);
        $this->assertSame('Đã gửi nhắc nhở tới quầy bếp', $actRes->json('notification.title'));

        // 7. Standalone PageForm `handover-note` defaults, rejects invalid payload with 422, and persists valid PUT in cache.
        $initForm = $this->actingAs($boss)
            ->getJson('/admin/_pages/shift-ops/_forms/handover-note')
            ->assertOk();
        $this->assertSchema('Record', $initForm);
        $this->assertSame(['shift' => 'morning', 'note' => ''], $initForm->json('data'));

        $badPut = $this->actingAs($boss)
            ->putJson('/admin/_pages/shift-ops/_forms/handover-note', [
                'shift' => 'invalid',
                'note' => '',
            ])
            ->assertStatus(422);
        $this->assertSchema('ValidationError', $badPut);

        $savedPut = $this->actingAs($boss)
            ->putJson('/admin/_pages/shift-ops/_forms/handover-note', [
                'shift' => 'evening',
                'note' => 'Đã kiểm kho lạnh và bàn giao cho ca tối.',
            ])
            ->assertOk();
        $this->assertSchema('ActionResult', $savedPut);
        $this->assertSame('Đã lưu sổ bàn giao ca', $savedPut->json('notification.title'));

        $reloadedForm = $this->actingAs($boss)
            ->getJson('/admin/_pages/shift-ops/_forms/handover-note')
            ->assertOk();
        $this->assertSchema('Record', $reloadedForm);
        $this->assertSame([
            'shift' => 'evening',
            'note' => 'Đã kiểm kho lạnh và bàn giao cho ca tối.',
        ], $reloadedForm->json('data'));
        $this->assertTrue((bool) $reloadedForm->json('can.update'));
    }
}
