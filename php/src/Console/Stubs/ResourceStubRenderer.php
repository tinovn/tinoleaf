<?php

declare(strict_types=1);

namespace Tinoleaf\Console\Stubs;

use Illuminate\Support\Str;
use Tinoleaf\Console\Support\ColumnMapping;
use Tinoleaf\Console\Support\ColumnType;
use Tinoleaf\Console\Support\FieldKind;
use Tinoleaf\Console\Support\FieldMapper;
use Tinoleaf\Console\Support\InputType;
use Tinoleaf\Console\Support\InspectedColumn;
use Tinoleaf\Console\Support\InspectedModel;
use Tinoleaf\Console\Support\Lang;
use Tinoleaf\Console\Support\SensitiveFields;
use Tinoleaf\Console\Support\SensitiveReason;

/**
 * Renders app/Tinoleaf/<Panel>/Resources/<Model>Resource.php and app/Policies/<Model>Policy.php.
 */
final class ResourceStubRenderer
{
    /**
     * @param  array<string, InspectedModel>  $relatedModels  Map of related model class-string => InspectedModel.
     */
    public static function render(
        string $modelName,
        string $panelSlug,
        ?InspectedModel $inspected,
        array $relatedModels,
        Lang $lang,
        string $modelNamespace = 'App\\Models',
        string $userClass = 'App\\Models\\User',
    ): RenderedResource {
        $modelClass = $inspected !== null ? $inspected->className : rtrim($modelNamespace, '\\').'\\'.$modelName;
        $panelStudly = Str::studly($panelSlug);
        $resourceNamespace = "App\\Tinoleaf\\{$panelStudly}\\Resources";

        $snake = SensitiveFields::snake($modelName);
        $pluralSnake = Str::plural($snake);
        $slug = str_replace('_', '-', $pluralSnake);
        $label = str_replace('_', ' ', $snake);
        $pluralLabel = ucfirst(str_replace('_', ' ', $pluralSnake));

        $softDeletes = $inspected !== null && $inspected->usesSoftDeletes;
        $imports = [
            $modelClass,
            'Illuminate\\Contracts\\Auth\\Authenticatable',
            'Illuminate\\Database\\Eloquent\\Builder',
            'Illuminate\\Database\\Eloquent\\Model',
            'Tinoleaf\\Forms\\Form',
            'Tinoleaf\\Resource',
            'Tinoleaf\\Schema\\Icon',
            'Tinoleaf\\Tables\\Table',
        ];

        $leftOut = [];
        $checks = [];
        $missingRequired = [];
        $columnLines = [];
        $fieldLines = [];
        $ruleLines = [];

        if ($inspected !== null) {
            foreach ($inspected->columns as $col) {
                $sensitive = SensitiveFields::reason(
                    $col->name,
                    $col->hidden,
                    $col->primaryKey,
                    $modelName === 'User',
                );
                $mapping = FieldMapper::map($inspected, $col);

                if ($sensitive !== SensitiveReason::None || $mapping->skip !== '') {
                    if (
                        ! $col->nullable
                        && ! $col->hasDefault
                        && ! $col->autoIncrement
                        && $sensitive !== SensitiveReason::SetByApp
                    ) {
                        $missingRequired[] = $col->name;
                    }

                    $reasonText = $sensitive !== SensitiveReason::None
                        ? $sensitive->text($lang)
                        : $lang->pick(
                            "kiểu {$col->rawType} chưa có ô nhập",
                            "type {$col->rawType} has no input yet",
                        );
                    $leftOut[] = ['name' => $col->name, 'reason' => $reasonText];

                    continue;
                }

                $relation = $inspected->belongsToForForeignKey($col->name);
                $relClassRef = '';
                $relTitleCol = '';
                $relTable = '';
                $relPrimaryKey = '';

                if ($relation !== null) {
                    if ($mapping->input === InputType::SelectRelation) {
                        $targetModel = $relatedModels[$relation->relatedClass] ?? null;
                        $titleCol = FieldMapper::titleColumn($targetModel, allowFallback: true);
                        if ($targetModel !== null && $titleCol !== null) {
                            $relTitleCol = $titleCol->name;
                            $relTable = $relation->relatedTable;
                            $relPrimaryKey = $relation->relatedPrimaryKey;
                            $relClassRef = self::resolveClassRef($relation->relatedClass, $relation->relatedShortName, $imports);
                            $checks[] = $lang->pick(
                                "Quan hệ {$col->name} cần resource của {$relation->relatedShortName} trong panel; thiếu thì panel không khởi động.",
                                "The relationship {$col->name} needs a resource of {$relation->relatedShortName} in the panel, or the panel does not boot.",
                            );
                        } else {
                            $checks[] = $lang->pick(
                                "Kiểm lại {$col->name}: không đọc được cột tiêu đề của {$relation->relatedShortName}, nên để ô nhập thường và không kiểm bản ghi có tồn tại.",
                                "Check {$col->name}: the title column of {$relation->relatedShortName} is unknown, so it is a plain input and rules do not check that the record exists.",
                            );
                            $mapping = FieldMapper::map(null, $col);
                        }
                    } else {
                        $checks[] = $lang->pick(
                            "Kiểm lại {$col->name}: quan hệ tới {$relation->relatedShortName} dùng owner key tuỳ chỉnh, nên để ô nhập thường và không kiểm bản ghi có tồn tại.",
                            "Check {$col->name}: relationship to {$relation->relatedShortName} uses a custom owner key, so it is a plain input and rules do not check that the record exists.",
                        );
                    }
                }

                if ($mapping->unique) {
                    $checks[] = $lang->pick(
                        "Kiểm lại {$col->name}: rules() kiểm unique; bỏ nếu cột không có khoá unique.",
                        "Check {$col->name}: rules() checks unique; drop it if the column is not unique.",
                    );
                }

                $required = ! $col->nullable && ! $col->hasDefault && $col->kind !== FieldKind::Bool;

                $colExpr = self::buildColumnExpr($col, $mapping, $relClassRef, $relTitleCol, $imports);
                if ($colExpr !== null) {
                    $columnLines[] = "->column({$colExpr})";
                }

                $fieldExpr = self::buildFieldExpr($col, $mapping, $relClassRef, $relTitleCol, $required, $imports);
                if ($fieldExpr !== null) {
                    $fieldLines[] = "->field({$fieldExpr})";
                }

                $rules = self::buildRules($inspected->table, $col, $mapping, $relTable, $relPrimaryKey, $required, $imports);
                if ($rules !== []) {
                    $colKey = var_export($col->name, true);
                    $ruleLines[] = "            {$colKey} => [".implode(', ', $rules).'],';
                }
            }

            if ($missingRequired !== []) {
                $missingList = implode(', ', $missingRequired);
                $checks[] = $lang->pick(
                    "Kiểm lại mutateFormDataBeforeCreate(): {$missingList} bắt buộc nhưng không có trong form; đặt giá trị trong mutateFormDataBeforeCreate().",
                    "Check mutateFormDataBeforeCreate(): {$missingList} is required but not in the form; set it in mutateFormDataBeforeCreate().",
                );
            }
        }

        $uniqueImports = array_values(array_unique($imports));
        usort($uniqueImports, static fn (string $a, string $b): int => strcasecmp($a, $b));
        $useBlock = implode("\n", array_map(static fn (string $class): string => "use {$class};", $uniqueImports));

        $docBlock = self::buildHeaderDocBlock($modelName, $leftOut, $lang);
        $labelNote = $lang->pick(
            'Nhãn người dùng thấy: đổi sang tiếng Việt, ví dụ "sản phẩm" và "Sản phẩm".',
            'Labels users see: rename them for your users.',
        );
        $queryNote = $lang->pick(
            'Mọi bản ghi, cho ai qua được policy. Lọc theo người dùng nếu cần, ví dụ:',
            'Every record, for whoever passes the policy. Filter by user when needed, for example:',
        );

        $slugExport = var_export($slug, true);
        $labelExport = var_export($label, true);
        $pluralLabelExport = var_export($pluralLabel, true);

        $tableBody = self::buildTableBody($columnLines, $softDeletes);
        $formBody = self::buildFormBody($fieldLines, $inspected !== null, $lang);
        $rulesBody = self::buildRulesBody($ruleLines, $inspected !== null, $lang);
        $mutateBlock = self::buildMutateBlock($missingRequired, $lang);

        $resourceSource = <<<PHP
<?php

declare(strict_types=1);

namespace {$resourceNamespace};

{$useBlock}

{$docBlock}
final class {$modelName}Resource extends Resource
{
    protected static string \$model = {$modelName}::class;

    protected static ?string \$slug = {$slugExport};

    protected static Icon \$icon = Icon::Doc;

    // {$labelNote}
    protected static string \$label = {$labelExport};

    protected static string \$pluralLabel = {$pluralLabelExport};

    public static function query(Authenticatable \$user): Builder
    {
        // {$queryNote}
        // return {$modelName}::query()->where('user_id', \$user->getAuthIdentifier());
        return {$modelName}::query();
    }

    public static function table(Table \$table): Table
    {
{$tableBody}
    }

    public static function form(Form \$form): Form
    {
{$formBody}
    }

    /** @return array<string, mixed> */
    public static function rules(?Model \$record = null): array
    {
{$rulesBody}
    }{$mutateBlock}
}

PHP;

        $policySource = PolicyStubRenderer::render($modelName, $softDeletes, $lang, $modelClass, $userClass);

        return new RenderedResource(
            resourceSource: $resourceSource,
            policySource: $policySource,
            leftOut: $leftOut,
            checks: $checks,
        );
    }

