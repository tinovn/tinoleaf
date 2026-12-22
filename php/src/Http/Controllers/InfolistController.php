<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;
use Tinoleaf\Check\ResourceInspector;
use Tinoleaf\Contracts\RecordPageExtrasContract;
use Tinoleaf\Database\RecordConflict;
use Tinoleaf\Database\RecordScope;
use Tinoleaf\Http\Middleware\PanelAccess;
use Tinoleaf\Infolists\Entries\BooleanEntry;
use Tinoleaf\Infolists\Entries\DateEntry;
use Tinoleaf\Infolists\Entries\Entry;
use Tinoleaf\Infolists\Entries\ImageEntry;
use Tinoleaf\Infolists\Entries\JsonEntry;
use Tinoleaf\Infolists\Entries\MoneyEntry;
use Tinoleaf\Infolists\Entries\NumberEntry;
use Tinoleaf\Infolists\Entries\TextEntry;
use Tinoleaf\Infolists\Infolist;
use Tinoleaf\Panel;
use Tinoleaf\Schema\CustomAction;
use Tinoleaf\Schema\DateFormat;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\ImageColumn as SchemaImageColumn;
use Tinoleaf\Schema\InfolistRecord;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\RowCan;
use Tinoleaf\Schema\TextColumn as SchemaTextColumn;
use Tinoleaf\Support\UrlRule;
use Tinoleaf\Support\Values;
use Tinoleaf\Tables\Columns\ImageColumn;
use Tinoleaf\Tables\Columns\TextColumn;
use Tinoleaf\Tables\Table;

/**
 * Answers `GET {path}/_infolist/{resource}/{key}` (`$defs/InfolistRecord`), projecting exclusively
 * the declared `Infolist` entries, resolving `belongs_to` titles through the target resource's
 * `Policy::viewAny` + live `Resource::query($user)` scope, and filtering entry `_urls` via `UrlRule`
 * with warn-once-per-entry-per-request logging.
 */
final class InfolistController
{
    public function __invoke(Request $request, string $resource, string $key): Response
    {
        return $this->show($request, $resource, $key);
    }

