<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use App\Tinoleaf\Admin\Resources\StaffResource;
use Carbon\CarbonTimeZone;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;
use Tinoleaf\Actions\ActionContext;
use Tinoleaf\Schema\Locale;

final class AdminStaffTest extends TestCase
{
    use RefreshDatabase;

    public function test_owner_locks_and_unlocks_another_staff_account(): void
    {
        $owner = User::factory()->create([
            'name' => 'Chủ tiệm',
            'is_admin' => true,
            'role' => 'owner',
        ]);
        $manager = User::factory()->create([
            'name' => 'Quản lý',
            'is_admin' => true,
            'role' => 'manager',
            'remember_token' => 'secret-remember-token',
        ]);
        $shopper = User::factory()->create([
            'is_admin' => false,
            'is_warehouse' => false,
        ]);

        // Staff query excludes shoppers.
        $staffIds = StaffResource::query($owner)->pluck('id')->all();
        $this->assertContains($owner->id, $staffIds);
        $this->assertContains($manager->id, $staffIds);
        $this->assertNotContains($shopper->id, $staffIds);

        DB::table('sessions')->insert([
            'id' => 'sess-manager-1',
            'user_id' => $manager->id,
            'ip_address' => '127.0.0.1',
            'user_agent' => 'PHPUnit',
            'payload' => base64_encode('test'),
            'last_activity' => time(),
        ]);

        $lockAction = StaffResource::lockAction();
        $unlockAction = StaffResource::unlockAction();

        $lockCanRun = $lockAction->getCanRun();
        $this->assertIsCallable($lockCanRun);
        $this->assertFalse($lockCanRun($owner, $owner));
        $this->assertTrue($lockCanRun($owner, $manager));
        $this->assertFalse($lockCanRun($manager, $owner));

        $ctx = new ActionContext($owner, Locale::Vi, new CarbonTimeZone('Asia/Ho_Chi_Minh'));
        $lockHandler = $lockAction->getHandle();
        $this->assertNotNull($lockHandler);

        $outcome = $lockHandler($ctx, $manager, ['reason' => 'Tạm nghỉ phép một tuần']);
        $this->assertSame('Đã khoá tài khoản Quản lý', $outcome->getTitle());

        $manager->refresh();
        $this->assertNotNull($manager->locked_at);
        $this->assertSame('Tạm nghỉ phép một tuần', $manager->lock_reason);
        $this->assertNull($manager->remember_token);
        $this->assertDatabaseMissing('sessions', ['user_id' => $manager->id]);

        $unlockCanRun = $unlockAction->getCanRun();
        $this->assertIsCallable($unlockCanRun);
        $this->assertTrue($unlockCanRun($owner, $manager));

        $unlockHandler = $unlockAction->getHandle();
        $this->assertNotNull($unlockHandler);
        $unlockOutcome = $unlockHandler($ctx, $manager, []);
        $this->assertSame('Đã mở khoá tài khoản Quản lý', $unlockOutcome->getTitle());

        $manager->refresh();
        $this->assertNull($manager->locked_at);
        $this->assertNull($manager->lock_reason);
    }
}
