<?php

declare(strict_types=1);

namespace Tinoleaf\Database;

use Closure;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;
use Tinoleaf\Panel;
use Tinoleaf\Schema\Choice;
use Tinoleaf\Schema\Column as SchemaColumn;
use Tinoleaf\Schema\DateRangeFilter as SchemaDateRangeFilter;
use Tinoleaf\Schema\SelectFilter as SchemaSelectFilter;
use Tinoleaf\Schema\TernaryFilter as SchemaTernaryFilter;
use Tinoleaf\Schema\TextColumn as SchemaTextColumn;
use Tinoleaf\Search\Search;
use Tinoleaf\Support\I18n;
use Tinoleaf\Support\KeyParser;
use Tinoleaf\Support\ValidationText;
use Tinoleaf\Tables\Columns\Column;
use Tinoleaf\Tables\Filters\DateRangeFilter;
use Tinoleaf\Tables\Filters\Filter;
use Tinoleaf\Tables\Filters\FilterQueryEvaluator;
use Tinoleaf\Tables\Filters\SelectFilter;
use Tinoleaf\Tables\Filters\TernaryFilter;
use Tinoleaf\Tables\Table;

/**
 * Builds the scoped, filtered, searched, and sorted Eloquent query shared by `GET _rows`,
 * `GET _relations/.../_rows`, and `GET _export` (`http-contract.md` §5, matching `go/resource_rows.go`).
 */
final class ListQueryBuilder
{
    public const int MAX_QUERY_CHARS = 100;

    /**
     * Resolves the effective page size: `10`, `25`, `50`, or `100` when requested, else the table's
     * configured `per_page`, else `25`.
     */
    public static function pageSize(mixed $requested, ?int $tablePerPage = null): int
    {
        if (is_int($requested) && in_array($requested, Table::ALLOWED_PER_PAGE, true)) {
            return $requested;
        }
        if (is_string($requested) && preg_match('/\A[1-9][0-9]*\z/', $requested) === 1) {
            $parsed = (int) $requested;
            if (in_array($parsed, Table::ALLOWED_PER_PAGE, true)) {
                return $parsed;
            }
        }
        if ($tablePerPage !== null && in_array($tablePerPage, Table::ALLOWED_PER_PAGE, true)) {
            return $tablePerPage;
        }

        return Table::DEFAULT_PER_PAGE;
    }

