<?php

declare(strict_types=1);

namespace Tinoleaf\Database;

use Carbon\CarbonImmutable;
use DateTimeInterface;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Symfony\Component\HttpFoundation\Response;
use Tinoleaf\Check\ResourceInspector;
use Tinoleaf\Forms\Components\DateTimePicker;
use Tinoleaf\Forms\Components\Field;
use Tinoleaf\Forms\Components\JsonInput;
use Tinoleaf\Forms\Components\Repeater;
use Tinoleaf\Forms\Components\Select;
use Tinoleaf\Forms\Form;
use Tinoleaf\Forms\RepeaterWriter;
use Tinoleaf\Relations\BelongsToManyRelation;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Support\I18n;
use Tinoleaf\Support\ValidationText;
use Tinoleaf\Support\Values;

/**
 * Signs and verifies optimistic concurrency tokens (`v1:<32-hex>`, `schema/v1` 1.19) using a
 * domain-separated `HMAC-SHA256` key derived from `app.key` (with a CSPRNG per-process fallback),
 * batch-loads `belongsToMany` pivot keys without N+1 queries, and keeps a bounded 512-entry
 * per-field HMAC digest cache for exact `changed_fields` reporting.
 */
final class RecordConflict
{
    public const string DOMAIN_LABEL = 'tinoleaf:record-version:v1';

    public const int SNAPSHOT_CAPACITY = 512;

    private static ?string $fallbackSecret = null;

    /** @var list<array{key: string, digests: array<string, string>}> */
    private static array $snapshots = [];

    /**
     * Derives the 32-byte binary `HMAC-SHA256` signing key for `$secret` separated by `DOMAIN_LABEL`.
     */
    public static function deriveKeyFromSecret(string $secret): string
    {
        return hash_hmac('sha256', self::DOMAIN_LABEL, $secret, true);
    }

    /**
     * Resolves the active 32-byte binary signing key from `config('app.key')` or CSPRNG fallback.
     */
    public static function derivedKey(): string
    {
        $appKey = config('app.key');
        if (is_string($appKey) && $appKey !== '') {
            return self::deriveKeyFromSecret($appKey);
        }

        self::$fallbackSecret ??= random_bytes(32);

        return self::deriveKeyFromSecret(self::$fallbackSecret);
    }

    public static function isValidVersion(string $token): bool
    {
        return strlen($token) === 35 && preg_match('/\Av1:[0-9a-f]{32}\z/', $token) === 1;
    }

    public static function versionsMatch(string $expected, string $current): bool
    {
        return self::isValidVersion($expected)
            && self::isValidVersion($current)
            && hash_equals($expected, $current);
    }

    /**
     * Extracts and validates `$keyName` (`_expected_version` or `expected_version`) from `$rawBody`
     * AFTER authorization (`404`/`403`). Omitting `$keyName` returns `token => null, error => null`
     * for soft API compatibility.
     *
     * @param  array<string, mixed>  $rawBody
     * @param  array<string, string>  $labels
     * @return array{token: ?string, error: ?Response}
     */
    public static function extractExpectedVersion(
        Locale $locale,
        array &$rawBody,
        string $keyName,
        array $labels = [],
    ): array {
        if (! array_key_exists($keyName, $rawBody)) {
            return ['token' => null, 'error' => null];
        }

        $val = $rawBody[$keyName];
        unset($rawBody[$keyName]);

        if (is_string($val) && self::isValidVersion($val)) {
            return ['token' => $val, 'error' => null];
        }

        return [
            'token' => null,
            'error' => ValidationText::response(
                $locale,
                [$keyName => [I18n::get('invalid_expected_version', $locale)]],
                $labels,
            ),
        ];
    }

    /**
     * Computes `v1:<32-hex>` for a single `$record` (including all declared `belongsToMany` pivots).
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     */
    public static function computeVersion(string $panelId, string $resourceClass, Model $record): string
    {
        $versions = self::computeVersionsBatch($panelId, $resourceClass, [$record]);

        return $versions[0];
    }

    /**
     * Computes `v1:<32-hex>` tokens for a list of `$records` with a single `WHERE IN` query per
     * `belongsToMany` pivot relation (`0` N+1 queries on `_rows`).
     *
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @param  list<Model>  $records
     * @return list<string>
     */
    public static function computeVersionsBatch(string $panelId, string $resourceClass, array $records): array
    {
        if ($records === []) {
            return [];
        }

        $key = self::derivedKey();
        $slug = $resourceClass::slug();
        [$relNames, $formFields, $fieldToRel] = self::inspectResourceRelations($resourceClass);
        $pivotsPerRecord = self::batchPivotKeys($records, $relNames);

        $versions = [];
        foreach ($records as $i => $record) {
            $recordKey = Values::key($record->getKey());
            $canonicalCols = self::canonicalizeAttributes($record);
            $pivots = $pivotsPerRecord[$i];
            ksort($pivots);

            $payload = json_encode(
                [
                    'panel' => $panelId,
                    'resource' => $slug,
                    'key' => $recordKey,
                    'cols' => $canonicalCols,
                    'joins' => $pivots,
                ],
                JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR,
            );
            $mac = hash_hmac('sha256', $payload, $key, true);
            $version = 'v1:'.bin2hex(substr($mac, 0, 16));

            if ($formFields !== []) {
                $joinsByField = [];
                foreach ($fieldToRel as $fieldName => $relName) {
                    $joinsByField[$fieldName] = $pivots[$relName] ?? [];
                }
                $digests = self::computeFieldDigestsWithKey($key, $record, $formFields, $joinsByField);
                self::recordSnapshot($panelId, $slug, $recordKey, $version, $digests);
            }

            $versions[$i] = $version;
        }

        return $versions;
    }

