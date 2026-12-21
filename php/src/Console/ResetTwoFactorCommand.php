<?php

declare(strict_types=1);

namespace Tinoleaf\Console;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use Throwable;
use Tinoleaf\Auth\TwoFactorManager;
use Tinoleaf\Console\Support\Lang;

/**
 * tinoleaf:reset-2fa {user} {--table=users} {--force} {--lang=vi}: turns two-step sign-in off
 * for one user who lost both the authenticator and recovery codes.
 */
final class ResetTwoFactorCommand extends Command
{
    protected $signature = 'tinoleaf:reset-2fa
        {user : The user\'s email address, or their id}
        {--table=users : The users table to look up an email in}
        {--force : Skip the confirmation prompt}
        {--lang=vi : Language of messages (vi or en)}';

    protected $description = 'Turn two-step sign-in off for one user';

    public function handle(): int
    {
        try {
            $lang = Lang::parse((string) $this->option('lang'));
        } catch (InvalidArgumentException $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }

        $user = trim((string) $this->argument('user'));
        if ($user === '') {
            $this->error($lang->pick(
                'Nhập email hoặc mã người dùng.',
                'Provide the user\'s email or id.',
            ));

            return self::FAILURE;
        }

        $id = $user;
        if (str_contains($user, '@')) {
            $table = (string) $this->option('table');
            if ($table === '' || preg_match('/\A[A-Za-z0-9_.]+\z/', $table) !== 1) {
                $this->error($lang->pick(
                    '--table chỉ gồm chữ, số, `_` và `.`.',
                    '--table may only hold letters, digits, `_` and `.`.',
                ));

                return self::FAILURE;
            }

            try {
                /** @var mixed $found */
                $found = DB::table($table)->where('email', '=', $user)->value('id');
            } catch (Throwable $e) {
                $this->error($lang->pick(
                    "Không tra được bảng {$table}: {$e->getMessage()}",
                    "Could not query table {$table}: {$e->getMessage()}",
                ));

                return self::FAILURE;
            }

            if ($found === null) {
                $this->error($lang->pick(
                    "Không có tài khoản {$user} trong bảng {$table}.",
                    "No account {$user} in the {$table} table.",
                ));

                return self::FAILURE;
            }

            $id = is_scalar($found) ? (string) $found : '';
            if ($id === '') {
                $this->error($lang->pick(
                    "Không đọc được mã người dùng của {$user} trong bảng {$table}.",
                    "Could not read the user id for {$user} in the {$table} table.",
                ));

                return self::FAILURE;
            }
        }

        if (! (bool) $this->option('force')) {
            $confirmed = $this->confirm(
                $lang->pick(
                    "Tắt xác thực hai bước cho tài khoản {$user}?",
                    "Turn two-step sign-in off for {$user}?",
                ),
                false,
            );
            if (! $confirmed) {
                $this->warn($lang->pick('Đã huỷ.', 'Cancelled.'));

                return self::FAILURE;
            }
        }

        try {
            $removed = TwoFactorManager::usingRegisteredCipher()->remove($id);
        } catch (Throwable $e) {
            $this->error($lang->pick(
                'Không xoá được bản ghi xác thực hai bước: '.$e->getMessage(),
                'Could not remove the two-factor record: '.$e->getMessage(),
            ));

            return self::FAILURE;
        }

        if ($removed === 0) {
            $this->info($lang->pick(
                "Tài khoản {$user} chưa bật xác thực hai bước.",
                "Two-step sign-in was not on for {$user}.",
            ));

            return self::SUCCESS;
        }

        $this->info($lang->pick(
            "Đã tắt xác thực hai bước của {$user}. Lần đăng nhập sau chỉ cần mật khẩu.",
            "Turned two-step sign-in off for {$user}. The next sign-in needs only the password.",
        ));

        return self::SUCCESS;
    }
}