    /**
     * @param  list<string>  $imports
     */
    private static function resolveClassRef(string $fqcn, string $shortName, array &$imports): string
    {
        foreach ($imports as $existing) {
            if ($existing === $fqcn) {
                return $shortName;
            }
            $pos = strrpos($existing, '\\');
            $existingShort = $pos === false ? $existing : substr($existing, $pos + 1);
            if (strcasecmp($existingShort, $shortName) === 0) {
                return '\\'.$fqcn;
            }
        }
        $imports[] = $fqcn;

        return $shortName;
    }

    /**
     * @param  list<string>  $imports
     */
    private static function buildColumnExpr(
        InspectedColumn $col,
        ColumnMapping $mapping,
        string $relClassRef,
        string $relTitleCol,
        array &$imports,
    ): ?string {
        $name = var_export($col->name, true);

        return match ($mapping->column) {
            ColumnType::None => null,
            ColumnType::TextRelation => (static function () use ($name, $relClassRef, $relTitleCol, &$imports): string {
                $imports[] = 'Tinoleaf\\Tables\\Columns\\TextColumn';
                $title = var_export($relTitleCol, true);

                return "TextColumn::make({$name})->relationship({$relClassRef}::class, {$title})";
            })(),
            ColumnType::Text => (static function () use ($name, $mapping, &$imports): string {
                $imports[] = 'Tinoleaf\\Tables\\Columns\\TextColumn';

                return $mapping->searchable
                    ? "TextColumn::make({$name})->searchable()->sortable()"
                    : "TextColumn::make({$name})";
            })(),
            ColumnType::Toggle => (static function () use ($name, &$imports): string {
                $imports[] = 'Tinoleaf\\Tables\\Columns\\ToggleColumn';

                return "ToggleColumn::make({$name})";
            })(),
            ColumnType::Money => (static function () use ($name, &$imports): string {
                $imports[] = 'Tinoleaf\\Tables\\Columns\\MoneyColumn';

                return "MoneyColumn::make({$name})->sortable()";
            })(),
            ColumnType::Number => (static function () use ($name, &$imports): string {
                $imports[] = 'Tinoleaf\\Tables\\Columns\\NumberColumn';

                return "NumberColumn::make({$name})";
            })(),
            ColumnType::Date => (static function () use ($name, $col, &$imports): string {
                $imports[] = 'Tinoleaf\\Tables\\Columns\\DateColumn';

                return $col->kind === FieldKind::Date
                    ? "DateColumn::make({$name})->date()->sortable()"
                    : "DateColumn::make({$name})->sortable()";
            })(),
        };
    }

