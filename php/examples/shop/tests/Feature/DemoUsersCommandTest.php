<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

final class DemoUsersCommandTest extends TestCase
{
    use RefreshDatabase;

    private string|false $previousPassword = false;

    protected function setUp(): void
    {
        parent::setUp();
        $this->previousPassword = getenv('SHOP_ADMIN_PASSWORD');
    }

    protected function tearDown(): void
    {
        if ($this->previousPassword === false) {
            putenv('SHOP_ADMIN_PASSWORD');
            unset($_ENV['SHOP_ADMIN_PASSWORD'], $_SERVER['SHOP_ADMIN_PASSWORD']);
        } else {
            putenv('SHOP_ADMIN_PASSWORD='.$this->previousPassword);
        }
        parent::tearDown();
    }

    public function test_refuses_outside_local_and_testing_environments(): void
    {
        $this->setPassword('shop-demo-pass-123');
        $this->app->detectEnvironment(static fn (): string => 'production');

        $this->artisan('shop:demo-users')
            ->expectsOutput('Chỉ chạy được khi APP_ENV là local hoặc testing.')
            ->assertExitCode(1);

        $this->assertDatabaseCount('users', 0);
    }

    public function test_refuses_missing_or_short_password(): void
    {
        $this->setPassword(null);
        $this->artisan('shop:demo-users')
            ->expectsOutput('Đặt SHOP_ADMIN_PASSWORD, ít nhất 12 ký tự.')
            ->assertExitCode(1);

        // 11 UTF-8 characters (more than 12 bytes, still fewer than 12 characters).
        $this->setPassword('mật khẩu 12');
        $this->artisan('shop:demo-users')
            ->expectsOutput('Đặt SHOP_ADMIN_PASSWORD, ít nhất 12 ký tự.')
            ->assertExitCode(1);

        $this->assertDatabaseCount('users', 0);
    }

    public function test_creates_and_updates_four_demo_users(): void
    {
        $password = 'shop-demo-pass-123';
        $this->setPassword($password);

        $this->artisan('shop:demo-users')
            ->expectsOutput('Đã tạo admin@example.com, admin2@example.com, kho@example.com và user@example.com.')
            ->assertExitCode(0);

        $this->assertDatabaseCount('users', 4);

        $expected = [
            'admin@example.com' => ['Quản trị Shop', true, false, 'owner'],
            'admin2@example.com' => ['Quản trị thứ hai', true, false, 'manager'],
            'kho@example.com' => ['Nhân viên kho', false, true, 'kitchen'],
            'user@example.com' => ['Người dùng Shop', false, false, ''],
        ];

        foreach ($expected as $email => [$name, $isAdmin, $isWarehouse, $role]) {
            $user = User::query()->where('email', $email)->firstOrFail();
            $this->assertSame($name, $user->name);
            $this->assertSame($isAdmin, $user->is_admin);
            $this->assertSame($isWarehouse, $user->is_warehouse);
            $this->assertSame($role, $user->role);
            $this->assertNotNull($user->email_verified_at);
            $this->assertTrue(Hash::check($password, $user->password));
        }

        // Re-running updates passwords in place without duplicating accounts.
        $updatedPassword = 'shop-demo-pass-updated-456';
        $this->setPassword($updatedPassword);
        $this->artisan('shop:demo-users')->assertExitCode(0);

        $this->assertDatabaseCount('users', 4);
        $admin = User::query()->where('email', 'admin@example.com')->firstOrFail();
        $this->assertTrue(Hash::check($updatedPassword, $admin->password));
    }

    private function setPassword(?string $password): void
    {
        if ($password === null) {
            putenv('SHOP_ADMIN_PASSWORD');
            unset($_ENV['SHOP_ADMIN_PASSWORD'], $_SERVER['SHOP_ADMIN_PASSWORD']);

            return;
        }

        putenv('SHOP_ADMIN_PASSWORD='.$password);
        $_ENV['SHOP_ADMIN_PASSWORD'] = $password;
        $_SERVER['SHOP_ADMIN_PASSWORD'] = $password;
    }
}