    /**
     * Builds the `Builder` for `$resourceClass` narrowed by `trashed`, optional `$narrow`, `q` (via
     * `Tinoleaf\Search\Search::apply`), `filter[name]`, and `sort`/`dir`. Returns a `422` `ValidationError`
     * `Response` when any query parameter violates the HTTP contract.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @return Builder<Model>|Response
     */
    public static function build(
        Request $request,
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        ?Table $table = null,
        ?Closure $narrow = null,
    ): Builder|Response {
        $locale = $panel->getLocale();
        $resolvedTable = $table ?? $resourceClass::table(Table::make());
        $hasSoftDeletes = $resourceClass::softDeleteColumn() !== null;
        /** @var array<string, list<string>> $errors */
        $errors = [];

        $rawTrashed = $request->query('trashed');
        $scope = RecordScope::SCOPE_LIVE;
        if ($rawTrashed === null || $rawTrashed === '' || $rawTrashed === 'without') {
            $scope = RecordScope::SCOPE_LIVE;
        } elseif ($rawTrashed === 'with' && $hasSoftDeletes) {
            $scope = RecordScope::SCOPE_ANY;
        } elseif ($rawTrashed === 'only' && $hasSoftDeletes) {
            $scope = RecordScope::SCOPE_TRASH;
        } else {
            $errors['trashed'][] = I18n::get('unknown_trashed', $locale);
        }

        $query = RecordScope::query($resourceClass, $user, $scope);
        if ($narrow !== null) {
            $narrowed = ($narrow)($query);
            if ($narrowed instanceof Builder) {
                $query = $narrowed;
            }
        }

        // Preset shortcut tab (`?tab=<slug>`, or `default_tab` when omitted).
        $rawTab = $request->query('tab');
        if ($rawTab !== null && $rawTab !== '') {
            if (! is_string($rawTab)) {
                $errors['tab'][] = I18n::get('unknown_tab', $locale);
            } else {
                $matchedTab = $resolvedTable->findTab($rawTab);
                if ($matchedTab === null) {
                    $errors['tab'][] = I18n::get('unknown_tab', $locale);
                } elseif (! $matchedTab->isAll() && $matchedTab->getQuery() !== null) {
                    RecordScope::narrow($query, $matchedTab->getQuery(), $user);
                }
            }
        } else {
            $defSlug = $resolvedTable->resolvedDefaultTab();
            if ($defSlug !== null) {
                $defTab = $resolvedTable->findTab($defSlug);
                if ($defTab !== null && ! $defTab->isAll() && $defTab->getQuery() !== null) {
                    RecordScope::narrow($query, $defTab->getQuery(), $user);
                }
            }
        }

        $model = $query->getModel();
        $modelClass = $model::class;

        // Search (`q` <= 100 Unicode characters, accent-insensitive via Search + scoped belongs_to subqueries).
        $rawQ = $request->query('q');
        if ($rawQ !== null && ! is_string($rawQ)) {
            $errors['q'][] = I18n::get('search_too_long', $locale);
        } else {
            $q = (string) ($rawQ ?? '');
            if (mb_strlen($q, 'UTF-8') > self::MAX_QUERY_CHARS) {
                $errors['q'][] = I18n::get('search_too_long', $locale);
            } else {
                self::applySearch($query, $panel, $user, $model, $modelClass, $resolvedTable, $q);
            }
        }

        // Filters (`filter[name]=` empty string/null skips filtering; undeclared or malformed -> 422).
        $rawFilters = $request->query('filter');
        if ($rawFilters !== null) {
            if (! is_array($rawFilters)) {
                $errors['filter'][] = I18n::get('unknown_filter', $locale);
            } else {
                foreach ($rawFilters as $name => $rawVal) {
                    $filterName = (string) $name;
                    if ($rawVal === null || $rawVal === '') {
                        continue;
                    }
                    if (! is_string($rawVal) && ! is_int($rawVal) && ! is_float($rawVal)) {
                        $errors['filter.'.$filterName][] = I18n::get('unknown_filter', $locale);

                        continue;
                    }

                    $dateRangeFilter = self::findDateRangeFilter($resolvedTable, $filterName);
                    if ($dateRangeFilter !== null) {
                        $ok = FilterQueryEvaluator::applyDateRangeFilter(
                            $query,
                            $model,
                            $resolvedTable,
                            $dateRangeFilter,
                            (string) $rawVal,
                            $panel->getTimezone(),
                        );
                        if (! $ok) {
                            $errors['filter.'.$filterName][] = I18n::get('unknown_filter', $locale);
                        }

                        continue;
                    }

                    [$matched, $parsedVal] = self::parseFilterValue(
                        $resolvedTable,
                        $model,
                        $modelClass,
                        $filterName,
                        (string) $rawVal,
                    );
                    if (! $matched) {
                        $errors['filter.'.$filterName][] = I18n::get('unknown_filter', $locale);

                        continue;
                    }

                    $query->where($model->qualifyColumn($filterName), '=', $parsedVal);
                }
            }
        }

        // Sentence-based advanced filter rules (`?rules=<JSON>`).
        $rulesOk = FilterQueryEvaluator::applyRules(
            $query,
            $panel,
            $user,
            $model,
            $modelClass,
            $resolvedTable,
            $request,
            $panel->getTimezone(),
        );
        if (! $rulesOk) {
            $errors['rules'][] = I18n::get('invalid_filter_rules', $locale);
        }

        // Sort & direction.
        $rawDir = $request->query('dir');
        $direction = 'asc';
        if ($rawDir === null || $rawDir === '' || $rawDir === 'asc') {
            $direction = 'asc';
        } elseif ($rawDir === 'desc') {
            $direction = 'desc';
        } else {
            $errors['dir'][] = I18n::get('unknown_direction', $locale);
        }

        $keyColumn = $model->getKeyName();
        $sortColumn = $keyColumn;
        /** @var ?Column $relSortColumn */
        $relSortColumn = null;
        $rawSort = $request->query('sort');

        if ($rawSort !== null && $rawSort !== '') {
            if (! is_string($rawSort)) {
                $errors['sort'][] = I18n::get('unknown_sort', $locale);
            } else {
                [$matchedPlain, $matchedRel] = self::resolveSortableEntry($resolvedTable, $rawSort);
                if ($matchedPlain === null && $matchedRel === null) {
                    $errors['sort'][] = I18n::get('unknown_sort', $locale);
                } elseif ($matchedRel !== null) {
                    $relSpec = $matchedRel->getRelationship();
                    $targetRes = $relSpec !== null
                        ? RecordScope::resolveTargetResource($panel, $modelClass, $relSpec->target)
                        : null;
                    if ($targetRes !== null && $targetRes::canViewAny($user)) {
                        $relSortColumn = $matchedRel;
                    } else {
                        [$sortColumn, $direction, $relSortColumn] = self::resolveDefaultSortEntry(
                            $panel,
                            $user,
                            $modelClass,
                            $resolvedTable,
                            $keyColumn,
                        );
                    }
                } else {
                    $sortColumn = $matchedPlain;
                }
            }
        } else {
            [$sortColumn, $direction, $relSortColumn] = self::resolveDefaultSortEntry(
                $panel,
                $user,
                $modelClass,
                $resolvedTable,
                $keyColumn,
            );
        }

        if ($errors !== []) {
            return ValidationText::response($locale, $errors);
        }

        if ($relSortColumn !== null) {
            self::applyRelationSort($query, $panel, $user, $model, $modelClass, $relSortColumn, $direction, $keyColumn);
        } elseif ($direction === 'desc' && $sortColumn !== $keyColumn && self::needsNullsLast($model, $sortColumn)) {
            $wrap = static fn (string $column): string => $query->getQuery()->getGrammar()->wrap($model->qualifyColumn($column));
            $query->orderByRaw("{$wrap($sortColumn)} desc nulls last, {$wrap($keyColumn)} desc");
        } else {
            $query->orderBy($model->qualifyColumn($sortColumn), $direction);
            if ($sortColumn !== $keyColumn) {
                $query->orderBy($model->qualifyColumn($keyColumn), $direction);
            }
        }

        return $query;
    }