    /**
     * @param  list<string>  $imports
     */
    private static function buildFieldExpr(
        InspectedColumn $col,
        ColumnMapping $mapping,
        string $relClassRef,
        string $relTitleCol,
        bool $required,
        array &$imports,
    ): ?string {
        $name = var_export($col->name, true);
        $suffix = $required ? '->required()' : '';

        return match ($mapping->input) {
            InputType::None => null,
            InputType::SelectRelation => (static function () use ($name, $relClassRef, $relTitleCol, $suffix, &$imports): string {
                $imports[] = 'Tinoleaf\\Forms\\Components\\Select';
                $title = var_export($relTitleCol, true);

                return "Select::make({$name})->relationship({$relClassRef}::class, {$title}){$suffix}";
            })(),
            InputType::Textarea => (static function () use ($name, $suffix, &$imports): string {
                $imports[] = 'Tinoleaf\\Forms\\Components\\Textarea';

                return "Textarea::make({$name}){$suffix}";
            })(),
            InputType::Text => (static function () use ($name, $suffix, &$imports): string {
                $imports[] = 'Tinoleaf\\Forms\\Components\\TextInput';

                return "TextInput::make({$name}){$suffix}";
            })(),
            InputType::Toggle => (static function () use ($name, $suffix, &$imports): string {
                $imports[] = 'Tinoleaf\\Forms\\Components\\Toggle';

                return "Toggle::make({$name}){$suffix}";
            })(),
            InputType::Money => (static function () use ($name, $suffix, &$imports): string {
                $imports[] = 'Tinoleaf\\Forms\\Components\\MoneyInput';

                return "MoneyInput::make({$name}){$suffix}";
            })(),
            InputType::Number => (static function () use ($name, $suffix, &$imports): string {
                $imports[] = 'Tinoleaf\\Forms\\Components\\NumberInput';

                return "NumberInput::make({$name}){$suffix}";
            })(),
            InputType::DateTime => (static function () use ($name, $suffix, &$imports): string {
                $imports[] = 'Tinoleaf\\Forms\\Components\\DateTimePicker';

                return "DateTimePicker::make({$name}){$suffix}";
            })(),
            InputType::Date => (static function () use ($name, $suffix, &$imports): string {
                $imports[] = 'Tinoleaf\\Forms\\Components\\DatePicker';

                return "DatePicker::make({$name}){$suffix}";
            })(),
        };
    }

