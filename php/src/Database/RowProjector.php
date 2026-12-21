<?php

declare(strict_types=1);

namespace Tinoleaf\Database;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Contracts\Support\Arrayable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Log;
use JsonException;
use Tinoleaf\Check\ResourceInspector;
use Tinoleaf\Contracts\UploadStorageContract;
use Tinoleaf\Forms\Components\FileUpload;
use Tinoleaf\Forms\Form;
use Tinoleaf\Panel;
use Tinoleaf\Schema\Column as SchemaColumn;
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
use Tinoleaf\Schema\TextColumn as SchemaTextColumn;
use Tinoleaf\Schema\ToggleColumn as SchemaToggleColumn;
use Tinoleaf\Support\UrlRule;
use Tinoleaf\Support\Values;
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
 * `TextColumn` descriptions), `_can`, `media`, `_urls` (checked by `UrlRule` with warn-once per column),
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
                    $valuesList[$i][$colName] = ($fkScalar !== null && array_key_exists($lookupKey, $titles))
                        ? $titles[$lookupKey]
                        : null;
                } else {
                    $valuesList[$i][$colName] = self::formatCellScalar($column, $record, $sourceCol);
                }

                if ($descCol !== null && $descCol !== '') {
                    $valuesList[$i][$descCol] = Values::scalar($record->getAttribute($descCol));
                }

                if ($column instanceof TextColumn && $column->getUrlResolver() !== null) {
                    $rawUrl = $column->resolveUrl($record);
                    if ($rawUrl !== null && $rawUrl !== '') {
                        if (UrlRule::isSafeRelative($rawUrl)) {
                            $urlsList[$i][$colName] = $rawUrl;
                        } elseif (! $warnedColumnUrl) {
                            $warnedColumnUrl = true;
                            Log::warning('tinoleaf: ignored unsafe column URL', [
                                'panel' => $panel->getId(),
                                'resource' => $slug,
                                'column' => $colName,
                                'url' => $rawUrl,
                            ]);
                        }
                    }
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
            );
        }

        return $rows;
    }

    /**
     * Wraps a Laravel `LengthAwarePaginator` and projected `list<Row>` into a 13-key `$defs/Rows` DTO.
     *
     * @param  LengthAwarePaginator<int, Model>  $paginator
     * @param  list<Row>  $projectedRows
     */
    public static function toRows(LengthAwarePaginator $paginator, array $projectedRows): Rows
    {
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
        );
    }

    private static function formatCellScalar(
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