    /**
     * Reads all actual (unfiltered) joined target keys for a single `$record` on `$relationName`.
     *
     * @return list<string>
     */
    public static function singlePivotKeys(Model $record, string $relationName): array
    {
        $batch = self::batchPivotKeys([$record], [$relationName]);

        return $batch[0][$relationName] ?? [];
    }

    /**
     * Computes 8-byte binary HMAC tags per form field on `$record` for `changed_fields` detection.
     *
     * @param  list<Field>  $fields
     * @param  array<string, list<string>>  $joinsByField
     * @return array<string, string>
     */
    public static function computeFieldDigests(Model $record, array $fields, array $joinsByField): array
    {
        return self::computeFieldDigestsWithKey(self::derivedKey(), $record, $fields, $joinsByField);
    }

    /**
     * @return array<string, string>|null
     */
    public static function lookupSnapshot(
        string $panelId,
        string $slug,
        string $recordKey,
        string $version,
    ): ?array {
        $lookup = "{$panelId}\0{$slug}\0{$recordKey}\0{$version}";
        foreach (self::$snapshots as $entry) {
            if ($entry['key'] === $lookup) {
                return $entry['digests'];
            }
        }

        return null;
    }

    /**
     * @param  class-string<\Tinoleaf\Resource>  $resourceClass
     * @return array{0: list<string>, 1: list<Field>, 2: array<string, string>}
     */
    private static function inspectResourceRelations(string $resourceClass): array
    {
        $relMap = [];
        $formFields = [];
        $fieldToRel = [];

        if (ResourceInspector::hasDeclaredForm($resourceClass)) {
            $formFields = $resourceClass::form(Form::make())->allFields();
            foreach ($formFields as $field) {
                $btm = $field->getBelongsToMany();
                if ($btm !== null) {
                    $relMap[$btm['relation']] = true;
                    $fieldToRel[$field->getName()] = $btm['relation'];
                }
            }
        }

        foreach ($resourceClass::relations() as $rel) {
            if ($rel instanceof BelongsToManyRelation) {
                $relMap[$rel->getEloquentRelation()] = true;
            }
        }

        $relNames = array_keys($relMap);
        sort($relNames);

        return [$relNames, $formFields, $fieldToRel];
    }

    /**
     * @param  list<Model>  $records
     * @param  list<string>  $relNames
     * @return list<array<string, list<string>>>
     */
    private static function batchPivotKeys(array $records, array $relNames): array
    {
        $out = array_fill(0, count($records), []);
        if ($records === [] || $relNames === []) {
            return $out;
        }

        /** @var array<string, list<int>> $indicesByParent */
        $indicesByParent = [];
        $rawParentKeys = [];
        foreach ($records as $idx => $rec) {
            $rawKey = $rec->getKey();
            if ($rawKey === null) {
                continue;
            }
            $strKey = Values::key($rawKey);
            if (! isset($indicesByParent[$strKey])) {
                $rawParentKeys[] = $rawKey;
            }
            $indicesByParent[$strKey][] = $idx;
        }

        $sample = $records[0];
        foreach ($relNames as $relName) {
            foreach ($records as $idx => $_) {
                $out[$idx][$relName] = [];
            }
            if ($rawParentKeys === [] || ! method_exists($sample, $relName)) {
                continue;
            }
            $btm = $sample->{$relName}();
            if (! ($btm instanceof BelongsToMany)) {
                continue;
            }

            $table = $btm->getTable();
            $foreignCol = $btm->getForeignPivotKeyName();
            $relatedCol = $btm->getRelatedPivotKeyName();
            $conn = $btm->getQuery()->getConnection();

            /** @var array<string, array<string, bool>> $byParent */
            $byParent = [];
            foreach ($conn->table($table)->whereIn($foreignCol, $rawParentKeys)->get([$foreignCol, $relatedCol]) as $row) {
                $pRaw = $row->{$foreignCol} ?? null;
                $rRaw = $row->{$relatedCol} ?? null;
                if ($pRaw === null || $rRaw === null) {
                    continue;
                }
                $byParent[Values::key($pRaw)][Values::key($rRaw)] = true;
            }

            foreach ($byParent as $pStr => $rSet) {
                if (! isset($indicesByParent[$pStr])) {
                    continue;
                }
                $rKeys = array_map(static fn (int|string $k): string => (string) $k, array_keys($rSet));
                sort($rKeys, SORT_STRING);
                foreach ($indicesByParent[$pStr] as $recordIdx) {
                    $out[$recordIdx][$relName] = $rKeys;
                }
            }
        }

        return $out;
    }