    /**
     * @param  list<string>  $imports
     * @return list<string>
     */
    private static function buildRules(
        string $table,
        InspectedColumn $col,
        ColumnMapping $mapping,
        string $relTable,
        string $relPrimaryKey,
        bool $required,
        array &$imports,
    ): array {
        $rules = [];
        if ($required) {
            $rules[] = "'required'";
        } elseif ($col->nullable) {
            $rules[] = "'nullable'";
        }

        switch ($mapping->input) {
            case InputType::SelectRelation:
                if ($relTable !== '' && $relPrimaryKey !== '') {
                    $imports[] = 'Illuminate\\Validation\\Rule';
                    $t = var_export($relTable, true);
                    $k = var_export($relPrimaryKey, true);
                    $rules[] = "Rule::exists({$t}, {$k})";
                }
                break;
            case InputType::Textarea:
                $rules[] = "'string'";
                $rules[] = "'max:10000'";
                break;
            case InputType::Text:
                $rules[] = "'string'";
                $rules[] = "'max:255'";
                break;
            case InputType::Toggle:
                $rules[] = "'boolean'";
                break;
            case InputType::Money:
                $rules[] = "'integer'";
                $rules[] = "'min:0'";
                break;
            case InputType::Number:
                $rules[] = $col->kind === FieldKind::Int ? "'integer'" : "'numeric'";
                break;
            case InputType::Date:
            case InputType::DateTime:
                $rules[] = "'date'";
                break;
            case InputType::None:
                break;
        }

        if ($mapping->unique) {
            $imports[] = 'Illuminate\\Validation\\Rule';
            $t = var_export($table, true);
            $c = var_export($col->name, true);
            $rules[] = "Rule::unique({$t}, {$c})->ignore(\$record)";
        }

        return $rules;
    }

