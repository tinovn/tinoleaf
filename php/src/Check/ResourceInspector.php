<?php

declare(strict_types=1);

namespace Tinoleaf\Check;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\Relation;
use InvalidArgumentException;
use LogicException;
use ReflectionClass;
use ReflectionMethod;
use Tinoleaf\Actions\Action;
use Tinoleaf\Actions\BulkAction;
use Tinoleaf\Actions\HeaderAction;
use Tinoleaf\Exceptions\PanelConfigurationException;
use Tinoleaf\Forms\Components\Field;
use Tinoleaf\Forms\Components\FileUpload;
use Tinoleaf\Forms\Components\MoneyInput;
use Tinoleaf\Forms\Components\NumberInput;
use Tinoleaf\Forms\Components\Radio;
use Tinoleaf\Forms\Components\Repeater;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Components\Textarea;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Components\Toggle;
use Tinoleaf\Forms\Condition;
use Tinoleaf\Forms\Form;
use Tinoleaf\Infolists\Entries\ImageEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Pages\CustomPage;
use Tinoleaf\Pages\PageForm;
use Tinoleaf\Pages\PageTable;
use Tinoleaf\Panel;
use Tinoleaf\Relations\BelongsToManyRelation;
use Tinoleaf\Relations\HasManyRelation;
use Tinoleaf\Relations\RelationManager;
use Tinoleaf\Resource;
use Tinoleaf\Schema\BadgeColumn as SchemaBadgeColumn;
use Tinoleaf\Schema\BuiltinRowAction;
use Tinoleaf\Schema\CheckboxListField;
use Tinoleaf\Schema\Column as SchemaColumn;
use Tinoleaf\Schema\ConditionOp;
use Tinoleaf\Schema\DateField;
use Tinoleaf\Schema\DatetimeField;
use Tinoleaf\Schema\Field as SchemaField;
use Tinoleaf\Schema\FileUploadField;
use Tinoleaf\Schema\FilterFieldKind;
use Tinoleaf\Schema\ImageColumn as SchemaImageColumn;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\JsonField;
use Tinoleaf\Schema\MoneyColumn as SchemaMoneyColumn;
use Tinoleaf\Schema\MoneyField;
use Tinoleaf\Schema\MultiSelectField;
use Tinoleaf\Schema\NumberColumn as SchemaNumberColumn;
use Tinoleaf\Schema\NumberField;
use Tinoleaf\Schema\RadioField;
use Tinoleaf\Schema\RepeaterField;
use Tinoleaf\Schema\RowActionType;
use Tinoleaf\Schema\SelectField;
use Tinoleaf\Schema\SummaryKind;
use Tinoleaf\Schema\TagsField;
use Tinoleaf\Schema\TextareaField;
use Tinoleaf\Schema\TextColumn as SchemaTextColumn;
use Tinoleaf\Schema\TextField;
use Tinoleaf\Schema\ToggleColumn as SchemaToggleColumn;
use Tinoleaf\Schema\ToggleField;
use Tinoleaf\Schema\VnTextFormat;
use Tinoleaf\Tables\Columns\BadgeColumn;
use Tinoleaf\Tables\Columns\Column;
use Tinoleaf\Tables\Columns\ImageColumn;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\NumberColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Columns\ToggleColumn;
use Tinoleaf\Tables\Filters\AdvancedFilterField;
use Tinoleaf\Tables\Filters\Filter;
use Tinoleaf\Tables\Filters\FilterQueryEvaluator;
use Tinoleaf\Tables\Filters\SelectFilter;
use Tinoleaf\Tables\Table;

/**
 * Static (no-database) metadata and builder inspector for a `Resource` class, its Eloquent model,
 * its deny-by-default policy methods, sensitive-column guards, and P5 builders.
 */
final class ResourceInspector
{
    /** @var list<string> */
    public const array REQUIRED_POLICY_METHODS = [
        'viewAny',
        'view',
        'create',
        'update',
        'delete',
    ];

    /** @var list<string> */
    private const array CREDENTIAL_WORDS = [
        'password', 'passwd', 'pwd', 'pass', 'passphrase', 'pin', 'otp', 'totp', 'mfa', 'token',
        'secret', 'key', 'salt', 'hash', 'hashed', 'encrypted', 'credential', 'credentials',
        'recovery', 'factor', '2fa', 'nonce', 'signature',
    ];

    /** @var list<string> */
    private const array CREDENTIAL_ROOTS = [
        'passw', 'passcode', 'token', 'secret', 'apikey', 'privkey', 'privatekey', 'twofactor',
    ];

    /** @var list<string> */
    private const array GRANTS_WORDS = [
        'owner', 'owners', 'admin', 'administrator', 'superuser', 'super', 'staff', 'role', 'roles',
        'permission', 'permissions', 'scope', 'scopes', 'ability', 'abilities', 'privilege',
        'privileges', 'access', 'verified', 'locked', 'banned', 'blocked', 'suspended', 'disabled',
    ];

    /** @var list<string> */
    private const array GRANTS_ROOTS = ['admin', 'superuser'];

    /** @var list<string> */
    private const array MONEY_WORDS = [
        'balance', 'credit', 'credits', 'wallet', 'points', 'salary', 'payout', 'payouts',
    ];

    /** @var list<string> */
    private const array PERSONAL_WORDS = [
        'ssn', 'national', 'passport', 'iban', 'bank', 'card', 'cvv', 'cvc', 'cccd', 'cmnd',
    ];

    /**
     * Reports whether `$resourceClass` overrides `Resource::form(Form $form): Form`.
     *
     * @param  class-string<\Tinoleaf\Resource>|string  $resourceClass
     */
    public static function hasDeclaredForm(string $resourceClass): bool
    {
        if (! class_exists($resourceClass) || ! is_subclass_of($resourceClass, Resource::class)) {
            return false;
        }

        return (new ReflectionMethod($resourceClass, 'form'))->getDeclaringClass()->getName() !== Resource::class;
    }

    /**
     * Reports whether `$resourceClass` overrides `Resource::infolist(Infolist $infolist): Infolist`.
     *
     * @param  class-string<\Tinoleaf\Resource>|string  $resourceClass
     */
    public static function hasDeclaredInfolist(string $resourceClass): bool
    {
        if (! class_exists($resourceClass) || ! is_subclass_of($resourceClass, Resource::class)) {
            return false;
        }

        return (new ReflectionMethod($resourceClass, 'infolist'))->getDeclaringClass()->getName() !== Resource::class;
    }

