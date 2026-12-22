<?php

declare(strict_types=1);

namespace Tinoleaf\Console\Support;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\Relation;
use Illuminate\Support\Facades\Schema;
use Tinoleaf\Check\ResourceInspector;
use Tinoleaf\Forms\Components\Field;
use Tinoleaf\Forms\Form;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Panel;
use Tinoleaf\Relations\BelongsToManyRelation;
use Tinoleaf\Relations\HasManyRelation;
use Tinoleaf\Schema\Column as SchemaColumn;
use Tinoleaf\Schema\Filter as SchemaFilter;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Tables\Columns\Column;
use Tinoleaf\Tables\Filters\Filter;
use Tinoleaf\Tables\Filters\SelectFilter;
use Tinoleaf\Tables\Table;
use Tinoleaf\Widgets\TableWidget;

/**
 * Database-backed schema validator for `tinoleaf:check`: verifies that every table, column,
 * relationship target, and pivot table referenced by a panel's resources and table widgets
 * exists in the live database via `Schema::getColumns`.
 */
final class SchemaChecker
{
    /** @var array<string, array<string, string>|null> */
    private array $tableColumnsCache = [];

    /** @var list<string> */
    private array $errors = [];

    private function __construct(
        private readonly Panel $panel,
    ) {}

    /** @return list<string> */
    public static function checkPanel(Panel $panel): array
    {
        $checker = new self($panel);
        $checker->run();

        return array_values(array_unique($checker->errors));
    }

    private function run(): void
    {
        foreach ($this->panel->getResources() as $resourceClass) {
            $this->checkResource($resourceClass);
        }

        foreach ($this->panel->getWidgets() as $widget) {
            if ($widget instanceof TableWidget) {
                $this->checkTableWidget($widget);
            }
        }
    }

    /** @param  class-string<\Tinoleaf\Resource>  $resourceClass */
    private function checkResource(string $resourceClass): void
    {
        $slug = $resourceClass::slug();
        $modelClass = $resourceClass::modelClass();
        /** @var Model $model */
        $model = new $modelClass;
        $tableName = $model->getTable();
        $connection = $model->getConnectionName();

        $columns = $this->columnsOf($connection, $tableName);
        if ($columns === null) {
            $this->addError(
                vi: "Panel `{$this->panel->getId()}`, resource `{$slug}`: bảng `{$tableName}` không tồn tại trong cơ sở dữ liệu.",
                en: "Panel `{$this->panel->getId()}`, resource `{$slug}`: table `{$tableName}` does not exist in the database.",
            );

            return;
        }

        $primaryKey = $model->getKeyName();
        $this->assertColumnExists(
            $columns,
            $slug,
            $tableName,
            $primaryKey,
            viContext: 'khoá chính',
            enContext: 'primary key',
        );

        $softDeleteCol = $resourceClass::softDeleteColumn();
        if ($softDeleteCol !== null) {
            $this->assertColumnExists(
                $columns,
                $slug,
                $tableName,
                $softDeleteCol,
                viContext: 'cột xoá mềm',
                enContext: 'soft-delete column',
            );
        }

        $tableBuilder = $resourceClass::table(Table::make());
        $this->checkTable($tableBuilder, $slug, $model, $tableName, $columns, viPrefix: '', enPrefix: '');

        if (ResourceInspector::hasDeclaredForm($resourceClass)) {
            $this->checkForm($resourceClass::form(Form::make()), $slug, $model, $tableName, $columns, viPrefix: '', enPrefix: '');
        }

        if (ResourceInspector::hasDeclaredInfolist($resourceClass)) {
            $this->checkInfolist($resourceClass::infolist(Infolist::make()), $slug, $model, $tableName, $columns);
        }

        foreach ($resourceClass::globallySearchableColumns() as $searchCol) {
            $this->assertColumnExists(
                $columns,
                $slug,
                $tableName,
                $searchCol,
                viContext: 'tìm kiếm toàn cục',
                enContext: 'global search',
            );
        }

        $this->checkActionDialogRelationships($tableBuilder, $resourceClass, $slug, $model);
        $this->checkRelations($resourceClass, $slug, $model);
    }