    /**
     * @param  Builder<Model>  $query
     * @param  class-string<Model>  $modelClass
     */
    private static function applySearch(
        Builder $query,
        Panel $panel,
        Authenticatable $user,
        Model $model,
        string $modelClass,
        Table $table,
        string $q,
    ): void {
        $trimmed = mb_trim($q);
        if ($trimmed === '') {
            return;
        }

        $plainCols = self::searchableColumns($table);
        $plainCompiled = Search::columnExpressions($query, $model->getTable(), $plainCols, $trimmed);

        /** @var list<array{0: string, 1: \Illuminate\Database\Query\Builder}> $relSubs */
        $relSubs = [];
        foreach ($table->getColumns() as $column) {
            if (! ($column instanceof Column) || ! $column->isSearchable()) {
                continue;
            }
            $relSpec = $column->getRelationship();
            if ($relSpec === null) {
                continue;
            }
            $targetResource = RecordScope::resolveTargetResource($panel, $modelClass, $relSpec->target);
            if ($targetResource === null || ! $targetResource::canViewAny($user)) {
                continue;
            }
            $targetLive = RecordScope::query($targetResource, $user, RecordScope::SCOPE_LIVE);
            $targetModel = $targetLive->getModel();
            Search::apply($targetLive, $targetModel->getTable(), [$relSpec->titleColumn], $trimmed);
            $targetPk = $targetModel->getKeyName();
            $sub = $query->getQuery()->newQuery()
                ->fromSub($targetLive->reorder()->toBase(), '_tl_rel')
                ->select('_tl_rel.'.$targetPk);
            $relSubs[] = [$model->qualifyColumn($column->column()), $sub];
        }

        if ($plainCompiled === null && $relSubs === []) {
            return;
        }

        $query->where(static function (Builder $group) use ($plainCompiled, $relSubs): void {
            $first = true;
            if ($plainCompiled !== null) {
                [$conditions, $pattern] = $plainCompiled;
                foreach ($conditions as $sql) {
                    if ($first) {
                        $group->whereRaw($sql, [$pattern]);
                        $first = false;
                    } else {
                        $group->orWhereRaw($sql, [$pattern]);
                    }
                }
            }
            foreach ($relSubs as [$qualifiedFk, $sub]) {
                if ($first) {
                    $group->whereIn($qualifiedFk, $sub);
                    $first = false;
                } else {
                    $group->orWhereIn($qualifiedFk, $sub);
                }
            }
        });
    }

