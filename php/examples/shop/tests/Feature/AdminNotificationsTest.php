<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Console\Commands\DemoUsersCommand;
use App\Models\Order;
use App\Models\User;
use App\Tinoleaf\Admin\Resources\OrderResource;
use Carbon\CarbonTimeZone;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;
use Tinoleaf\Actions\ActionContext;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Tinoleaf;

final class AdminNotificationsTest extends TestCase
{
    use RefreshDatabase;

    private string|false $previousPassword = false;

    private string|false $previousAdminPath = false;

    protected function setUp(): void
    {
        parent::setUp();

        $this->previousPassword = getenv('SHOP_ADMIN_PASSWORD');
        $this->previousAdminPath = getenv('ADMIN_PATH');

        if (! Schema::hasTable(Tinoleaf::NOTIFICATIONS_TABLE)) {
            Schema::create(Tinoleaf::NOTIFICATIONS_TABLE, static function (Blueprint $table): void {
                $table->id();
                $table->string('panel_id');
                $table->string('recipient_id');
                $table->string('status');
                $table->string('title');
                $table->text('body')->nullable();
                $table->string('href')->nullable();
                $table->timestamp('read_at')->nullable();
                $table->timestamps();
            });
        }
    }

    protected function tearDown(): void
    {
        $this->restoreEnv('SHOP_ADMIN_PASSWORD', $this->previousPassword);
        $this->restoreEnv('ADMIN_PATH', $this->previousAdminPath);
        parent::tearDown();
    }

    public function test_demo_users_command_seeds_two_unread_notifications_idempotently(): void
    {
        $order = Order::factory()->create([
            'code' => '10509',
            'status' => Order::STATUS_NEW,
        ]);

        $this->setEnv('SHOP_ADMIN_PASSWORD', 'shop-demo-pass-123');
        $this->artisan('shop:demo-users')->assertExitCode(0);
        $this->artisan('shop:demo-users')->assertExitCode(0);

        $admin = User::query()->where('email', 'admin@example.com')->firstOrFail();
        $rows = DB::table(Tinoleaf::NOTIFICATIONS_TABLE)
            ->where('panel_id', 'admin')
            ->where('recipient_id', (string) $admin->id)
            ->orderBy('id')
            ->get();

        $this->assertCount(2, $rows);
        $this->assertSame('warning', $rows[0]->status);
        $this->assertSame('Tiramisu hộp đã hết tồn kho', $rows[0]->title);
        $this->assertSame('/admin/products?q=BK-0188', $rows[0]->href);
        $this->assertNull($rows[0]->read_at);

        $this->assertSame('success', $rows[1]->status);
        $this->assertSame('Đơn hàng mới #10509', $rows[1]->title);
        $this->assertSame("/admin/orders/{$order->id}", $rows[1]->href);
        $this->assertNull($rows[1]->read_at);
    }

    public function test_seed_demo_notifications_falls_back_when_no_orders_and_respects_admin_path(): void
    {
        $admin = User::factory()->create(['is_admin' => true, 'role' => 'owner']);
        $this->setEnv('ADMIN_PATH', '/quan-tri');

        DemoUsersCommand::seedDemoNotifications($admin);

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

    public function test_confirm_and_cancel_order_actions_notify_all_admins(): void
    {
        $first = User::factory()->create(['is_admin' => true, 'role' => 'owner']);
        $second = User::factory()->create(['is_admin' => true, 'role' => 'manager']);
        User::factory()->create(['is_admin' => false]);

        $order = Order::factory()->create([
            'code' => '10501',
            'status' => Order::STATUS_NEW,
        ]);

        $ctx = new ActionContext($first, Locale::Vi, new CarbonTimeZone('Asia/Ho_Chi_Minh'));

        $confirmHandler = OrderResource::confirmOrderAction()->getHandle();
        $this->assertNotNull($confirmHandler);
        $confirmOutcome = $confirmHandler($ctx, $order, []);
        $this->assertSame('Đã xác nhận đơn #10501', $confirmOutcome->getTitle());
        $this->assertSame(Order::STATUS_SHIP, $order->fresh()?->status);

        $cancelHandler = OrderResource::cancelOrderAction()->getHandle();
        $this->assertNotNull($cancelHandler);
        $cancelOutcome = $cancelHandler($ctx, $order->fresh(), [
            'reason' => 'Khách yêu cầu huỷ đơn trước khi giao',
            'restock' => true,
        ]);
        $this->assertSame('Đã huỷ đơn #10501', $cancelOutcome->getTitle());
        $this->assertSame('Đã ghi nhận hoàn tồn kho cho đơn hàng.', $cancelOutcome->getBody());
        $this->assertSame(Order::STATUS_CANCEL, $order->fresh()?->status);

        foreach ([$first, $second] as $admin) {
            $titles = DB::table(Tinoleaf::NOTIFICATIONS_TABLE)
                ->where('panel_id', 'admin')
                ->where('recipient_id', (string) $admin->id)
                ->orderBy('id')
                ->pluck('title')
                ->all();

            $this->assertSame([
                'Đơn #10501 đã chuyển sang Đang giao',
                'Đơn #10501 đã huỷ',
            ], $titles);
        }
    }

    private function setEnv(string $key, string $value): void
    {
        putenv($key.'='.$value);
        $_ENV[$key] = $value;
        $_SERVER[$key] = $value;
    }

    private function restoreEnv(string $key, string|false $previous): void
    {
        if ($previous === false) {
            putenv($key);
            unset($_ENV[$key], $_SERVER[$key]);

            return;
        }

        $this->setEnv($key, $previous);
    }
}