    /** @param  array<string, string>  $columns */
    private function checkTable(
        Table $table,
        string $slug,
        Model $ownerModel,
        string $tableName,
        array $columns,
        string $viPrefix,
        string $enPrefix,
    ): void {
        $viTable = $viPrefix === '' ? 'bảng' : "{$viPrefix} (bảng)";
        $enTable = $enPrefix === '' ? 'table' : "{$enPrefix} (table)";

        foreach ($table->getColumns() as $column) {
            if ($column instanceof Column) {
                $this->assertColumnExists($columns, $slug, $tableName, $column->column(), $viTable, $enTable);
                if (ResourceInspector::extractColumnSummaries($column) !== []) {
                    $this->assertColumnIsNumeric($columns, $slug, $tableName, $column->column(), $viTable, $enTable);
                }

                $desc = $column->getDescriptionColumn();
                if ($desc !== null) {
                    $this->assertColumnExists($columns, $slug, $tableName, $desc, $viTable, $enTable);
                }

                $relSpec = $column->getRelationship();
                if ($relSpec !== null) {
                    $this->checkRelationshipTarget($slug, $ownerModel, $column->column(), $relSpec->target, $relSpec->titleColumn);
                }

                continue;
            }

            if ($column instanceof SchemaColumn) {
                $colName = self::schemaName($column);
                if ($colName !== null && ! str_contains($colName, '.')) {
                    $this->assertColumnExists($columns, $slug, $tableName, $colName, $viTable, $enTable);
                    if (ResourceInspector::extractColumnSummaries($column) !== []) {
                        $this->assertColumnIsNumeric($columns, $slug, $tableName, $colName, $viTable, $enTable);
                    }
                }
            }
        }

        $viFilter = $viPrefix === '' ? 'bộ lọc' : "{$viPrefix} (bộ lọc)";
        $enFilter = $enPrefix === '' ? 'filter' : "{$enPrefix} (filter)";

        foreach ($table->getFilters() as $filter) {
            if ($filter instanceof Filter) {
                $this->assertColumnExists($columns, $slug, $tableName, $filter->getName(), $viFilter, $enFilter);

                if ($filter instanceof SelectFilter && $filter->hasRelationship()) {
                    $this->checkRelationshipTarget(
                        $slug,
                        $ownerModel,
                        $filter->getName(),
                        (string) $filter->getRelationshipTarget(),
                        (string) ($filter->getRelationshipTitleColumn() ?? 'name'),
                    );
                }

                continue;
            }

            $filterName = self::schemaName($filter);
            if ($filterName !== null) {
                $this->assertColumnExists($columns, $slug, $tableName, $filterName, $viFilter, $enFilter);
            }
        }

        $defaultSort = $table->getDefaultSortColumn();
        if ($defaultSort !== null) {
            $dbDefaultSort = $defaultSort;
            foreach ($table->getColumns() as $col) {
                if ($col instanceof Column && $col->getRelationship() !== null && $col->name() === $defaultSort) {
                    $dbDefaultSort = $col->column();
                    break;
                }
            }
            $viSort = $viPrefix === '' ? 'defaultSort' : "{$viPrefix} (defaultSort)";
            $enSort = $enPrefix === '' ? 'defaultSort' : "{$enPrefix} (defaultSort)";
            $this->assertColumnExists($columns, $slug, $tableName, $dbDefaultSort, $viSort, $enSort);
        }

        $reorderCol = $table->getReorderColumn();
        if ($reorderCol !== null) {
            $viReorder = $viPrefix === '' ? 'reorderable' : "{$viPrefix} (reorderable)";
            $enReorder = $enPrefix === '' ? 'reorderable' : "{$enPrefix} (reorderable)";
            $this->assertColumnExists($columns, $slug, $tableName, $reorderCol, $viReorder, $enReorder);
        }
    }