    public function show(Request $request, string $resource, string $key): Response
    {
        $panel = $request->attributes->get(PanelAccess::ATTR_PANEL);
        $user = $request->attributes->get(PanelAccess::ATTR_USER);

        if (! $panel instanceof Panel || ! $user instanceof Authenticatable) {
            return self::errorResponse(401, 'Unauthenticated.');
        }

        $resourceClass = $panel->findResource($resource);
        if ($resourceClass === null) {
            return self::errorResponse(404, 'Not Found');
        }

        // Resources without a non-empty Infolist return 404 before touching the database.
        if (! ResourceInspector::hasDeclaredInfolist($resourceClass)) {
            return self::errorResponse(404, 'Not Found');
        }

        $infolist = $resourceClass::infolist(Infolist::make());
        if ($infolist->isEmpty()) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $resourceClass::canViewAny($user)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $record = RecordScope::find($resourceClass, $user, $key, RecordScope::SCOPE_ANY);
        if ($record === null) {
            return self::errorResponse(404, 'Not Found');
        }

        if (! $resourceClass::canView($user, $record)) {
            return self::errorResponse(403, 'This action is unauthorized.');
        }

        $can = RecordScope::recordCan($resourceClass, $user, $record);
        $entries = $infolist->allEntries();
        $modelClass = $resourceClass::modelClass();
        $slug = $resourceClass::slug();

        /** @var array<string, string|int|float|bool|null> $data */
        $data = [];
        /** @var array<string, string> $urls */
        $urls = [];
        /** @var array<string, bool> $warnedEntries */
        $warnedEntries = [];
        /** @var array<string, array<string, string|int|float|bool|null>> $relatedCache */
        $relatedCache = [];

        foreach ($entries as $entry) {
            $entryName = $entry->name();
            $sourceCol = $entry->column();
            $relSpec = $entry->getRelationship();

            if ($relSpec !== null) {
                $fkScalar = Values::scalar($record->getAttribute($sourceCol));
                if ($fkScalar === null || (is_string($fkScalar) && $fkScalar === '')) {
                    $data[$entryName] = null;
                } else {
                    $fkKey = (string) $fkScalar;
                    $cacheId = $relSpec->target.'|'.$relSpec->titleColumn.'|'.$fkKey;
                    if (! array_key_exists($cacheId, $relatedCache)) {
                        $relatedCache[$cacheId] = $modelClass !== ''
                            ? RecordScope::relatedTitles(
                                $panel,
                                $user,
                                $modelClass,
                                $relSpec->target,
                                $relSpec->titleColumn,
                                [$fkKey],
                            )
                            : [];
                    }
                    $titles = $relatedCache[$cacheId];
                    $data[$entryName] = array_key_exists($fkKey, $titles) ? $titles[$fkKey] : null;
                }
            } else {
                $data[$entryName] = self::projectEntryValue($entry, $record, $sourceCol);
            }

            if ($entry instanceof TextEntry && $entry->getUrlResolver() !== null) {
                $rawUrl = $entry->resolveUrl($record);
                if ($rawUrl !== null && $rawUrl !== '') {
                    if (UrlRule::isSafeRelative($rawUrl)) {
                        $urls[$entryName] = $rawUrl;
                    } elseif (! isset($warnedEntries[$entryName])) {
                        $warnedEntries[$entryName] = true;
                        Log::warning('tinoleaf: ignored unsafe entry URL', [
                            'panel' => $panel->getId(),
                            'resource' => $slug,
                            'entry' => $entryName,
                            'url' => $rawUrl,
                        ]);
                    }
                }
            }
        }

        $version = $resourceClass::conflictCheck()
            ? RecordConflict::computeVersion($panel->getId(), $resourceClass, $record)
            : null;

        $recordKey = Values::key($record->getKey());
        $table = $resourceClass::table(Table::make());
        $title = null;
        /** @var list<CustomAction> $actions */
        $actions = [];

        if ($table->hasQuickView()) {
            /** @var array<string, bool> $warnedRowActions */
            $warnedRowActions = [];
            [$rowCan] = RecordScope::rowCan(
                resourceClass: $resourceClass,
                user: $user,
                record: $record,
                table: $table,
                includeView: false,
                includeCustomActions: true,
                panel: $panel,
                warnedActions: $warnedRowActions,
            );
            $can = new RowCan(
                update: $rowCan->update,
                delete: $rowCan->delete,
                view: true,
                restore: $rowCan->restore,
                force_delete: $rowCan->force_delete,
                trashed: $rowCan->trashed,
                actions: $rowCan->actions,
                editable_columns: $rowCan->editable_columns,
            );
            $title = self::resolveInfolistTitle($resourceClass, $table, $entries, $data, $recordKey);
            $actions = self::resolveHeaderActions($panel, $user, $resourceClass, $record, $can->trashed);
        }

        $dto = new InfolistRecord(
            key: $recordKey,
            data: $data,
            can: $can,
            _urls: $urls,
            version: $version,
            title: $title,
            actions: $actions,
        );

        return new Response(
            Json::encode($dto),
            200,
            ['Content-Type' => 'application/json'],
        );
    }

