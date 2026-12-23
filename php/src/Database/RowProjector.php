<?php

declare(strict_types=1);

namespace Tinoleaf\Database;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Contracts\Support\Arrayable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Log;
use JsonException;
use Tinoleaf\Check\PanelChecker;
use Tinoleaf\Check\ResourceInspector;
use Tinoleaf\Contracts\UploadStorageContract;
use Tinoleaf\Forms\Components\FileUpload;
use Tinoleaf\Forms\Form;
use Tinoleaf\Panel;
use Tinoleaf\Schema\Column as SchemaColumn;
use Tinoleaf\Schema\ColumnSummaryValue;
use Tinoleaf\Schema\DateColumn as SchemaDateColumn;
use Tinoleaf\Schema\DateFormat;
use Tinoleaf\Schema\ImageColumn as SchemaImageColumn;
use Tinoleaf\Schema\MoneyColumn as SchemaMoneyColumn;
use Tinoleaf\Schema\NumberColumn as SchemaNumberColumn;
use Tinoleaf\Schema\Omit;
use Tinoleaf\Schema\PaginatorLink;
use Tinoleaf\Schema\Row;
use Tinoleaf\Schema\RowCan;
use Tinoleaf\Schema\Rows;
use Tinoleaf\Schema\SummaryKind;
use Tinoleaf\Schema\TextColumn as SchemaTextColumn;
use Tinoleaf\Schema\ToggleColumn as SchemaToggleColumn;
use Tinoleaf\Support\Values;
use Tinoleaf\Support\VnRules;
use Tinoleaf\Tables\Columns\Column;
use Tinoleaf\Tables\Columns\DateColumn;
use Tinoleaf\Tables\Columns\ImageColumn;
use Tinoleaf\Tables\Columns\MoneyColumn;
use Tinoleaf\Tables\Columns\NumberColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Columns\ToggleColumn;
use Tinoleaf\Tables\Table;

/**
 * Projects Eloquent models into `$defs/Row` and `$defs/Rows` DTOs: only declared columns (plus
 * `TextColumn` descriptions), `_can`, `media`, `_urls` (checked by `TextColumn::allowsUrl()` with warn-once per column),
 * `_action_urls`, and relationship titles loaded via `TargetResource::query($user)` + `canViewAny`.
 */
