<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Console\Commands\DemoUsersCommand;
use App\Models\Order;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;
use Tinoleaf\Tinoleaf;

final class AdminNotificationsTest extends TestCase
{
    use RefreshDatabase;

    private function requireCustomActions(): void
    {
        if (! class_exists('Tinoleaf\\Http\\Controllers\\CustomActionController')) {
            $this->markTestSkipped('Chờ gộp W2 (CustomActionController: _action/orders/*).');
        }
    }

    public function test_confirming_and_cancelling_an_order_notify_every_admin(): void
    {
        $this->requireCustomActions();

        $first = $this->createAdmin('owner');
        $second = $this->createAdmin('manager');
        $this->createShopper();

        $order = Order::factory()->create([
            'code' => '10501',
            'status' => Order::STATUS_NEW,
        ]);

        foreach ([$first, $second] as $admin) {
            $res = $this->actingAs($admin)->getJson('/admin/_notifications')->assertOk();
            $this->assertSchema('NotificationsListResponse', $res);
            $this->assertSame(0, $res->json('unread_count'));
        }

        $confirmed = $this->actingAs($first)->postJson('/admin/_action/orders/confirm-order', [
            'key' => (string) $order->id,
        ])->assertOk();
        $this->assertSchema('ActionResult', $confirmed);

        $wantHref = "/admin/orders/{$order->id}";
        foreach ([$first, $second] as $admin) {
            $res = $this->actingAs($admin)->getJson('/admin/_notifications')->assertOk();
            $this->assertSchema('NotificationsListResponse', $res);
            $this->assertSame(1, $res->json('unread_count'));
            $this->assertCount(1, $res->json('items'));
            $this->assertSame('Đơn #10501 đã chuyển sang Đang giao', $res->json('items.0.title'));
            $this->assertSame($wantHref, $res->json('items.0.href'));
            $this->assertSame('success', $res->json('items.0.status'));
        }

        $cancelled = $this->actingAs($second)->postJson('/admin/_action/orders/cancel-order', [
            'key' => (string) $order->id,
            'data' => [
                'reason' => 'Khách yêu cầu huỷ đơn trước khi giao',
                'restock' => true,
            ],
        ])->assertOk();
        $this->assertSchema('ActionResult', $cancelled);

        foreach ([$first, $second] as $admin) {
            $res = $this->actingAs($admin)->getJson('/admin/_notifications')->assertOk();
            $this->assertSame(2, $res->json('unread_count'));
            $found = false;
            foreach ($res->json('items') as $item) {
                if ($item['title'] === 'Đơn #10501 đã huỷ' && ($item['href'] ?? '') === $wantHref) {
                    $found = true;
                    break;
                }
            }
            $this->assertTrue($found, 'Missing cancel notification in inbox');
        }
    }

    public function test_order_notifications_follow_configured_admin_path(): void
    {
        $this->requireCustomActions();

        $this->rebootWithEnv(['ADMIN_PATH' => '/go/admin']);
        $boss = $this->createAdmin('owner');
        $order = Order::factory()->create([
            'code' => '10502',
            'status' => Order::STATUS_NEW,
        ]);

        $this->actingAs($boss)->postJson('/go/admin/_action/orders/confirm-order', [
            'key' => (string) $order->id,
        ])->assertOk();

        $res = $this->actingAs($boss)->getJson('/go/admin/_notifications')->assertOk();
        $this->assertCount(1, $res->json('items'));
        $this->assertSame("/go/admin/orders/{$order->id}", $res->json('items.0.href'));
    }

    public function test_seed_demo_notifications_is_idempotent(): void
    {
        $boss = $this->createAdmin('owner');
        $latest = Order::factory()->create([
            'code' => '10509',
            'status' => Order::STATUS_NEW,
        ]);

        DemoUsersCommand::seedDemoNotifications($boss);
        DemoUsersCommand::seedDemoNotifications($boss);

        $res = $this->actingAs($boss)->getJson('/admin/_notifications')->assertOk();
        $this->assertSchema('NotificationsListResponse', $res);
        $this->assertSame(2, $res->json('unread_count'));
        $this->assertCount(2, $res->json('items'));

        $wantHref = "/admin/orders/{$latest->id}";
        $hrefs = array_column($res->json('items'), 'href');
        $this->assertContains($wantHref, $hrefs);
    }

    public function test_demo_users_command_seeds_notifications_and_fallback_respects_admin_path(): void
    {
        $this->setEnv('SHOP_ADMIN_PASSWORD', 'shop-demo-pass-123');
        $this->setEnv('ADMIN_PATH', '/quan-tri');

        $this->artisan('shop:demo-users')->assertExitCode(0);
        $this->artisan('shop:demo-users')->assertExitCode(0);

        $admin = User::query()->where('email', 'admin@example.com')->firstOrFail();
        $rows = DB::table(Tinoleaf::NOTIFICATIONS_TABLE)
            ->where('panel_id', 'admin')
            ->where('recipient_id', (string) $admin->id)
            ->orderBy('id')
            ->get();

        $this->assertCount(2, $rows);
        $this->assertSame('/quan-tri/products?q=BK-0188', $rows[0]->href);
        $this->assertSame('info', $rows[1]->status);
        $this->assertSame('Hộp thư thông báo đã sẵn sàng', $rows[1]->title);
        $this->assertSame('/quan-tri/orders', $rows[1]->href);
    }
}
