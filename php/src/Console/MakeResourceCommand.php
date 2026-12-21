<?php

declare(strict_types=1);

namespace Tinoleaf\Console;

use Illuminate\Console\Command;
use Illuminate\Support\Str;
use InvalidArgumentException;
use Throwable;
use Tinoleaf\Console\Stubs\ResourceStubRenderer;
use Tinoleaf\Console\Support\Lang;
use Tinoleaf\Console\Support\ModelInspector;
use Tinoleaf\Console\Support\SafeFileWriter;

/**
 * make:tinoleaf-resource {model} {--generate} {--panel=admin} {--lang=vi}: creates a Resource and deny-by-default Policy.
 * Never overwrites existing files and strips every sensitive column when generating from a model.
 */
final class MakeResourceCommand extends Command
{
    /**
     * Identifiers imported or declared by generated Resource/Policy files or reserved by PHP.
     *
     * @var list<string>
     */
    public const array RESERVED_MODELS = [
        'Action',
        'Admin',
        'Array',
        'Authenticatable',
        'BadgeColumn',
        'Bool',
        'Breakpoint',
        'Builder',
        'Callable',
        'CheckboxList',
        'Class',
        'Color',
        'Column',
        'Condition',
        'DateColumn',
        'DatePicker',
        'DateTimePicker',
        'Enum',
        'False',
        'Field',
        'Fieldset',
        'FileUpload',
        'Float',
        'Fn',
        'Form',
        'Function',
        'Icon',
        'ImageColumn',
        'Infolist',
        'Int',
        'Interface',
        'Iterable',
        'JsonInput',
        'Locale',
        'Match',
        'Mixed',
        'Model',
        'MoneyColumn',
        'MoneyInput',
        'MultiSelect',
        'Namespace',
        'Never',
        'Null',
        'NumberColumn',
        'NumberInput',
        'Object',
        'Panel',
        'Parent',
        'Radio',
        'Repeater',
        'Resource',
        'Return',
        'Rule',
        'Section',
        'Select',
        'Self',
        'SortDirection',
        'Static',
        'String',
        'Tab',
        'Table',
        'TagsInput',
        'Textarea',
        'TextColumn',
        'TextInput',
        'Toggle',
        'ToggleColumn',
        'Trait',
        'True',
        'Void',
    ];

    protected $signature = 'make:tinoleaf-resource
        {model : The model class name, such as Product or OrderItem}
        {--generate : Fill the table, form, and validation rules from the model}
        {--panel=admin : Panel slug whose folder receives the resource}
        {--lang=vi : Language of messages and comments (vi or en)}';

    protected $description = 'Create a Tinoleaf resource and deny-by-default policy for a model';

