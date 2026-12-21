<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Order;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Schema;
use Illuminate\Testing\TestResponse;
use Symfony\Component\HttpFoundation\Response;
use Tests\TestCase;
use Tinoleaf\Panel;
use Tinoleaf\Schema\Json;
use Tinoleaf\Tinoleaf;

final class AdminAccessTest extends TestCase
{
    use RefreshDatabase;

    public function test_package_migrations_and_registered_panels_pass_static_check(): void
    {
        $this->assertTrue(Schema::hasTable(Tinoleaf::NOTIFICATIONS_TABLE));
        $this->assertTrue(Schema::hasTable(Tinoleaf::TWO_FACTOR_TABLE));

        Tinoleaf::check();

        $admin = Tinoleaf::panel('admin');
        $warehouse = Tinoleaf::panel('warehouse');

        $this->assertInstanceOf(Panel::class, $admin);
        $this->assertInstanceOf(Panel::class, $warehouse);

        $admin->check();
        $warehouse->check();

        $this->assertSame('/admin', $admin->getPath());
        $this->assertSame('/warehouse', $warehouse->getPath());
        $this->assertCount(6, $admin->getResources());
        $this->assertCount(4, $admin->getWidgets());
        $this->assertCount(2, $warehouse->getResources());
    }

    public function test_admin_shell_serves_boot_payload_and_security_headers(): void
    {
        $response = $this->get('/admin');

        $response->assertOk();
        $this->assertSecurityHeaders($response);
        $this->assertStringContainsString('text/html', (string) $response->headers->get('Content-Type'));

        $boot = $this->extractBootPayload($response);
        $this->assertSame(1, $boot['schema']);
        $this->assertSame('admin', $boot['panel']['id']);
        $this->assertSame('/admin', $boot['panel']['path']);
        $this->assertSame('Shop', $boot['panel']['brand']['name']);
        $this->assertSame('/login-hero.svg', $boot['panel']['brand']['login_hero']['image_url']);
        $this->assertSame('Không gian cửa hàng', $boot['panel']['brand']['login_hero']['label']);
        $this->assertSame('vi', $boot['panel']['locale']);
        $this->assertSame('staff', $boot['panel']['area']);
        $this->assertTrue($boot['panel']['has_profile']);
        $this->assertTrue($boot['panel']['compact_topbar']);
        $this->assertSame('/shop/working-store', $boot['panel']['context_picker']['endpoint']);
        $this->assertSame('Cửa hàng làm việc', $boot['panel']['context_picker']['label']);

        // Deep SPA routes also serve the shell; unknown internal _ endpoints return JSON 404.
        $this->get('/admin/orders')->assertOk();
        $this->getJson('/admin/_unknown')->assertNotFound();
    }

    public function test_guest_gets_401_and_shopper_gets_403_with_security_headers(): void
    {
        foreach (['/admin/_me', '/admin/_schema?page=cai-dat'] as $endpoint) {
            $guestResponse = $this->getJson($endpoint);
            $guestResponse->assertUnauthorized();
            $this->assertSecurityHeaders($guestResponse);
        }

        $shopper = User::factory()->create([
            'is_admin' => false,
            'is_warehouse' => false,
        ]);

        foreach (['/admin/_me', '/admin/_schema?page=cai-dat'] as $endpoint) {
            $shopperResponse = $this->actingAs($shopper)->getJson($endpoint);
            $shopperResponse->assertForbidden();
            $this->assertSecurityHeaders($shopperResponse);
        }
    }

    public function test_login_guard_blocks_unverified_and_locked_admins(): void
    {
        $unverified = User::factory()->unverified()->create([
            'is_admin' => true,
            'role' => 'owner',
        ]);
        $locked = User::factory()->create([
            'is_admin' => true,
            'role' => 'owner',
            'locked_at' => now(),
            'lock_reason' => 'Nghỉ phép dài hạn',
        ]);

        $this->actingAs($unverified)->getJson('/admin/_me')->assertForbidden();
        $this->actingAs($locked)->getJson('/admin/_me')->assertForbidden();
    }

