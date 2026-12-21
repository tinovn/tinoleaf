<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use App\Tinoleaf\Admin\Resources\StaffResource;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Tests\TestCase;

final class AdminStaffTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @return array<string, mixed>
     */
    private function lockBody(User $staff, string $reason): array
    {
        return [
            'key' => (string) $staff->id,
            'data' => ['reason' => $reason],
        ];
    }

    public function test_only_the_owner_sees_the_staff_table(): void
    {
        $owner = $this->createStaff('owner');
        $manager = $this->createStaff('manager');
        $other = $this->createAdmin('staff');

        $rows = $this->actingAs($owner)->getJson('/admin/_rows/staff')->assertOk();
        $this->assertSchema('Rows', $rows);
        $this->assertCount(3, $rows->json('data'));

        $this->actingAs($manager)->getJson('/admin/_rows/staff')->assertForbidden();
        $this->actingAs($other)->getJson('/admin/_rows/staff')->assertForbidden();

        $me = $this->actingAs($owner)->getJson('/admin/_me')->assertOk();
        $this->assertSchema('Me', $me);
        $this->assertSame('Chủ cửa hàng', $me->json('roles'));
    }

    public function test_a_locked_account_is_signed_out_and_cannot_sign_in_until_unlocked(): void
    {
        if (! class_exists('Tinoleaf\\Http\\Controllers\\CustomActionController')) {
            $this->markTestSkipped('Chờ gộp W2 (CustomActionController: _action/staff/lock & unlock).');
        }

        $this->rebootWithEnv(['SESSION_DRIVER' => 'database']);

        $owner = $this->createStaff('owner');
        $manager = $this->createStaff('manager');

        $loginRes = $this->postJson('/admin/_login', [
            'email' => $manager->email,
            'password' => 'password',
        ])->assertNoContent();
        $cookieName = (string) config('session.cookie');
        $managerSession = $loginRes->getCookie($cookieName, false);
        $this->assertNotNull($managerSession);
        Auth::forgetGuards();

        // A reason is required, nobody locks their own account, and only the owner locks.
        $this->actingAs($owner)
            ->postJson('/admin/_action/staff/lock', $this->lockBody($manager, ''))
            ->assertStatus(422);
        $this->actingAs($owner)
            ->postJson('/admin/_action/staff/lock', $this->lockBody($owner, 'Thử tự khoá chính mình'))
            ->assertForbidden();
        $this->actingAs($manager)
            ->postJson('/admin/_action/staff/lock', $this->lockBody($owner, 'Quản lý thử khoá chủ cửa hàng'))
            ->assertForbidden();

        $locked = $this->actingAs($owner)
            ->postJson('/admin/_action/staff/lock', $this->lockBody($manager, 'Nghỉ việc từ hôm nay'))
            ->assertOk();
        $this->assertSchema('ActionResult', $locked);

        // Check manager's previously open session is immediately refused (401 because session deleted, or 403 by loginGuard).
        Auth::forgetGuards();
        $this->app['session']->forgetDrivers();
        $meStatus = $this->withUnencryptedCookie($cookieName, (string) $managerSession->getValue())
            ->getJson('/admin/_me')
            ->getStatusCode();
        $this->assertContains($meStatus, [401, 403]);

        // Locked account cannot sign in.
        Auth::forgetGuards();
        $this->flushSession();
        $this->postJson('/admin/_login', [
            'email' => $manager->email,
            'password' => 'password',
        ])->assertStatus(422);

        $rows = $this->actingAs($owner)->getJson('/admin/_rows/staff')->assertOk();
        $this->assertStringContainsString('Nghỉ việc từ hôm nay', (string) $rows->getContent());

        // Unlock allows signing in again.
        $this->actingAs($owner)
            ->postJson('/admin/_action/staff/unlock', ['key' => (string) $manager->id])
            ->assertOk();

        Auth::forgetGuards();
        $this->postJson('/admin/_login', [
            'email' => $manager->email,
            'password' => 'password',
        ])->assertNoContent();
        Auth::forgetGuards();
    }

    public function test_the_profile_page_is_on(): void
    {
        $owner = $this->createStaff('owner');
        $page = $this->actingAs($owner)->getJson('/admin/_schema?page=profile')->assertOk();
        $this->assertSchema('Page', $page);
        $body = (string) $page->getContent();
        foreach (['"kind":"profile"', '"two_factor":true', '"area":"staff"'] as $want) {
            $this->assertStringContainsString($want, $body);
        }
    }

    public function test_the_warehouse_panel_has_the_profile_page_too(): void
    {
        $cook = $this->createKitchen();
        $page = $this->actingAs($cook)->getJson('/warehouse/_schema?page=profile')->assertOk();
        $this->assertSchema('Page', $page);
        $this->assertStringContainsString('"kind":"profile"', (string) $page->getContent());
    }

    public function test_a_public_demo_has_no_profile_page_and_locks_nothing(): void
    {
        $this->rebootWithEnv([
            'WAREHOUSE_DEMO_LOGINS' => 'Bếp|kho@example.com|mat-khau-demo-0001',
        ]);

        $owner = $this->createStaff('owner');
        $manager = $this->createStaff('manager');

        $home = $this->actingAs($owner)->getJson('/admin/_schema?page=')->assertOk();
        $this->assertStringNotContainsString('"has_profile":true', (string) $home->getContent());

        $this->actingAs($owner)->getJson('/admin/_schema?page=profile')->assertNotFound();

        $canRun = StaffResource::lockAction()->getCanRun();
        $this->assertIsCallable($canRun);
        $this->assertFalse($canRun($owner, $manager));

        if (class_exists('Tinoleaf\\Http\\Controllers\\CustomActionController')) {
            $this->actingAs($owner)
                ->postJson('/admin/_action/staff/lock', $this->lockBody($manager, 'Nghỉ việc từ hôm nay'))
                ->assertForbidden();
        }
    }
}
