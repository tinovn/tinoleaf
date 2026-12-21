<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Console;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Auth\Totp;
use Tinoleaf\Auth\TwoFactorManager;
use Tinoleaf\Database\TinoleafMigrations;

final class ResetTwoFactorCommandTest extends ConsoleTestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        TinoleafMigrations::createTwoFactorTable();

        Schema::create('users', static function (Blueprint $table): void {
            $table->id();
            $table->string('name');
            $table->string('email')->unique();
        });

        Schema::create('staff_users', static function (Blueprint $table): void {
            $table->string('id')->primary();
            $table->string('email')->unique();
        });
    }

    public function test_reset_by_email_confirms_before_deleting_and_aborts_on_no(): void
    {
        $userId = (string) DB::table('users')->insertGetId([
            'name' => 'Admin',
            'email' => 'admin@example.vn',
        ]);
        $this->enableTwoFactor($userId);

        $manager = new TwoFactorManager;
        $this->assertTrue($manager->isEnabled($userId));

        // Declining confirmation leaves the 2FA row untouched and exits non-zero.
        $this->artisan('tinoleaf:reset-2fa', ['user' => 'admin@example.vn'])
            ->expectsConfirmation('Tắt xác thực hai bước cho tài khoản admin@example.vn?', 'no')
            ->expectsOutputToContain('Đã huỷ.')
            ->assertExitCode(1);

        $this->assertTrue($manager->isEnabled($userId));

        // Accepting confirmation removes the row via TwoFactorManager::remove().
        $this->artisan('tinoleaf:reset-2fa', ['user' => 'admin@example.vn'])
            ->expectsConfirmation('Tắt xác thực hai bước cho tài khoản admin@example.vn?', 'yes')
            ->expectsOutputToContain('Đã tắt xác thực hai bước của admin@example.vn.')
            ->assertSuccessful();

        $this->assertNull($manager->findRow($userId));
    }

    public function test_reset_with_force_skips_confirmation_for_email_id_and_custom_table(): void
    {
        $userId = (string) DB::table('users')->insertGetId([
            'name' => 'Alice',
            'email' => 'alice@example.com',
        ]);
        $this->enableTwoFactor($userId);

        $this->artisan('tinoleaf:reset-2fa', [
            'user' => '  alice@example.com  ',
            '--force' => true,
            '--lang' => 'en',
        ])
            ->expectsOutputToContain('Turned two-step sign-in off for alice@example.com.')
            ->assertSuccessful();

        $manager = new TwoFactorManager;
        $this->assertNull($manager->findRow($userId));

        // Custom table with UUID primary key.
        $uuid = '0195a000-0000-7000-8000-000000000042';
        DB::table('staff_users')->insert([
            'id' => $uuid,
            'email' => 'staff@example.vn',
        ]);
        $this->enableTwoFactor($uuid);

        $this->artisan('tinoleaf:reset-2fa', [
            'user' => 'staff@example.vn',
            '--table' => 'staff_users',
            '--force' => true,
        ])
            ->expectsOutputToContain('Đã tắt xác thực hai bước của staff@example.vn.')
            ->assertSuccessful();

        $this->assertNull($manager->findRow($uuid));

        // Direct user id without email lookup.
        $this->enableTwoFactor($uuid);
        $this->artisan('tinoleaf:reset-2fa', [
            'user' => $uuid,
            '--force' => true,
            '--lang' => 'en',
        ])
            ->expectsOutputToContain("Turned two-step sign-in off for {$uuid}.")
            ->assertSuccessful();

        $this->assertNull($manager->findRow($uuid));
    }

    public function test_reset_reports_when_user_had_no_two_factor_enabled(): void
    {
        DB::table('users')->insert([
            'name' => 'No2fa',
            'email' => 'plain@example.vn',
        ]);

        $this->artisan('tinoleaf:reset-2fa', ['user' => 'plain@example.vn', '--force' => true])
            ->expectsOutputToContain('Tài khoản plain@example.vn chưa bật xác thực hai bước.')
            ->assertSuccessful();

        $this->artisan('tinoleaf:reset-2fa', ['user' => 'plain@example.vn', '--force' => true, '--lang' => 'en'])
            ->expectsOutputToContain('Two-step sign-in was not on for plain@example.vn.')
            ->assertSuccessful();
    }

    public function test_reset_rejects_missing_user_bad_table_and_bad_lang(): void
    {
        $this->artisan('tinoleaf:reset-2fa', ['user' => 'khong-co@example.vn', '--force' => true])
            ->expectsOutputToContain('Không có tài khoản khong-co@example.vn trong bảng users.')
            ->assertExitCode(1);

        $this->artisan('tinoleaf:reset-2fa', ['user' => 'missing@example.com', '--force' => true, '--lang' => 'en'])
            ->expectsOutputToContain('No account missing@example.com in the users table.')
            ->assertExitCode(1);

        $this->artisan('tinoleaf:reset-2fa', [
            'user' => 'admin@example.vn',
            '--table' => 'users; drop table users',
            '--force' => true,
        ])
            ->expectsOutputToContain('--table chỉ gồm chữ, số, `_` và `.`.')
            ->assertExitCode(1);

        $this->artisan('tinoleaf:reset-2fa', [
            'user' => 'admin@example.vn',
            '--lang' => 'fr',
            '--force' => true,
        ])
            ->expectsOutputToContain('--lang must be vi or en')
            ->assertExitCode(1);
    }

    private function enableTwoFactor(string $userId): void
    {
        $manager = new TwoFactorManager;
        $secret = $manager->startSetup($userId);
        $row = $manager->findRow($userId);
        $this->assertNotNull($row);

        $nowStep = Totp::nowStep();
        $consumed = $manager->verifyAndConsumeTotp($row, Totp::codeAt($secret, $nowStep), $nowStep);
        $this->assertSame($nowStep, $consumed);
    }
}