    /**
     * PostgreSQL counts NULL as the largest value: say where it goes, so that empty cells come last as on the other
     * databases. Only for a column that may be NULL, because the order then needs an index of its own.
     */
    private static function needsNullsLast(Model $model, string $column): bool
    {
        $connection = $model->getConnection();
        if ($connection->getDriverName() !== 'pgsql') {
            return false;
        }
        foreach ($connection->getSchemaBuilder()->getColumns($model->getTable()) as $info) {
            if ($info['name'] === $column) {
                return $info['nullable'];
            }
        }

        return false;
    }

    /**
     * @param  Builder<Model>  $query
     * @param  class-string<Model>  $modelClass
     */
    private static function applyRelationSort(
        Builder $query,
        Panel $panel,
        Authenticatable $user,
        Model $model,
        string $modelClass,
        Column $relColumn,
        string $direction,
        string $keyColumn,
    ): void {
        $relSpec = $relColumn->getRelationship();
        $targetResource = $relSpec !== null
            ? RecordScope::resolveTargetResource($panel, $modelClass, $relSpec->target)
            : null;
        if ($relSpec === null || $targetResource === null || ! $targetResource::canViewAny($user)) {
            $query->orderBy($model->qualifyColumn($keyColumn), 'desc');

            return;
        }

        $targetLive = RecordScope::query($targetResource, $user, RecordScope::SCOPE_LIVE);
        $targetModel = $targetLive->getModel();
        $targetPk = $targetModel->getKeyName();
        $titleCol = $relSpec->titleColumn;
        $selectCols = [$targetModel->qualifyColumn($targetPk)];
        if ($titleCol !== $targetPk) {
            $selectCols[] = $targetModel->qualifyColumn($titleCol);
        }
        $targetBase = $targetLive->reorder()->select($selectCols)->toBase();
        $outerFk = $model->qualifyColumn($relColumn->column());

        $titleSub = $query->getQuery()->newQuery()
            ->fromSub($targetBase, '_tl_rel')
            ->select('_tl_rel.'.$titleCol)
            ->whereColumn('_tl_rel.'.$targetPk, '=', $outerFk)
            ->limit(1);

        // Rows without a title come last, without looking the title up twice: PostgreSQL has them last in ascending order
        // and takes `nulls last`, the other databases have them last in descending order.
        $postgres = $model->getConnection()->getDriverName() === 'pgsql';
        if (! $postgres && $direction === 'asc') {
            $query->orderByRaw("({$titleSub->toSql()}) is null", $titleSub->getBindings());
        }
        if ($postgres && $direction === 'desc') {
            $query->orderByRaw("({$titleSub->toSql()}) desc nulls last", $titleSub->getBindings());
        } else {
            $query->orderBy($titleSub, $direction);
        }
        $query->orderBy($model->qualifyColumn($keyColumn), 'asc');
    }

