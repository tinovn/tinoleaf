<?php

declare(strict_types=1);

namespace Tinoleaf\Console\Stubs;

use Tinoleaf\Console\Support\FieldKind;
use Tinoleaf\Console\Support\InspectedColumn;
use Tinoleaf\Console\Support\InspectedModel;
use Tinoleaf\Console\Support\Lang;

/**
 * Renders app/Policies/AdminPanelPolicy.php with deny-by-default viewPanel() and column-aware loginGuard().
 */
final class AdminPolicyStubRenderer
{
    /**
     * Guard specifications matching the Rust and Go generators.
     *
     * @var list<array{column: string, flag: bool, expr: string, vi: string, en: string}>
     */
    private const array GUARDS = [
        ['column' => 'is_locked', 'flag' => true, 'expr' => '! (bool) $user->is_locked', 'vi' => 'bị khoá', 'en' => 'locked'],
        ['column' => 'locked_at', 'flag' => false, 'expr' => '$user->locked_at === null', 'vi' => 'bị khoá', 'en' => 'locked'],
        ['column' => 'is_banned', 'flag' => true, 'expr' => '! (bool) $user->is_banned', 'vi' => 'bị cấm hoặc tạm ngưng', 'en' => 'banned or suspended'],
        ['column' => 'banned_at', 'flag' => false, 'expr' => '$user->banned_at === null', 'vi' => 'bị cấm hoặc tạm ngưng', 'en' => 'banned or suspended'],
        ['column' => 'is_blocked', 'flag' => true, 'expr' => '! (bool) $user->is_blocked', 'vi' => 'bị cấm hoặc tạm ngưng', 'en' => 'banned or suspended'],
        ['column' => 'blocked_at', 'flag' => false, 'expr' => '$user->blocked_at === null', 'vi' => 'bị cấm hoặc tạm ngưng', 'en' => 'banned or suspended'],
        ['column' => 'is_suspended', 'flag' => true, 'expr' => '! (bool) $user->is_suspended', 'vi' => 'bị cấm hoặc tạm ngưng', 'en' => 'banned or suspended'],
        ['column' => 'suspended_at', 'flag' => false, 'expr' => '$user->suspended_at === null', 'vi' => 'bị cấm hoặc tạm ngưng', 'en' => 'banned or suspended'],
        ['column' => 'is_active', 'flag' => true, 'expr' => '(bool) $user->is_active', 'vi' => 'không hoạt động', 'en' => 'inactive'],
        ['column' => 'is_disabled', 'flag' => true, 'expr' => '! (bool) $user->is_disabled', 'vi' => 'không hoạt động', 'en' => 'inactive'],
        ['column' => 'disabled_at', 'flag' => false, 'expr' => '$user->disabled_at === null', 'vi' => 'không hoạt động', 'en' => 'inactive'],
        ['column' => 'two_factor_secret', 'flag' => false, 'expr' => '$user->two_factor_secret === null', 'vi' => 'đã bật 2FA ngoài Tinoleaf', 'en' => 'with external 2FA enabled'],
        ['column' => 'two_factor_confirmed_at', 'flag' => false, 'expr' => '$user->two_factor_confirmed_at === null', 'vi' => 'đã bật 2FA ngoài Tinoleaf', 'en' => 'with external 2FA enabled'],
        ['column' => 'email_verified_at', 'flag' => false, 'expr' => '$user->email_verified_at !== null', 'vi' => 'chưa xác minh email', 'en' => 'with an unverified email'],
    ];

