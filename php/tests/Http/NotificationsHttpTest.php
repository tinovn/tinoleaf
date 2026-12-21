<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Http;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Foundation\Auth\User;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Tinoleaf\Database\TinoleafMigrations;
use Tinoleaf\Notifications\PanelNotification;
use Tinoleaf\Panel;
use Tinoleaf\PanelProvider;
use Tinoleaf\Schema\NotificationStatus;
use Tinoleaf\Tests\Support\JsonSchema;
use Tinoleaf\Tests\TestCase;
use Tinoleaf\Tinoleaf;

final class NotificationsHttpTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        TinoleafMigrations::createNotificationsTable();
    }

    public function test_user_reads_and_marks_only_their_own_notifications_of_this_panel(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->databaseNotifications()
                ->notificationsPollSeconds(60)
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false)),
            Panel::make('warehouse')
                ->databaseNotifications()
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false)),
        );

        $owner = self::makeUser(1, 'owner@example.vn', isAdmin: true);
        $other = self::makeUser(2, 'other@example.vn', isAdmin: true);

        PanelNotification::make(NotificationStatus::Info, 'Cũ')->send('admin', $owner);
        PanelNotification::make(NotificationStatus::Success, 'Đơn 10467 đã thanh toán')
            ->body('Khách Bùi Bảo, 190.000 đ')
            ->href('/admin/orders/10467/edit')
            ->send('admin', $owner);
        PanelNotification::make(NotificationStatus::Warning, 'Của người khác')->send('admin', $other);
        PanelNotification::make(NotificationStatus::Danger, 'Của kho')->send('warehouse', $owner);

        // _schema includes unread_count and poll_seconds.
        $schemaRes = $this->actingAs($owner)->getJson('/admin/_schema')->assertOk();
        JsonSchema::assert('Page', (string) $schemaRes->getContent());
        $this->assertSame(2, $schemaRes->json('notifications.unread_count'));
        $this->assertSame(60, $schemaRes->json('notifications.poll_seconds'));

        // GET _notifications returns owner's admin notifications, newest first.
        $listRes = $this->actingAs($owner)->getJson('/admin/_notifications')->assertOk();
        $listBody = (string) $listRes->getContent();
        JsonSchema::assert('NotificationsListResponse', $listBody);

        /** @var array{unread_count: int, items: list<array<string, mixed>>} $list */
        $list = json_decode($listBody, true, 512, JSON_THROW_ON_ERROR);
        $this->assertSame(2, $list['unread_count']);
        $this->assertSame(['Đơn 10467 đã thanh toán', 'Cũ'], array_column($list['items'], 'title'));

        $paid = $list['items'][0];
        $this->assertSame('success', $paid['status']);
        $this->assertSame('Khách Bùi Bảo, 190.000 đ', $paid['body']);
        $this->assertSame('/admin/orders/10467/edit', $paid['href']);
        $this->assertFalse($paid['read']);

        $old = $list['items'][1];
        $this->assertArrayNotHasKey('body', $old);
        $this->assertArrayNotHasKey('href', $old);

        // Another user's notification is 404 and stays unread.
        $otherList = $this->actingAs($other)->getJson('/admin/_notifications')->assertOk()->json();
        $othersId = (string) $otherList['items'][0]['id'];
        $this->actingAs($owner)->postJson("/admin/_notifications/{$othersId}/read", [])->assertNotFound();
        $this->assertSame(1, $this->actingAs($other)->getJson('/admin/_notifications')->assertOk()->json('unread_count'));

        // Warehouse notification is isolated from admin panel -> 404 on admin and stays unread.
        $warehouseList = $this->actingAs($owner)->getJson('/warehouse/_notifications')->assertOk()->json();
        $this->assertSame(1, $warehouseList['unread_count']);
        $warehouseId = (string) $warehouseList['items'][0]['id'];
        $this->actingAs($owner)->postJson("/admin/_notifications/{$warehouseId}/read", [])->assertNotFound();

        // Malformed ids (non-numeric, leading zero, negative) -> 404.
        $this->actingAs($owner)->postJson('/admin/_notifications/nope/read', [])->assertNotFound();
        $this->actingAs($owner)->postJson('/admin/_notifications/0'.(string) $paid['id'].'/read', [])->assertNotFound();
        $this->actingAs($owner)->postJson('/admin/_notifications/-1/read', [])->assertNotFound();

        // Marking own notification read updates unread_count and is idempotent.
        $paidId = (string) $paid['id'];
        $readRes = $this->actingAs($owner)->postJson("/admin/_notifications/{$paidId}/read", [])->assertOk();
        JsonSchema::assert('NotificationsUnreadCount', (string) $readRes->getContent());
        $this->assertSame(1, $readRes->json('unread_count'));

        $readAgain = $this->actingAs($owner)->postJson("/admin/_notifications/{$paidId}/read", [])->assertOk();
        JsonSchema::assert('NotificationsUnreadCount', (string) $readAgain->getContent());
        $this->assertSame(1, $readAgain->json('unread_count'));

        // unread_only=true filters to unread; unread_only=false returns both; invalid -> 422.
        $unreadRes = $this->actingAs($owner)->getJson('/admin/_notifications?unread_only=true')->assertOk();
        JsonSchema::assert('NotificationsListResponse', (string) $unreadRes->getContent());
        $this->assertSame(['Cũ'], array_column($unreadRes->json('items'), 'title'));
        $this->assertSame(1, $unreadRes->json('unread_count'));

        $allFalseRes = $this->actingAs($owner)->getJson('/admin/_notifications?unread_only=false')->assertOk();
        $this->assertCount(2, $allFalseRes->json('items'));

        $badFilter = $this->actingAs($owner)->getJson('/admin/_notifications?unread_only=1')->assertStatus(422);
        JsonSchema::assert('ValidationError', (string) $badFilter->getContent());
        $this->assertArrayHasKey('unread_only', $badFilter->json('errors'));

        // read-all clears only owner's admin inbox; warehouse & other user remain untouched.
        $readAllRes = $this->actingAs($owner)->postJson('/admin/_notifications/read-all', [])->assertOk();
        JsonSchema::assert('NotificationsUnreadCount', (string) $readAllRes->getContent());
        $this->assertSame(0, $readAllRes->json('unread_count'));

        $this->assertSame(1, $this->actingAs($owner)->getJson('/warehouse/_notifications')->assertOk()->json('unread_count'));
        $this->assertSame(1, $this->actingAs($other)->getJson('/admin/_notifications')->assertOk()->json('unread_count'));
    }

    public function test_notifications_caps_returned_items_at_thirty_while_reporting_total_unread(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->databaseNotifications()
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false)),
        );

        $owner = self::makeUser(1, 'owner@example.vn', isAdmin: true);
        for ($i = 1; $i <= 35; $i++) {
            PanelNotification::make(NotificationStatus::Info, "Thông báo {$i}")->send('admin', $owner);
        }

        $res = $this->actingAs($owner)->getJson('/admin/_notifications')->assertOk();
        JsonSchema::assert('NotificationsListResponse', (string) $res->getContent());
        $this->assertSame(35, $res->json('unread_count'));
        $this->assertCount(30, $res->json('items'));
        $this->assertSame('Thông báo 35', $res->json('items.0.title'));
        $this->assertSame('Thông báo 6', $res->json('items.29.title'));
    }

    public function test_guest_gets_401_and_outsider_gets_403_on_notifications(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->databaseNotifications()
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false)),
        );

        $this->getJson('/admin/_notifications')->assertUnauthorized();
        $this->postJson('/admin/_notifications/read-all', [])->assertUnauthorized();

        $outsider = self::makeUser(9, 'khach@example.vn', isAdmin: false);
        $this->actingAs($outsider)->getJson('/admin/_notifications')->assertForbidden();
        $this->actingAs($outsider)->postJson('/admin/_notifications/read-all', [])->assertForbidden();
    }

    public function test_panel_without_database_notifications_answers_404_and_omits_schema(): void
    {
        $this->registerPanels(
            Panel::make('admin')
                ->access(static fn (Authenticatable $u): bool => (bool) ($u->is_admin ?? false)),
        );

        $admin = self::makeUser(1, 'admin@example.vn', isAdmin: true);

        $this->actingAs($admin)->getJson('/admin/_notifications')->assertNotFound();
        $this->actingAs($admin)->postJson('/admin/_notifications/1/read', [])->assertNotFound();
        $this->actingAs($admin)->postJson('/admin/_notifications/read-all', [])->assertNotFound();

        $schemaRes = $this->actingAs($admin)->getJson('/admin/_schema')->assertOk();
        JsonSchema::assert('Page', (string) $schemaRes->getContent());
        $this->assertArrayNotHasKey('notifications', $schemaRes->json());
    }

    public function test_notification_leads_only_inside_the_app(): void
    {
        $owner = self::makeUser(1, 'owner@example.vn', isAdmin: true);

        foreach ([
            'https://evil.example/phish',
            '//evil.example',
            '/\\evil.example',
            'javascript:alert(1)',
            "/admin\n/x",
        ] as $href) {
            try {
                PanelNotification::make(NotificationStatus::Info, 'Xem')->href($href)->send('admin', $owner);
                $this->fail("Expected InvalidArgumentException for unsafe href: {$href}");
            } catch (InvalidArgumentException $e) {
                $this->assertStringContainsString('must be a path inside the app', $e->getMessage());
            }
        }

        try {
            PanelNotification::make(NotificationStatus::Info, '   ')->send('admin', $owner);
            $this->fail('Expected InvalidArgumentException for empty title');
        } catch (InvalidArgumentException $e) {
            $this->assertStringContainsString('needs a title', $e->getMessage());
        }

        $this->assertSame(0, DB::table(Tinoleaf::NOTIFICATIONS_TABLE)->count());
    }

    private function registerPanels(Panel ...$panels): void
    {
        foreach ($panels as $panel) {
            $provider = new class($this->app, $panel) extends PanelProvider
            {
                public function __construct($app, private readonly Panel $given)
                {
                    parent::__construct($app);
                }

                public function panel(Panel $panel): Panel
                {
                    return $this->given;
                }
            };

            $this->app->register($provider, true);
        }
    }

    private static function makeUser(int $id, string $email, bool $isAdmin): User
    {
        $user = new User;
        $user->forceFill([
            'id' => $id,
            'name' => explode('@', $email)[0],
            'email' => $email,
            'is_admin' => $isAdmin,
        ]);

        return $user;
    }
}