final class RowProjector
{
    /**
     * Projects `$records` into `list<Row>`.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @param  iterable<int, Model>  $records
     * @param  list<object>|null  $columns
     * @return list<Row>
     */
    public static function project(
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        iterable $records,
        ?Table $table = null,
        ?array $columns = null,
        bool $includeEditable = false,
        bool $emitVersionOnUpdate = false,
        bool $applyMask = true,
    ): array {
        $recordList = [];
        foreach ($records as $record) {
            $recordList[] = $record;
        }
        if ($recordList === []) {
            return [];
        }

        $resolvedTable = $table ?? $resourceClass::table(Table::make());
        $resolvedColumns = $columns ?? $resolvedTable->getColumns();
        $slug = $resourceClass::slug();
        $modelClass = $resourceClass::modelClass();
        $uploadDirs = self::resolveUploadDirectories($resourceClass, $slug);
        $uploadStorage = app()->bound(UploadStorageContract::class)
            ? app(UploadStorageContract::class)
            : null;

        /** @var array<string, bool> $warnedActions */
        $warnedActions = [];
        $keys = [];
        $cans = [];
        $actionUrlsList = [];
        /** @var list<array<string, string|int|float|bool|null>> $valuesList */
        $valuesList = [];
        /** @var list<array<string, string>> $mediaList */
        $mediaList = [];
        /** @var list<array<string, string>> $urlsList */
        $urlsList = [];

        $formFields = null;
        if ($includeEditable && ResourceInspector::hasDeclaredForm($resourceClass)) {
            foreach ($resolvedColumns as $col) {
                if ($col instanceof Column && $col->isEditable()) {
                    $formFields = $resourceClass::form(Form::make())->allFields();
                    break;
                }
            }
        }

        foreach ($recordList as $i => $record) {
            [$can, $actionUrls] = RecordScope::rowCan(
                resourceClass: $resourceClass,
                user: $user,
                record: $record,
                table: $resolvedTable,
                includeView: true,
                includeCustomActions: true,
                panel: $panel,
                warnedActions: $warnedActions,
            );

            if ($formFields !== null && $can->update && ! $can->trashed) {
                $editableCols = RecordWriter::editableColumnsForRow($resolvedColumns, $formFields, $record);
                if ($editableCols !== []) {
                    $can = new RowCan(
                        update: $can->update,
                        delete: $can->delete,
                        view: $can->view,
                        restore: $can->restore,
                        force_delete: $can->force_delete,
                        trashed: $can->trashed,
                        actions: $can->actions,
                        editable_columns: $editableCols,
                    );
                }
            }

            $keys[$i] = Values::key($record->getKey());
            $cans[$i] = $can;
            $actionUrlsList[$i] = $actionUrls;
            $valuesList[$i] = [];
            $mediaList[$i] = [];
            $urlsList[$i] = [];
        }

        /** @var array<string, TextColumn> $maskBySource */
        $maskBySource = [];
        /** @var array<int, list<string>> $maskedRowRaws */
        $maskedRowRaws = [];
        if ($applyMask) {
            foreach ($resolvedColumns as $col) {
                if ($col instanceof TextColumn && $col->getRelationship() === null && $col->isMasked()) {
                    $maskBySource[$col->column()] = $col;
                }
            }
            if ($maskBySource !== []) {
                foreach ($recordList as $i => $record) {
                    $maskedRowRaws[$i] = [];
                    foreach ($maskBySource as $srcCol => $_) {
                        $sc = Values::scalar($record->getAttribute($srcCol));
                        if (is_string($sc) && $sc !== '') {
                            $maskedRowRaws[$i][] = $sc;
                        }
                    }
                }
            }
        }

        foreach ($resolvedColumns as $column) {
            $isImage = $column instanceof ImageColumn || $column instanceof SchemaImageColumn;
            if ($isImage) {
                $colName = $column instanceof Column ? $column->name() : $column->name;
                $sourceCol = $column instanceof Column ? $column->column() : $column->name;

                foreach ($recordList as $i => $record) {
                    $rawAttr = $record->getAttribute($sourceCol);
                    $paths = self::extractStoredPaths($rawAttr);
                    $valuesList[$i][$colName] = $paths !== [] ? $paths[0] : null;

                    if ($paths !== []) {
                        if ($uploadStorage !== null) {
                            $mediaUrl = $uploadStorage->rowMediaUrl(
                                $panel,
                                $slug,
                                $keys[$i],
                                $colName,
                                $rawAttr,
                                $uploadDirs[$colName] ?? null,
                            );
                            if ($mediaUrl !== null) {
                                $mediaList[$i][$colName] = $mediaUrl;
                            }
                        } else {
                            $mediaList[$i][$colName] = self::defaultFileUrl($panel->getPath(), $slug, $keys[$i], $colName);
                        }
                    }
                }

                continue;
            }

            $relSpec = $column instanceof Column ? $column->getRelationship() : null;
            $titles = [];
            if ($relSpec !== null && $modelClass !== '') {
                $fkValues = [];
                $sourceCol = $column->column();
                foreach ($recordList as $record) {
                    $fkScalar = Values::scalar($record->getAttribute($sourceCol));
                    if ($fkScalar !== null) {
                        $fkValues[] = (string) $fkScalar;
                    }
                }
                $titles = RecordScope::relatedTitles(
                    $panel,
                    $user,
                    $modelClass,
                    $relSpec->target,
                    $relSpec->titleColumn,
                    $fkValues,
                );
            }

            $colName = $column instanceof Column ? $column->name() : self::schemaColumnName($column);
            $sourceCol = $column instanceof Column ? $column->column() : $colName;
            $descCol = $column instanceof Column
                ? $column->getDescriptionColumn()
                : ($column instanceof SchemaTextColumn ? $column->description : null);

            $warnedColumnUrl = false;

            foreach ($recordList as $i => $record) {
                if ($relSpec !== null) {
                    $fkScalar = Values::scalar($record->getAttribute($sourceCol));
                    $lookupKey = $fkScalar !== null ? (string) $fkScalar : '';
                    $cellVal = ($fkScalar !== null && array_key_exists($lookupKey, $titles))
                        ? $titles[$lookupKey]
                        : null;
                } else {
                    $cellVal = self::formatCellScalar($column, $record, $sourceCol);
                }

                $rawMaskedCell = null;
                if ($applyMask && $column instanceof TextColumn && $column->isMasked() && is_string($cellVal) && $cellVal !== '') {
                    $rawMaskedCell = $cellVal;
                    $cellVal = $column->applyMask($cellVal);
                }
                $valuesList[$i][$colName] = $cellVal;

                if ($descCol !== null && $descCol !== '') {
                    $descVal = Values::scalar($record->getAttribute($descCol));
                    if ($applyMask && isset($maskBySource[$descCol]) && is_string($descVal) && $descVal !== '') {
                        $descVal = $maskBySource[$descCol]->applyMask($descVal);
                    }
                    $valuesList[$i][$descCol] = $descVal;
                }

                if ($column instanceof TextColumn && $column->getUrlResolver() !== null) {
                    $rawUrl = $column->resolveUrl($record);
                    if ($rawUrl !== null && $rawUrl !== '') {
                        $leaks = false;
                        if ($applyMask) {
                            if ($rawMaskedCell !== null && VnRules::maskedUrlLeaksRaw($rawUrl, $rawMaskedCell)) {
                                $leaks = true;
                            } else {
                                foreach ($maskedRowRaws[$i] ?? [] as $rowRaw) {
                                    if (VnRules::maskedUrlLeaksRaw($rawUrl, $rowRaw)) {
                                        $leaks = true;
                                        break;
                                    }
                                }
                            }
                        }

                        if (! $leaks) {
                            if ($column->allowsUrl($rawUrl)) {
                                $urlsList[$i][$colName] = $rawUrl;
                            } elseif (! $warnedColumnUrl) {
                                $warnedColumnUrl = true;
                                $context = [
                                    'panel' => $panel->getId(),
                                    'resource' => $slug,
                                    'column' => $colName,
                                ];
                                if (! $column->isMasked()) {
                                    $context += $column->droppedUrlContext($rawUrl);
                                }
                                Log::warning('tinoleaf: ignored unsafe column URL', $context);
                            }
                        }
                    }
                }
            }
        }

        /** @var array<int, string> $versionsByIndex */
        $versionsByIndex = [];
        if ($resourceClass::conflictCheck()) {
            $versionIndices = [];
            $versionRecords = [];
            foreach ($recordList as $i => $record) {
                $can = $cans[$i];
                if ($can->trashed) {
                    continue;
                }
                $hasRunnableServerAction = false;
                foreach ($can->actions as $actName => $allowed) {
                    if ($allowed && ! isset($actionUrlsList[$i][$actName])) {
                        $hasRunnableServerAction = true;
                        break;
                    }
                }
                if ($can->editable_columns !== [] || $hasRunnableServerAction || ($emitVersionOnUpdate && $can->update)) {
                    $versionIndices[] = $i;
                    $versionRecords[] = $record;
                }
            }
            if ($versionRecords !== []) {
                $computed = RecordConflict::computeVersionsBatch($panel->getId(), $resourceClass, $versionRecords);
                foreach ($versionIndices as $pos => $origIdx) {
                    $versionsByIndex[$origIdx] = $computed[$pos];
                }
            }
        }

        $rows = [];
        foreach ($recordList as $i => $_) {
            $rows[] = new Row(
                _key: $keys[$i],
                _can: $cans[$i],
                values: $valuesList[$i],
                media: $mediaList[$i],
                _urls: $urlsList[$i],
                _action_urls: $actionUrlsList[$i],
                _version: $versionsByIndex[$i] ?? null,
            );
        }

        return $rows;
    }

