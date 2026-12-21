<?php

declare(strict_types=1);

namespace Tinoleaf\Forms;

use Illuminate\Contracts\Support\Arrayable;
use JsonException;
use stdClass;
use Tinoleaf\Forms\Components\Field;
use Tinoleaf\Forms\Components\Repeater;
use Tinoleaf\Schema\Locale;
use Tinoleaf\Schema\RepeaterItem;
use Tinoleaf\Support\I18n;

/**
 * Enforces the 8 server-side `Repeater` write rules recursively up to 2 levels (`http-contract.md` §4,
 * matching `go/repeater_write.go`), and normalizes stored repeater columns for `GET _records`.
 */
final class RepeaterWriter
{
    /**
     * Normalizes and validates one repeater level on create or update.
     *
     * @param  array<string, bool>  $skipped
     * @return array{items: list<RepeaterItem>, errors: array<string, list<string>>}
     */
    public static function normalize(
        Locale $locale,
        Repeater $repeater,
        bool $required,
        mixed $submitted,
        mixed $heldRaw,
        bool $isUpdate,
        string $fieldPath,
        array &$skipped,
        string $errorPrefix = '',
    ): array {
        /** @var array<string, list<string>> $errors */
        $errors = [];
        $errPath = $errorPrefix.$fieldPath;

        $heldItems = [];
        $heldByKey = [];
        if ($isUpdate) {
            [$heldItems, $heldByKey] = self::parseHeldItems($repeater, $heldRaw);
        }

        // Rule 1 (outer shape): array of objects, or null (null = empty array).
        if ($submitted === null) {
            $rawItems = [];
        } elseif (! is_array($submitted) || ($submitted !== [] && ! array_is_list($submitted))) {
            $errors[$errPath][] = I18n::get('repeater_must_be_array', $locale);

            return ['items' => [], 'errors' => $errors];
        } else {
            $rawItems = $submitted;
        }

        // Rule 2 (item count): max_items (default 200), min_items, required (>= 1).
        $maxItems = $repeater->getMaxItems() ?? Repeater::MAX_ITEMS_LIMIT;
        if (count($rawItems) > $maxItems) {
            $errors[$errPath][] = I18n::repeaterMaxItems($locale, $maxItems);

            return ['items' => [], 'errors' => $errors];
        }

        $minItems = $repeater->getMinItems() ?? 0;
        if ($required && $minItems < 1) {
            $minItems = 1;
        }
        if (count($rawItems) < $minItems) {
            $errors[$errPath][] = I18n::repeaterMinItems($locale, $minItems);
        }

        // Rule 3 (item_key) & Rule 4 (server-owned lock_field).
        $itemKeyName = $repeater->getItemKey();
        /** @var array<string, bool> $seenKeys */
        $seenKeys = [];
        /** @var array<string, bool> $matchedKeys */
        $matchedKeys = [];
        /**
         * @var list<array{
         *     idx: int,
         *     rawMap: array<string, mixed>,
         *     key: string,
         *     matched: ?array{index: int, key: string, raw: array<string, mixed>, locked: bool, hasLockedDescendant: bool},
         *     locked: bool
         * }> $elems
         */
        $elems = [];

        foreach ($rawItems as $i => $elemRaw) {
            $elemErrPath = "{$errPath}.{$i}";
            $objMap = self::extractItemObjectMap($elemRaw);
            if ($objMap === null) {
                $errors[$elemErrPath][] = I18n::get('repeater_item_must_be_object', $locale);

                continue;
            }

            $key = '';
            $matched = null;
            if ($itemKeyName !== null && array_key_exists($itemKeyName, $objMap) && $objMap[$itemKeyName] !== null) {
                $rawKey = $objMap[$itemKeyName];
                if (! is_string($rawKey)) {
                    $errors["{$elemErrPath}.{$itemKeyName}"][] = I18n::get('repeater_expected_string', $locale);

                    continue;
                }
                if ($rawKey !== '') {
                    if (isset($seenKeys[$rawKey])) {
                        $errors[$elemErrPath][] = I18n::get('repeater_duplicate_key', $locale);

                        continue;
                    }
                    $seenKeys[$rawKey] = true;
                    if ($isUpdate && isset($heldByKey[$rawKey])) {
                        $matched = $heldByKey[$rawKey];
                        $key = $rawKey;
                        $matchedKeys[$rawKey] = true;
                    }
                }
            }

            $locked = $matched !== null && $matched['locked'];
            $elems[] = [
                'idx' => $i,
                'rawMap' => $objMap,
                'key' => $key,
                'matched' => $matched,
                'locked' => $locked,
            ];
        }

        // Rule 5 (locked removal guard): on update, every stored item that is locked or contains a
        // locked child item must remain at the same level and under the same parent by item_key.
        if ($isUpdate) {
            foreach ($heldItems as $held) {
                if (! $held['locked'] && ! $held['hasLockedDescendant']) {
                    continue;
                }
                if ($held['key'] === '' || ! isset($matchedKeys[$held['key']])) {
                    $lbl = self::itemDisplayLabel($repeater, $held['raw'], $held['index']);
                    $errors[$errPath][] = I18n::repeaterLockedCannotRemove($locale, $lbl);
                }
            }
        }

        // Rules 1 (sub-field types & unknown-key stripping), 6 (visible_when/disabled_when), 7 (validation).
        $outItems = [];
        foreach ($elems as $elem) {
            $elemFieldPath = "{$fieldPath}.{$elem['idx']}";
            [$outItem, $itemErrors] = self::normalizeItem(
                $locale,
                $repeater,
                $elem,
                $elemFieldPath,
                $skipped,
                $errorPrefix,
            );
            foreach ($itemErrors as $errField => $msgs) {
                foreach ($msgs as $msg) {
                    $errors[$errField][] = $msg;
                }
            }
            $outItems[] = $outItem;
        }

        if ($errors !== []) {
            return ['items' => [], 'errors' => $errors];
        }

        return ['items' => $outItems, 'errors' => []];
    }

