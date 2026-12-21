<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

final class WorkingStoreTest extends TestCase
{
    use RefreshDatabase;

    public function test_rejects_guest_with_401(): void
    {
        $this->getJson('/shop/working-store')
            ->assertUnauthorized()
            ->assertExactJson(['message' => 'Unauthenticated.']);

        $this->putJson('/shop/working-store', ['value' => 'quan-1'])
            ->assertUnauthorized()
            ->assertExactJson(['message' => 'Unauthenticated.']);
    }

    public function test_rejects_non_admin_unverified_and_locked_users_with_403(): void
    {
        $shopper = User::factory()->create(['is_admin' => false, 'is_warehouse' => false]);
        $warehouse = User::factory()->create(['is_admin' => false, 'is_warehouse' => true, 'role' => 'kitchen']);
        $unverifiedAdmin = User::factory()->unverified()->create(['is_admin' => true, 'role' => 'owner']);
        $lockedAdmin = User::factory()->create([
            'is_admin' => true,
            'role' => 'manager',
            'locked_at' => now(),
            'lock_reason' => 'Tạm khoá kiểm tra',
        ]);

        foreach ([$shopper, $warehouse, $unverifiedAdmin, $lockedAdmin] as $user) {
            $this->actingAs($user)
                ->getJson('/shop/working-store')
                ->assertForbidden()
                ->assertExactJson(['message' => 'This action is unauthorized.']);

            $this->actingAs($user)
                ->putJson('/shop/working-store', ['value' => 'quan-1'])
                ->assertForbidden()
                ->assertExactJson(['message' => 'This action is unauthorized.']);
        }
    }

    public function test_admin_reads_updates_validates_and_resets_working_store(): void
    {
        $admin = User::factory()->create(['is_admin' => true, 'role' => 'owner']);

        $this->actingAs($admin)
            ->getJson('/shop/working-store')
            ->assertOk()
            ->assertExactJson([
                'value' => null,
                'all_label' => 'Tất cả cửa hàng',
                'options' => [
                    ['value' => 'quan-1', 'label' => 'Cửa hàng Quận 1', 'note' => 'Chi nhánh chính'],
                    ['value' => 'quan-3', 'label' => 'Cửa hàng Quận 3', 'note' => 'Bán mang đi'],
                    ['value' => 'thu-duc', 'label' => 'Cửa hàng Thủ Đức', 'note' => 'Bếp trung tâm'],
                ],
            ]);

        $this->actingAs($admin)
            ->putJson('/shop/working-store', ['value' => 'quan-1'])
            ->assertNoContent();

        $this->actingAs($admin)
            ->getJson('/shop/working-store')
            ->assertOk()
            ->assertJsonPath('value', 'quan-1');

        foreach ([
            ['value' => 'khong-ton-tai'],
            ['value' => ''],
            [],
            ['value' => 123],
            ['value' => 'quan-1', 'extra' => true],
        ] as $badPayload) {
            $this->actingAs($admin)
                ->putJson('/shop/working-store', $badPayload)
                ->assertUnprocessable()
                ->assertExactJson(['message' => 'Cửa hàng làm việc không hợp lệ.']);
        }

        // Invalid JSON body is also rejected with 422.
        $this->actingAs($admin)
            ->call('PUT', '/shop/working-store', [], [], [], [
                'CONTENT_TYPE' => 'application/json',
                'HTTP_ACCEPT' => 'application/json',
            ], '{bad json')
            ->assertUnprocessable()
            ->assertExactJson(['message' => 'Cửa hàng làm việc không hợp lệ.']);

        // Previous valid selection is preserved after 422 responses.
        $this->actingAs($admin)
            ->getJson('/shop/working-store')
            ->assertOk()
            ->assertJsonPath('value', 'quan-1');

        // Reset to all stores (null).
        $this->actingAs($admin)
            ->putJson('/shop/working-store', ['value' => null])
            ->assertNoContent();

        $this->actingAs($admin)
            ->getJson('/shop/working-store')
            ->assertOk()
            ->assertJsonPath('value', null);
    }
}