    /**
     * Wraps a Laravel `LengthAwarePaginator` and projected `list<Row>` into a `$defs/Rows` DTO,
     * attaching optional `Rows.summaries` when non-empty.
     *
     * @param  LengthAwarePaginator<int, Model>  $paginator
     * @param  list<Row>  $projectedRows
     * @param  array<string, ColumnSummaryValue>  $summaries
     */
    public static function toRows(
        LengthAwarePaginator $paginator,
        array $projectedRows,
        array $summaries = [],
    ): Rows {
        /** @var array<string, mixed> $arr */
        $arr = $paginator instanceof Arrayable ? $paginator->toArray() : [];

        $links = [];
        if (isset($arr['links']) && is_array($arr['links'])) {
            foreach ($arr['links'] as $link) {
                if (! is_array($link)) {
                    continue;
                }
                $page = Omit::Value;
                if (array_key_exists('page', $link)) {
                    $page = is_int($link['page']) ? $link['page'] : null;
                }
                $links[] = new PaginatorLink(
                    url: isset($link['url']) && is_string($link['url']) ? $link['url'] : null,
                    label: isset($link['label']) ? (string) $link['label'] : '',
                    active: isset($link['active']) && (bool) $link['active'],
                    page: $page,
                );
            }
        }

        return new Rows(
            current_page: (int) ($arr['current_page'] ?? $paginator->currentPage()),
            data: $projectedRows,
            from: isset($arr['from']) && is_int($arr['from']) ? $arr['from'] : null,
            to: isset($arr['to']) && is_int($arr['to']) ? $arr['to'] : null,
            last_page: max(1, (int) ($arr['last_page'] ?? $paginator->lastPage())),
            per_page: (int) ($arr['per_page'] ?? $paginator->perPage()),
            total: (int) ($arr['total'] ?? $paginator->total()),
            path: array_key_exists('path', $arr)
                ? (is_string($arr['path']) ? $arr['path'] : null)
                : Omit::Value,
            first_page_url: array_key_exists('first_page_url', $arr)
                ? (is_string($arr['first_page_url']) ? $arr['first_page_url'] : null)
                : Omit::Value,
            last_page_url: array_key_exists('last_page_url', $arr)
                ? (is_string($arr['last_page_url']) ? $arr['last_page_url'] : null)
                : Omit::Value,
            next_page_url: array_key_exists('next_page_url', $arr)
                ? (is_string($arr['next_page_url']) ? $arr['next_page_url'] : null)
                : Omit::Value,
            prev_page_url: array_key_exists('prev_page_url', $arr)
                ? (is_string($arr['prev_page_url']) ? $arr['prev_page_url'] : null)
                : Omit::Value,
            links: $links,
            summaries: $summaries,
        );
    }

