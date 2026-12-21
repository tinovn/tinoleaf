<?php

declare(strict_types=1);

namespace Tinoleaf\Support;

use BackedEnum;
use Carbon\CarbonImmutable;
use DateTimeInterface;
use Illuminate\Contracts\Support\Arrayable;
use Illuminate\Database\Eloquent\Model;
use InvalidArgumentException;
use JsonException;
use JsonSerializable;
use stdClass;
use Stringable;
use Throwable;
use Traversable;
use UnitEnum;

/**
 * Normalizes Eloquent attribute values to the Tinoleaf schema v1 JSON contract (schema/v1/http-contract.md §1).
 */
final class Values
{
    /** Largest exact integer in IEEE-754 double precision (2^53 - 1), used as the money range bound. */
    public const int MAX_SAFE_INTEGER = 9_007_199_254_740_991;

    /** Hard upper bound on elements in any string-array form field. */
    public const int MAX_ARRAY_ITEMS = 100;

    /**
     * Encodes an Eloquent attribute as a contract Scalar (string, int, float, bool, or null).
     * BackedEnum unwraps to ->value; DateTimeInterface/CarbonInterface formats as RFC 3339 with timezone.
     */
    public static function scalar(mixed $value): string|int|float|bool|null
    {
        if ($value === null) {
            return null;
        }
        if ($value instanceof BackedEnum) {
            return $value->value;
        }
        if ($value instanceof UnitEnum) {
            return $value->name;
        }
        if ($value instanceof DateTimeInterface) {
            return self::formatRfc3339($value);
        }
        if (is_bool($value) || is_int($value) || is_string($value)) {
            return $value;
        }
        if (is_float($value)) {
            if (! is_finite($value)) {
                throw new InvalidArgumentException('Tinoleaf scalar float value must be finite.');
            }

            return $value;
        }
        if ($value instanceof Stringable) {
            return (string) $value;
        }

        return null;
    }

    /**
     * Normalizes a calendar date attribute to "YYYY-MM-DD", or null when null/empty.
     */
    public static function date(mixed $value): ?string
    {
        if ($value instanceof BackedEnum) {
            $value = $value->value;
        }
        if ($value === null) {
            return null;
        }
        if ($value instanceof DateTimeInterface) {
            return $value->format('Y-m-d');
        }
        if (is_string($value)) {
            $trimmed = trim($value);
            if ($trimmed === '') {
                return null;
            }
            if (preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $trimmed, $m) === 1) {
                if (! checkdate((int) $m[2], (int) $m[3], (int) $m[1])) {
                    throw new InvalidArgumentException("Invalid calendar date \"{$trimmed}\".");
                }

                return $trimmed;
            }
            try {
                return CarbonImmutable::parse($trimmed)->format('Y-m-d');
            } catch (Throwable $e) {
                throw new InvalidArgumentException("Invalid date value \"{$trimmed}\": ".$e->getMessage(), 0, $e);
            }
        }