    /**
     * @param  class-string<Model>  $modelClass
     * @return array{0: string, 1: 'asc'|'desc', 2: ?Column}
     */
    private static function resolveDefaultSortEntry(
        Panel $panel,
        Authenticatable $user,
        string $modelClass,
        Table $table,
        string $keyColumn,
    ): array {
        $reorderCol = $table->getReorderColumn();
        if ($reorderCol !== null) {
            return [$reorderCol, 'asc', null];
        }

        $defaultCol = $table->getDefaultSortColumn();
        if ($defaultCol !== null) {
            /** @var 'asc'|'desc' $defDir */
            $defDir = $table->getDefaultSortDirection()->value;
            foreach ($table->getColumns() as $col) {
                $relSpec = $col instanceof Column ? $col->getRelationship() : null;
                if ($col instanceof Column
                    && $col->isSortable()
                    && $relSpec !== null
                    && ($col->column() === $defaultCol || $col->name() === $defaultCol)) {
                    $targetRes = RecordScope::resolveTargetResource($panel, $modelClass, $relSpec->target);
                    if ($targetRes !== null && $targetRes::canViewAny($user)) {
                        return [$keyColumn, $defDir, $col];
                    }

                    return [$keyColumn, 'desc', null];
                }
            }

            return [$defaultCol, $defDir, null];
        }

        return [$keyColumn, 'desc', null];
    }

    /**
     * @return list<string>
     */
    private static function searchableColumns(Table $table): array
    {
        $cols = [];
        foreach ($table->getColumns() as $column) {
            if ($column instanceof Column) {
                if ($column->isSearchable() && $column->getRelationship() === null) {
                    $cols[] = $column->column();
                }

                continue;
            }

            $schemaCol = $column instanceof SchemaColumn ? $column : $column->toSchema();
            if ($schemaCol instanceof SchemaTextColumn && $schemaCol->searchable && ! str_contains($schemaCol->name, '.')) {
                $cols[] = $schemaCol->name;
            }
        }

        return $cols;
    }

    /**
     * @return array{0: ?string, 1: ?Column}
     */
    private static function resolveSortableEntry(Table $table, string $requested): array
    {
        foreach ($table->getColumns() as $column) {
            if ($column instanceof Column) {
                if (! $column->isSortable()) {
                    continue;
                }
                if ($column->name() === $requested) {
                    return $column->getRelationship() !== null
                        ? [null, $column]
                        : [$column->column(), null];
                }

                continue;
            }

            $schemaCol = $column instanceof SchemaColumn ? $column : $column->toSchema();
            $vars = get_object_vars($schemaCol);
            $name = isset($vars['name']) && is_string($vars['name']) ? $vars['name'] : '';
            $sortable = isset($vars['sortable']) && $vars['sortable'] === true;
            if ($sortable && ! str_contains($name, '.') && $name === $requested) {
                return [$name, null];
            }
        }

        foreach ($table->getColumns() as $column) {
            if ($column instanceof Column
                && $column->isSortable()
                && $column->getRelationship() !== null
                && $column->column() === $requested) {
                return [null, $column];
            }
        }

        return [null, null];
    }

    /**
     * Resolves a sortable column name (returning `[schemaColumnName, ?Column]`) for `SavedViewState` validation.
     *
     * @return array{0: ?string, 1: ?Column}
     */
    public static function findSortableColumnForSavedView(Table $table, string $requested): array
    {
        foreach ($table->getColumns() as $column) {
            if ($column instanceof Column) {
                if (! $column->isSortable()) {
                    continue;
                }
                if ($column->name() === $requested) {
                    return [$column->name(), $column];
                }

                continue;
            }

            $schemaCol = $column instanceof SchemaColumn ? $column : $column->toSchema();
            $vars = get_object_vars($schemaCol);
            $name = isset($vars['name']) && is_string($vars['name']) ? $vars['name'] : '';
            $sortable = isset($vars['sortable']) && $vars['sortable'] === true;
            if ($sortable && ! str_contains($name, '.') && $name === $requested) {
                return [$name, null];
            }
        }

        foreach ($table->getColumns() as $column) {
            if (
                $column instanceof Column
                && $column->isSortable()
                && $column->getRelationship() !== null
                && $column->column() === $requested
            ) {
                return [$column->name(), $column];
            }
        }

        return [null, null];
    }