    /**
     * Computes `Rows.summaries` in a single bound aggregate SQL query over `$query` (before pagination,
     * stripped of `ORDER BY`). Only server-declared, non-sensitive numeric/money columns are aggregated.
     *
     * @param  Builder<Model>  $query
     * @return array<string, ColumnSummaryValue>
     */
    public static function summarize(
        Builder $query,
        Table $table,
    ): array {
        $model = $query->getModel();
        $modelClass = $model::class;
        $keyName = $model->getKeyName();
        $hiddenColumns = array_map(strval(...), $model->getHidden());
        $isUserModel = is_subclass_of($modelClass, Authenticatable::class);

        /** @var list<array{colName: string, source: string, kind: SummaryKind}> $slots */
        $slots = [];
        $selectCols = [$model->qualifyColumn($keyName)];
        $seenSources = [$keyName => true];

        foreach ($table->getColumns() as $column) {
            $summaries = ResourceInspector::extractColumnSummaries($column);
            if ($summaries === []) {
                continue;
            }
            if (
                ! ($column instanceof MoneyColumn)
                && ! ($column instanceof NumberColumn)
                && ! ($column instanceof SchemaMoneyColumn)
                && ! ($column instanceof SchemaNumberColumn)
            ) {
                continue;
            }

            $colName = $column instanceof Column ? $column->name() : $column->name;
            $source = $column instanceof Column ? $column->column() : $column->name;
            $hasRelation = $column instanceof Column
                ? ($column->getRelationship() !== null)
                : str_contains($column->name, '.');

            if ($hasRelation || ! PanelChecker::isPlainIdentifier($source)) {
                continue;
            }
            if ($source === $keyName || str_ends_with($source, '_id')) {
                continue;
            }
            if (in_array($source, $hiddenColumns, true)) {
                continue;
            }
            if (ResourceInspector::sensitiveReason($source, false, false, $isUserModel) !== null) {
                continue;
            }
            if (ResourceInspector::isKnownNonNumericModelColumn($modelClass, $source)) {
                continue;
            }

            if (! isset($seenSources[$source])) {
                $seenSources[$source] = true;
                $selectCols[] = $model->qualifyColumn($source);
            }
            foreach ($summaries as $kind) {
                $slots[] = [
                    'colName' => $colName,
                    'source' => $source,
                    'kind' => $kind,
                ];
            }
        }

        if ($slots === []) {
            return [];
        }

        $conn = $model->getConnection();
        $grammar = $conn->getQueryGrammar();
        $subAlias = $grammar->wrapTable('_tl_sum');
        $exprs = [];

        foreach ($slots as $i => $slot) {
            $alias = 's'.$i;
            $wrappedCol = $subAlias.'.'.$grammar->wrap($slot['source']);
            $wrappedAlias = $grammar->wrap($alias);
            $fn = match ($slot['kind']) {
                SummaryKind::Sum => "SUM({$wrappedCol})",
                SummaryKind::Avg => "AVG({$wrappedCol})",
                SummaryKind::Min => "MIN({$wrappedCol})",
                SummaryKind::Max => "MAX({$wrappedCol})",
            };
            $exprs[] = "{$fn} AS {$wrappedAlias}";
        }

        $innerBase = (clone $query)->reorder()->select($selectCols)->toBase();
        /** @var ?object $aggRow */
        $aggRow = $conn->query()
            ->fromSub($innerBase, '_tl_sum')
            ->selectRaw(implode(', ', $exprs))
            ->first();

        if ($aggRow === null) {
            return [];
        }

        /** @var array<string, array{sum: int|float|null, avg: int|float|null, min: int|float|null, max: int|float|null}> $acc */
        $acc = [];
        foreach ($slots as $i => $slot) {
            $alias = 's'.$i;
            $num = self::parseSummaryNumber($aggRow->{$alias} ?? null);
            if ($num === null) {
                continue;
            }
            $colName = $slot['colName'];
            if (! isset($acc[$colName])) {
                $acc[$colName] = ['sum' => null, 'avg' => null, 'min' => null, 'max' => null];
            }
            $acc[$colName][$slot['kind']->value] = $num;
        }

        $out = [];
        foreach ($acc as $colName => $vals) {
            $dto = new ColumnSummaryValue(
                sum: $vals['sum'],
                avg: $vals['avg'],
                min: $vals['min'],
                max: $vals['max'],
            );
            if (! $dto->isEmpty()) {
                $out[$colName] = $dto;
            }
        }

        return $out;
    }

