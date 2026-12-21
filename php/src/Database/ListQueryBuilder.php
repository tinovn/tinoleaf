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
use Tinoleaf\Schema\SelectFilter as SchemaSelectFilter;
use Tinoleaf\Schema\TernaryFilter as SchemaTernaryFilter;
use Tinoleaf\Schema\TextColumn as SchemaTextColumn;
use Tinoleaf\Search\Search;
use Tinoleaf\Support\I18n;
use Tinoleaf\Support\KeyParser;
use Tinoleaf\Support\ValidationText;
use Tinoleaf\Tables\Columns\Column;
use Tinoleaf\Tables\Filters\Filter;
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

        $model = $query->getModel();
        $modelClass = $model::class;

        // Search (`q` <= 100 Unicode characters, accent-insensitive via Search::apply).
        $rawQ = $request->query('q');
        if ($rawQ !== null && ! is_string($rawQ)) {
            $errors['q'][] = I18n::get('search_too_long', $locale);
        } else {
            $q = (string) ($rawQ ?? '');
            if (mb_strlen($q, 'UTF-8') > self::MAX_QUERY_CHARS) {
                $errors['q'][] = I18n::get('search_too_long', $locale);
            } else {
                $searchableCols = self::searchableColumns($resolvedTable);
                Search::apply($query, $model->getTable(), $searchableCols, $q);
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
        $rawSort = $request->query('sort');

        if ($rawSort !== null && $rawSort !== '') {
            if (! is_string($rawSort)) {
                $errors['sort'][] = I18n::get('unknown_sort', $locale);
            } else {
                $resolvedSort = self::resolveSortableColumn($resolvedTable, $rawSort);
                if ($resolvedSort === null) {
                    $errors['sort'][] = I18n::get('unknown_sort', $locale);
                } else {
                    $sortColumn = $resolvedSort;
                }
            }
        } elseif ($resolvedTable->getReorderColumn() !== null) {
            $sortColumn = $resolvedTable->getReorderColumn();
            $direction = 'asc';
        } elseif ($resolvedTable->getDefaultSortColumn() !== null) {
            $sortColumn = $resolvedTable->getDefaultSortColumn();
            $direction = $resolvedTable->getDefaultSortDirection()->value;
        } else {
            $direction = 'desc';
        }

        if ($errors !== []) {
            return ValidationText::response($locale, $errors);
        }

        $query->orderBy($model->qualifyColumn($sortColumn), $direction);
        if ($sortColumn !== $keyColumn) {
            $query->orderBy($model->qualifyColumn($keyColumn), $direction);
        }

        return $query;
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

    private static function resolveSortableColumn(Table $table, string $requested): ?string
    {
        foreach ($table->getColumns() as $column) {
            if ($column instanceof Column) {
                if ($column->isSortable() && $column->getRelationship() === null && $column->name() === $requested) {
                    return $column->column();
                }

                continue;
            }

            $schemaCol = $column instanceof SchemaColumn ? $column : $column->toSchema();
            $vars = get_object_vars($schemaCol);
            $name = isset($vars['name']) && is_string($vars['name']) ? $vars['name'] : '';
            $sortable = isset($vars['sortable']) && $vars['sortable'] === true;
            if ($sortable && ! str_contains($name, '.') && $name === $requested) {
                return $name;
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
