<?php

declare(strict_types=1);

namespace Tinoleaf\Http\Controllers;

use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Symfony\Component\HttpFoundation\Response;
use Tinoleaf\Check\ResourceInspector;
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
use Tinoleaf\Schema\DateFormat;
use Tinoleaf\Schema\Error as SchemaError;
use Tinoleaf\Schema\InfolistRecord;
use Tinoleaf\Schema\Json;
use Tinoleaf\Support\UrlRule;
use Tinoleaf\Support\Values;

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

        $dto = new InfolistRecord(
            key: Values::key($record->getKey()),
            data: $data,
            can: $can,
            _urls: $urls,
            version: $version,
        );

        return new Response(
            Json::encode($dto),
            200,
            ['Content-Type' => 'application/json'],
        );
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