    /**
     * @return array<string, mixed>
     */
    private static function canonicalizeAttributes(Model $record): array
    {
        $attrs = $record->getAttributes();
        ksort($attrs);
        $out = [];

        foreach ($attrs as $col => $rawVal) {
            if ($rawVal === null) {
                $out[$col] = null;

                continue;
            }

            if ($rawVal instanceof DateTimeInterface) {
                $out[$col] = CarbonImmutable::instance($rawVal)->utc()->format('Y-m-d\TH:i:s.u\Z');

                continue;
            }

            if ($record->hasCast($col, ['date', 'datetime', 'immutable_date', 'immutable_datetime', 'timestamp'])) {
                $casted = $record->getAttribute($col);
                if ($casted instanceof DateTimeInterface) {
                    $out[$col] = CarbonImmutable::instance($casted)->utc()->format('Y-m-d\TH:i:s.u\Z');

                    continue;
                }
            }

            if ($record->hasCast($col, ['bool', 'boolean'])) {
                $out[$col] = (bool) $rawVal;

                continue;
            }

            if ($record->hasCast($col, ['int', 'integer'])) {
                $out[$col] = (int) $rawVal;

                continue;
            }

            if ($record->hasCast($col, ['float', 'double', 'real'])) {
                $out[$col] = (float) $rawVal;

                continue;
            }

            if (is_string($rawVal) && (
                $record->hasCast($col, ['array', 'json', 'object', 'collection'])
                || (strlen($rawVal) >= 2 && ($rawVal[0] === '{' || $rawVal[0] === '[') && json_validate($rawVal))
            )) {
                $decoded = json_decode($rawVal, true);
                $out[$col] = self::sortJsonKeysRecursive($decoded);

                continue;
            }

            if (is_array($rawVal)) {
                $out[$col] = self::sortJsonKeysRecursive($rawVal);

                continue;
            }

            // Binary columns (`BINARY(16)` UUIDs, blobs) are not valid UTF-8 and cannot be JSON-encoded as is.
            $out[$col] = is_string($rawVal) && ! mb_check_encoding($rawVal, 'UTF-8')
                ? ['base64' => base64_encode($rawVal)]
                : $rawVal;
        }

        return $out;
    }

    private static function sortJsonKeysRecursive(mixed $val): mixed
    {
        if (! is_array($val)) {
            return $val;
        }
        if (array_is_list($val)) {
            return array_map(self::sortJsonKeysRecursive(...), $val);
        }

        ksort($val);
        foreach ($val as $k => $v) {
            $val[$k] = self::sortJsonKeysRecursive($v);
        }

        return $val;
    }

    /**
     * @param  list<Field>  $fields
     * @param  array<string, list<string>>  $joinsByField
     * @return array<string, string>
     */
    private static function computeFieldDigestsWithKey(
        string $key,
        Model $record,
        array $fields,
        array $joinsByField,
    ): array {
        $digests = [];
        foreach ($fields as $field) {
            $name = $field->getName();
            if ($field->getBelongsToMany() !== null) {
                $val = $joinsByField[$name] ?? [];
            } else {
                $rawAttr = $record->getAttribute($name);
                if ($field instanceof JsonInput) {
                    $val = Values::jsonForRead($rawAttr);
                } elseif ($field instanceof Repeater) {
                    $items = RepeaterWriter::readForRecord($rawAttr);
                    $val = $items !== null ? RepeaterWriter::toPlainArrays($items) : null;
                } elseif ($field instanceof Select) {
                    $sc = Values::scalar($rawAttr);
                    $val = $sc !== null ? (string) $sc : null;
                } elseif ($field instanceof DateTimePicker) {
                    $val = Values::modelDatetime($record, $name);
                } else {
                    $val = RecordWriter::readFieldScalar($field, $rawAttr);
                }
            }

            $serialized = json_encode(
                self::sortJsonKeysRecursive($val),
                JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR,
            );
            $mac = hash_hmac('sha256', $name."\0".$serialized, $key, true);
            $digests[$name] = substr($mac, 0, 8);
        }

        return $digests;
    }

    /**
     * @param  array<string, string>  $digests
     */
    private static function recordSnapshot(
        string $panelId,
        string $slug,
        string $recordKey,
        string $version,
        array $digests,
    ): void {
        $lookup = "{$panelId}\0{$slug}\0{$recordKey}\0{$version}";
        foreach (self::$snapshots as $entry) {
            if ($entry['key'] === $lookup) {
                return;
            }
        }
        if (count(self::$snapshots) >= self::SNAPSHOT_CAPACITY) {
            array_shift(self::$snapshots);
        }
        self::$snapshots[] = ['key' => $lookup, 'digests' => $digests];
    }
}
