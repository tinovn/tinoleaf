<?php

declare(strict_types=1);

namespace Tinoleaf\Console;

use Illuminate\Console\Command;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use InvalidArgumentException;
use ReflectionClass;
use Throwable;
use Tinoleaf\Console\Support\Lang;

/**
 * make:tinoleaf-user {--lang=vi}: interactively creates an admin user with a >= 12 UTF-8 character password.
 */
final class MakeUserCommand extends Command
{
    public const int MIN_PASSWORD_LENGTH = 12;

    protected $signature = 'make:tinoleaf-user
        {--lang=vi : Language of prompts and messages (vi or en)}';

    protected $description = 'Create an admin user for Tinoleaf';

    public function __construct(
        private readonly ?string $userModelClass = null,
    ) {
        parent::__construct();
    }

    public function handle(): int
    {
        try {
            $lang = Lang::parse((string) $this->option('lang'));
        } catch (InvalidArgumentException $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }

        $modelClass = $this->userModelClass ?? self::configuredUserModel();
        if (! self::isConcreteModel($modelClass)) {
            $this->error($lang->pick(
                "Không tìm thấy model người dùng {$modelClass}.",
                "User model {$modelClass} was not found.",
            ));

            return self::FAILURE;
        }

        $name = trim((string) $this->ask($lang->pick('Tên', 'Name')));
        if ($name === '') {
            $this->error($lang->pick(
                'Tên không được để trống.',
                'Name cannot be empty.',
            ));

            return self::FAILURE;
        }

        // The panel's sign-in trims the email it is given, so the stored email is trimmed too.
        $email = trim((string) $this->ask('Email'));
        if ($email === '' || ! str_contains($email, '@')) {
            $this->error($lang->pick(
                'Nhập một địa chỉ email.',
                'Enter an email address.',
            ));

            return self::FAILURE;
        }

        $password = (string) $this->secret($lang->pick('Mật khẩu', 'Password'));
        if (mb_strlen($password, 'UTF-8') < self::MIN_PASSWORD_LENGTH) {
            $this->error($lang->pick(
                'Mật khẩu cần ít nhất 12 ký tự.',
                'The password needs at least 12 characters.',
            ));

            return self::FAILURE;
        }

        /** @var class-string<Model> $modelClass */
        $user = new $modelClass;
        $table = $user->getTable();
        $schema = Schema::connection($user->getConnectionName());
        $columns = $schema->hasTable($table) ? $schema->getColumnListing($table) : [];

        $attributes = [
            'name' => $name,
            'email' => $email,
            'password' => Hash::make($password),
        ];

        if (in_array('is_admin', $columns, true)) {
            $attributes['is_admin'] = true;
        }
        if (in_array('email_verified_at', $columns, true)) {
            $attributes['email_verified_at'] = now();
        }

        try {
            $user->forceFill($attributes);
            $user->save();
        } catch (Throwable $e) {
            $this->error($lang->pick(
                'Không tạo được người dùng: '.$e->getMessage(),
                'Could not create the user: '.$e->getMessage(),
            ));

            return self::FAILURE;
        }

        $this->info($lang->pick(
            'Đã tạo người dùng quản trị.',
            'Created the admin user.',
        ));

        return self::SUCCESS;
    }

    private static function configuredUserModel(): string
    {
        $configured = config('auth.providers.users.model');

        return is_string($configured) && $configured !== '' ? $configured : 'App\\Models\\User';
    }

    private static function isConcreteModel(string $className): bool
    {
        if (! class_exists($className)) {
            return false;
        }
        $reflection = new ReflectionClass($className);

        return ! $reflection->isAbstract() && $reflection->isSubclassOf(Model::class);
    }
}
