<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Console;

use Illuminate\Support\Facades\Hash;
use Tinoleaf\Console\MakeUserCommand;
use Tinoleaf\Tests\Console\Fixtures\MinimalUser;
use Tinoleaf\Tests\Console\Fixtures\SchemaHelper;
use Tinoleaf\Tests\Console\Fixtures\User;

final class MakeUserCommandTest extends ConsoleTestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        SchemaHelper::createShopTables();
        SchemaHelper::createUserVariantTables();
    }

    public function test_creates_admin_user_with_trimmed_email_hashed_password_and_admin_columns(): void
    {
        $this->registerConsoleCommand(new MakeUserCommand(User::class));

        // 12 Vietnamese UTF-8 characters (multi-byte, exactly 12 characters).
        $password = 'mật_khẩu_mới';
        $this->assertSame(12, mb_strlen($password, 'UTF-8'));

        $this->artisan('make:tinoleaf-user')
            ->expectsQuestion('Tên', '  Sếp Quản Trị  ')
            ->expectsQuestion('Email', '  admin@example.vn  ')
            ->expectsQuestion('Mật khẩu', $password)
            ->expectsOutputToContain('Đã tạo người dùng quản trị.')
            ->doesntExpectOutputToContain($password)
            ->assertSuccessful();

        $user = User::query()->where('email', 'admin@example.vn')->first();
        $this->assertNotNull($user);
        $this->assertSame('Sếp Quản Trị', $user->name);
        $this->assertTrue((bool) $user->is_admin);
        $this->assertNotNull($user->email_verified_at);
        $this->assertNotSame($password, $user->password);
        $this->assertTrue(Hash::check($password, (string) $user->password));
    }

    public function test_creates_user_on_minimal_table_without_is_admin_or_verified_at_in_english(): void
    {
        $this->registerConsoleCommand(new MakeUserCommand(MinimalUser::class));

        $password = 'correct-horse-battery';
        $this->artisan('make:tinoleaf-user', ['--lang' => 'en'])
            ->expectsQuestion('Name', 'Jane Doe')
            ->expectsQuestion('Email', 'jane@example.com')
            ->expectsQuestion('Password', $password)
            ->expectsOutputToContain('Created the admin user.')
            ->assertSuccessful();

        $user = MinimalUser::query()->where('email', 'jane@example.com')->first();
        $this->assertNotNull($user);
        $this->assertSame('Jane Doe', $user->name);
        $this->assertTrue(Hash::check($password, (string) $user->password));
    }

    public function test_rejects_short_utf8_password_even_when_byte_length_exceeds_twelve(): void
    {
        $this->registerConsoleCommand(new MakeUserCommand(User::class));

        // 11 Vietnamese UTF-8 characters, > 12 bytes -> MUST be rejected.
        $shortPassword = 'mật_khẩu_11';
        $this->assertSame(11, mb_strlen($shortPassword, 'UTF-8'));
        $this->assertGreaterThan(12, strlen($shortPassword));

        $this->artisan('make:tinoleaf-user')
            ->expectsQuestion('Tên', 'Admin')
            ->expectsQuestion('Email', 'admin@example.vn')
            ->expectsQuestion('Mật khẩu', $shortPassword)
            ->expectsOutputToContain('Mật khẩu cần ít nhất 12 ký tự.')
            ->assertExitCode(1);

        $this->assertSame(0, User::query()->count());
    }

    public function test_rejects_bad_email_empty_name_invalid_lang_and_missing_model(): void
    {
        $this->registerConsoleCommand(new MakeUserCommand(User::class));

        $this->artisan('make:tinoleaf-user')
            ->expectsQuestion('Tên', '   ')
            ->expectsOutputToContain('Tên không được để trống.')
            ->assertExitCode(1);

        $this->artisan('make:tinoleaf-user')
            ->expectsQuestion('Tên', 'Admin')
            ->expectsQuestion('Email', 'not-an-email')
            ->expectsOutputToContain('Nhập một địa chỉ email.')
            ->assertExitCode(1);

        $this->artisan('make:tinoleaf-user', ['--lang' => 'fr'])
            ->expectsOutputToContain('--lang must be vi or en')
            ->assertExitCode(1);

        $this->registerConsoleCommand(new MakeUserCommand('App\\Models\\DoesNotExist'));
        $this->artisan('make:tinoleaf-user', ['--lang' => 'en'])
            ->expectsOutputToContain('User model App\\Models\\DoesNotExist was not found.')
            ->assertExitCode(1);

        $this->assertSame(0, User::query()->count());
    }
}
