<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;
use Tinoleaf\Panel;
use Tinoleaf\Tinoleaf;

final class AdminAccessTest extends TestCase
{
    use RefreshDatabase;

    /** @var list<string> */
    private const array READ_ENDPOINTS = [
        '/admin/_me',
        '/admin/_schema?page=',
        '/admin/_widgets/so-lieu',
        '/admin/_widgets/revenue-chart',
        '/admin/_widgets/don-moi',
        '/admin/_widgets/don-cho-xac-nhan',
        '/admin/_schema?page=products',
        '/admin/_rows/products',
        '/admin/_rows/categories',
        '/admin/_options/products/category_id',
    ];

    public function test_package_migrations_and_registered_panels_pass_static_and_artisan_check(): void
    {
        $this->assertTrue(Schema::hasTable(Tinoleaf::NOTIFICATIONS_TABLE));
        $this->assertTrue(Schema::hasTable(Tinoleaf::TWO_FACTOR_TABLE));

        Tinoleaf::check();
        $this->artisan('tinoleaf:check')->assertSuccessful();

        $admin = Tinoleaf::panel('admin');
        $warehouse = Tinoleaf::panel('warehouse');

        $this->assertInstanceOf(Panel::class, $admin);
        $this->assertInstanceOf(Panel::class, $warehouse);

        $this->assertSame('/admin', $admin->getPath());
        $this->assertSame('/warehouse', $warehouse->getPath());
        $this->assertCount(6, $admin->getResources());
        $this->assertCount(5, $admin->getWidgets());
        $this->assertCount(2, $warehouse->getResources());
    }

    public function test_admin_shell_serves_boot_payload_and_security_headers(): void
    {
        $response = $this->get('/admin')->assertOk();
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

        $this->get('/admin/orders')->assertOk();
        $this->getJson('/admin/_unknown')->assertNotFound();
    }

    public function test_a_guest_gets_401_everywhere(): void
    {
        $cakes = $this->createCategory('Bánh kem', 'banh-kem');
        $cake = $this->createProduct($cakes, 'Bánh kem dâu', 'BK-0001', 390_000, 10);

        $paths = [...self::READ_ENDPOINTS, "/admin/_records/products/{$cake->id}"];
        foreach ($paths as $path) {
            $res = $this->getJson($path)->assertUnauthorized();
            $this->assertSchema('Error', $res);
            $this->assertSecurityHeaders($res);
        }

        $postRes = $this->postJson('/admin/_records/products', [
            'name' => 'Mới',
            'sku' => 'BK-0002',
            'price' => 1000,
            'category_id' => $cakes->id,
        ])->assertUnauthorized();
        $this->assertSecurityHeaders($postRes);
    }

    public function test_a_shopper_gets_403_everywhere(): void
    {
        $user = $this->createShopper();
        $cakes = $this->createCategory('Bánh kem', 'banh-kem');
        $cake = $this->createProduct($cakes, 'Bánh kem dâu', 'BK-0001', 390_000, 10);
        $record = "/admin/_records/products/{$cake->id}";

        foreach ([...self::READ_ENDPOINTS, $record] as $path) {
            $res = $this->actingAs($user)->getJson($path)->assertForbidden();
            $this->assertSchema('Error', $res);
            $this->assertSecurityHeaders($res);
        }

        // Permission comes before validation: an empty body gets 403, not 422.
        $this->actingAs($user)->postJson('/admin/_records/products', [])->assertForbidden();
        $this->actingAs($user)->patchJson($record, ['price' => 1])->assertForbidden();
        $this->actingAs($user)->deleteJson($record)->assertForbidden();
        $this->actingAs($user)
            ->postJson('/admin/_action/products/bulk_delete', ['ids' => [(string) $cake->id]])
            ->assertForbidden();

        $this->assertDatabaseHas('products', ['id' => $cake->id, 'price' => 390_000]);
    }

    public function test_signing_in_refuses_a_shopper_like_a_wrong_password(): void
    {
        $user = $this->createShopper();
        $boss = $this->createAdmin();

        $refused = $this->postJson('/admin/_login', [
            'email' => $user->email,
            'password' => 'password',
        ])->assertStatus(422);
        $this->assertSchema('ValidationError', $refused);

        $this->getJson('/admin/_me')->assertUnauthorized();

        $wrong = $this->postJson('/admin/_login', [
            'email' => $boss->email,
            'password' => 'not the password',
        ])->assertStatus(422);
        $this->assertSame($refused->json(), $wrong->json());

        $signedIn = $this->postJson('/admin/_login', [
            'email' => $boss->email,
            'password' => 'password',
        ])->assertNoContent();
        $this->assertSecurityHeaders($signedIn);

        $this->getJson('/admin/_me')->assertOk();
        Auth::forgetGuards();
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

    public function test_an_admin_reads_every_endpoint(): void
    {
        $boss = $this->createAdmin();
        $cakes = $this->createCategory('Bánh kem', 'banh-kem');
        $cake = $this->createProduct($cakes, 'Bánh kem dâu', 'BK-0001', 390_000, 10);

        $cases = [
            ['/admin/_me', 'Me'],
            ['/admin/_schema?page=', 'Page'],
            ['/admin/_schema?page=products', 'Page'],
            ['/admin/_schema?page=categories', 'Page'],
            ['/admin/_rows/products', 'Rows'],
            ['/admin/_rows/categories', 'Rows'],
            ['/admin/_options/products/category_id', 'Options'],
            ['/admin/_schema?page=orders', 'Page'],
            ['/admin/_schema?page=customers', 'Page'],
            ['/admin/_rows/orders', 'Rows'],
            ['/admin/_rows/customers', 'Rows'],
            ['/admin/_options/orders/customer_id', 'Options'],
            ['/admin/_widgets/so-lieu', 'StatsData'],
            ['/admin/_widgets/revenue-chart', 'ChartWidgetData'],
            ['/admin/_widgets/don-moi', 'TableWidgetData'],
            ['/admin/_widgets/don-cho-xac-nhan', 'TableWidgetData'],
            ["/admin/_records/products/{$cake->id}", 'Record'],
        ];

        foreach ($cases as [$path, $def]) {
            $res = $this->actingAs($boss)->getJson($path)->assertOk();
            $this->assertSchema($def, $res);
            $this->assertSecurityHeaders($res);
        }
    }

    public function test_the_product_search_ignores_accents(): void
    {
        $boss = $this->createAdmin();
        $cakes = $this->createCategory('Bánh kem', 'banh-kem');
        $this->createProduct($cakes, 'Bánh kem dâu', 'BK-0001', 390_000, 10);
        $this->createProduct($cakes, 'Bông lan trứng muối', 'BL-0001', 120_000, 10);

        $queries = [
            'banh kem dau' => 1,
            'BÁNH' => 2,
            'BÁNH KEM DÂU' => 1,
            'trung muoi' => 1,
            'dâu' => 1,
            'bo' => 1,
            'xyz' => 0,
        ];

        foreach ($queries as $query => $want) {
            $res = $this->actingAs($boss)
                ->getJson('/admin/_rows/products?q='.rawurlencode($query))
                ->assertOk();
            $this->assertCount($want, $res->json('data'), "Search {$query}");
        }
    }

    public function test_the_starter_pages_still_work(): void
    {
        $this->get('/')->assertOk();
        $this->get('/up')->assertOk();
    }
}