    /** @param  array<string, string>  $columns */
    private function checkForm(
        Form $form,
        string $slug,
        Model $ownerModel,
        string $tableName,
        array $columns,
        string $viPrefix,
        string $enPrefix,
    ): void {
        $viCtx = $viPrefix === '' ? 'form' : "{$viPrefix} (form)";
        $enCtx = $enPrefix === '' ? 'form' : "{$enPrefix} (form)";

        foreach ($form->allFields() as $field) {
            $btm = $field->getBelongsToMany();
            if ($btm !== null) {
                $this->checkBelongsToMany($slug, $ownerModel, $field->getName(), $btm['relation'], $btm['titleColumn']);

                continue;
            }

            $name = $field->getName();
            $rootColumn = str_contains($name, '.') ? explode('.', $name, 2)[0] : $name;
            $this->assertColumnExists($columns, $slug, $tableName, $rootColumn, $viCtx, $enCtx);

            $rel = $field->getRelationship();
            if ($rel !== null) {
                $this->checkRelationshipTarget($slug, $ownerModel, $name, $rel['target'], $rel['titleColumn']);
            }
        }
    }

    /** @param  array<string, string>  $columns */
    private function checkInfolist(
        Infolist $infolist,
        string $slug,
        Model $ownerModel,
        string $tableName,
        array $columns,
    ): void {
        foreach ($infolist->allEntries() as $entry) {
            $this->assertColumnExists($columns, $slug, $tableName, $entry->column(), 'infolist', 'infolist');

            $relSpec = $entry->getRelationship();
            if ($relSpec !== null) {
                $this->checkRelationshipTarget($slug, $ownerModel, $entry->column(), $relSpec->target, $relSpec->titleColumn);
            }
        }
    }

    /** @param  class-string<\Tinoleaf\Resource>  $resourceClass */
    private function checkActionDialogRelationships(
        Table $table,
        string $resourceClass,
        string $slug,
        Model $ownerModel,
    ): void {
        $actions = [
            ...$table->getCustomRowActions(),
            ...$table->getCustomBulkActions(),
            ...$table->getHeaderActions(),
            ...$resourceClass::headerActions(),
        ];

        foreach ($actions as $action) {
            foreach ($action->getFields() as $dialogField) {
                if (! ($dialogField instanceof Field)) {
                    continue;
                }
                $rel = $dialogField->getRelationship();
                if ($rel !== null) {
                    $label = "action `{$action->getName()}` / `{$dialogField->getName()}`";
                    $this->checkRelationshipTarget($slug, $ownerModel, $label, $rel['target'], $rel['titleColumn']);
                }
            }
        }
    }