    /**
     * Reads a stored model attribute (JSON string, array, Collection, or null) into `list<RepeaterItem>|null`
     * for `GET _records/{resource}/{key}`.
     *
     * @return list<RepeaterItem>|null
     */
    public static function readForRecord(mixed $stored): ?array
    {
        $decoded = self::decodeRawArray($stored);
        if ($decoded === null) {
            return null;
        }

        $out = [];
        foreach ($decoded as $item) {
            $map = self::extractItemObjectMap($item);
            if ($map === null) {
                return null;
            }
            $out[] = self::toRepeaterItem($map);
        }

        return $out;
    }

    /**
     * Converts `list<RepeaterItem>` into plain associative arrays suitable for `Validator` and
     * `OptionsContext::$form`.
     *
     * @param  list<RepeaterItem>  $items
     * @return list<array<string, mixed>>
     */
    public static function toPlainArrays(array $items): array
    {
        $out = [];
        foreach ($items as $item) {
            $row = [];
            foreach ($item->values as $k => $v) {
                if (is_array($v) && $v !== [] && $v[0] instanceof RepeaterItem) {
                    /** @var list<RepeaterItem> $v */
                    $row[$k] = self::toPlainArrays($v);
                } else {
                    $row[$k] = $v;
                }
            }
            $out[] = $row;
        }

        return $out;
    }

    /**
     * Converts `list<RepeaterItem>` into JSON-serializable objects (`stdClass`) so empty items encode
     * as `{}` rather than `[]` in database JSON columns.
     *
     * @param  list<RepeaterItem>  $items
     * @return list<stdClass>
     */
    public static function toJsonObjects(array $items): array
    {
        $out = [];
        foreach ($items as $item) {
            $obj = new stdClass;
            foreach ($item->values as $k => $v) {
                if (is_array($v) && $v !== [] && $v[0] instanceof RepeaterItem) {
                    /** @var list<RepeaterItem> $v */
                    $obj->{$k} = self::toJsonObjects($v);
                } else {
                    $obj->{$k} = $v;
                }
            }
            $out[] = $obj;
        }

        return $out;
    }