    private static function parseSummaryNumber(mixed $raw): int|float|null
    {
        if ($raw === null) {
            return null;
        }
        if (is_int($raw)) {
            return $raw;
        }
        if (is_float($raw)) {
            if (! is_finite($raw)) {
                return null;
            }
            if (floor($raw) === $raw && abs($raw) <= 9007199254740991.0) {
                return (int) $raw;
            }

            return $raw + 0.0;
        }
        if (is_string($raw)) {
            $trimmed = trim($raw);
            if ($trimmed === '' || ! is_numeric($trimmed)) {
                return null;
            }
            if (preg_match('/\A[+-]?\d+\z/', $trimmed) === 1) {
                $normalized = ltrim($trimmed, '+');
                $asInt = (int) $trimmed;
                if ((string) $asInt === $normalized) {
                    return $asInt;
                }
            }
            $f = (float) $trimmed;
            if (! is_finite($f)) {
                return null;
            }
            if (floor($f) === $f && abs($f) <= 9007199254740991.0) {
                return (int) $f;
            }

            return $f + 0.0;
        }

        return null;
    }

    public static function formatCellScalar(
        object $column,
        Model $record,
        string $sourceCol,
    ): string|int|float|bool|null {
        $raw = $record->getAttribute($sourceCol);
        if ($raw === null) {
            return null;
        }

        if ($column instanceof ToggleColumn || $column instanceof SchemaToggleColumn) {
            return is_bool($raw) ? $raw : (bool) $raw;
        }

        if ($column instanceof MoneyColumn || $column instanceof SchemaMoneyColumn) {
            return Values::moneyForRead($raw);
        }

        if ($column instanceof NumberColumn || $column instanceof SchemaNumberColumn) {
            if (is_int($raw) || is_float($raw)) {
                return Values::scalar($raw);
            }
            if (is_string($raw)) {
                $trimmed = trim($raw);
                if ($trimmed === '') {
                    return null;
                }
                if (preg_match('/\A[+-]?\d+\z/', $trimmed) === 1) {
                    $parsed = filter_var($trimmed, FILTER_VALIDATE_INT);
                    if (is_int($parsed)) {
                        return $parsed;
                    }
                }
                if (is_numeric($trimmed)) {
                    $floatVal = (float) $trimmed;

                    return is_finite($floatVal) ? $floatVal : null;
                }
            }

            return Values::scalar($raw);
        }

        if ($column instanceof DateColumn) {
            $isDateOnly = $column->getFormat() === DateFormat::Date
                || (! $column->hasExplicitFormat() && $record->hasCast($sourceCol, ['date', 'immutable_date']));

            return $isDateOnly ? Values::date($raw) : Values::modelDatetime($record, $sourceCol);
        }

        if ($column instanceof SchemaDateColumn) {
            return $column->format === DateFormat::Date
                ? Values::date($raw)
                : Values::modelDatetime($record, $sourceCol);
        }

        return Values::scalar($raw);
    }