    /**
     * Validates one `filters[name] = value` entry for `SavedViewState`.
     * Returns `true` when valid and non-empty, `null` when an empty `".."` date range (omit), or `false` when invalid.
     *
     * @param  Builder<Model>  $probeQuery
     * @param  class-string<Model>  $modelClass
     */
    public static function validateFilterValueForSavedView(
        Builder $probeQuery,
        Table $table,
        Model $prototype,
        string $modelClass,
        string $filterName,
        string $rawVal,
        string $timezone,
    ): ?bool {
        $dateRangeFilter = self::findDateRangeFilter($table, $filterName);
        if ($dateRangeFilter !== null) {
            if ($rawVal === '..') {
                return null;
            }

            return FilterQueryEvaluator::applyDateRangeFilter(
                clone $probeQuery,
                $prototype,
                $table,
                $dateRangeFilter,
                $rawVal,
                $timezone,
            );
        }

        [$matched] = self::parseFilterValue($table, $prototype, $modelClass, $filterName, $rawVal);

        return $matched;
    }

    private static function findDateRangeFilter(Table $table, string $filterName): DateRangeFilter|SchemaDateRangeFilter|null
    {
        foreach ($table->getFilters() as $filter) {
            if ($filter instanceof DateRangeFilter && $filter->getName() === $filterName) {
                return $filter;
            }
            if ($filter instanceof SchemaDateRangeFilter && $filter->name === $filterName) {
                return $filter;
            }
        }

        return null;
    }

    /**
     * @param  class-string<Model>  $modelClass
     * @return array{0: bool, 1: mixed}
     */
    private static function parseFilterValue(
        Table $table,
        Model $prototype,
        string $modelClass,
        string $filterName,
        string $rawVal,
    ): array {
        foreach ($table->getFilters() as $filter) {
            $declaredName = match (true) {
                $filter instanceof Filter => $filter->getName(),
                $filter instanceof SchemaSelectFilter, $filter instanceof SchemaTernaryFilter => $filter->name,
                default => '',
            };

            if ($declaredName !== $filterName) {
                continue;
            }

            if ($filter instanceof TernaryFilter || $filter instanceof SchemaTernaryFilter) {
                if ($rawVal === 'true') {
                    return [true, true];
                }
                if ($rawVal === 'false') {
                    return [true, false];
                }

                return [false, null];
            }

            if ($filter instanceof SelectFilter) {
                if ($filter->hasRelationship()) {
                    $targetModel = RecordScope::resolveTargetModel(
                        $modelClass,
                        (string) $filter->getRelationshipTarget(),
                    );
                    if ($targetModel === null) {
                        return [false, null];
                    }
                    $parsed = KeyParser::parseForModel($targetModel, $rawVal);

                    return $parsed !== null ? [true, $parsed] : [false, null];
                }

                $choices = $filter->getChoiceValues();
                if ($choices !== [] && ! in_array($rawVal, $choices, true)) {
                    return [false, null];
                }

                return self::castModelColumnValue($prototype, $filterName, $rawVal);
            }

            if ($filter instanceof SchemaSelectFilter) {
                $choices = array_map(static fn (Choice $c): string => $c->value, $filter->options);
                if ($choices !== [] && ! in_array($rawVal, $choices, true)) {
                    return [false, null];
                }

                return self::castModelColumnValue($prototype, $filterName, $rawVal);
            }
        }

        return [false, null];
    }

    /**
     * @return array{0: bool, 1: mixed}
     */
    private static function castModelColumnValue(Model $prototype, string $column, string $rawVal): array
    {
        if ($prototype->hasCast($column, ['int', 'integer'])) {
            $parsed = KeyParser::parseInt($rawVal);

            return $parsed !== null ? [true, $parsed] : [false, null];
        }

        if ($prototype->hasCast($column, ['bool', 'boolean'])) {
            if ($rawVal === 'true') {
                return [true, true];
            }
            if ($rawVal === 'false') {
                return [true, false];
            }

            return [false, null];
        }

        if ($prototype->hasCast($column, ['float', 'double', 'real'])) {
            if (! is_numeric($rawVal)) {
                return [false, null];
            }
            $floatVal = (float) $rawVal;

            return is_finite($floatVal) ? [true, $floatVal] : [false, null];
        }

        return [true, $rawVal];
    }
}