        throw new InvalidArgumentException('Expected a DateTimeInterface, date string, or null for date value.');
    }

    /**
     * Resolves the active application storage timezone (`config('app.timezone')` when booted, else PHP default).
     */
    public static function appTimezone(): string
    {
        if (function_exists('app')) {
            try {
                $container = app();
                if ($container->bound('config')) {
                    $configured = $container->make('config')->get('app.timezone');
                    if (is_string($configured) && $configured !== '') {
                        return $configured;
                    }
                }
            } catch (Throwable) {
                // Unit test context without booted container.
            }
        }

        $phpTz = date_default_timezone_get();

        return $phpTz !== '' ? $phpTz : 'UTC';
    }

    /**
     * Checks whether `$value` is a strict RFC 3339 timestamp with explicit timezone offset (`Z` or `±HH:MM`).
     */
    public static function isValidRfc3339(string $value): bool
    {
        if (
            preg_match(
                '/\A(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.\d{1,9})?(?:[Zz]|[+-](\d{2}):(\d{2}))\z/',
                $value,
                $m,
            ) !== 1
        ) {
            return false;
        }

        if (! checkdate((int) $m[2], (int) $m[3], (int) $m[1])) {
            return false;
        }

        $hour = (int) $m[4];
        $min = (int) $m[5];
        $sec = (int) $m[6];
        if ($hour > 23 || $min > 59 || $sec > 59) {
            return false;
        }

        if (isset($m[7], $m[8]) && $m[7] !== '') {
            if ((int) $m[7] > 23 || (int) $m[8] > 59) {
                return false;
            }
        }

        return true;
    }

    /**
     * Normalizes a timestamp attribute to RFC 3339 with timezone (e.g. "2026-12-14T05:33:43Z" or "+07:00"),
     * or null when null/empty. Naive database strings without an explicit offset are interpreted in
     * `$timezone` when provided, or `Values::appTimezone()` by default.
     */
    public static function datetime(mixed $value, ?string $timezone = null): ?string
    {
        if ($value instanceof BackedEnum) {
            $value = $value->value;
        }
        if ($value === null) {
            return null;
        }
        if ($value instanceof DateTimeInterface) {
            return self::formatRfc3339($value);
        }
        if (is_string($value)) {
            $trimmed = trim($value);
            if ($trimmed === '') {
                return null;
            }
            $fallbackTz = ($timezone !== null && $timezone !== '') ? $timezone : self::appTimezone();
            try {
                return self::formatRfc3339(CarbonImmutable::parse($trimmed, $fallbackTz));
            } catch (Throwable $e) {
                throw new InvalidArgumentException("Invalid datetime value \"{$trimmed}\": ".$e->getMessage(), 0, $e);
            }
        }

        throw new InvalidArgumentException('Expected a DateTimeInterface, datetime string, or null for datetime value.');
    }

    /**
     * Reads a timestamp column from an Eloquent model without timezone drift, interpreting raw
     * naive database strings in `Values::appTimezone()` whether or not the model casts the column.
     */
    public static function modelDatetime(Model $record, string $column): ?string
    {
        if (! $record->hasGetMutator($column) && ! $record->hasAttributeGetMutator($column)) {
            $attributes = $record->getAttributes();
            if (array_key_exists($column, $attributes)) {
                $rawOriginal = $attributes[$column];
                if ($rawOriginal === null) {
                    return null;
                }
                if (is_string($rawOriginal)) {
                    return self::datetime($rawOriginal);
                }
            }
        }

        return self::datetime($record->getAttribute($column));
    }

    /**
     * Normalizes a minor-unit money amount to an integer within ±(2^53 - 1), or null when null/empty.
     */
    public static function money(mixed $value): ?int
    {
        if ($value instanceof BackedEnum) {
            $value = $value->value;
        }
        if ($value === null) {
            return null;
        }
        if (is_int($value)) {
            self::assertSafeInteger($value);

            return $value;
        }
        if (is_float($value)) {
            if (! is_finite($value) || floor($value) !== $value) {
                throw new InvalidArgumentException('Money value must be a whole integer in the smallest currency unit.');
            }
            if ($value < -self::MAX_SAFE_INTEGER || $value > self::MAX_SAFE_INTEGER) {
                throw new InvalidArgumentException('Money value exceeds the ±(2^53 - 1) safe integer range.');
            }

            return (int) $value;
        }
        if (is_string($value)) {
            $trimmed = trim($value);
            if ($trimmed === '') {
                return null;
            }
            if (preg_match('/^([+-]?)(\d+)$/', $trimmed, $m) !== 1) {
                throw new InvalidArgumentException("Money value \"{$trimmed}\" must be a whole integer.");
            }
            $digits = ltrim($m[2], '0');
            if ($digits === '') {
                return 0;
            }
            if (strlen($digits) > 16) {
                throw new InvalidArgumentException("Money value \"{$trimmed}\" exceeds the ±(2^53 - 1) safe integer range.");
            }
            $signed = ($m[1] === '-' ? '-' : '').$digits;
            $parsed = filter_var($signed, FILTER_VALIDATE_INT);
            if ($parsed === false) {
                throw new InvalidArgumentException("Money value \"{$trimmed}\" exceeds the ±(2^53 - 1) safe integer range.");
            }
            self::assertSafeInteger($parsed);

            return $parsed;
        }

        throw new InvalidArgumentException('Money value must be an integer, whole numeric string, or null.');
    }

    /**
     * Formats a stored minor-unit money value for read/export responses without throwing on legacy
     * database values outside ±(2^53 - 1), matching Go's `cell()` / `schema.Int()`.
     */
    public static function moneyForRead(mixed $value): int|float|null
    {
        if ($value instanceof BackedEnum) {
            $value = $value->value;
        }
        if ($value === null) {
            return null;
        }
        if (is_int($value)) {
            return $value;
        }
        if (is_float($value)) {
            if (! is_finite($value)) {
                return null;
            }
            if (floor($value) === $value && $value >= (float) PHP_INT_MIN && $value <= (float) PHP_INT_MAX) {
                return (int) $value;
            }

            return $value;
        }
        if (is_string($value)) {
            $trimmed = trim($value);
            if ($trimmed === '') {
                return null;
            }
            if (preg_match('/\A([+-]?)(\d+)\z/', $trimmed, $m) === 1) {
                $digits = ltrim($m[2], '0');
                if ($digits === '') {
                    return 0;
                }
                $signed = ($m[1] === '-' ? '-' : '').$digits;
                $parsed = filter_var($signed, FILTER_VALIDATE_INT);
                if (is_int($parsed)) {
                    return $parsed;
                }
                $floatVal = (float) $signed;

                return is_finite($floatVal) ? $floatVal : null;
            }
            if (is_numeric($trimmed)) {
                $floatVal = (float) $trimmed;
                if (! is_finite($floatVal)) {
                    return null;
                }
                if (floor($floatVal) === $floatVal && $floatVal >= (float) PHP_INT_MIN && $floatVal <= (float) PHP_INT_MAX) {
                    return (int) $floatVal;
                }

                return $floatVal;
            }
        }

        return null;
    }

    /**
     * Formats a JSON attribute for read responses (JsonEntry / JsonInput) with 2-space indentation,
     * returning null when null or blank. Malformed raw strings are returned unchanged.
     */
    public static function jsonForRead(mixed $value): ?string
    {
        if ($value instanceof BackedEnum) {
            $value = $value->value;
        }
        if ($value === null) {
            return null;
        }
        if (is_string($value)) {
            $trimmed = trim($value);
            if ($trimmed === '') {
                return null;
            }
            try {
                $decoded = json_decode($trimmed, false, 512, JSON_THROW_ON_ERROR);
            } catch (JsonException) {
                return $value;
            }

            return self::encodePrettyJson($decoded);
        }

        if ($value instanceof Arrayable && ! ($value instanceof JsonSerializable)) {
            $value = $value->toArray();
        }

        if (is_array($value) || $value instanceof stdClass || $value instanceof JsonSerializable) {
            try {
                $raw = json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
                $decoded = json_decode($raw, false, 512, JSON_THROW_ON_ERROR);
            } catch (JsonException $e) {
                throw new InvalidArgumentException('Failed to encode JSON value: '.$e->getMessage(), 0, $e);
            }
            if ($decoded === null) {
                return null;
            }

            return self::encodePrettyJson($decoded);
        }

        return null;
    }

    /**
     * Normalizes a list of strings (array, Collection/Traversable, JSON array string, or null),
     * enforcing at most $maxItems (capped at MAX_ARRAY_ITEMS = 100).
     *
     * @return list<string>
     */
    public static function stringList(mixed $value, int $maxItems = self::MAX_ARRAY_ITEMS): array
    {
        if ($maxItems < 0) {
            throw new InvalidArgumentException('Maximum string list item count cannot be negative.');
        }
        $limit = min($maxItems, self::MAX_ARRAY_ITEMS);

        if ($value === null) {
            return [];
        }
        if (is_string($value)) {
            $trimmed = trim($value);
            if ($trimmed === '') {
                return [];
            }
            try {
                $decoded = json_decode($trimmed, false, 512, JSON_THROW_ON_ERROR);
            } catch (JsonException $e) {
                throw new InvalidArgumentException('Expected a JSON array of strings: '.$e->getMessage(), 0, $e);
            }
            if (! is_array($decoded)) {
                throw new InvalidArgumentException('Expected a JSON array of strings.');
            }
            $value = $decoded;
        } elseif ($value instanceof Traversable) {
            $value = iterator_to_array($value, false);
        }

        if (! is_array($value) || ! array_is_list($value)) {
            throw new InvalidArgumentException('Expected a list of strings.');
        }

        if (count($value) > $limit) {
            throw new InvalidArgumentException(sprintf(
                'String list has %d items, maximum is %d.',
                count($value),
                $limit,
            ));
        }

        $out = [];
        foreach ($value as $item) {
            if ($item instanceof BackedEnum && is_string($item->value)) {
                $out[] = $item->value;

                continue;
            }
            if (! is_string($item)) {
                throw new InvalidArgumentException('String list must contain only strings.');
            }
            $out[] = $item;
        }

        return $out;
    }

    /**
     * Reads a stored string-list column for `GET _records` and held-state snapshots without failing
     * on legacy rows exceeding `MAX_ARRAY_ITEMS`, matching Go's `fieldValue()` / `schema.Strings()`.
     *
     * @return list<string>
     */
    public static function stringListForRead(mixed $value): array
    {
        if ($value === null) {
            return [];
        }
        if (is_string($value)) {
            $trimmed = trim($value);
            if ($trimmed === '') {
                return [];
            }
            try {
                $decoded = json_decode($trimmed, false, 512, JSON_THROW_ON_ERROR);
            } catch (JsonException) {
                return [];
            }
            if (! is_array($decoded)) {
                return [];
            }
            $value = $decoded;
        } elseif ($value instanceof Traversable) {
            $value = iterator_to_array($value, false);
        }

        if (! is_array($value) || ! array_is_list($value)) {
            return [];
        }

        $out = [];
        foreach ($value as $item) {
            if ($item instanceof BackedEnum && is_string($item->value)) {
                $out[] = $item->value;
            } elseif (is_string($item)) {
                $out[] = $item;
            } elseif (is_int($item) || is_float($item)) {
                $out[] = (string) $item;
            }
        }

        return $out;
    }

    /**
     * Enforces MAX_ARRAY_ITEMS and optional minItems, maxItems, and maxTagLength (0 = unset) on a string list.
     *
     * @param  list<string>  $items
     */
    public static function validateStringList(array $items, int $minItems = 0, int $maxItems = 0, int $maxTagLength = 0): void
    {
        $count = count($items);
        if ($count > self::MAX_ARRAY_ITEMS) {
            throw new InvalidArgumentException(sprintf(
                'At most %d items allowed, got %d.',
                self::MAX_ARRAY_ITEMS,
                $count,
            ));
        }
        if ($minItems > 0 && $count < $minItems) {
            throw new InvalidArgumentException(sprintf(
                'At least %d items required, got %d.',
                $minItems,
                $count,
            ));
        }
        if ($maxItems > 0 && $count > $maxItems) {
            throw new InvalidArgumentException(sprintf(
                'At most %d items allowed, got %d.',
                $maxItems,
                $count,
            ));
        }
        if ($maxTagLength > 0) {
            foreach ($items as $i => $item) {
                $len = mb_strlen($item, 'UTF-8');
                if ($len > $maxTagLength) {
                    throw new InvalidArgumentException(sprintf(
                        'Item %d is %d characters, maximum is %d.',
                        $i,
                        $len,
                        $maxTagLength,
                    ));
                }
            }
        }
    }

    /**
     * Encodes a record key as a string, matching the contract rule that keys are always strings.
     */
    public static function key(mixed $value): string
    {
        if ($value instanceof BackedEnum) {
            $value = $value->value;
        }
        if (is_string($value)) {
            return $value;
        }
        if (is_int($value)) {
            return (string) $value;
        }
        if ($value instanceof Stringable) {
            return (string) $value;
        }

        throw new InvalidArgumentException('Record key must be a string or integer.');
    }

    private static function assertSafeInteger(int $value): void
    {
        if ($value < -self::MAX_SAFE_INTEGER || $value > self::MAX_SAFE_INTEGER) {
            throw new InvalidArgumentException("Money value {$value} exceeds the ±(2^53 - 1) safe integer range.");
        }
    }

    private static function formatRfc3339(DateTimeInterface $dt): string
    {
        $fraction = rtrim($dt->format('u'), '0');
        $time = $dt->format('Y-m-d\TH:i:s').($fraction !== '' ? '.'.$fraction : '');
        $tz = $dt->getOffset() === 0 ? 'Z' : $dt->format('P');

        return $time.$tz;
    }

    private static function encodePrettyJson(mixed $value, int $depth = 0): string
    {
        $flags = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR;

        if ($value instanceof stdClass) {
            $vars = get_object_vars($value);
            if ($vars === []) {
                return '{}';
            }
            $indent = str_repeat('  ', $depth + 1);
            $closing = str_repeat('  ', $depth);
            $lines = [];
            foreach ($vars as $k => $v) {
                $key = json_encode((string) $k, $flags);
                $lines[] = $indent.$key.': '.self::encodePrettyJson($v, $depth + 1);
            }

            return "{\n".implode(",\n", $lines)."\n".$closing.'}';
        }

        if (is_array($value)) {
            if ($value === []) {
                return '[]';
            }
            $indent = str_repeat('  ', $depth + 1);
            $closing = str_repeat('  ', $depth);
            $lines = [];
            foreach ($value as $item) {
                $lines[] = $indent.self::encodePrettyJson($item, $depth + 1);
            }

            return "[\n".implode(",\n", $lines)."\n".$closing.']';
        }

        return json_encode($value, $flags);
    }
}