    /** @param  class-string<\Tinoleaf\Resource>  $resourceClass */
    private function checkRelations(string $resourceClass, string $slug, Model $parentModel): void
    {
        foreach ($resourceClass::relations() as $relation) {
            $relName = $relation->getName();
            /** @var class-string<\Tinoleaf\Resource> $childResourceClass */
            $childResourceClass = $relation->getChildResourceClass();
            $childModelClass = $childResourceClass::modelClass();
            /** @var Model $childModel */
            $childModel = new $childModelClass;
            $childTable = $childModel->getTable();
            $childConn = $childModel->getConnectionName();

            if ($relation instanceof BelongsToManyRelation) {
                $this->checkBelongsToMany(
                    $slug,
                    $parentModel,
                    $relName,
                    $relation->getEloquentRelation(),
                    $relation->getTitleColumn(),
                );
            }

            $childColumns = $this->columnsOf($childConn, $childTable);
            if ($childColumns === null) {
                $this->addError(
                    vi: "Panel `{$this->panel->getId()}`, resource `{$slug}` (quan hệ `{$relName}`): bảng quan hệ `{$childTable}` không tồn tại trong cơ sở dữ liệu.",
                    en: "Panel `{$this->panel->getId()}`, resource `{$slug}` (relation `{$relName}`): related table `{$childTable}` does not exist in the database.",
                );

                continue;
            }

            $viPrefix = "quan hệ `{$relName}`";
            $enPrefix = "relation `{$relName}`";

            if ($relation instanceof HasManyRelation) {
                $this->assertColumnExists(
                    $childColumns,
                    $slug,
                    $childTable,
                    $relation->getForeignKey(),
                    viContext: "{$viPrefix} (khoá ngoại)",
                    enContext: "{$enPrefix} (foreign key)",
                );
            }

            $relTable = $relation->buildTable($childResourceClass::table(Table::make()));
            $this->checkTable($relTable, $slug, $childModel, $childTable, $childColumns, $viPrefix, $enPrefix);

            if ($relation instanceof HasManyRelation) {
                $formBuilder = $relation->getFormBuilder();
                if ($formBuilder !== null) {
                    $relForm = ($formBuilder)(Form::make());
                    if ($relForm instanceof Form) {
                        $this->checkForm($relForm, $slug, $childModel, $childTable, $childColumns, $viPrefix, $enPrefix);
                    }
                }
            }
        }
    }

    private function checkTableWidget(TableWidget $widget): void
    {
        $widgetId = $widget->getId();
        /** @var class-string<\Tinoleaf\Resource> $resClass */
        $resClass = $widget->getResourceClass();
        $slug = $resClass::slug();
        $modelClass = $resClass::modelClass();
        /** @var Model $model */
        $model = new $modelClass;
        $tableName = $model->getTable();
        $columns = $this->columnsOf($model->getConnectionName(), $tableName);

        if ($columns === null) {
            $this->addError(
                vi: "Panel `{$this->panel->getId()}`, widget `{$widgetId}` (resource `{$slug}`): bảng `{$tableName}` không tồn tại trong cơ sở dữ liệu.",
                en: "Panel `{$this->panel->getId()}`, widget `{$widgetId}` (resource `{$slug}`): table `{$tableName}` does not exist in the database.",
            );

            return;
        }

        $viCtx = "widget `{$widgetId}`";
        $enCtx = "widget `{$widgetId}`";

        foreach ($widget->getColumns() as $column) {
            if ($column instanceof Column) {
                $this->assertColumnExists($columns, $slug, $tableName, $column->column(), $viCtx, $enCtx);

                $desc = $column->getDescriptionColumn();
                if ($desc !== null) {
                    $this->assertColumnExists($columns, $slug, $tableName, $desc, $viCtx, $enCtx);
                }

                $relSpec = $column->getRelationship();
                if ($relSpec !== null) {
                    $this->checkRelationshipTarget($slug, $model, $column->column(), $relSpec->target, $relSpec->titleColumn);
                }

                continue;
            }

            if ($column instanceof SchemaColumn) {
                $colName = self::schemaName($column);
                if ($colName !== null && ! str_contains($colName, '.')) {
                    $this->assertColumnExists($columns, $slug, $tableName, $colName, $viCtx, $enCtx);
                }
            }
        }
    }