    /**
     * @param  list<array{name: string, reason: string}>  $leftOut
     */
    private static function buildHeaderDocBlock(string $modelName, array $leftOut, Lang $lang): string
    {
        $header = $lang->pick(
            "Resource Tinoleaf cho {$modelName}, sinh bởi make:tinoleaf-resource.",
            "Tinoleaf resource for {$modelName}, from make:tinoleaf-resource.",
        );

        $lines = ['/**', " * {$header}"];
        if ($leftOut !== []) {
            $lines[] = ' *';
            $lines[] = ' * '.$lang->pick(
                'Không đưa vào bảng, form và rules() (thêm tay nếu chắc chắn):',
                'Left out of the table, form and rules() (add them by hand if you are sure):',
            );
            foreach ($leftOut as $item) {
                $lines[] = " * - {$item['name']}: {$item['reason']}";
            }
        }
        $lines[] = ' */';

        return implode("\n", $lines);
    }

    /** @param  list<string>  $columnLines */
    private static function buildTableBody(array $columnLines, bool $softDeletes): string
    {
        $chains = $columnLines;
        $chains[] = '->editAction()';
        $chains[] = '->deleteAction()';
        if ($softDeletes) {
            $chains[] = '->restoreAction()';
            $chains[] = '->forceDeleteAction()';
        }
        $chains[] = '->bulkDeleteAction()';
        if ($softDeletes) {
            $chains[] = '->bulkRestoreAction()';
            $chains[] = '->bulkForceDeleteAction()';
        }

        return "        return \$table\n            ".implode("\n            ", $chains).';';
    }

    /** @param  list<string>  $fieldLines */
    private static function buildFormBody(array $fieldLines, bool $generated, Lang $lang): string
    {
        if ($fieldLines === []) {
            if (! $generated) {
                $todo = $lang->pick(
                    'TODO(tinoleaf): chạy lại với --generate, hoặc khai báo các trường form ở đây.',
                    'TODO(tinoleaf): run again with --generate, or declare form fields here.',
                );

                return "        // {$todo}\n        return \$form;";
            }

            return '        return $form;';
        }

        return "        return \$form\n            ".implode("\n            ", $fieldLines).';';
    }

    /** @param  list<string>  $ruleLines */
    private static function buildRulesBody(array $ruleLines, bool $generated, Lang $lang): string
    {
        if ($ruleLines === []) {
            if (! $generated) {
                $todo = $lang->pick(
                    'TODO(tinoleaf): chạy lại với --generate, hoặc khai báo luật kiểm dữ liệu ở đây.',
                    'TODO(tinoleaf): run again with --generate, or declare validation rules here.',
                );

                return "        // {$todo}\n        return [];";
            }

            return '        return [];';
        }

        return "        return [\n".implode("\n", $ruleLines)."\n        ];";
    }

    /** @param  list<string>  $missingRequired */
    private static function buildMutateBlock(array $missingRequired, Lang $lang): string
    {
        if ($missingRequired === []) {
            return '';
        }

        $list = implode(', ', $missingRequired);
        $first = $missingRequired[0];
        $todo = $lang->pick(
            "TODO(tinoleaf): {$list} bắt buộc nhưng không có trong form; đặt giá trị ở đây, ví dụ \$data['{$first}'] = ...",
            "TODO(tinoleaf): {$list} is required but not in the form; set it here, for example \$data['{$first}'] = ...",
        );

        return <<<PHP


    /**
     * @param  array<string, mixed>  \$data
     * @return array<string, mixed>
     */
    public static function mutateFormDataBeforeCreate(array \$data, Authenticatable \$user): array
    {
        // {$todo}
        return \$data;
    }
PHP;
    }
}