    /**
     * Resolves the quick-view heading exclusively from projected `$data` entries (never reading raw
     * model columns omitted from `Resource::infolist()`), falling back to `"{label} {key}"`.
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @param  list<Entry>  $entries
     * @param  array<string, string|int|float|bool|null>  $data
     */
    private static function resolveInfolistTitle(
        string $resourceClass,
        Table $table,
        array $entries,
        array $data,
        string $key,
    ): string {
        $columns = $table->getColumns();
        while ($columns !== [] && ($columns[0] instanceof ImageColumn || $columns[0] instanceof SchemaImageColumn)) {
            array_shift($columns);
        }

        if ($columns !== []) {
            $first = $columns[0];
            $columnName = null;
            if ($first instanceof TextColumn && $first->getRelationship() === null) {
                $columnName = $first->column();
            } elseif ($first instanceof SchemaTextColumn && ! str_contains($first->name, '.')) {
                $columnName = $first->name;
            }

            if ($columnName !== null) {
                foreach ($entries as $entry) {
                    if ($entry->getRelationship() === null && $entry->column() === $columnName) {
                        $val = $data[$entry->name()] ?? null;
                        if ($val !== null) {
                            $str = is_bool($val) ? ($val ? 'true' : 'false') : (string) $val;
                            if ($str !== '') {
                                return $str;
                            }
                        }
                        break;
                    }
                }
            }
        }

        return $resourceClass::label().' '.$key;
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @return list<CustomAction>
     */
    private static function resolveHeaderActions(
        Panel $panel,
        Authenticatable $user,
        string $resourceClass,
        Model $record,
        bool $trashed,
    ): array {
        if ($trashed) {
            return [];
        }

        if (app()->bound(RecordPageExtrasContract::class)) {
            /** @var RecordPageExtrasContract $extras */
            $extras = app(RecordPageExtrasContract::class);

            return $extras->pageActions($panel, $user, $resourceClass, $record);
        }

        $out = [];
        $slug = $resourceClass::slug();
        /** @var array<string, bool> $warnedActions */
        $warnedActions = [];

        foreach ($resourceClass::headerActions() as $action) {
            $canRun = $action->getCanRun();
            if ($canRun === null || ! RecordScope::evalAbility($canRun, $user, $record)) {
                continue;
            }

            if ($action->isLink()) {
                $rawUrl = $action->resolveRawUrl($record);
                if ($rawUrl === null || $rawUrl === '') {
                    continue;
                }
                if (! UrlRule::isSafeRelative($rawUrl)) {
                    $actionName = $action->getName();
                    if (! isset($warnedActions[$actionName])) {
                        $warnedActions[$actionName] = true;
                        Log::warning('tinoleaf: ignored unsafe action URL', [
                            'panel' => $panel->getId(),
                            'resource' => $slug,
                            'action' => $actionName,
                            'url' => $rawUrl,
                        ]);
                    }

                    continue;
                }

                $out[] = $action->toSchema($rawUrl);

                continue;
            }

            $out[] = $action->toSchema();
        }

        return $out;
    }

    private static function projectEntryValue(
        Entry $entry,
        Model $record,
        string $sourceCol,
    ): string|int|float|bool|null {
        $raw = $record->getAttribute($sourceCol);

        if ($entry instanceof JsonEntry) {
            return Values::jsonForRead($raw);
        }

        if ($raw === null) {
            return null;
        }

        if ($entry instanceof BooleanEntry) {
            return is_bool($raw) ? $raw : (bool) $raw;
        }

        if ($entry instanceof MoneyEntry) {
            return Values::moneyForRead($raw);
        }

        if ($entry instanceof NumberEntry) {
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

        if ($entry instanceof DateEntry) {
            $isDateOnly = $entry->getFormat() === DateFormat::Date
                || (! $entry->hasExplicitFormat() && $record->hasCast($sourceCol, ['date', 'immutable_date']));

            return $isDateOnly ? Values::date($raw) : Values::modelDatetime($record, $sourceCol);
        }

        if ($entry instanceof ImageEntry && is_array($raw)) {
            $paths = [];
            foreach ($raw as $item) {
                if (is_string($item) && trim($item) !== '') {
                    $paths[] = $item;
                }
            }
            if ($entry->isMultiple()) {
                return json_encode($paths, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
            }

            return $paths !== [] ? $paths[0] : null;
        }

        return Values::scalar($raw);
    }

    private static function errorResponse(int $status, string $message): Response
    {
        return new Response(
            Json::encode(new SchemaError(message: $message)),
            $status,
            ['Content-Type' => 'application/json'],
        );
    }
}