    /**
     * @return array{source: string, warnings: list<string>}
     */
    public static function render(
        ?InspectedModel $user,
        Lang $lang,
        string $userClass = 'App\\Models\\User',
    ): array {
        $warnings = [];
        $userShort = self::shortClassName($userClass);

        $adminCol = $user?->column('is_admin');
        $emailCol = $user?->column('email');
        $verifiedCol = $user?->column('email_verified_at');

        $emailsBlock = '';
        if (self::isBoolFlag($adminCol)) {
            $viewDoc = $lang->pick(
                'Người có is_admin vào được panel.',
                'Users with is_admin may use the panel.',
            );
            $viewBody = '        return (bool) $user->is_admin;';
        } elseif (self::isNonNullString($emailCol) && $verifiedCol !== null && $verifiedCol->nullable) {
            $warnings[] = $lang->pick(
                'User không có is_admin: chưa ai vào được panel. Thêm email vào ADMIN_EMAILS trong app/Policies/AdminPanelPolicy.php, hoặc sửa viewPanel().',
                'User has no is_admin: nobody may use the panel yet. Add emails to ADMIN_EMAILS in app/Policies/AdminPanelPolicy.php, or edit viewPanel().',
            );
            $emailsDoc = $lang->pick(
                'TODO(tinoleaf): email được vào panel. Rỗng: không ai vào được.',
                'TODO(tinoleaf): emails that may use the panel. Empty: nobody may.',
            );
            $emailsBlock = <<<PHP
    /**
     * {$emailsDoc}
     *
     * @var list<string>
     */
    private const array ADMIN_EMAILS = [];


PHP;
            $viewDoc = $lang->pick(
                'Người có email trong ADMIN_EMAILS và đã xác minh email vào được panel.',
                'Users listed in ADMIN_EMAILS with a verified email may use the panel.',
            );
            $viewBody = '        return in_array($user->email, self::ADMIN_EMAILS, true) && $user->email_verified_at !== null;';
        } else {
            if ($user === null) {
                $warnings[] = $lang->pick(
                    'Không đọc được bảng của User: viewPanel() từ chối mọi người; sửa trước khi dùng panel.',
                    'Could not inspect User: viewPanel() refuses everyone; edit it before using the panel.',
                );
            } else {
                $warnings[] = $lang->pick(
                    'User không có is_admin hay email đã xác minh: viewPanel() từ chối mọi người; sửa trước khi dùng panel.',
                    'User has no is_admin nor a verified email: viewPanel() refuses everyone; edit it before using the panel.',
                );
            }
            $viewDoc = $lang->pick('Chưa ai vào được panel.', 'Nobody may use the panel yet.');
            $todo = $lang->pick('TODO(tinoleaf): ai được vào panel?', 'TODO(tinoleaf): who may use the panel?');
            $viewBody = "        // {$todo}\n        return false;";
        }

        $guardExprs = [];
        $refused = [];
        foreach (self::GUARDS as $guard) {
            $col = $user?->column($guard['column']);
            if ($col === null) {
                continue;
            }
            if ($guard['flag'] && ! self::isBoolFlag($col)) {
                $warnings[] = $lang->pick(
                    "User.{$col->name} không phải bool không null: loginGuard() bỏ qua; tự thêm nếu cần.",
                    "User.{$col->name} is not a non-nullable bool: loginGuard() skips it; add it by hand if needed.",
                );

                continue;
            }
            if (! $guard['flag'] && ! $col->nullable) {
                $warnings[] = $lang->pick(
                    "User.{$col->name} không cho phép null: loginGuard() bỏ qua; tự thêm nếu cần.",
                    "User.{$col->name} is not nullable: loginGuard() skips it; add it by hand if needed.",
                );

                continue;
            }

            $guardExprs[] = $guard['expr'];
            $who = $lang->pick($guard['vi'], $guard['en']);
            if (! in_array($who, $refused, true)) {
                $refused[] = $who;
            }
        }

        if ($guardExprs === []) {
            $warnings[] = $lang->pick(
                'User không có trường khoá, cấm, 2FA hay xác minh email: loginGuard() cho mọi người qua. Kiểm lại app/Policies/AdminPanelPolicy.php.',
                'User has no locked, banned, 2FA or email verification column: loginGuard() lets everyone through. Check app/Policies/AdminPanelPolicy.php.',
            );
            $guardDoc = $lang->pick('Mọi tài khoản đăng nhập được.', 'Every account may sign in.');
            $guardTodo = $lang->pick(
                'TODO(tinoleaf): chặn tài khoản bị khoá hoặc chưa xác minh, nếu app có.',
                'TODO(tinoleaf): refuse locked or unverified accounts, if the app has them.',
            );
            $guardBody = "        // {$guardTodo}\n        return true;";
        } else {
            $joinedRefused = implode(', ', $refused);
            $guardDoc = $lang->pick(
                "Từ chối tài khoản {$joinedRefused}. Tinoleaf hỏi khi đăng nhập và ở mọi request.",
                "Refuses accounts {$joinedRefused}. Tinoleaf asks at sign-in and on every request.",
            );
            if (count($guardExprs) === 1) {
                $guardBody = '        return '.$guardExprs[0].';';
            } else {
                $guardBody = '        return '.implode("\n            && ", $guardExprs).';';
            }
        }

        $header = $lang->pick(
            'Quyết định ai được vào panel quản trị. Không đọc biến môi trường: quyền nằm trong mã.',
            'Decides who may use the admin panel. Nothing comes from environment variables: access lives in code.',
        );

        $source = <<<PHP
<?php

declare(strict_types=1);

namespace App\Policies;

use {$userClass};

/**
 * {$header}
 */
final class AdminPanelPolicy
{
{$emailsBlock}    /**
     * {$viewDoc}
     */
    public function viewPanel({$userShort} \$user): bool
    {
{$viewBody}
    }

    /**
     * {$guardDoc}
     */
    public function loginGuard({$userShort} \$user): bool
    {
{$guardBody}
    }
}

PHP;

        return ['source' => $source, 'warnings' => $warnings];
    }

    private static function isBoolFlag(?InspectedColumn $column): bool
    {
        return $column !== null && $column->kind === FieldKind::Bool && ! $column->nullable;
    }

    private static function isNonNullString(?InspectedColumn $column): bool
    {
        return $column !== null && $column->kind === FieldKind::String && ! $column->nullable;
    }

    private static function shortClassName(string $className): string
    {
        $pos = strrpos($className, '\\');

        return $pos === false ? $className : substr($className, $pos + 1);
    }
}
