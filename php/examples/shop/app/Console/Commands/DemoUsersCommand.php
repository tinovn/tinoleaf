<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Hash;

/**
 * Creates the sample users of the panel's end-to-end tests: admin@example.com (owner) and
 * admin2@example.com (manager), kho@example.com (warehouse) and user@example.com (no panel),
 * with the password read from SHOP_ADMIN_PASSWORD. Only on a developer machine and in tests.
 */
final class DemoUsersCommand extends Command
{
    protected $signature = 'shop:demo-users';

    protected $description = 'Tạo người dùng mẫu cho test e2e của panel (chỉ local và testing)';

    /**
     * @var list<array{email: string, name: string, is_admin: bool, is_warehouse: bool, role: string}>
     */
    private const array DEMO_USERS = [
        [
            'email' => 'admin@example.com',
            'name' => 'Quản trị Shop',
            'is_admin' => true,
            'is_warehouse' => false,
            'role' => 'owner',
        ],
        [
            'email' => 'admin2@example.com',
            'name' => 'Quản trị thứ hai',
            'is_admin' => true,
            'is_warehouse' => false,
            'role' => 'manager',
        ],
        [
            'email' => 'kho@example.com',
            'name' => 'Nhân viên kho',
            'is_admin' => false,
            'is_warehouse' => true,
            'role' => 'kitchen',
        ],
        [
            'email' => 'user@example.com',
            'name' => 'Người dùng Shop',
            'is_admin' => false,
            'is_warehouse' => false,
            'role' => '',
        ],
    ];

    public function handle(): int
    {
        if (! $this->laravel->environment(['local', 'testing'])) {
            $this->error('Chỉ chạy được khi APP_ENV là local hoặc testing.');

            return self::FAILURE;
        }

        $password = $this->readPassword();
        if (mb_strlen($password, 'UTF-8') < 12) {
            $this->error('Đặt SHOP_ADMIN_PASSWORD, ít nhất 12 ký tự.');

            return self::FAILURE;
        }

        $hashed = Hash::make($password);
        $verifiedAt = now();

        foreach (self::DEMO_USERS as $user) {
            User::query()->updateOrCreate(
                ['email' => $user['email']],
                [
                    'name' => $user['name'],
                    'password' => $hashed,
                    'is_admin' => $user['is_admin'],
                    'is_warehouse' => $user['is_warehouse'],
                    'role' => $user['role'],
                    'email_verified_at' => $verifiedAt,
                ],
            );
        }

        $this->info('Đã tạo admin@example.com, admin2@example.com, kho@example.com và user@example.com.');

        return self::SUCCESS;
    }

    private function readPassword(): string
    {
        $raw = getenv('SHOP_ADMIN_PASSWORD');
        if ($raw === false) {
            $raw = $_ENV['SHOP_ADMIN_PASSWORD'] ?? $_SERVER['SHOP_ADMIN_PASSWORD'] ?? '';
        }

        return is_string($raw) ? $raw : '';
    }
}