    /**
     * @param  array{
     *     idx: int,
     *     rawMap: array<string, mixed>,
     *     key: string,
     *     matched: ?array{index: int, key: string, raw: array<string, mixed>, locked: bool, hasLockedDescendant: bool},
     *     locked: bool
     * }  $elem
     * @param  array<string, bool>  $skipped
     * @return array{0: RepeaterItem, 1: array<string, list<string>>}
     */
    private static function normalizeItem(
        Locale $locale,
        Repeater $repeater,
        array $elem,
        string $elemFieldPath,
        array &$skipped,
        string $errorPrefix,
    ): array {
        /** @var array<string, list<string>> $errors */
        $errors = [];
        $subFields = $repeater->getFields();
        $itemKeyName = $repeater->getItemKey();
        $lockFieldName = $repeater->getLockField();

        $extraState = [];
        if ($itemKeyName !== null) {
            $extraState[$itemKeyName] = $elem['key'] !== '' ? $elem['key'] : null;
        }
        if ($lockFieldName !== null) {
            $extraState[$lockFieldName] = $elem['locked'];
        }

        $matched = $elem['matched'];
        $state = ConditionEvaluator::buildConditionState(
            fields: $subFields,
            submitted: $elem['rawMap'],
            heldState: $matched !== null ? $matched['raw'] : null,
            isUpdate: $matched !== null,
            extraState: $extraState,
        );

        $hidden = ConditionEvaluator::evaluateVisibility($subFields, $state);

        $outValues = [];
        if ($itemKeyName !== null && $elem['key'] !== '') {
            $outValues[$itemKeyName] = $elem['key'];
        }
        if ($lockFieldName !== null) {
            $outValues[$lockFieldName] = $elem['locked'];
        }

        foreach ($subFields as $sf) {
            $sfName = $sf->getName();
            $subFieldPath = "{$elemFieldPath}.{$sfName}";
            $subErrPath = $errorPrefix.$subFieldPath;

            if (isset($hidden[$sfName])) {
                $skipped[$subFieldPath] = true;
                if ($sf instanceof Repeater && $matched !== null) {
                    $lockedLbl = self::firstLockedItemLabel($sf, $matched['raw'][$sfName] ?? null);
                    if ($lockedLbl !== null) {
                        $errors[$subErrPath][] = I18n::repeaterLockedCannotRemove($locale, $lockedLbl);
                    }
                }

                continue;
            }

            $disabledWhen = $sf->getDisabledWhen();
            $isLocked = $sf->isDisabled() || ($disabledWhen !== null && $disabledWhen->evaluate($state));
            if ($isLocked) {
                $skipped[$subFieldPath] = true;
                if ($matched !== null) {
                    if (array_key_exists($sfName, $matched['raw'])) {
                        $outValues[$sfName] = self::normalizeStoredSubValue($sf, $matched['raw'][$sfName]);
                    }
                } elseif (ConditionEvaluator::hasDefault($sf)) {
                    $def = ConditionEvaluator::defaultValue($sf);
                    $outValues[$sfName] = $sf instanceof Repeater ? $sf->getDefault() : $def;
                }

                continue;
            }

            $present = array_key_exists($sfName, $elem['rawMap']);
            $rawVal = $present ? $elem['rawMap'][$sfName] : null;

            if ($sf instanceof Repeater) {
                $heldChild = $matched !== null ? ($matched['raw'][$sfName] ?? null) : null;
                $childRes = self::normalize(
                    locale: $locale,
                    repeater: $sf,
                    required: $sf->isRequired(),
                    submitted: $present ? $rawVal : null,
                    heldRaw: $heldChild,
                    isUpdate: $matched !== null,
                    fieldPath: $subFieldPath,
                    skipped: $skipped,
                    errorPrefix: $errorPrefix,
                );
                foreach ($childRes['errors'] as $errField => $msgs) {
                    foreach ($msgs as $msg) {
                        $errors[$errField][] = $msg;
                    }
                }
                if ($childRes['errors'] === []) {
                    $outValues[$sfName] = $childRes['items'];
                }

                continue;
            }

            $validated = RepeaterValidator::validateSubField($locale, $sf, $rawVal, $present);
            if ($validated['error'] !== null) {
                $errors[$subErrPath][] = $validated['error'];

                continue;
            }
            if ($validated['keep']) {
                $outValues[$sfName] = $validated['value'];
            }
        }

        return [new RepeaterItem($outValues), $errors];
    }

    private static function normalizeStoredSubValue(Field $sf, mixed $stored): mixed
    {
        if ($sf instanceof Repeater) {
            return self::readForRecord($stored) ?? [];
        }

        return $stored;
    }

    /**
     * @return array{
     *     0: list<array{index: int, key: string, raw: array<string, mixed>, locked: bool, hasLockedDescendant: bool}>,
     *     1: array<string, array{index: int, key: string, raw: array<string, mixed>, locked: bool, hasLockedDescendant: bool}>
     * }
     */
    private static function parseHeldItems(Repeater $repeater, mixed $heldRaw): array
    {
        $rawList = self::decodeRawArray($heldRaw);
        if ($rawList === null) {
            return [[], []];
        }

        $itemKeyName = $repeater->getItemKey();
        $items = [];
        $byKey = [];

        foreach ($rawList as $i => $rawElem) {
            $obj = self::extractItemObjectMap($rawElem);
            if ($obj === null) {
                continue;
            }

            $key = '';
            if ($itemKeyName !== null && isset($obj[$itemKeyName]) && is_string($obj[$itemKeyName])) {
                $key = $obj[$itemKeyName];
            }

            $entry = [
                'index' => $i,
                'key' => $key,
                'raw' => $obj,
                'locked' => self::isStoredItemLocked($repeater, $obj),
                'hasLockedDescendant' => self::storedItemHasLockedDescendant($repeater, $obj),
            ];
            $items[] = $entry;
            if ($key !== '') {
                $byKey[$key] = $entry;
            }
        }

        return [$items, $byKey];
    }