    public function test_admin_reads_me_and_cluster_schema_with_role_filtering(): void
    {
        $owner = User::factory()->create([
            'name' => 'Quản trị Shop',
            'is_admin' => true,
            'role' => 'owner',
        ]);
        $manager = User::factory()->create([
            'name' => 'Quản lý Shop',
            'is_admin' => true,
            'role' => 'manager',
        ]);

        Order::factory()->create(['status' => Order::STATUS_NEW]);
        Order::factory()->create(['status' => Order::STATUS_PAID]);

        $meResponse = $this->actingAs($owner)->getJson('/admin/_me');
        $meResponse->assertOk();
        $this->assertSecurityHeaders($meResponse);
        $meResponse->assertJson([
            'id' => (string) $owner->id,
            'name' => 'Quản trị Shop',
            'email' => $owner->email,
            'roles' => 'Chủ cửa hàng',
        ]);

        $managerMe = $this->actingAs($manager)->getJson('/admin/_me')->assertOk();
        $managerMe->assertJsonPath('roles', 'Quản lý');

        $ownerCluster = $this->actingAs($owner)->getJson('/admin/_schema?page=cai-dat');
        $ownerCluster->assertOk();
        $this->assertSecurityHeaders($ownerCluster);
        Json::decode('Page', (string) $ownerCluster->getContent());

        $ownerData = $ownerCluster->json();
        $this->assertSame('cluster', $ownerData['page']['kind']);
        $this->assertSame('Cài đặt', $ownerData['page']['title']);
        $this->assertSame('Tìm đơn hàng, sản phẩm, khách hàng', $ownerData['global_search']['placeholder']);
        $this->assertSame(0, $ownerData['notifications']['unread_count']);
        $this->assertCount(2, $ownerData['cluster']['sections']);
        $this->assertSame('Hàng hoá', $ownerData['cluster']['sections'][0]['label']);
        $this->assertSame('categories', $ownerData['cluster']['sections'][0]['items'][0]['page']);
        $this->assertSame('Cửa hàng', $ownerData['cluster']['sections'][1]['label']);
        $this->assertSame('staff', $ownerData['cluster']['sections'][1]['items'][0]['page']);

        // Navigation hides TagResource (hiddenInNavigation = true) and includes Orders badge = 1.
        $navPages = [];
        $ordersBadge = null;
        foreach ($ownerData['navigation'] as $group) {
            foreach ($group['items'] as $item) {
                $navPages[] = $item['page'];
                if ($item['page'] === 'orders') {
                    $ordersBadge = $item['badge'] ?? null;
                }
            }
        }
        $this->assertContains('orders', $navPages);
        $this->assertContains('customers', $navPages);
        $this->assertContains('products', $navPages);
        $this->assertContains('cai-dat', $navPages);
        $this->assertNotContains('tags', $navPages);
        $this->assertSame(1, $ordersBadge);

        // Manager cannot see Staff section inside Cài đặt cluster.
        $managerCluster = $this->actingAs($manager)->getJson('/admin/_schema?page=cai-dat')->assertOk();
        $managerData = $managerCluster->json();
        $this->assertCount(1, $managerData['cluster']['sections']);
        $this->assertSame('Hàng hoá', $managerData['cluster']['sections'][0]['label']);

        // Dashboard, list pages, and profile page schemas all validate against Schema v1.
        $dashboard = $this->actingAs($owner)->getJson('/admin/_schema?page=')->assertOk();
        $this->assertSecurityHeaders($dashboard);
        Json::decode('Page', (string) $dashboard->getContent());
        $widgetIds = array_column($dashboard->json('widgets'), 'id');
        $this->assertSame(['so-lieu', 'revenue-chart', 'don-moi', 'don-cho-xac-nhan'], $widgetIds);

        foreach (['products', 'orders', 'customers', 'categories', 'tags', 'staff', 'profile'] as $page) {
            $res = $this->actingAs($owner)->getJson("/admin/_schema?page={$page}");
            $res->assertOk();
            $this->assertSecurityHeaders($res);
            Json::decode('Page', (string) $res->getContent());
        }

        // Manager cannot open staff list page schema (403).
        $this->actingAs($manager)->getJson('/admin/_schema?page=staff')->assertForbidden();
    }

    public function test_starter_home_page_still_works(): void
    {
        $this->get('/')->assertOk();
    }

    /**
     * @param  TestResponse<Response>  $response
     * @return array<string, mixed>
     */
    private function extractBootPayload(TestResponse $response): array
    {
        $html = (string) $response->getContent();
        $this->assertMatchesRegularExpression('/data-boot="([^"]+)"/', $html);
        preg_match('/data-boot="([^"]+)"/', $html, $matches);
        $decodedJson = html_entity_decode($matches[1], ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        Json::decode('Boot', $decodedJson);

        /** @var array<string, mixed> */
        return json_decode($decodedJson, true, 512, JSON_THROW_ON_ERROR);
    }

    /**
     * @param  TestResponse<Response>  $response
     */
    private function assertSecurityHeaders(TestResponse $response): void
    {
        $response->assertHeader('X-Frame-Options', 'DENY');
        $response->assertHeader('X-Content-Type-Options', 'nosniff');
        $response->assertHeader('Referrer-Policy', 'same-origin');
        $this->assertStringContainsString('no-store', (string) $response->headers->get('Cache-Control'));
        $this->assertStringContainsString("frame-ancestors 'none'", (string) $response->headers->get('Content-Security-Policy'));
    }
}