    private function checkRelationshipTarget(
        string $slug,
        Model $ownerModel,
        string $fieldLabel,
        string $target,
        string $titleColumn,
    ): void {
        $ownerKey = null;

        if (class_exists($target) && is_subclass_of($target, Model::class)) {
            /** @var Model $relatedModel */
            $relatedModel = new $target;
            $ownerKey = $relatedModel->getKeyName();
        } else {
            $rel = $ownerModel->{$target}();
            if (! ($rel instanceof Relation)) {
                return;
            }
            $relatedModel = $rel->getRelated();
            $ownerKey = $rel instanceof BelongsTo
                ? $rel->getOwnerKeyName()
                : $relatedModel->getKeyName();
        }

        $relatedTable = $relatedModel->getTable();
        $relatedColumns = $this->columnsOf($relatedModel->getConnectionName(), $relatedTable);

        if ($relatedColumns === null) {
            $this->addError(
                vi: "Panel `{$this->panel->getId()}`, resource `{$slug}` (quan hệ `{$fieldLabel}`): bảng quan hệ `{$relatedTable}` không tồn tại trong cơ sở dữ liệu.",
                en: "Panel `{$this->panel->getId()}`, resource `{$slug}` (relationship `{$fieldLabel}`): related table `{$relatedTable}` does not exist in the database.",
            );

            return;
        }

        if (! isset($relatedColumns[$titleColumn])) {
            $this->addError(
                vi: "Panel `{$this->panel->getId()}`, resource `{$slug}` (quan hệ `{$fieldLabel}`, bảng `{$relatedTable}`): không có cột `{$titleColumn}`.",
                en: "Panel `{$this->panel->getId()}`, resource `{$slug}` (relationship `{$fieldLabel}`, table `{$relatedTable}`): column `{$titleColumn}` does not exist.",
            );
        }

        if ($ownerKey !== '' && ! isset($relatedColumns[$ownerKey])) {
            $this->addError(
                vi: "Panel `{$this->panel->getId()}`, resource `{$slug}` (quan hệ `{$fieldLabel}`, bảng `{$relatedTable}`): không có cột khoá `{$ownerKey}`.",
                en: "Panel `{$this->panel->getId()}`, resource `{$slug}` (relationship `{$fieldLabel}`, table `{$relatedTable}`): key column `{$ownerKey}` does not exist.",
            );
        }
    }

    private function checkBelongsToMany(
        string $slug,
        Model $ownerModel,
        string $fieldOrRelName,
        string $eloquentRelation,
        string $titleColumn,
    ): void {
        $rel = $ownerModel->{$eloquentRelation}();
        if (! ($rel instanceof BelongsToMany)) {
            return;
        }

        $pivotTable = $rel->getTable();
        $pivotConn = $ownerModel->getConnectionName();
        $pivotColumns = $this->columnsOf($pivotConn, $pivotTable);

        if ($pivotColumns === null) {
            $this->addError(
                vi: "Panel `{$this->panel->getId()}`, resource `{$slug}` (quan hệ `{$fieldOrRelName}`): bảng trung gian `{$pivotTable}` không tồn tại trong cơ sở dữ liệu.",
                en: "Panel `{$this->panel->getId()}`, resource `{$slug}` (relation `{$fieldOrRelName}`): pivot table `{$pivotTable}` does not exist in the database.",
            );
        } else {
            foreach ([$rel->getForeignPivotKeyName(), $rel->getRelatedPivotKeyName()] as $pivotCol) {
                if (! isset($pivotColumns[$pivotCol])) {
                    $this->addError(
                        vi: "Panel `{$this->panel->getId()}`, resource `{$slug}` (quan hệ `{$fieldOrRelName}`, bảng trung gian `{$pivotTable}`): không có cột `{$pivotCol}`.",
                        en: "Panel `{$this->panel->getId()}`, resource `{$slug}` (relation `{$fieldOrRelName}`, pivot table `{$pivotTable}`): column `{$pivotCol}` does not exist.",
                    );
                }
            }
        }

        $relatedModel = $rel->getRelated();
        $relatedTable = $relatedModel->getTable();
        $relatedColumns = $this->columnsOf($relatedModel->getConnectionName(), $relatedTable);

        if ($relatedColumns === null) {
            $this->addError(
                vi: "Panel `{$this->panel->getId()}`, resource `{$slug}` (quan hệ `{$fieldOrRelName}`): bảng quan hệ `{$relatedTable}` không tồn tại trong cơ sở dữ liệu.",
                en: "Panel `{$this->panel->getId()}`, resource `{$slug}` (relation `{$fieldOrRelName}`): related table `{$relatedTable}` does not exist in the database.",
            );

            return;
        }

        if (! isset($relatedColumns[$titleColumn])) {
            $this->addError(
                vi: "Panel `{$this->panel->getId()}`, resource `{$slug}` (quan hệ `{$fieldOrRelName}`, bảng `{$relatedTable}`): không có cột `{$titleColumn}`.",
                en: "Panel `{$this->panel->getId()}`, resource `{$slug}` (relation `{$fieldOrRelName}`, table `{$relatedTable}`): column `{$titleColumn}` does not exist.",
            );
        }

        $relatedKey = $rel->getRelatedKeyName();
        if (! isset($relatedColumns[$relatedKey])) {
            $this->addError(
                vi: "Panel `{$this->panel->getId()}`, resource `{$slug}` (quan hệ `{$fieldOrRelName}`, bảng `{$relatedTable}`): không có cột khoá `{$relatedKey}`.",
                en: "Panel `{$this->panel->getId()}`, resource `{$slug}` (relation `{$fieldOrRelName}`, table `{$relatedTable}`): key column `{$relatedKey}` does not exist.",
            );
        }
    }