    /**
     * @return list<string>
     */
    private static function extractStoredPaths(mixed $stored): array
    {
        if ($stored === null) {
            return [];
        }
        if (is_string($stored)) {
            $trimmed = trim($stored);
            if ($trimmed === '') {
                return [];
            }
            if (str_starts_with($trimmed, '[')) {
                try {
                    $decoded = json_decode($trimmed, false, 512, JSON_THROW_ON_ERROR);
                    if (is_array($decoded)) {
                        $stored = $decoded;
                    }
                } catch (JsonException) {
                    return [$trimmed];
                }
            } else {
                return [$trimmed];
            }
        }

        if (is_array($stored)) {
            $paths = [];
            foreach ($stored as $item) {
                if (is_string($item) && $item !== '') {
                    $paths[] = $item;
                }
            }

            return $paths;
        }

        return [];
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @return array<string, string>
     */
    private static function resolveUploadDirectories(string $resourceClass, string $slug): array
    {
        if (! ResourceInspector::hasDeclaredForm($resourceClass)) {
            return [];
        }

        $dirs = [];
        foreach ($resourceClass::form(Form::make())->allFields() as $field) {
            if ($field instanceof FileUpload) {
                $dirs[$field->getName()] = $field->resolveDirectory($slug);
            }
        }

        return $dirs;
    }

    private static function defaultFileUrl(string $panelPath, string $slug, string $key, string $field): string
    {
        return rtrim($panelPath, '/')."/_files/{$slug}/".rawurlencode($key)."/{$field}";
    }

    private static function schemaColumnName(object $column): string
    {
        $schemaCol = $column instanceof SchemaColumn ? $column : $column->toSchema();
        $vars = get_object_vars($schemaCol);

        return isset($vars['name']) && is_string($vars['name']) ? $vars['name'] : '';
    }
}