    /**
     * Validates static class, model, policy, and global-search declarations of `$resourceClass`.
     *
     * @param  class-string<\Tinoleaf\Resource>|string  $resourceClass
     * @return array{
     *     slug: string,
     *     modelClass: class-string<Model>,
     *     table: string,
     *     keyName: string,
     *     softDeletes: bool,
     *     hiddenColumns: list<string>
     * }
     */
    public static function inspect(string $panelId, string $resourceClass): array
    {
        if (! class_exists($resourceClass) || ! is_subclass_of($resourceClass, Resource::class)) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "resource `{$resourceClass}` must be a concrete subclass of `Tinoleaf\\Resource`.",
            );
        }

        $reflection = new ReflectionClass($resourceClass);
        if ($reflection->isAbstract()) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "resource `{$resourceClass}` cannot be abstract.",
            );
        }

        $slug = $resourceClass::slug();
        if (! PanelChecker::isValidSlug($slug)) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "slug `{$slug}` must use lowercase letters, digits and `-`.",
            );
        }

        $modelClass = $resourceClass::modelClass();
        if ($modelClass === '' || ! class_exists($modelClass) || ! is_subclass_of($modelClass, Model::class)) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "resource `{$slug}`: `protected static string \$model` must name a concrete Eloquent `Model` class.",
            );
        }

        $modelReflection = new ReflectionClass($modelClass);
        if ($modelReflection->isAbstract()) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "resource `{$slug}`: model `{$modelClass}` cannot be abstract.",
            );
        }

        $policy = $resourceClass::resolvePolicy();
        if ($policy === null) {
            $policyHint = $resourceClass::policyClass() ?? 'Gate::policy(...)';
            throw PanelConfigurationException::forPanel(
                $panelId,
                "resource `{$slug}`: no Policy found for model `{$modelClass}` ({$policyHint}). Every resource policy is required and nothing is allowed by default.",
            );
        }

        foreach (self::REQUIRED_POLICY_METHODS as $method) {
            if (! method_exists($policy, $method) || ! (new ReflectionMethod($policy, $method))->isPublic()) {
                $policyClass = $policy::class;
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "resource `{$slug}`: no `{$method}` policy method on `{$policyClass}`. Every policy (`viewAny`, `view`, `create`, `update`, `delete`) is required and nothing is allowed by default.",
                );
            }
        }

        /** @var Model $modelInstance */
        $modelInstance = new $modelClass;
        $hiddenColumns = array_map(strval(...), $modelInstance->getHidden());

        self::checkGlobalSearchColumns($panelId, $slug, $resourceClass::globallySearchableColumns(), $hiddenColumns);

        return [
            'slug' => $slug,
            'modelClass' => $modelClass,
            'table' => $modelInstance->getTable(),
            'keyName' => $modelInstance->getKeyName(),
            'softDeletes' => $resourceClass::softDeleteColumn() !== null,
            'hiddenColumns' => $hiddenColumns,
        ];
    }

    /**
     * Validates every P5 builder declared on `$resourceClass` (`table`, `infolist`, `form`, `headerActions`,
     * `relations`, CSV export/import, and file-upload cross-references) without touching the database.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @param  array{
     *     slug: string,
     *     modelClass: class-string<Model>,
     *     table: string,
     *     keyName: string,
     *     softDeletes: bool,
     *     hiddenColumns: list<string>
     * }  $meta
     * @param  array<class-string<Model>, bool>  $registeredModels
     */
    public static function inspectBuilders(
        Panel $panel,
        string $resourceClass,
        array $meta,
        array $registeredModels,
    ): void {
        $panelId = $panel->getId();
        $slug = $meta['slug'];
        $modelClass = $meta['modelClass'];

        try {
            $table = $resourceClass::table(Table::make());
            $hasForm = self::hasDeclaredForm($resourceClass);
            $form = $hasForm ? $resourceClass::form(Form::make()) : null;
            $hasInfolist = self::hasDeclaredInfolist($resourceClass);
            $infolist = $hasInfolist ? $resourceClass::infolist(Infolist::make()) : Infolist::make();
            $pageHeaderActions = $resourceClass::headerActions();
            $relations = $resourceClass::relations();
        } catch (PanelConfigurationException $e) {
            throw $e;
        } catch (InvalidArgumentException|LogicException $e) {
            throw PanelConfigurationException::forPanel($panelId, "`{$slug}`: {$e->getMessage()}");
        }

        if ($table->getColumns() === []) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "`{$slug}` table has no column. Add at least one: ->column(TextColumn::make('name')).",
            );
        }

        if ($form !== null) {
            self::checkForm(
                panelId: $panelId,
                where: "`{$slug}` form",
                form: $form,
                ownerModelClass: $modelClass,
                registeredModels: $registeredModels,
                allowOptionsUsing: true,
                allowBelongsToMany: true,
            );
        }

        try {
            $table->validate("`{$slug}`", $meta['softDeletes']);
        } catch (InvalidArgumentException|LogicException $e) {
            throw PanelConfigurationException::forPanel($panelId, $e->getMessage());
        }

        if ($table->hasSavedViews() && ! $panel->hasSavedViews()) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "`{$slug}` table: enables ->savedViews(), but the panel did not enable ->savedViews(SavedViews::make()).",
            );
        }

        if ($hasInfolist) {
            self::checkInfolist($panelId, $slug, $infolist, $modelClass, $registeredModels);
        }

        $hasViewRowAction = false;
        foreach ($table->getRowActions() as $rowAction) {
            if ($rowAction instanceof BuiltinRowAction && $rowAction->type === RowActionType::View) {
                $hasViewRowAction = true;
                break;
            }
        }
        if ($hasViewRowAction && $infolist->isEmpty()) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "`{$slug}` table uses viewAction(), but the resource has no Infolist. Override infolist(Infolist \$infolist) with at least one entry.",
            );
        }

        if ($table->hasQuickView() && $infolist->isEmpty()) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "Resource `{$slug}` enables Table::quick_view() but declares no infolist()",
            );
        }

        self::checkColumns($panelId, "`{$slug}`", $table->getColumns(), $modelClass, $registeredModels);
        self::checkMaskedTable($panelId, "`{$slug}` table", $table);
        self::checkSummaryColumns($panelId, "`{$slug}` table", $table->getColumns(), $modelClass, $meta['hiddenColumns'], $form);
        self::checkEditableColumns($panelId, $meta, $table, $form);
        self::checkFilters($panelId, "`{$slug}`", $table->getFilters(), $modelClass, $registeredModels);
        self::checkAdvancedFilters($panelId, "`{$slug}`", $table, $modelClass, $meta['hiddenColumns'], $registeredModels);
        self::checkGlobalSearchVnId($panelId, $slug, $resourceClass::globallySearchableColumns(), $table, $form);

        self::checkResourceActions(
            panelId: $panelId,
            slug: $slug,
            modelClass: $modelClass,
            table: $table,
            pageHeaderActions: $pageHeaderActions,
            registeredModels: $registeredModels,
        );

        self::checkResourceCsv($panelId, $meta, $table, $form);
        self::checkFileFields($panelId, $slug, $table, $infolist, $form);
        $parentHasInfolist = ! $infolist->isEmpty();
        self::checkRelationManagers(
            panel: $panel,
            slug: $slug,
            parentModelClass: $modelClass,
            parentHasInfolist: $parentHasInfolist,
            relations: $relations,
            registeredModels: $registeredModels,
        );
    }

    /**
     * Validates a list of table or table-widget column builders/DTOs.
     *
     * @param  list<object>  $columns
     * @param  class-string<Model>  $ownerModelClass
     * @param  array<class-string<Model>, bool>  $registeredModels
     */
    public static function checkColumns(
        string $panelId,
        string $where,
        array $columns,
        string $ownerModelClass,
        array $registeredModels,
    ): void {
        foreach ($columns as $column) {
            try {
                if ($column instanceof SchemaColumn) {
                    $schemaCol = $column;
                } elseif (method_exists($column, 'toSchema')) {
                    $schemaCol = $column->toSchema();
                } else {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$where} table: invalid column `".$column::class.'`.',
                    );
                }
            } catch (InvalidArgumentException|LogicException $e) {
                throw PanelConfigurationException::forPanel($panelId, "{$where} table: {$e->getMessage()}");
            }

            if ($column instanceof Column) {
                if ($column instanceof TextColumn && $column->isMasked()) {
                    if ($column->isCopyable()) {
                        throw PanelConfigurationException::forPanel(
                            $panelId,
                            "{$where} table: masked text column `{$column->name()}` cannot use ->copyable(); remove ->copyable().",
                        );
                    }
                    if ($column->isEditable()) {
                        throw PanelConfigurationException::forPanel(
                            $panelId,
                            "{$where} table: masked text column `{$column->name()}` cannot use ->editable(); edit sensitive values on the resource form.",
                        );
                    }
                    if ($column->isMaskVnId()) {
                        if ($column->isSearchable()) {
                            throw PanelConfigurationException::forPanel(
                                $panelId,
                                "{$where} table: ->maskVnId() column `{$column->name()}` cannot use ->searchable() because searching leaks personal ID digits.",
                            );
                        }
                        if ($column->isSortable()) {
                            throw PanelConfigurationException::forPanel(
                                $panelId,
                                "{$where} table: ->maskVnId() column `{$column->name()}` cannot use ->sortable() because sorting leaks personal ID prefixes.",
                            );
                        }
                    }
                }

                $limit = $column->getLimit();
                if ($limit !== null && ($limit < 1 || $limit > 500)) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$where} table: column `{$column->name()}` limit({$limit}) must be between 1 and 500.",
                    );
                }

                $lines = $column->getLines();
                if ($lines !== null && ($lines < 2 || $lines > 4)) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$where} table: column `{$column->name()}` lines({$lines}) must be between 2 and 4.",
                    );
                }
                $minWidth = $column->getMinWidth();
                if ($minWidth !== null && ($minWidth < 80 || $minWidth > 600)) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$where} table: column `{$column->name()}` minWidth({$minWidth}) must be between 80 and 600.",
                    );
                }

                if ($column->isDownload() && $column->getUrlResolver() === null) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$where} table: column `{$column->name()}` sets download() without url(..); add ->url(..) or remove ->download().",
                    );
                }

                if ($column->isExternal() && $column->getUrlResolver() === null) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$where} table: column `{$column->name()}` sets externalUrl() without url(..); add ->url(..) or remove ->externalUrl().",
                    );
                }

                if ($column->isSearchable() && ! PanelChecker::isPlainIdentifier($column->column())) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$where} table: the searchable column `{$column->column()}` must have a plain name (letters, digits, `_`).",
                    );
                }

                $relSpec = $column->getRelationship();
                if ($relSpec !== null) {
                    $targetModelClass = self::checkRelationshipTarget($panelId, $where, $ownerModelClass, $relSpec->target, $registeredModels);

                    if (($column->isSortable() || $column->isSearchable()) && ! PanelChecker::isPlainIdentifier($column->column())) {
                        throw PanelConfigurationException::forPanel(
                            $panelId,
                            "{$where} table: the relationship column `{$column->name()}` foreign key `{$column->column()}` must have a plain name (letters, digits, `_`).",
                        );
                    }

                    if (($column->isSortable() || $column->isSearchable()) && ! PanelChecker::isPlainIdentifier($relSpec->titleColumn)) {
                        throw PanelConfigurationException::forPanel(
                            $panelId,
                            "{$where} table: the relationship column `{$column->name()}` target title `{$relSpec->titleColumn}` must have a plain name (letters, digits, `_`).",
                        );
                    }

                    if ($column->isSearchable() && ! self::isTextModelColumn($targetModelClass, $relSpec->titleColumn)) {
                        throw PanelConfigurationException::forPanel(
                            $panelId,
                            "{$where} table: the searchable relationship column `{$column->name()}` must target a string column on `{$targetModelClass}`.",
                        );
                    }
                }

                continue;
            }

            if ($schemaCol instanceof SchemaTextColumn) {
                if ($schemaCol->masked) {
                    if ($schemaCol->copyable) {
                        throw PanelConfigurationException::forPanel(
                            $panelId,
                            "{$where} table: masked text column `{$schemaCol->name}` cannot use ->copyable(); remove ->copyable().",
                        );
                    }
                    if ($schemaCol->editable !== null) {
                        throw PanelConfigurationException::forPanel(
                            $panelId,
                            "{$where} table: masked text column `{$schemaCol->name}` cannot use ->editable(); edit sensitive values on the resource form.",
                        );
                    }
                }
                if ($schemaCol->limit !== null && ($schemaCol->limit < 1 || $schemaCol->limit > 500)) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$where} table: column `{$schemaCol->name}` limit({$schemaCol->limit}) must be between 1 and 500.",
                    );
                }
                if ($schemaCol->lines !== null && ($schemaCol->lines < 2 || $schemaCol->lines > 4)) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$where} table: column `{$schemaCol->name}` lines({$schemaCol->lines}) must be between 2 and 4.",
                    );
                }
                if ($schemaCol->min_width !== null && ($schemaCol->min_width < 80 || $schemaCol->min_width > 600)) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$where} table: column `{$schemaCol->name}` min_width({$schemaCol->min_width}) must be between 80 and 600.",
                    );
                }
                if ($schemaCol->searchable && ! PanelChecker::isPlainIdentifier($schemaCol->name)) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$where} table: the searchable column `{$schemaCol->name}` must have a plain name (letters, digits, `_`).",
                    );
                }
            }
        }
    }

    /**
     * Rejects `.editable()` on any non-resource-main table (`TableWidget`, custom `RelationManager::table()`,
     * or `CustomPage` `PageTable`).
     *
     * @param  list<object>  $columns
     */
    public static function checkNoEditableColumns(string $panelId, string $whereTable, array $columns): void
    {
        foreach ($columns as $column) {
            $colName = null;
            if ($column instanceof Column && $column->isEditable()) {
                $colName = $column->name();
            } elseif (
                ($column instanceof SchemaTextColumn
                    || $column instanceof SchemaNumberColumn
                    || $column instanceof SchemaMoneyColumn
                    || $column instanceof SchemaBadgeColumn
                    || $column instanceof SchemaToggleColumn)
                && $column->editable !== null
            ) {
                $colName = $column->name;
            }

            if ($colName !== null) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$whereTable}: column `{$colName}` uses ->editable(), which is only supported on a resource's main Table; remove ->editable().",
                );
            }
        }
    }

    /**
     * Rejects column summaries on `TableWidget` columns (`TableWidget` returns `TableWidgetData`, not paginated `Rows`).
     *
     * @param  list<object>  $columns
     */
    public static function checkNoSummaryColumns(string $panelId, string $whereTable, array $columns): void
    {
        foreach ($columns as $column) {
            $summaries = self::extractColumnSummaries($column);
            if ($summaries === []) {
                continue;
            }
            $colName = $column instanceof Column
                ? $column->name()
                : (($column instanceof SchemaColumn && property_exists($column, 'name') && is_string($column->name)) ? $column->name : 'unknown');
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$whereTable}: column `{$colName}` declares column summaries, which are only supported on paginated tables (Resource::table, RelationManager::table, or PageTable); remove ->sum()/->avg()/->min()/->max().",
            );
        }
    }

    /**
     * @return list<SummaryKind>
     */
    public static function extractColumnSummaries(object $column): array
    {
        if ($column instanceof MoneyColumn || $column instanceof NumberColumn) {
            return $column->getSummaries();
        }
        if ($column instanceof SchemaMoneyColumn || $column instanceof SchemaNumberColumn) {
            return $column->summaries;
        }

        return [];
    }

    /**
     * Validates column summaries on paginated tables (`Resource::table`, `RelationManager::table`, `PageTable`):
     * rejects non-numeric columns, sensitive/hidden model columns, relationship columns, primary/foreign keys,
     * and invalid summary lists.
     *
     * @param  list<object>  $columns
     * @param  class-string<Model>  $modelClass
     * @param  list<string>  $hiddenColumns
     */
    public static function checkSummaryColumns(
        string $panelId,
        string $whereTable,
        array $columns,
        string $modelClass,
        array $hiddenColumns,
        ?Form $form = null,
    ): void {
        /** @var Model $modelInstance */
        $modelInstance = new $modelClass;
        $keyName = $modelInstance->getKeyName();
        $isUserModel = is_subclass_of($modelClass, Authenticatable::class);

        /** @var array<string, Field> $fieldsByName */
        $fieldsByName = [];
        if ($form !== null) {
            foreach ($form->allFields() as $f) {
                $fieldsByName[$f->getName()] = $f;
            }
        }

        foreach ($columns as $column) {
            $summaries = self::extractColumnSummaries($column);
            if ($summaries === []) {
                continue;
            }

            if (
                ! ($column instanceof MoneyColumn)
                && ! ($column instanceof NumberColumn)
                && ! ($column instanceof SchemaMoneyColumn)
                && ! ($column instanceof SchemaNumberColumn)
            ) {
                $badName = $column instanceof Column ? $column->name() : 'unknown';
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$whereTable}: column `{$badName}` cannot declare column summaries because it is not a numeric or money column.",
                );
            }

            $colName = $column instanceof Column ? $column->name() : $column->name;
            $colSource = $column instanceof Column ? $column->column() : $column->name;
            $hasRelation = $column instanceof Column
                ? ($column->getRelationship() !== null)
                : str_contains($column->name, '.');

            if (count($summaries) > 4) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$whereTable}: column `{$colName}` declares ".count($summaries).' summary operations; at most 4 (sum, avg, min, max).',
                );
            }

            $seen = [];
            foreach ($summaries as $kind) {
                if (isset($seen[$kind->value])) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$whereTable}: column `{$colName}` lists duplicate summary operation `{$kind->value}`.",
                    );
                }
                $seen[$kind->value] = true;
            }

            if ($hasRelation) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$whereTable}: relationship column `{$colName}` cannot declare column summaries.",
                );
            }

            if (! PanelChecker::isPlainIdentifier($colSource)) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$whereTable}: summary column `{$colSource}` must have a plain identifier name (letters, digits, `_`).",
                );
            }

            if ($colSource === $keyName) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$whereTable}: primary-key column `{$colSource}` cannot declare column summaries.",
                );
            }

            if (str_ends_with($colSource, '_id')) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$whereTable}: foreign-key column `{$colSource}` cannot declare column summaries.",
                );
            }

            $isHidden = in_array($colSource, $hiddenColumns, true);
            $why = self::sensitiveReason($colSource, $isHidden, $colSource === $keyName, $isUserModel);
            if ($why !== null) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$whereTable}: column `{$colSource}` is blocked from column summaries because it is sensitive ({$why}).",
                );
            }

            if (self::isKnownNonNumericModelColumn($modelClass, $colSource)) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$whereTable}: column `{$colSource}` is not a numeric model attribute and cannot declare column summaries.",
                );
            }

            $matchingField = $fieldsByName[$colName] ?? null;
            if (
                $matchingField !== null
                && ! ($matchingField instanceof NumberInput)
                && ! ($matchingField instanceof MoneyInput)
            ) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$whereTable}: column `{$colName}` matches non-numeric form field `".$matchingField::class.'` and cannot declare column summaries.',
                );
            }
        }
    }

    /**
     * Reports whether `$column` on `$modelClass` is statically known to be non-numeric (timestamps,
     * soft-delete column, or a non-numeric Eloquent cast such as string, bool, date, json, array, or enum).
     *
     * @param  class-string<Model>  $modelClass
     */
    public static function isKnownNonNumericModelColumn(string $modelClass, string $column): bool
    {
        /** @var Model $instance */
        $instance = new $modelClass;

        if ($column === $instance->getKeyName() && $instance->getKeyType() === 'string') {
            return true;
        }

        if (in_array($column, [$instance->getCreatedAtColumn(), $instance->getUpdatedAtColumn(), 'deleted_at'], true)) {
            return true;
        }

        $casts = $instance->getCasts();
        if (! isset($casts[$column])) {
            return false;
        }

        $rawCast = strtolower(trim(explode(':', (string) $casts[$column], 2)[0]));
        $numericCasts = ['int', 'integer', 'real', 'float', 'double', 'decimal'];

        return ! in_array($rawCast, $numericCasts, true);
    }

    /**
     * Validates `.editable()` columns on a resource's main `Table` against its `Form`, primary/foreign keys,
     * and sensitive-column policy.
     *
     * @param  array{
     *     slug: string,
     *     modelClass: class-string<Model>,
     *     table: string,
     *     keyName: string,
     *     softDeletes: bool,
     *     hiddenColumns: list<string>
     * }  $meta
     */
    private static function checkEditableColumns(
        string $panelId,
        array $meta,
        Table $table,
        ?Form $form,
    ): void {
        $slug = $meta['slug'];
        $whereTable = "`{$slug}` table";
        $isUserModel = is_subclass_of($meta['modelClass'], Authenticatable::class);

        /** @var array<string, Field> $fieldsByName */
        $fieldsByName = [];
        if ($form !== null) {
            foreach ($form->allFields() as $f) {
                $fieldsByName[$f->getName()] = $f;
            }
        }

        foreach ($table->getColumns() as $column) {
            $isEditable = false;
            $colName = '';
            $colSource = '';
            $hasRelation = false;
            $hasLink = false;

            if ($column instanceof Column) {
                $isEditable = $column->isEditable();
                $colName = $column->name();
                $colSource = $column->column();
                $hasRelation = $column->getRelationship() !== null;
                $hasLink = $column->getUrlResolver() !== null;
            } elseif (
                $column instanceof SchemaTextColumn
                || $column instanceof SchemaNumberColumn
                || $column instanceof SchemaMoneyColumn
                || $column instanceof SchemaBadgeColumn
                || $column instanceof SchemaToggleColumn
            ) {
                $isEditable = $column->editable !== null;
                $colName = $column->name;
                $colSource = $column->name;
                $hasRelation = str_contains($column->name, '.');
                $hasLink = $column instanceof SchemaTextColumn && $column->link !== null;
            }

            if (! $isEditable) {
                continue;
            }

            if ($hasRelation) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$whereTable}: relationship column `{$colName}` cannot use ->editable(); edit belongs_to relationships on `{$slug}` form.",
                );
            }

            if ($hasLink) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$whereTable}: link column `{$colName}` cannot combine ->url(..) with ->editable(); remove one of them.",
                );
            }

            if ($colSource === $meta['keyName']) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$whereTable}: primary-key column `{$colSource}` cannot use ->editable().",
                );
            }

            if (str_ends_with($colSource, '_id')) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$whereTable}: foreign-key column `{$colSource}` cannot use ->editable(); edit relationships on `{$slug}` form.",
                );
            }

            $isHidden = in_array($colSource, $meta['hiddenColumns'], true);
            $why = self::sensitiveReason($colSource, $isHidden, false, $isUserModel);
            if ($why !== null) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$whereTable}: column `{$colSource}` is blocked from ->editable() because it is sensitive ({$why}).",
                );
            }

            $field = $fieldsByName[$colName] ?? null;
            if ($field === null) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$whereTable}: editable column `{$colName}` has no matching field `{$colName}` in `{$slug}` form; add the field to Resource::form() or remove ->editable().",
                );
            }

            if ($field->isDisabled()) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$whereTable}: editable column `{$colName}` matches a statically ->disabled() field in `{$slug}` form; remove ->disabled() or ->editable().",
                );
            }

            if ($field->getRelationship() !== null || $field->getBelongsToMany() !== null) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$whereTable}: editable column `{$colName}` matches a relationship field in `{$slug}` form; foreign-key and belongsToMany fields cannot use ->editable().",
                );
            }

            $fieldKind = self::fieldKindName($field->toSchema());

            if ($column instanceof TextColumn || $column instanceof SchemaTextColumn) {
                if (! ($field instanceof TextInput) && ! ($field instanceof Textarea)) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$whereTable}: editable column `{$colName}` is incompatible with form field `{$colName}` (kind `{$fieldKind}`).",
                    );
                }

                continue;
            }

            if ($column instanceof NumberColumn || $column instanceof SchemaNumberColumn) {
                if (! ($field instanceof NumberInput)) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$whereTable}: editable column `{$colName}` is incompatible with form field `{$colName}` (kind `{$fieldKind}`).",
                    );
                }

                continue;
            }

            if ($column instanceof ToggleColumn || $column instanceof SchemaToggleColumn) {
                if (! ($field instanceof Toggle)) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$whereTable}: editable column `{$colName}` is incompatible with form field `{$colName}` (kind `{$fieldKind}`).",
                    );
                }

                continue;
            }

            if ($column instanceof MoneyColumn || $column instanceof SchemaMoneyColumn) {
                if (! ($field instanceof MoneyInput)) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$whereTable}: editable column `{$colName}` is incompatible with form field `{$colName}` (kind `{$fieldKind}`).",
                    );
                }

                $colCurrency = $column instanceof MoneyColumn ? $column->getCurrency() : $column->currency;
                $colDec = ($column instanceof MoneyColumn ? $column->getDecimals() : $column->decimals) ?? 0;
                $fldCurrency = $field->getCurrency();
                $fldDec = $field->getDecimals() ?? 0;
                if ($colCurrency !== $fldCurrency || $colDec !== $fldDec) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$whereTable}: editable money column `{$colName}` ({$colCurrency}, decimals={$colDec}) does not match form MoneyInput ({$fldCurrency}, decimals={$fldDec}).",
                    );
                }

                continue;
            }

            if ($column instanceof BadgeColumn || $column instanceof SchemaBadgeColumn) {
                if ($field instanceof Select) {
                    if ($field->getOptionsUsing() !== null) {
                        throw PanelConfigurationException::forPanel(
                            $panelId,
                            "{$whereTable}: editable badge column `{$colName}` cannot pair with a Select::optionsUsing(..) field; use static ->option(..) on `{$slug}` form or remove ->editable().",
                        );
                    }
                    if ($field->getOptions() === []) {
                        throw PanelConfigurationException::forPanel(
                            $panelId,
                            "{$whereTable}: editable badge column `{$colName}` requires static ->option(..) on the matching Select field in `{$slug}` form.",
                        );
                    }
                    if ($column instanceof BadgeColumn) {
                        self::checkEditableBadgeOptions($panelId, $whereTable, $column, $field->getStaticChoices());
                    }

                    continue;
                }

                if ($field instanceof Radio) {
                    if ($field->getOptions() === []) {
                        throw PanelConfigurationException::forPanel(
                            $panelId,
                            "{$whereTable}: editable badge column `{$colName}` requires at least one option on the matching Radio field in `{$slug}` form.",
                        );
                    }
                    if ($column instanceof BadgeColumn) {
                        self::checkEditableBadgeOptions($panelId, $whereTable, $column, $field->getStaticChoices());
                    }

                    continue;
                }

                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$whereTable}: editable column `{$colName}` is incompatible with form field `{$colName}` (kind `{$fieldKind}`).",
                );
            }

            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$whereTable}: editable column `{$colName}` is incompatible with form field `{$colName}` (kind `{$fieldKind}`).",
            );
        }
    }

    /**
     * @param  list<string>  $allowedValues
     */
    private static function checkEditableBadgeOptions(
        string $panelId,
        string $whereTable,
        BadgeColumn $column,
        array $allowedValues,
    ): void {
        if (! $column->hasEditableOptions()) {
            return;
        }

        $edOpts = $column->getEditableOptions();
        if ($edOpts === []) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$whereTable}: editable badge column `{$column->name()}` editableOptions(..) must list at least one choice.",
            );
        }

        foreach ($edOpts as $choice) {
            if (! in_array($choice->value, $allowedValues, true)) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$whereTable}: editable badge column `{$column->name()}` editableOptions(..) value `{$choice->value}` is not among the matching form field's static options.",
                );
            }
        }
    }

    /**
     * @param  array<int, mixed>  $columns
     * @param  list<string>  $hiddenColumns
     */
    public static function checkGlobalSearchColumns(
        string $panelId,
        string $slug,
        array $columns,
        array $hiddenColumns = [],
    ): void {
        $seen = [];
        foreach ($columns as $column) {
            if (! is_string($column) || ! PanelChecker::isPlainIdentifier($column)) {
                $display = is_string($column) ? $column : get_debug_type($column);
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "`{$slug}` global search: column `{$display}` must have a plain identifier (letters, digits, `_`). Remove it from globallySearchableColumns().",
                );
            }

            if (isset($seen[$column])) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "`{$slug}` global search: duplicate column `{$column}` in globallySearchableColumns(). List each column once.",
                );
            }
            $seen[$column] = true;

            $isHidden = in_array($column, $hiddenColumns, true);
            $reason = self::forbiddenInGlobalSearch($column, $isHidden);
            if ($reason !== null) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "`{$slug}` global search: sensitive column `{$column}` ({$reason}) cannot be indexed in global search. Remove it from globallySearchableColumns().",
                );
            }
        }
    }

    public static function forbiddenInGlobalSearch(string $column, bool $isHidden = false): ?string
    {
        if ($isHidden) {
            return 'hidden on model';
        }

        $reason = self::sensitiveReason($column, false, false, false);

        return in_array($reason, ['credential or secret', 'personal data'], true) ? $reason : null;
    }

    private static function checkMaskedTable(
        string $panelId,
        string $whereTable,
        Table $table,
    ): void {
        $defaultSort = $table->getDefaultSortColumn();
        foreach ($table->getColumns() as $column) {
            if (! ($column instanceof TextColumn) || ! $column->isMaskVnId()) {
                continue;
            }
            $colName = $column->name();
            $colSource = $column->column();

            if ($defaultSort !== null && ($defaultSort === $colSource || $defaultSort === $colName)) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$whereTable}: defaultSort cannot target ->maskVnId() column `{$colName}`.",
                );
            }

            foreach ($table->getFilters() as $flt) {
                $fltName = $flt instanceof Filter
                    ? $flt->getName()
                    : ((property_exists($flt, 'name') && is_string($flt->name)) ? $flt->name : '');
                if ($fltName === $colSource || $fltName === $colName) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$whereTable}: filter `{$fltName}` cannot target ->maskVnId() column `{$colName}`.",
                    );
                }
            }

            foreach ($table->getExplicitAdvancedFilters() as $adv) {
                $advCol = $adv instanceof AdvancedFilterField ? $adv->getColumn() : $adv->name;
                $advName = $adv instanceof AdvancedFilterField ? $adv->getName() : $adv->name;
                if ($advCol === $colSource || $advName === $colName || $advName === $colSource) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$whereTable}: advanced filter `{$advName}` cannot target ->maskVnId() column `{$colName}`.",
                    );
                }
            }
        }
    }

    /**
     * @param  array<int, mixed>  $globalColumns
     */
    private static function checkGlobalSearchVnId(
        string $panelId,
        string $slug,
        array $globalColumns,
        Table $table,
        ?Form $form,
    ): void {
        if ($globalColumns === []) {
            return;
        }

        $maskedIdCols = [];
        foreach ($table->getColumns() as $col) {
            if ($col instanceof TextColumn && $col->isMaskVnId()) {
                $maskedIdCols[$col->column()] = true;
                $maskedIdCols[$col->name()] = true;
            }
        }

        $cccdFields = [];
        if ($form !== null) {
            foreach ($form->allFields() as $field) {
                if ($field instanceof TextInput && $field->getVnFormat() === VnTextFormat::Cccd) {
                    $cccdFields[$field->getName()] = true;
                }
            }
        }

        foreach ($globalColumns as $colName) {
            if (is_string($colName) && (isset($maskedIdCols[$colName]) || isset($cccdFields[$colName]))) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "`{$slug}` global search: personal ID column `{$colName}` (`maskVnId` / `vnIdCard`) cannot be indexed in global search. Remove it from globallySearchableColumns().",
                );
            }
        }
    }

    /**
     * Returns the English reason a column/field is sensitive (matching `go/internal/commands/sensitive.go`),
     * or null when it is safe.
     */
    public static function sensitiveReason(
        string $name,
        bool $isHidden,
        bool $isKey,
        bool $isUserModel,
    ): ?string {
        if ($isHidden) {
            return 'hidden on model';
        }

        $snake = self::toSnakeWords($name);
        if ($isKey || in_array($snake, ['id', 'created_at', 'updated_at', 'deleted_at'], true)) {
            return 'set by the app';
        }

        $words = array_values(array_filter(explode('_', $snake), static fn (string $w): bool => $w !== ''));

        if (self::matchesWord($words, self::CREDENTIAL_WORDS) || self::matchesRoot($words, self::CREDENTIAL_ROOTS)) {
            return 'credential or secret';
        }

        if (
            self::matchesWord($words, self::GRANTS_WORDS)
            || self::matchesRoot($words, self::GRANTS_ROOTS)
            || ($isUserModel && self::matchesWord($words, ['active', 'inactive', 'enabled']))
        ) {
            return 'grants access';
        }

        if (self::matchesWord($words, self::MONEY_WORDS)) {
            return 'money or credit the user holds';
        }

        if (self::matchesWord($words, self::PERSONAL_WORDS)) {
            return 'personal data';
        }

        return null;
    }

    /**
     * @param  class-string<Model>  $ownerModelClass
     * @param  array<class-string<Model>, bool>  $registeredModels
     */
    private static function checkInfolist(
        string $panelId,
        string $slug,
        Infolist $infolist,
        string $ownerModelClass,
        array $registeredModels,
    ): void {
        $cols = $infolist->getColumns();
        if ($cols !== null && ($cols < 1 || $cols > 3)) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "`{$slug}` infolist: columns({$cols}) must be 1, 2 or 3.",
            );
        }

        foreach ($infolist->getSections() as $i => $section) {
            $num = $i + 1;
            $title = $section->getTitle() ?? '';
            if ($section->isEmpty()) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "`{$slug}` infolist: section {$num} (\"{$title}\") has no entry.",
                );
            }

            $secCols = $section->getColumns();
            if ($secCols !== null && ($secCols < 1 || $secCols > 3)) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "`{$slug}` infolist: section {$num} (\"{$title}\") columns({$secCols}) must be 1, 2 or 3.",
                );
            }

            foreach ($section->getEntries() as $entry) {
                if ($entry->isDownload() && $entry->getUrlResolver() === null) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "`{$slug}` infolist: entry `{$entry->name()}` sets download() without url(..); add ->url(..) or remove ->download().",
                    );
                }

                if ($entry->isExternal() && $entry->getUrlResolver() === null) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "`{$slug}` infolist: entry `{$entry->name()}` sets externalUrl() without url(..); add ->url(..) or remove ->externalUrl().",
                    );
                }

                $relSpec = $entry->getRelationship();
                if ($relSpec !== null) {
                    self::checkRelationshipTarget($panelId, "`{$slug}`", $ownerModelClass, $relSpec->target, $registeredModels);
                }
            }
        }
    }

    /**
     * @param  list<object>  $filters
     * @param  class-string<Model>  $ownerModelClass
     * @param  array<class-string<Model>, bool>  $registeredModels
     */
    private static function checkFilters(
        string $panelId,
        string $where,
        array $filters,
        string $ownerModelClass,
        array $registeredModels,
    ): void {
        foreach ($filters as $filter) {
            if ($filter instanceof SelectFilter && $filter->hasRelationship()) {
                $target = (string) $filter->getRelationshipTarget();
                self::checkRelationshipTarget($panelId, $where, $ownerModelClass, $target, $registeredModels);
            }
        }
    }

    /**
     * @param  class-string<Model>  $ownerModelClass
     * @param  list<string>  $hiddenColumns
     * @param  array<class-string<Model>, bool>  $registeredModels
     */
    private static function checkAdvancedFilters(
        string $panelId,
        string $where,
        Table $table,
        string $ownerModelClass,
        array $hiddenColumns,
        array $registeredModels,
    ): void {
        $isUserModel = is_subclass_of($ownerModelClass, Authenticatable::class);

        try {
            $entries = FilterQueryEvaluator::resolveEntries($table, $hiddenColumns);
        } catch (InvalidArgumentException|LogicException $e) {
            throw PanelConfigurationException::forPanel($panelId, "{$where} table: {$e->getMessage()}");
        }

        $seen = [];
        foreach ($entries as $entry) {
            $spec = $entry['spec'];
            $colName = $entry['column'];
            $name = $spec->name;

            if (! self::isValidFieldName($name) || ! PanelChecker::isPlainIdentifier($colName)) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where} table: advanced filter `{$name}` (column `{$colName}`) must use a plain identifier (letters, digits, `_`).",
                );
            }
            if (trim($spec->label) === '') {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where} table: advanced filter `{$name}` label cannot be empty.",
                );
            }
            if (isset($seen[$name])) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where} table: duplicate advanced filter `{$name}`.",
                );
            }
            $seen[$name] = true;

            if ($colName === 'deleted_at' || $name === 'deleted_at') {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where} table: advanced filter `{$name}` cannot target `deleted_at`; use `?trashed=` instead.",
                );
            }

            $isHidden = in_array($colName, $hiddenColumns, true) || in_array($name, $hiddenColumns, true);
            $why = self::sensitiveReason($colName, $isHidden, false, $isUserModel);
            if ($isHidden || FilterQueryEvaluator::isBlockedAdvancedColumn($colName) || $why === 'credential or secret') {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where} table: sensitive column `{$name}` ({$why}) cannot be exposed in `advanced_filters`.",
                );
            }

            $rel = $entry['relation'];
            if ($rel !== null) {
                self::checkRelationshipTarget($panelId, $where, $ownerModelClass, $rel->target, $registeredModels);
                if (! PanelChecker::isPlainIdentifier($rel->titleColumn)) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$where} table: advanced filter `{$name}` relationship title `{$rel->titleColumn}` must use a plain identifier.",
                    );
                }
            }

            if ($spec->kind === FilterFieldKind::Select) {
                if ($spec->options === []) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$where} table: select advanced filter `{$name}` needs at least one option.",
                    );
                }
                $optSeen = [];
                foreach ($spec->options as $opt) {
                    if (trim($opt->label) === '') {
                        throw PanelConfigurationException::forPanel(
                            $panelId,
                            "{$where} table: select advanced filter `{$name}` option `{$opt->value}` cannot have an empty label.",
                        );
                    }
                    if (isset($optSeen[$opt->value])) {
                        throw PanelConfigurationException::forPanel(
                            $panelId,
                            "{$where} table: select advanced filter `{$name}` has duplicate option value `{$opt->value}`.",
                        );
                    }
                    $optSeen[$opt->value] = true;
                }
            }

            if ($spec->kind === FilterFieldKind::Money && $spec->currency !== null && preg_match('/\A[A-Z]{3}\z/', $spec->currency) !== 1) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where} table: money advanced filter `{$name}` currency `{$spec->currency}` must be a 3-letter uppercase ISO 4217 code.",
                );
            }
        }
    }

    /**
     * @param  class-string<Model>  $ownerModelClass
     * @param  array<class-string<Model>, bool>  $registeredModels
     */
    private static function checkForm(
        string $panelId,
        string $where,
        Form $form,
        string $ownerModelClass,
        array $registeredModels,
        bool $allowOptionsUsing,
        bool $allowBelongsToMany,
    ): void {
        if ($form->isEmpty()) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$where} has no field. Add at least one: Form::make()->field(TextInput::make('name')).",
            );
        }

        try {
            $form->toSchema();
        } catch (InvalidArgumentException|LogicException $e) {
            throw PanelConfigurationException::forPanel($panelId, "{$where}: {$e->getMessage()}");
        }

        /** @var Model $ownerInstance */
        $ownerInstance = new $ownerModelClass;
        $hiddenColumns = array_map(strval(...), $ownerInstance->getHidden());
        $keyName = $ownerInstance->getKeyName();
        $isUserModel = is_subclass_of($ownerModelClass, Authenticatable::class);

        $fields = $form->allFields();
        $seen = [];
        foreach ($fields as $field) {
            $name = $field->getName();
            if ($name === '_expected_version') {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where}: field `_expected_version` is reserved for optimistic concurrency checks (`Resource::\$conflictCheck`). Rename this field.",
                );
            }
            if (! self::isValidFieldName($name)) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where}: field `{$name}` is not a valid field name.",
                );
            }
            if (isset($seen[$name])) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where}: duplicate field `{$name}`.",
                );
            }
            $seen[$name] = true;

            try {
                $field->validate();
            } catch (InvalidArgumentException|LogicException $e) {
                throw PanelConfigurationException::forPanel($panelId, "{$where}: {$e->getMessage()}");
            }

            self::checkFieldKeepOnCreateAnother(
                panelId: $panelId,
                where: $where,
                field: $field,
                hiddenColumns: $hiddenColumns,
                keyName: $keyName,
                isUserModel: $isUserModel,
            );

            $rel = $field->getRelationship();
            if ($rel !== null) {
                self::checkRelationshipTarget($panelId, $where, $ownerModelClass, $rel['target'], $registeredModels);
            }

            $btm = $field->getBelongsToMany();
            if ($btm !== null) {
                if (! $allowBelongsToMany) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$where}: field `{$name}` uses belongsToMany(..), which only works in the resource form, where the record is saved.",
                    );
                }

                $relatedModel = self::resolveBelongsToManyTarget(
                    panelId: $panelId,
                    where: $where,
                    subject: "field `{$name}`",
                    ownerModelClass: $ownerModelClass,
                    relationName: $btm['relation'],
                );
                if (! isset($registeredModels[$relatedModel])) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$where} uses a relationship to `{$relatedModel}`, but the panel has no resource for `{$relatedModel}`. Add one with ->resource(..): its query() and policies decide which records the relationship may show.",
                    );
                }
            }

            if ($field instanceof Repeater) {
                self::checkRepeaterScopes($panelId, "{$where} repeater `{$name}`", $field, $allowOptionsUsing);
            }
        }

        self::checkScopeConditions($panelId, $where, $fields, []);
        self::checkScopeOptionsUsing($panelId, $where, $fields, $allowOptionsUsing);
    }

    private static function checkRepeaterScopes(
        string $panelId,
        string $where,
        Repeater $repeater,
        bool $allowOptionsUsing,
    ): void {
        $subFields = $repeater->getFields();
        foreach ($subFields as $sub) {
            self::checkFieldKeepOnCreateAnother(
                panelId: $panelId,
                where: $where,
                field: $sub,
                hiddenColumns: [],
                keyName: '',
                isUserModel: false,
            );
            if ($sub instanceof Repeater) {
                self::checkRepeaterScopes($panelId, "{$where} repeater `{$sub->getName()}`", $sub, $allowOptionsUsing);
            }
        }

        /** @var array<string, 'boolean'|'number'|'string'> $extraTargets */
        $extraTargets = [];
        $itemKey = $repeater->getItemKey();
        if ($itemKey !== null) {
            $extraTargets[$itemKey] = 'string';
        }
        $lockField = $repeater->getLockField();
        if ($lockField !== null) {
            $extraTargets[$lockField] = 'boolean';
        }

        self::checkScopeConditions($panelId, $where, $subFields, $extraTargets);
        self::checkScopeOptionsUsing($panelId, $where, $subFields, $allowOptionsUsing);
    }

    /**
     * @param  list<Field>  $fields
     * @param  array<string, 'boolean'|'number'|'string'>  $extraTargets
     */
    private static function checkScopeConditions(
        string $panelId,
        string $where,
        array $fields,
        array $extraTargets,
    ): void {
        /** @var array<string, Field> $byName */
        $byName = [];
        foreach ($fields as $field) {
            $byName[$field->getName()] = $field;
        }

        foreach ($fields as $field) {
            $disabledWhen = $field->getDisabledWhen();
            if ($disabledWhen !== null) {
                self::checkSingleCondition(
                    panelId: $panelId,
                    where: $where,
                    field: $field,
                    condition: $disabledWhen,
                    kindLabel: 'disabledWhen',
                    isDisabled: true,
                    byName: $byName,
                    extraTargets: $extraTargets,
                );
            }
            $visibleWhen = $field->getVisibleWhen();
            if ($visibleWhen !== null) {
                self::checkSingleCondition(
                    panelId: $panelId,
                    where: $where,
                    field: $field,
                    condition: $visibleWhen,
                    kindLabel: 'visibleWhen',
                    isDisabled: false,
                    byName: $byName,
                    extraTargets: $extraTargets,
                );
            }
        }

        // 3-color DFS cycle check on visibleWhen dependencies within this scope.
        /** @var array<string, int> $color */
        $color = [];
        foreach ($fields as $field) {
            $start = $field->getName();
            if (($color[$start] ?? 0) !== 0) {
                continue;
            }

            $curr = $start;
            $stack = [];
            while ($curr !== '') {
                $state = $color[$curr] ?? 0;
                if ($state === 2) {
                    break;
                }
                if ($state === 1) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$where}: `visibleWhen` conditions form a cycle involving `{$curr}`; break the dependency loop.",
                    );
                }
                $color[$curr] = 1;
                $stack[] = $curr;

                $node = $byName[$curr] ?? null;
                $vis = $node?->getVisibleWhen();
                if ($vis === null || ! isset($byName[$vis->getField()])) {
                    break;
                }
                $curr = $vis->getField();
            }

            foreach ($stack as $visited) {
                $color[$visited] = 2;
            }
        }
    }

    /**
     * @param  array<string, Field>  $byName
     * @param  array<string, 'boolean'|'number'|'string'>  $extraTargets
     */
    private static function checkSingleCondition(
        string $panelId,
        string $where,
        Field $field,
        Condition $condition,
        string $kindLabel,
        bool $isDisabled,
        array $byName,
        array $extraTargets,
    ): void {
        $name = $field->getName();
        if ($isDisabled) {
            if ($field instanceof FileUpload) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where}: field `{$name}` is a `FileUpload`, which does not support `disabledWhen` yet; remove `->disabledWhen(..)`.",
                );
            }
            if ($field->getBelongsToMany() !== null) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where}: field `{$name}` is a `belongs_to_many` `MultiSelect`, which does not support `disabledWhen` yet; remove `->disabledWhen(..)`.",
                );
            }
        }

        $targetName = $condition->getField();
        if ($targetName === $name) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$where}: field `{$name}` `{$kindLabel}` cannot target itself; point it at another field in the same scope.",
            );
        }

        $targetField = $byName[$targetName] ?? null;
        $extraType = $extraTargets[$targetName] ?? null;
        if ($targetField === null && $extraType === null) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$where}: field `{$name}` `{$kindLabel}` targets `{$targetName}`, which is not a field in this form. Add `{$targetName}` to the form or fix the target column.",
            );
        }

        if ($isDisabled && $targetField !== null && $targetField->getDisabledWhen() !== null) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$where}: field `{$name}` `disabledWhen` targets `{$targetName}`, which also has `disabledWhen`; chaining is not supported. Point both fields at an independent field.",
            );
        }

        $op = $condition->getOp();
        if ($op === ConditionOp::Filled || $op === ConditionOp::Blank) {
            return;
        }

        if ($targetField !== null) {
            $targetSchema = $targetField->toSchema();
            $expectedType = self::singleValueTargetType($targetSchema);
            $targetKind = self::fieldKindName($targetSchema);
            $targetChoices = $targetField->getStaticChoices();
        } else {
            $expectedType = $extraType;
            $targetKind = (string) $extraType;
            $targetChoices = [];
        }

        if ($expectedType === null) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$where}: field `{$name}` `{$kindLabel}` cannot use `{$op->value}` on `{$targetName}` (`{$targetKind}`), which is not a single-value field; use `Condition::filled` / `Condition::blank` or target a single-value field.",
            );
        }

        if ($op === ConditionOp::Eq || $op === ConditionOp::Neq) {
            $val = $condition->getValue();
            if ($val === null) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where}: field `{$name}` `{$kindLabel}` `{$op->value}` needs a comparison value.",
                );
            }
            $values = [$val];
        } else {
            $values = $condition->getValues();
        }

        foreach ($values as $value) {
            $actualType = is_bool($value) ? 'boolean' : ((is_int($value) || is_float($value)) ? 'number' : 'string');
            if ($actualType !== $expectedType) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where}: field `{$name}` `{$kindLabel}` compares `{$targetName}` (`{$targetKind}`) against a {$actualType}; pass a {$expectedType}.",
                );
            }

            if (is_string($value) && $targetChoices !== [] && ! in_array($value, $targetChoices, true)) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where}: field `{$name}` `{$kindLabel}` compares `{$targetName}` against `{$value}`, which is not among its static options; pick a declared option value.",
                );
            }
        }
    }

    /**
     * @param  list<Field>  $fields
     */
    private static function checkScopeOptionsUsing(
        string $panelId,
        string $where,
        array $fields,
        bool $allowOptionsUsing,
    ): void {
        $byName = [];
        foreach ($fields as $field) {
            $byName[$field->getName()] = true;
        }

        foreach ($fields as $field) {
            $name = $field->getName();
            if ($field->getOptionsUsing() !== null && ! $allowOptionsUsing) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where}: field `{$name}` uses optionsUsing(..), which is not supported in a RelationManager form; move it to the resource's own form or use static options.",
                );
            }

            $deps = $field->getDependsOn();
            if ($deps === []) {
                continue;
            }
            if ($field->getOptionsUsing() === null) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where}: field `{$name}` sets dependsOn(..) without optionsUsing(..); add ->optionsUsing(..) or remove ->dependsOn(..).",
                );
            }
            foreach ($deps as $dep) {
                if (! isset($byName[$dep])) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$where}: field `{$name}` dependsOn(\"{$dep}\") must name a declared field in the same scope.",
                    );
                }
            }
        }
    }

    /**
     * @param  class-string<Model>  $modelClass
     * @param  array<int, mixed>  $pageHeaderActions
     * @param  array<class-string<Model>, bool>  $registeredModels
     */
    private static function checkResourceActions(
        string $panelId,
        string $slug,
        string $modelClass,
        Table $table,
        array $pageHeaderActions,
        array $registeredModels,
    ): void {
        $rowSchemas = [];
        $bulkNames = [];
        $listHeaderNames = [];
        $pageHeaderSchemas = [];

        foreach ($table->getCustomRowActions() as $action) {
            $where = "`{$slug}` row action `{$action->getName()}`";
            self::validateSingleAction($panelId, $slug, $where, $action, $modelClass, $registeredModels);
            $rowSchemas[$action->getName()] = Json::encode($action->toSchema());
        }

        foreach ($table->getCustomBulkActions() as $action) {
            $where = "`{$slug}` bulk action `{$action->getName()}`";
            self::validateSingleAction($panelId, $slug, $where, $action, $modelClass, $registeredModels);
            $bulkNames[$action->getName()] = true;
        }

        foreach ($table->getHeaderActions() as $action) {
            $where = "`{$slug}` list header action `{$action->getName()}`";
            self::validateSingleAction($panelId, $slug, $where, $action, $modelClass, $registeredModels);
            $listHeaderNames[$action->getName()] = true;
        }

        foreach ($pageHeaderActions as $action) {
            if (! ($action instanceof Action)) {
                $actual = is_object($action) ? $action::class : get_debug_type($action);
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "`{$slug}` headerActions() must return instances of `Tinoleaf\\Actions\\Action`, got `{$actual}`.",
                );
            }

            $name = $action->getName();
            $where = "`{$slug}` page header action `{$name}`";
            try {
                $action->validate("`{$slug}`");
            } catch (InvalidArgumentException|LogicException $e) {
                throw PanelConfigurationException::forPanel($panelId, $e->getMessage());
            }

            self::validateSingleAction($panelId, $slug, $where, $action, $modelClass, $registeredModels);

            if (isset($pageHeaderSchemas[$name])) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "`{$slug}`: two page header actions use the name `{$name}`.",
                );
            }
            if (isset($bulkNames[$name]) || isset($listHeaderNames[$name])) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "`{$slug}`: action `{$name}` cannot be registered as both a page header action and a bulk or list header action.",
                );
            }

            $encoded = Json::encode($action->toSchema());
            if (isset($rowSchemas[$name]) && $rowSchemas[$name] !== $encoded) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "`{$slug}`: row action `{$name}` and page header action `{$name}` must share the same schema.",
                );
            }

            $pageHeaderSchemas[$name] = $encoded;
        }
    }

    /**
     * @param  class-string<Model>  $modelClass
     * @param  array<class-string<Model>, bool>  $registeredModels
     */
    private static function validateSingleAction(
        string $panelId,
        string $slug,
        string $where,
        Action|BulkAction|HeaderAction $action,
        string $modelClass,
        array $registeredModels,
    ): void {
        PanelChecker::checkCallback($panelId, "{$where} canRun", $action->getCanRun());

        /** @var list<Field> $builderFields */
        $builderFields = [];
        foreach ($action->getFields() as $dialogField) {
            if ($dialogField instanceof FileUpload || $dialogField instanceof FileUploadField) {
                $fName = $dialogField instanceof FileUpload ? $dialogField->getName() : $dialogField->name;
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "`{$slug}` action `{$action->getName()}`: dialog field `{$fName}` is a `FileUpload`, which an action dialog does not take.",
                );
            }

            if ($dialogField instanceof Field) {
                try {
                    $dialogField->validate();
                } catch (InvalidArgumentException|LogicException $e) {
                    throw PanelConfigurationException::forPanel($panelId, "{$where}: {$e->getMessage()}");
                }

                self::checkFieldKeepOnCreateAnother(
                    panelId: $panelId,
                    where: $where,
                    field: $dialogField,
                    hiddenColumns: [],
                    keyName: '',
                    isUserModel: false,
                );

                if ($dialogField->getBelongsToMany() !== null) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$where}: dialog field `{$dialogField->getName()}` uses belongsToMany(..), which only works in the resource form, where the record is saved. A dialog's values go to the action's handler.",
                    );
                }

                $rel = $dialogField->getRelationship();
                if ($rel !== null) {
                    self::checkRelationshipTarget(
                        panelId: $panelId,
                        where: "`{$slug}` action `{$action->getName()}`",
                        ownerModelClass: $modelClass,
                        target: $rel['target'],
                        registeredModels: $registeredModels,
                    );
                }

                $builderFields[] = $dialogField;
            }
        }

        if ($builderFields !== []) {
            self::checkScopeConditions($panelId, $where, $builderFields, []);
            self::checkScopeOptionsUsing($panelId, $where, $builderFields, true);
        }
    }

    /**
     * @param  array{
     *     slug: string,
     *     modelClass: class-string<Model>,
     *     table: string,
     *     keyName: string,
     *     softDeletes: bool,
     *     hiddenColumns: list<string>
     * }  $meta
     */
    private static function checkResourceCsv(
        string $panelId,
        array $meta,
        Table $table,
        ?Form $form,
    ): void {
        $slug = $meta['slug'];
        $export = $table->getCsvExport();
        if ($export !== null) {
            PanelChecker::checkCallback($panelId, "`{$slug}` CSV export canExport", $export->getCanExport());
            if ($export->getCanExportUnmasked() !== null) {
                PanelChecker::checkCallback($panelId, "`{$slug}` CSV export canExportUnmasked", $export->getCanExportUnmasked());
            }
        }

        $import = $table->getCsvImport();
        if ($import === null) {
            return;
        }

        PanelChecker::checkCallback($panelId, "`{$slug}` CSV import canImport", $import->getCanImport());

        if ($form === null) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "`{$slug}` table: CSV import requires Resource::form(..) to be declared on the resource.",
            );
        }

        $formFields = [];
        foreach ($form->allFields() as $field) {
            $formFields[$field->getName()] = true;
        }

        $isUserModel = is_subclass_of($meta['modelClass'], Authenticatable::class);
        foreach ($import->getColumns() as $col) {
            $isHidden = in_array($col->name, $meta['hiddenColumns'], true);
            $isKey = $col->name === $meta['keyName'];
            $why = self::sensitiveReason($col->name, $isHidden, $isKey, $isUserModel);
            if ($why !== null) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "`{$slug}` table: CSV import column `{$col->name}` is blocked because it is sensitive ({$why}). Remove it from CsvImport.",
                );
            }

            if (! isset($formFields[$col->name])) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "`{$slug}` table: CSV import column `{$col->name}` is not a field of the create form. Add `{$col->name}` to Resource::form() or remove it from CsvImport.",
                );
            }
        }
    }

    private static function checkFileFields(
        string $panelId,
        string $slug,
        Table $table,
        Infolist $infolist,
        ?Form $form,
    ): void {
        $uploads = [];
        if ($form !== null) {
            foreach ($form->allFields() as $field) {
                if ($field instanceof FileUpload) {
                    $uploads[$field->getName()] = true;
                }
            }
        }

        foreach ($table->getColumns() as $column) {
            if ($column instanceof ImageColumn || $column instanceof SchemaImageColumn) {
                $colName = $column instanceof ImageColumn ? $column->name() : $column->name;
                if (! isset($uploads[$colName])) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "`{$slug}` table column `{$colName}` shows the files of a `FileUpload` field, but the form has no `FileUpload` field `{$colName}`; add `FileUpload::make('{$colName}')` to the form.",
                    );
                }
            }
        }

        foreach ($infolist->allEntries() as $entry) {
            if ($entry instanceof ImageEntry) {
                $entryName = $entry->name();
                if (! isset($uploads[$entryName])) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "`{$slug}` infolist entry `{$entryName}` shows the files of a `FileUpload` field, but the form has no `FileUpload` field `{$entryName}`; add `FileUpload::make('{$entryName}')` to the form.",
                    );
                }
            }
        }
    }

    /**
     * @param  class-string<Model>  $parentModelClass
     * @param  array<int, mixed>  $relations
     * @param  array<class-string<Model>, bool>  $registeredModels
     */
    private static function checkRelationManagers(
        Panel $panel,
        string $slug,
        string $parentModelClass,
        bool $parentHasInfolist,
        array $relations,
        array $registeredModels,
    ): void {
        $panelId = $panel->getId();
        $panelResources = $panel->getResources();
        $seenNames = [];

        foreach ($relations as $rel) {
            if (! ($rel instanceof RelationManager)) {
                $actual = is_object($rel) ? $rel::class : get_debug_type($rel);
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "`{$slug}` relations() must return instances of `Tinoleaf\\Relations\\RelationManager`, got `{$actual}`.",
                );
            }

            $name = $rel->getName();
            if (! PanelChecker::isValidSlug($name)) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "`{$slug}` relation `{$name}`: name must be a slug (lowercase letters, digits and `-`, 1 to 64 characters). Rename it to a valid slug such as `orders` or `product-tags`.",
                );
            }
            if (isset($seenNames[$name])) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "`{$slug}`: two relation managers use the name `{$name}`. Give each relation on `{$slug}` a unique slug name.",
                );
            }
            $seenNames[$name] = true;

            $childResourceClass = $rel->getChildResourceClass();
            if (! in_array($childResourceClass, $panelResources, true)) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "`{$slug}` relation `{$name}` targets resource `{$childResourceClass}`, which is not registered in this panel. Add ->resource({$childResourceClass}::class) on the panel: its query() and policies guard the related records.",
                );
            }

            /** @var class-string<\Tinoleaf\Resource> $childResourceClass */
            /** @var class-string<Model> $childModelClass */
            $childModelClass = $childResourceClass::modelClass();
            $whereRel = "`{$slug}` relation `{$name}`";

            try {
                $childFallbackTable = $childResourceClass::table(Table::make());
                $relTable = $rel->buildTable($childFallbackTable);
                $rel->validate("`{$slug}`", $relTable, $parentHasInfolist, $childResourceClass::pluralLabel());
            } catch (InvalidArgumentException|LogicException $e) {
                throw PanelConfigurationException::forPanel($panelId, $e->getMessage());
            }

            if ($relTable->getColumns() === []) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$whereRel} table has no column. Add at least one column via ->table(..).",
                );
            }

            /** @var Model $childProto */
            $childProto = new $childModelClass;
            $childHidden = array_map(strval(...), $childProto->getHidden());
            $childForm = self::hasDeclaredForm($childResourceClass) ? $childResourceClass::form(Form::make()) : null;
            self::checkColumns($panelId, $whereRel, $relTable->getColumns(), $childModelClass, $registeredModels);
            self::checkMaskedTable($panelId, "{$whereRel} table", $relTable);
            self::checkNoEditableColumns($panelId, "{$whereRel} table", $relTable->getColumns());
            self::checkSummaryColumns($panelId, "{$whereRel} table", $relTable->getColumns(), $childModelClass, $childHidden, $childForm);
            self::checkNoTableShortcuts($panelId, "{$whereRel} table", $relTable);
            self::checkFilters($panelId, $whereRel, $relTable->getFilters(), $childModelClass, $registeredModels);
            self::checkAdvancedFilters($panelId, $whereRel, $relTable, $childModelClass, $childHidden, $registeredModels);

            if ($rel instanceof BelongsToManyRelation) {
                $relatedModel = self::resolveBelongsToManyTarget(
                    panelId: $panelId,
                    where: $whereRel,
                    subject: "relation `{$name}`",
                    ownerModelClass: $parentModelClass,
                    relationName: $rel->getEloquentRelation(),
                );
                if ($relatedModel !== $childModelClass) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$whereRel}: Eloquent relation `{$rel->getEloquentRelation()}()` holds `{$relatedModel}`, not child resource model `{$childModelClass}`.",
                    );
                }
            }

            if ($rel instanceof HasManyRelation) {
                if (! PanelChecker::isPlainIdentifier($rel->getForeignKey())) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$whereRel}: foreign key `{$rel->getForeignKey()}` must be a plain column identifier (letters, digits, `_`).",
                    );
                }

                $formBuilder = $rel->getFormBuilder();
                if ($formBuilder !== null) {
                    try {
                        $relForm = ($formBuilder)(Form::make());
                    } catch (InvalidArgumentException|LogicException $e) {
                        throw PanelConfigurationException::forPanel($panelId, "{$whereRel}: {$e->getMessage()}");
                    }

                    if (! ($relForm instanceof Form)) {
                        throw PanelConfigurationException::forPanel(
                            $panelId,
                            "{$whereRel}: ->form(..) must return an instance of `Tinoleaf\\Forms\\Form`.",
                        );
                    }

                    foreach ($relForm->allFields() as $f) {
                        if ($f instanceof FileUpload) {
                            throw PanelConfigurationException::forPanel(
                                $panelId,
                                "`{$slug}` relation `{$name}`: field `{$f->getName()}` is a `FileUpload`, which a relation manager form does not take; edit the files on the record's own form.",
                            );
                        }
                    }

                    self::checkForm(
                        panelId: $panelId,
                        where: $whereRel,
                        form: $relForm,
                        ownerModelClass: $childModelClass,
                        registeredModels: $registeredModels,
                        allowOptionsUsing: false,
                        allowBelongsToMany: false,
                    );

                    try {
                        $rel->validateFormFieldNames(
                            array_map(static fn (Field $f): string => $f->getName(), $relForm->allFields()),
                            "`{$slug}`",
                        );
                    } catch (InvalidArgumentException|LogicException $e) {
                        throw PanelConfigurationException::forPanel($panelId, $e->getMessage());
                    }
                }
            }
        }
    }

    /**
     * @param  class-string<Model>  $ownerModelClass
     * @param  array<class-string<Model>, bool>  $registeredModels
     * @return class-string<Model>
     */
    private static function checkRelationshipTarget(
        string $panelId,
        string $where,
        string $ownerModelClass,
        string $target,
        array $registeredModels,
    ): string {
        if (class_exists($target)) {
            if (! is_subclass_of($target, Model::class)) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where} uses relationship target `{$target}`, which is not an Eloquent `Model` class.",
                );
            }
            $targetModel = $target;
        } else {
            $reflection = new ReflectionClass($ownerModelClass);
            if (! $reflection->hasMethod($target)) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where} uses relationship `{$target}`, which is neither an Eloquent `Model` class nor a relationship method on `{$ownerModelClass}`.",
                );
            }

            $method = $reflection->getMethod($target);
            if (! $method->isPublic() || $method->isStatic() || $method->getNumberOfRequiredParameters() > 0) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where} relationship method `{$ownerModelClass}::{$target}()` must be a public 0-argument instance method.",
                );
            }

            /** @var Model $owner */
            $owner = new $ownerModelClass;
            $rel = $owner->{$target}();
            if (! ($rel instanceof Relation)) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where} method `{$ownerModelClass}::{$target}()` must return an Eloquent `Relation`.",
                );
            }

            $targetModel = $rel->getRelated()::class;
        }

        if (! isset($registeredModels[$targetModel])) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$where} uses a relationship to `{$targetModel}`, but the panel has no resource for `{$targetModel}`. Add one with ->resource(..): its query() and policies decide which records the relationship may show.",
            );
        }

        return $targetModel;
    }

    /**
     * @param  class-string<Model>  $modelClass
     */
    private static function isTextModelColumn(string $modelClass, string $column): bool
    {
        /** @var Model $instance */
        $instance = new $modelClass;

        if ($column === $instance->getKeyName() && $instance->getKeyType() !== 'string') {
            return false;
        }

        if (in_array($column, [$instance->getCreatedAtColumn(), $instance->getUpdatedAtColumn(), 'deleted_at'], true)) {
            return false;
        }

        $nonTextCasts = [
            'int',
            'integer',
            'real',
            'float',
            'double',
            'decimal',
            'bool',
            'boolean',
            'date',
            'datetime',
            'immutable_date',
            'immutable_datetime',
            'timestamp',
            'array',
            'json',
            'object',
            'collection',
        ];

        return ! $instance->hasCast($column, $nonTextCasts);
    }

    /**
     * @param  class-string<Model>  $ownerModelClass
     * @return class-string<Model>
     */
    private static function resolveBelongsToManyTarget(
        string $panelId,
        string $where,
        string $subject,
        string $ownerModelClass,
        string $relationName,
    ): string {
        $reflection = new ReflectionClass($ownerModelClass);
        if (! $reflection->hasMethod($relationName)) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$where}: {$subject} names the relationship \"{$relationName}\", but `{$ownerModelClass}` has no `belongsToMany` method of that name.",
            );
        }

        $method = $reflection->getMethod($relationName);
        if (! $method->isPublic() || $method->isStatic() || $method->getNumberOfRequiredParameters() > 0) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$where}: {$subject} names the relationship \"{$relationName}\", but `{$ownerModelClass}::{$relationName}()` is not a public 0-argument method.",
            );
        }

        /** @var Model $owner */
        $owner = new $ownerModelClass;
        $rel = $owner->{$relationName}();
        if (! ($rel instanceof BelongsToMany)) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$where}: {$subject} names the relationship \"{$relationName}\", but `{$ownerModelClass}::{$relationName}()` does not return `BelongsToMany`.",
            );
        }

        return $rel->getRelated()::class;
    }

    /** @return 'boolean'|'number'|'string'|null */
    private static function singleValueTargetType(SchemaField $node): ?string
    {
        return match (true) {
            $node instanceof ToggleField => 'boolean',
            $node instanceof NumberField,
            $node instanceof MoneyField => 'number',
            $node instanceof TextField,
            $node instanceof TextareaField,
            $node instanceof SelectField,
            $node instanceof RadioField,
            $node instanceof DateField,
            $node instanceof DatetimeField => 'string',
            default => null,
        };
    }

    private static function fieldKindName(SchemaField $node): string
    {
        return match (true) {
            $node instanceof TextField => 'text',
            $node instanceof TextareaField => 'textarea',
            $node instanceof SelectField => 'select',
            $node instanceof ToggleField => 'toggle',
            $node instanceof NumberField => 'number',
            $node instanceof MoneyField => 'money',
            $node instanceof DateField => 'date',
            $node instanceof DatetimeField => 'datetime',
            $node instanceof MultiSelectField => 'multi_select',
            $node instanceof CheckboxListField => 'checkbox_list',
            $node instanceof RadioField => 'radio',
            $node instanceof TagsField => 'tags',
            $node instanceof FileUploadField => 'file_upload',
            $node instanceof JsonField => 'json',
            $node instanceof RepeaterField => 'repeater',
            default => 'unknown',
        };
    }

    private static function isValidFieldName(string $name): bool
    {
        return $name !== ''
            && strlen($name) <= 128
            && preg_match('/\A[A-Za-z_][A-Za-z0-9_.]*\z/', $name) === 1;
    }

    /**
     * @param  list<string>  $words
     * @param  list<string>  $targets
     */
    private static function matchesWord(array $words, array $targets): bool
    {
        foreach ($words as $word) {
            if (in_array($word, $targets, true)) {
                return true;
            }
        }

        return false;
    }

    /**
     * @param  list<string>  $words
     * @param  list<string>  $roots
     */
    private static function matchesRoot(array $words, array $roots): bool
    {
        foreach ($words as $word) {
            foreach ($roots as $root) {
                if (str_contains($word, $root)) {
                    return true;
                }
            }
        }

        return false;
    }

    private static function toSnakeWords(string $name): string
    {
        $out = '';
        $prevLowerOrDigit = false;
        $len = strlen($name);

        for ($i = 0; $i < $len; $i++) {
            $ch = $name[$i];
            $ord = ord($ch);
            $isUpper = $ord >= 65 && $ord <= 90;
            $isLowerOrDigit = ($ord >= 97 && $ord <= 122) || ($ord >= 48 && $ord <= 57);

            if ($isUpper && $prevLowerOrDigit) {
                $out .= '_';
            }

            $prevLowerOrDigit = $isLowerOrDigit;
            $out .= $isUpper ? strtolower($ch) : $ch;
        }

        return $out;
    }

    public static function checkNoTableShortcuts(string $panelId, string $whereTable, Table $table): void
    {
        if ($table->getTabs() !== [] || $table->getExplicitDefaultTab() !== null) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$whereTable}: preset ->tab(..) shortcuts are only supported on top-level resource list tables.",
            );
        }
        if ($table->hasSavedViews()) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$whereTable}: ->savedViews() is only supported on top-level resource list tables.",
            );
        }
    }

    /**
     * Validates a standalone `CustomPage` declaration at boot: mandatory `canAccess`, header actions,
     * widget groups, read-only `PageTable`s, `PageForm`s (mandatory `canSave` when `save` is set),
     * and credential-leakage guards.
     *
     * @param  array<class-string<\Tinoleaf\Resource>, array{
     *     slug: string,
     *     modelClass: class-string<Model>,
     *     table: string,
     *     keyName: string,
     *     softDeletes: bool,
     *     hiddenColumns: list<string>
     * }>  $metaByClass
     * @param  array<class-string<Model>, bool>  $registeredModels
     */
    public static function inspectCustomPage(
        Panel $panel,
        CustomPage $page,
        array $metaByClass,
        array $registeredModels,
    ): void {
        $panelId = $panel->getId();
        $slug = $page->getSlug();
        $wherePage = "custom page `{$slug}`";

        if (trim($page->getTitle()) === '' || mb_strlen($page->getTitle(), 'UTF-8') > 120) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$wherePage}: title must be 1 to 120 characters.",
            );
        }

        if ($page->hasDescription()) {
            $desc = (string) $page->getDescription();
            if (trim($desc) === '' || mb_strlen($desc, 'UTF-8') > 240) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$wherePage}: description(..) must be 1 to 240 characters.",
                );
            }
        }

        if (! $page->hasCanAccess()) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$wherePage}: missing canAccess(..). Every custom page must declare its authorization policy explicitly.",
            );
        }
        PanelChecker::checkCallback($panelId, "{$wherePage} canAccess", $page->getCanAccess());

        if ($page->getNavigationBadgeCallback() !== null) {
            PanelChecker::checkCallback($panelId, "{$wherePage} navigationBadge", $page->getNavigationBadgeCallback());
        }

        $seenActionNames = [];
        foreach ($page->getHeaderActions() as $headerAction) {
            $actionName = $headerAction->getName();
            $whereAction = "{$wherePage} header action `{$actionName}`";
            try {
                $headerAction->validate($wherePage);
            } catch (InvalidArgumentException|LogicException $e) {
                throw PanelConfigurationException::forPanel($panelId, $e->getMessage());
            }

            if (isset($seenActionNames[$actionName])) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$wherePage}: two header actions use the name `{$actionName}`.",
                );
            }
            $seenActionNames[$actionName] = true;

            PanelChecker::checkCallback($panelId, "{$whereAction} canRun", $headerAction->getCanRun());

            /** @var list<Field> $dialogFields */
            $dialogFields = [];
            foreach ($headerAction->getFields() as $dialogField) {
                if ($dialogField instanceof FileUpload || $dialogField instanceof FileUploadField) {
                    $fName = $dialogField instanceof FileUpload ? $dialogField->getName() : $dialogField->name;
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$whereAction}: dialog field `{$fName}` is a `FileUpload`, which an action dialog does not take.",
                    );
                }

                if ($dialogField instanceof Field) {
                    try {
                        $dialogField->validate();
                    } catch (InvalidArgumentException|LogicException $e) {
                        throw PanelConfigurationException::forPanel($panelId, "{$whereAction}: {$e->getMessage()}");
                    }

                    self::checkFieldKeepOnCreateAnother(
                        panelId: $panelId,
                        where: $whereAction,
                        field: $dialogField,
                        hiddenColumns: [],
                        keyName: '',
                        isUserModel: false,
                    );

                    if ($dialogField->getBelongsToMany() !== null) {
                        throw PanelConfigurationException::forPanel(
                            $panelId,
                            "{$whereAction}: dialog field `{$dialogField->getName()}` uses belongsToMany(..), which only works in a resource form.",
                        );
                    }

                    if (self::sensitiveReason($dialogField->getName(), false, false, false) === 'credential or secret') {
                        throw PanelConfigurationException::forPanel(
                            $panelId,
                            "{$whereAction}: dialog field `{$dialogField->getName()}` is blocked because it is sensitive (credential or secret).",
                        );
                    }

                    $rel = $dialogField->getRelationship();
                    if ($rel !== null) {
                        self::checkStandaloneRelationshipTarget($panelId, $whereAction, $rel['target'], $registeredModels);
                    }

                    $dialogFields[] = $dialogField;
                }
            }

            if ($dialogFields !== []) {
                self::checkScopeConditions($panelId, $whereAction, $dialogFields, []);
                self::checkScopeOptionsUsing($panelId, $whereAction, $dialogFields, true);
            }
        }

        $seenBlockIds = [];
        foreach ($page->getBlocks() as $block) {
            $blockId = $block['id'];
            if (! PanelChecker::isValidSlug($blockId)) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$wherePage}: block id `{$blockId}` must use lowercase letters, digits and `-` (1 to 64 characters).",
                );
            }
            if (isset($seenBlockIds[$blockId])) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$wherePage}: two blocks use the id `{$blockId}`; give each block on `{$slug}` a unique id.",
                );
            }
            $seenBlockIds[$blockId] = true;

            if ($block['type'] === 'widgets') {
                $wTitle = $block['title'] ?? null;
                if (($block['titleSet'] ?? false) && $wTitle !== null && (trim($wTitle) === '' || mb_strlen($wTitle, 'UTF-8') > 120)) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$wherePage} widgets block `{$blockId}`: title must be 1 to 120 characters.",
                    );
                }
                if (($block['widgets'] ?? []) === []) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$wherePage} widgets block `{$blockId}`: must include at least one widget.",
                    );
                }

                continue;
            }

            if ($block['type'] === 'table' && isset($block['table'])) {
                self::inspectPageTable($panelId, $wherePage, $block['table'], $metaByClass, $registeredModels);

                continue;
            }

            if ($block['type'] === 'form' && isset($block['form'])) {
                self::inspectPageForm($panelId, $wherePage, $block['form'], $registeredModels);
            }
        }
    }

    /**
     * @param  array<class-string<\Tinoleaf\Resource>, array{
     *     slug: string,
     *     modelClass: class-string<Model>,
     *     table: string,
     *     keyName: string,
     *     softDeletes: bool,
     *     hiddenColumns: list<string>
     * }>  $metaByClass
     * @param  array<class-string<Model>, bool>  $registeredModels
     */
    private static function inspectPageTable(
        string $panelId,
        string $wherePage,
        PageTable $pageTable,
        array $metaByClass,
        array $registeredModels,
    ): void {
        $blockId = $pageTable->getId();
        $where = "{$wherePage} table `{$blockId}`";

        if (trim($pageTable->getTitle()) === '' || mb_strlen($pageTable->getTitle(), 'UTF-8') > 120) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$where}: title must be 1 to 120 characters.",
            );
        }

        if ($pageTable->hasDescription()) {
            $desc = (string) $pageTable->getDescription();
            if (trim($desc) === '' || mb_strlen($desc, 'UTF-8') > 240) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where}: description(..) must be 1 to 240 characters.",
                );
            }
        }

        $resourceClass = $pageTable->getResourceClass();
        if (! class_exists($resourceClass) || ! is_subclass_of($resourceClass, Resource::class) || ! isset($metaByClass[$resourceClass])) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$where}: targets resource `{$resourceClass}`, which is not registered in this panel. Add ->resource({$resourceClass}::class) on the panel first.",
            );
        }

        $meta = $metaByClass[$resourceClass];
        $ownerModelClass = $meta['modelClass'];

        try {
            $table = $pageTable->buildTable();
            $table->validate($where, false);
        } catch (InvalidArgumentException|LogicException $e) {
            throw PanelConfigurationException::forPanel($panelId, $e->getMessage());
        }
        self::checkNoTableShortcuts($panelId, $where, $table);

        if ($table->getColumns() === []) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$where}: table has no column. Add at least one column via ->table(..).",
            );
        }

        // PageTable is strictly read-only in 0.3.0.
        if ($table->getBulkActions() !== []) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$where}: PageTable is read-only and does not allow bulk actions.",
            );
        }
        if ($table->getHeaderActions() !== []) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$where}: PageTable does not allow table header actions; use CustomPage::headerAction(..) instead.",
            );
        }
        if ($table->isReorderable() || $table->getBeforeReorder() !== null) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$where}: PageTable is read-only and does not allow reorderable().",
            );
        }
        if ($table->getCsvExport() !== null || $table->getCsvImport() !== null) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$where}: PageTable does not support CSV export or import; configure CSV on the resource's own list page.",
            );
        }

        $hasInfolist = self::hasDeclaredInfolist($resourceClass) && ! $resourceClass::infolist(Infolist::make())->isEmpty();
        $hasForm = self::hasDeclaredForm($resourceClass);

        foreach ($table->getRowActions() as $rowAction) {
            if (! ($rowAction instanceof BuiltinRowAction)) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where}: PageTable is read-only and allows only viewAction() and editAction(), not custom row actions.",
                );
            }
            if ($rowAction->type === RowActionType::View) {
                if (! $hasInfolist) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$where}: uses viewAction(), but target resource `{$meta['slug']}` has no Infolist.",
                    );
                }

                continue;
            }
            if ($rowAction->type === RowActionType::Edit) {
                if (! $hasForm) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$where}: uses editAction(), but target resource `{$meta['slug']}` has no form.",
                    );
                }

                continue;
            }

            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$where}: PageTable is read-only and allows only viewAction() and editAction(), not `{$rowAction->type->value}`.",
            );
        }

        $resourceForm = $hasForm ? $resourceClass::form(Form::make()) : null;
        self::checkColumns($panelId, $where, $table->getColumns(), $ownerModelClass, $registeredModels);
        self::checkMaskedTable($panelId, $where, $table);
        self::checkNoEditableColumns($panelId, $where, $table->getColumns());
        self::checkSummaryColumns($panelId, $where, $table->getColumns(), $ownerModelClass, $meta['hiddenColumns'], $resourceForm);
        self::checkFilters($panelId, $where, $table->getFilters(), $ownerModelClass, $registeredModels);
        self::checkAdvancedFilters($panelId, $where, $table, $ownerModelClass, $meta['hiddenColumns'], $registeredModels);

        $isUserModel = is_subclass_of($ownerModelClass, Authenticatable::class);
        $uploads = [];
        if ($resourceForm !== null) {
            foreach ($resourceForm->allFields() as $f) {
                if ($f instanceof FileUpload) {
                    $uploads[$f->getName()] = true;
                }
            }
        }

        foreach ($table->getColumns() as $column) {
            $colName = $column instanceof Column
                ? $column->column()
                : (($column instanceof SchemaColumn && property_exists($column, 'name') && is_string($column->name)) ? $column->name : '');
            if ($colName !== '') {
                $isHidden = in_array($colName, $meta['hiddenColumns'], true);
                $why = self::sensitiveReason($colName, $isHidden, false, $isUserModel);
                if ($isHidden || $why === 'credential or secret') {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$where}: column `{$colName}` is blocked because it exposes a sensitive credential or hidden model attribute.",
                    );
                }
            }

            if ($column instanceof TextColumn && $column->getDescriptionColumn() !== null) {
                $descCol = $column->getDescriptionColumn();
                $isDescHidden = in_array($descCol, $meta['hiddenColumns'], true);
                $descWhy = self::sensitiveReason($descCol, $isDescHidden, false, $isUserModel);
                if ($isDescHidden || $descWhy === 'credential or secret') {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$where}: column `{$colName}` description `{$descCol}` is blocked because it exposes a sensitive credential or hidden model attribute.",
                    );
                }
            }

            if ($column instanceof ImageColumn || $column instanceof SchemaImageColumn) {
                $imgName = $column instanceof ImageColumn ? $column->name() : $column->name;
                if (! isset($uploads[$imgName])) {
                    throw PanelConfigurationException::forPanel(
                        $panelId,
                        "{$where}: image column `{$imgName}` requires a `FileUpload` field `{$imgName}` on resource `{$meta['slug']}`.",
                    );
                }
            }
        }
    }

    /**
     * @param  array<class-string<Model>, bool>  $registeredModels
     */
    private static function inspectPageForm(
        string $panelId,
        string $wherePage,
        PageForm $pageForm,
        array $registeredModels,
    ): void {
        $blockId = $pageForm->getId();
        $where = "{$wherePage} form `{$blockId}`";

        if (trim($pageForm->getTitle()) === '' || mb_strlen($pageForm->getTitle(), 'UTF-8') > 120) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$where}: title must be 1 to 120 characters.",
            );
        }

        if ($pageForm->hasDescription()) {
            $desc = (string) $pageForm->getDescription();
            if (trim($desc) === '' || mb_strlen($desc, 'UTF-8') > 240) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where}: description(..) must be 1 to 240 characters.",
                );
            }
        }

        if ($pageForm->hasSubmitLabel()) {
            $submit = (string) $pageForm->getSubmitLabel();
            if (trim($submit) === '' || mb_strlen($submit, 'UTF-8') > 60) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where}: submitLabel(..) must be 1 to 60 characters.",
                );
            }
        }

        if ($pageForm->hasSave() && ! $pageForm->hasCanSave()) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$where}: save(..) configured without canSave(..). Every writable PageForm must declare its authorization policy explicitly.",
            );
        }

        if ($pageForm->hasCanSave()) {
            PanelChecker::checkCallback($panelId, "{$where} canSave", $pageForm->getCanSave());
        }

        try {
            $form = $pageForm->buildForm();
        } catch (InvalidArgumentException|LogicException $e) {
            throw PanelConfigurationException::forPanel($panelId, "{$where}: {$e->getMessage()}");
        }

        if ($form->isEmpty()) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$where}: has no field. Add at least one field via ->form(..).",
            );
        }

        try {
            $form->toSchema();
        } catch (InvalidArgumentException|LogicException $e) {
            throw PanelConfigurationException::forPanel($panelId, "{$where}: {$e->getMessage()}");
        }

        $fields = $form->allFields();
        self::checkStandaloneFormFields($panelId, $where, $fields, $registeredModels);
        self::checkScopeConditions($panelId, $where, $fields, []);
        self::checkScopeOptionsUsing($panelId, $where, $fields, true);
    }

    /**
     * @param  list<Field>  $fields
     * @param  array<class-string<Model>, bool>  $registeredModels
     */
    private static function checkStandaloneFormFields(
        string $panelId,
        string $where,
        array $fields,
        array $registeredModels,
    ): void {
        $seen = [];
        foreach ($fields as $field) {
            $name = $field->getName();
            if ($name === '_expected_version') {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where}: field `_expected_version` is reserved for optimistic concurrency checks (`Resource::\$conflictCheck`). Rename this field.",
                );
            }
            if (! self::isValidFieldName($name)) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where}: field `{$name}` is not a valid field name.",
                );
            }
            if (isset($seen[$name])) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where}: duplicate field `{$name}`.",
                );
            }
            $seen[$name] = true;

            try {
                $field->validate();
            } catch (InvalidArgumentException|LogicException $e) {
                throw PanelConfigurationException::forPanel($panelId, "{$where}: {$e->getMessage()}");
            }

            self::checkFieldKeepOnCreateAnother(
                panelId: $panelId,
                where: $where,
                field: $field,
                hiddenColumns: [],
                keyName: '',
                isUserModel: false,
            );

            if ($field instanceof FileUpload) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where}: field `{$name}` is a `FileUpload`, which is only supported on resource forms.",
                );
            }

            if ($field->getBelongsToMany() !== null) {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where}: field `{$name}` uses belongsToMany(..), which requires a resource join table.",
                );
            }

            if (self::sensitiveReason($name, false, false, false) === 'credential or secret') {
                throw PanelConfigurationException::forPanel(
                    $panelId,
                    "{$where}: field `{$name}` is blocked because it is sensitive (credential or secret).",
                );
            }

            $rel = $field->getRelationship();
            if ($rel !== null) {
                self::checkStandaloneRelationshipTarget($panelId, $where, $rel['target'], $registeredModels);
            }

            if ($field instanceof Repeater) {
                self::checkStandaloneFormFields($panelId, "{$where} repeater `{$name}`", $field->getFields(), $registeredModels);
                self::checkRepeaterScopes($panelId, "{$where} repeater `{$name}`", $field, true);
            }
        }
    }

    /**
     * @param  array<class-string<Model>, bool>  $registeredModels
     */
    private static function checkStandaloneRelationshipTarget(
        string $panelId,
        string $where,
        string $target,
        array $registeredModels,
    ): void {
        if (! class_exists($target) || ! is_subclass_of($target, Model::class)) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$where} uses relationship target `{$target}`, which must be an Eloquent `Model` class-string on a standalone form or action.",
            );
        }

        if (! isset($registeredModels[$target])) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$where} uses a relationship to `{$target}`, but the panel has no resource for `{$target}`. Add one with ->resource(..): its query() and policies decide which records the relationship may show.",
            );
        }
    }

    /**
     * @param  list<string>  $hiddenColumns
     */
    private static function checkFieldKeepOnCreateAnother(
        string $panelId,
        string $where,
        Field $field,
        array $hiddenColumns,
        string $keyName,
        bool $isUserModel,
    ): void {
        if (! $field->shouldKeepOnCreateAnother()) {
            return;
        }

        $name = $field->getName();
        $isHidden = in_array($name, $hiddenColumns, true);
        $isKey = $keyName !== '' && $name === $keyName;
        if ($field instanceof FileUpload || self::sensitiveReason($name, $isHidden, $isKey, $isUserModel) !== null) {
            throw PanelConfigurationException::forPanel(
                $panelId,
                "{$where}: Field `{$name}` cannot use keep_on_create_another().",
            );
        }
    }
}
