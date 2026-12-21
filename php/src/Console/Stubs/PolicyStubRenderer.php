<?php

declare(strict_types=1);

namespace Tinoleaf\Console\Stubs;

use Tinoleaf\Console\Support\Lang;

/**
 * Renders app/Policies/<Model>Policy.php with deny-by-default permissions (every method returns false).
 */
final class PolicyStubRenderer
{
    public static function render(
        string $modelName,
        bool $softDeletes,
        Lang $lang,
        string $modelClass = '',
        string $userClass = 'App\\Models\\User',
    ): string {
        if ($modelClass === '') {
            $modelClass = 'App\\Models\\'.$modelName;
        }
        $userShort = self::shortClassName($userClass);
        $imports = [$userClass];
        if ($modelClass !== $userClass) {
            $imports[] = $modelClass;
        }
        usort($imports, static fn (string $a, string $b): int => strcasecmp($a, $b));
        $useBlock = implode("\n", array_map(static fn (string $class): string => "use {$class};", $imports));

        $header = $lang->pick(
            "Ai được làm gì với {$modelName}. Mặc định từ chối hết: sửa từng hàm trước khi dùng resource.",
            "Who may do what with {$modelName}. Everything is refused: edit each method before using the resource.",
        );
        $viewAnyDoc = $lang->pick('Ai thấy danh sách.', 'Who sees the list.');
        $viewDoc = $lang->pick('Ai xem một bản ghi.', 'Who sees one record.');
        $createDoc = $lang->pick('Ai tạo mới.', 'Who creates a record.');
        $updateDoc = $lang->pick('Ai sửa bản ghi này.', 'Who edits this record.');
        $deleteDoc = $lang->pick('Ai xoá bản ghi này.', 'Who deletes this record.');
        $todo = $lang->pick(
            'TODO(tinoleaf): cho phép ai? Ví dụ: return (bool) $user->is_admin;',
            'TODO(tinoleaf): who may? For example: return (bool) $user->is_admin;',
        );

        $softDeleteBlock = '';
        if ($softDeletes) {
            $restoreDoc = $lang->pick(
                'Ai khôi phục bản ghi này từ thùng rác.',
                'Who restores this record from the trash.',
            );
            $forceDeleteDoc = $lang->pick(
                'Ai xoá vĩnh viễn bản ghi này trong thùng rác.',
                'Who permanently deletes this record from the trash.',
            );
            $restoreTodo = $lang->pick(
                'TODO(tinoleaf): cho phép ai khôi phục từ thùng rác?',
                'TODO(tinoleaf): who may restore from the trash?',
            );
            $forceDeleteTodo = $lang->pick(
                'TODO(tinoleaf): cho phép ai? Xoá vĩnh viễn không lấy lại được.',
                'TODO(tinoleaf): who may? A force delete cannot be undone.',
            );
            $softDeleteBlock = <<<PHP


    /**
     * {$restoreDoc}
     */
    public function restore({$userShort} \$user, {$modelName} \$record): bool
    {
        // {$restoreTodo}
        return false;
    }

    /**
     * {$forceDeleteDoc}
     */
    public function forceDelete({$userShort} \$user, {$modelName} \$record): bool
    {
        // {$forceDeleteTodo}
        return false;
    }
PHP;
        }

        return <<<PHP
<?php

declare(strict_types=1);

namespace App\Policies;

{$useBlock}

/**
 * {$header}
 */
final class {$modelName}Policy
{
    /**
     * {$viewAnyDoc}
     */
    public function viewAny({$userShort} \$user): bool
    {
        // {$todo}
        return false;
    }

    /**
     * {$viewDoc}
     */
    public function view({$userShort} \$user, {$modelName} \$record): bool
    {
        // {$todo}
        return false;
    }

    /**
     * {$createDoc}
     */
    public function create({$userShort} \$user): bool
    {
        // {$todo}
        return false;
    }

    /**
     * {$updateDoc}
     */
    public function update({$userShort} \$user, {$modelName} \$record): bool
    {
        // {$todo}
        return false;
    }

    /**
     * {$deleteDoc}
     */
    public function delete({$userShort} \$user, {$modelName} \$record): bool
    {
        // {$todo}
        return false;
    }{$softDeleteBlock}
}

PHP;
    }

    private static function shortClassName(string $className): string
    {
        $pos = strrpos($className, '\\');

        return $pos === false ? $className : substr($className, $pos + 1);
    }
}
