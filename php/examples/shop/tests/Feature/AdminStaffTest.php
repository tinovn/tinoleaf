<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use App\Tinoleaf\Admin\Resources\StaffResource;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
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

        $this->actingAs($owner)
            ->postJson('/admin/_action/staff/lock', $this->lockBody($manager, 'Nghỉ việc từ hôm nay'))
            ->assertForbidden();
    }

    public function test_lock_action_honors_session_driver_and_custom_session_table(): void
    {
        $owner = $this->createStaff('owner');
        $manager = $this->createStaff('manager');
        $kitchen = $this->createKitchen();

        // 1. Non-database session driver succeeds even when the default `sessions` table is absent.
        config()->set('session.driver', 'array');
        $this->app['session']->forgetDrivers();
        Schema::dropIfExists('sessions');

        $lockedArray = $this->actingAs($owner)
            ->postJson('/admin/_action/staff/lock', $this->lockBody($manager, 'Khoá khi dùng session ngoài DB'))
            ->assertOk();
        $this->assertSchema('ActionResult', $lockedArray);
        $this->assertNotNull($manager->fresh()?->locked_at);

        // 2. Database session driver with custom `session.table` deletes only the locked staff's rows there.
        Schema::dropIfExists('custom_staff_sessions');
        Schema::create('custom_staff_sessions', static function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->unsignedBigInteger('user_id')->nullable()->index();
            $table->string('ip_address', 45)->nullable();
            $table->text('user_agent')->nullable();
            $table->longText('payload');
            $table->integer('last_activity')->index();
        });

        try {
            DB::table('custom_staff_sessions')->insert([
                [
                    'id' => 'sess-owner',
                    'user_id' => $owner->id,
                    'ip_address' => '127.0.0.1',
                    'user_agent' => 'PHPUnit',
                    'payload' => 'owner',
                    'last_activity' => time(),
                ],
                [
                    'id' => 'sess-kitchen',
                    'user_id' => $kitchen->id,
                    'ip_address' => '127.0.0.1',
                    'user_agent' => 'PHPUnit',
                    'payload' => 'kitchen',
                    'last_activity' => time(),
                ],
            ]);

            config()->set('session.driver', 'database');
            config()->set('session.table', 'custom_staff_sessions');
            $this->app['session']->forgetDrivers();

            $lockedCustom = $this->actingAs($owner)
                ->postJson('/admin/_action/staff/lock', $this->lockBody($kitchen, 'Đổi bảng phiên tuỳ chỉnh'))
                ->assertOk();
            $this->assertSchema('ActionResult', $lockedCustom);
            $this->assertNotNull($kitchen->fresh()?->locked_at);
            $this->assertSame(0, DB::table('custom_staff_sessions')->where('user_id', $kitchen->id)->count());
            $this->assertTrue(DB::table('custom_staff_sessions')->where('id', 'sess-owner')->exists());
        } finally {
            Schema::dropIfExists('custom_staff_sessions');
        }
    }
}