    /** @param  array<string, string>  $columns */
    private function assertColumnExists(
        array $columns,
        string $slug,
        string $tableName,
        string $columnName,
        string $viContext,
        string $enContext,
    ): void {
        if (isset($columns[$columnName])) {
            return;
        }

        $this->addError(
            vi: "Panel `{$this->panel->getId()}`, resource `{$slug}` (bảng `{$tableName}`): không có cột `{$columnName}` (khai báo ở {$viContext}).",
            en: "Panel `{$this->panel->getId()}`, resource `{$slug}` (table `{$tableName}`): column `{$columnName}` does not exist (declared in {$enContext}).",
        );
    }

    /** @param  array<string, string>  $columns */
    private function assertColumnIsNumeric(
        array $columns,
        string $slug,
        string $tableName,
        string $columnName,
        string $viContext,
        string $enContext,
    ): void {
        if (! isset($columns[$columnName])) {
            return;
        }
        $typeName = strtolower($columns[$columnName]);
        foreach (['int', 'decimal', 'numeric', 'float', 'double', 'real', 'number'] as $needle) {
            if (str_contains($typeName, $needle)) {
                return;
            }
        }

        $this->addError(
            vi: "Panel `{$this->panel->getId()}`, resource `{$slug}` (bảng `{$tableName}`): cột tổng hợp `{$columnName}` có kiểu CSDL `{$columns[$columnName]}` không phải kiểu số (khai báo ở {$viContext}).",
            en: "Panel `{$this->panel->getId()}`, resource `{$slug}` (table `{$tableName}`): summary column `{$columnName}` has non-numeric database type `{$columns[$columnName]}` (declared in {$enContext}).",
        );
    }

    /** @return array<string, string>|null */
    private function columnsOf(?string $connection, string $table): ?array
    {
        $cacheKey = ($connection ?? '')."\0".$table;
        if (array_key_exists($cacheKey, $this->tableColumnsCache)) {
            return $this->tableColumnsCache[$cacheKey];
        }

        $schema = Schema::connection($connection);
        if (! $schema->hasTable($table)) {
            $this->tableColumnsCache[$cacheKey] = null;

            return null;
        }

        $set = [];
        foreach ($schema->getColumns($table) as $col) {
            $set[$col['name']] = $col['type_name'] !== '' ? $col['type_name'] : $col['type'];
        }

        $this->tableColumnsCache[$cacheKey] = $set;

        return $set;
    }

    private static function schemaName(SchemaColumn|SchemaFilter $node): ?string
    {
        $vars = get_object_vars($node);
        $name = $vars['name'] ?? null;

        return is_string($name) && $name !== '' ? $name : null;
    }

    private function addError(string $vi, string $en): void
    {
        $this->errors[] = $this->panel->getLocale() === Locale::En ? $en : $vi;
    }
}