    public function __construct(
        private readonly ?string $basePath = null,
        private readonly string $modelNamespace = 'App\\Models',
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

        $panel = (string) $this->option('panel');
        if (! self::isValidPanelSlug($panel)) {
            $this->error($lang->pick(
                '--panel phải là slug gồm chữ thường, số và dấu gạch ngang (ví dụ: admin, warehouse).',
                '--panel must be a slug of lowercase letters, digits and `-` (for example: admin, warehouse).',
            ));

            return self::FAILURE;
        }

        $modelName = (string) $this->argument('model');
        if (! self::isValidModelName($modelName)) {
            $this->error($lang->pick(
                'Tên model viết như tên lớp: Product, OrderItem.',
                'Write the model as its class name: Product, OrderItem.',
            ));

            return self::FAILURE;
        }

        if (self::isReservedModel($modelName)) {
            $this->error($lang->pick(
                "{$modelName} trùng một tên mà tệp sinh ra đã dùng (Tinoleaf hoặc Laravel): viết resource này bằng tay.",
                "{$modelName} clashes with a name the generated file already uses (Tinoleaf or Laravel): write this resource by hand.",
            ));

            return self::FAILURE;
        }

        $inspected = null;
        $relatedModels = [];
        if ((bool) $this->option('generate')) {
            $modelClass = rtrim($this->modelNamespace, '\\').'\\'.$modelName;
            try {
                $inspected = ModelInspector::inspect($modelClass);
            } catch (Throwable) {
                $this->error($lang->pick(
                    "Không đọc được model {$modelClass} hoặc bảng CSDL của nó; chạy lại không có --generate.",
                    "Cannot inspect model {$modelClass} or its database table; run again without --generate.",
                ));

                return self::FAILURE;
            }

            foreach ($inspected->belongsTo as $relation) {
                if ($relation->usesCustomOwnerKey || isset($relatedModels[$relation->relatedClass])) {
                    continue;
                }
                $target = ModelInspector::inspectOrNull($relation->relatedClass);
                if ($target !== null) {
                    $relatedModels[$relation->relatedClass] = $target;
                }
            }
        }

        $basePath = $this->basePath ?? $this->laravel->basePath();
        $userClass = $this->userModelClass ?? self::configuredUserModel();
        $rendered = ResourceStubRenderer::render(
            $modelName,
            $panel,
            $inspected,
            $relatedModels,
            $lang,
            $this->modelNamespace,
            $userClass,
        );

        $panelStudly = Str::studly($panel);
        $resourceRelative = "app/Tinoleaf/{$panelStudly}/Resources/{$modelName}Resource.php";
        $policyRelative = "app/Policies/{$modelName}Policy.php";

        SafeFileWriter::writeNew($this, $lang, $basePath, $resourceRelative, $rendered->resourceSource);
        SafeFileWriter::writeNew($this, $lang, $basePath, $policyRelative, $rendered->policySource);

        if ($rendered->leftOut !== []) {
            $this->warn($lang->pick(
                'Trường không đưa vào bảng, form và rules() (thêm tay nếu chắc chắn):',
                'Fields left out of the table, form and rules() (add them by hand if you are sure):',
            ));
            foreach ($rendered->leftOut as $skipped) {
                $this->line("  {$skipped['name']}: {$skipped['reason']}");
            }
        }

        foreach ($rendered->checks as $check) {
            $this->warn($check);
        }

        $this->info($lang->pick(
            "Đăng ký trong panel (app/Providers/{$panelStudly}PanelProvider.php):",
            "Register it in the panel (app/Providers/{$panelStudly}PanelProvider.php):",
        ));
        $this->line("    ->resource({$modelName}Resource::class)");
        $this->info($lang->pick(
            'và thêm vào import (nếu chưa có):',
            'and add to the imports (if not there yet):',
        ));
        $this->line("    use App\\Tinoleaf\\{$panelStudly}\\Resources\\{$modelName}Resource;");
        $this->warn($lang->pick(
            "Policy của {$modelName} đang từ chối mọi việc: resource không hiện và mọi endpoint trả 403 cho tới khi bạn sửa {$policyRelative} (ví dụ: return (bool) \$user->is_admin;).",
            "{$modelName}Policy refuses everything: the resource stays hidden and every endpoint answers 403 until you edit {$policyRelative} (for example: return (bool) \$user->is_admin;).",
        ));

        return self::SUCCESS;
    }

    /** Accepts ^[a-z0-9][a-z0-9-]*$ up to 64 bytes, matching panel id. */
    public static function isValidPanelSlug(string $slug): bool
    {
        return $slug !== ''
            && strlen($slug) <= 64
            && preg_match('/\A[a-z0-9][a-z0-9-]*\z/', $slug) === 1;
    }

    /** Accepts ^[A-Z][A-Za-z0-9]*$. */
    public static function isValidModelName(string $name): bool
    {
        return preg_match('/\A[A-Z][A-Za-z0-9]*\z/', $name) === 1;
    }

    public static function isReservedModel(string $name): bool
    {
        foreach (self::RESERVED_MODELS as $reserved) {
            if (strcasecmp($reserved, $name) === 0) {
                return true;
            }
        }

        return false;
    }

    private static function configuredUserModel(): string
    {
        $configured = config('auth.providers.users.model');

        return is_string($configured) && $configured !== '' ? $configured : 'App\\Models\\User';
    }
}