    /**
     * @param  array<string, mixed>  $obj
     */
    private static function isStoredItemLocked(Repeater $repeater, array $obj): bool
    {
        $lockField = $repeater->getLockField();
        if ($lockField === null) {
            return false;
        }

        return isset($obj[$lockField]) && $obj[$lockField] === true;
    }

    /**
     * @param  array<string, mixed>  $obj
     */
    private static function storedItemHasLockedDescendant(Repeater $repeater, array $obj): bool
    {
        foreach ($repeater->getFields() as $sf) {
            if (! ($sf instanceof Repeater)) {
                continue;
            }
            if (self::firstLockedItemLabel($sf, $obj[$sf->getName()] ?? null) !== null) {
                return true;
            }
        }

        return false;
    }

    private static function firstLockedItemLabel(Repeater $repeater, mixed $raw): ?string
    {
        $list = self::decodeRawArray($raw);
        if ($list === null) {
            return null;
        }

        foreach ($list as $i => $elem) {
            $obj = self::extractItemObjectMap($elem);
            if ($obj === null) {
                continue;
            }
            if (self::isStoredItemLocked($repeater, $obj) || self::storedItemHasLockedDescendant($repeater, $obj)) {
                return self::itemDisplayLabel($repeater, $obj, $i);
            }
        }

        return null;
    }

    /**
     * @param  array<string, mixed>  $obj
     */
    private static function itemDisplayLabel(Repeater $repeater, array $obj, int $index): string
    {
        $itemLabel = $repeater->getItemLabel();
        if ($itemLabel !== null && array_key_exists($itemLabel, $obj) && $obj[$itemLabel] !== null) {
            $display = mb_trim(self::scalarDisplay($obj[$itemLabel]));
            if ($display !== '') {
                return $display;
            }
        }

        $itemKey = $repeater->getItemKey();
        if ($itemKey !== null && isset($obj[$itemKey]) && is_string($obj[$itemKey])) {
            $trimmedKey = mb_trim($obj[$itemKey]);
            if ($trimmedKey !== '') {
                return $trimmedKey;
            }
        }

        return '#'.($index + 1);
    }

    private static function scalarDisplay(mixed $val): string
    {
        if (is_string($val)) {
            return $val;
        }
        if (is_int($val) || is_float($val)) {
            return (string) $val;
        }
        if (is_bool($val)) {
            return $val ? 'true' : 'false';
        }

        return '';
    }

    /**
     * @return list<mixed>|null
     */
    private static function decodeRawArray(mixed $raw): ?array
    {
        if ($raw === null) {
            return null;
        }
        if ($raw instanceof Arrayable) {
            $raw = $raw->toArray();
        }
        if (is_string($raw)) {
            $trimmed = trim($raw);
            if ($trimmed === '' || $trimmed === 'null') {
                return null;
            }
            try {
                $decoded = json_decode($trimmed, false, 512, JSON_THROW_ON_ERROR);
            } catch (JsonException) {
                return null;
            }
            $raw = $decoded;
        }

        if (! is_array($raw) || ($raw !== [] && ! array_is_list($raw))) {
            return null;
        }

        return $raw;
    }

    /**
     * Extracts an item object's properties into `array<string, mixed>`, rejecting JSON arrays, scalars,
     * and nulls.
     *
     * @return array<string, mixed>|null
     */
    private static function extractItemObjectMap(mixed $elem): ?array
    {
        if ($elem instanceof RepeaterItem) {
            return $elem->values;
        }
        if ($elem instanceof stdClass) {
            $out = [];
            foreach (get_object_vars($elem) as $k => $v) {
                $out[(string) $k] = $v;
            }

            return $out;
        }
        if (is_array($elem) && $elem !== [] && ! array_is_list($elem)) {
            $out = [];
            foreach ($elem as $k => $v) {
                $out[(string) $k] = $v;
            }

            return $out;
        }

        return null;
    }

    /**
     * @param  array<string, mixed>  $map
     */
    private static function toRepeaterItem(array $map): RepeaterItem
    {
        $out = [];
        foreach ($map as $k => $v) {
            if (is_array($v) && ($v === [] || array_is_list($v))) {
                if ($v !== [] && ($v[0] instanceof stdClass || $v[0] instanceof RepeaterItem || (is_array($v[0]) && ! array_is_list($v[0])))) {
                    $children = [];
                    foreach ($v as $child) {
                        $childMap = self::extractItemObjectMap($child);
                        if ($childMap !== null) {
                            $children[] = self::toRepeaterItem($childMap);
                        }
                    }
                    $out[$k] = $children;

                    continue;
                }
            }
            $out[$k] = $v;
        }

        return new RepeaterItem($out);
    }
}
