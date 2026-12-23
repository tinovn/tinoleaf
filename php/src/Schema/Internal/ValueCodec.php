<?php

declare(strict_types=1);

namespace Tinoleaf\Schema\Internal;

use JsonSerializable;
use stdClass;
use Tinoleaf\Schema\Json;
use Tinoleaf\Schema\RepeaterItem;
use Tinoleaf\Schema\SchemaException;

/**
 * Encodes and decodes individual property and container values with strict JSON type checks.
 *
 * @internal
 */
final class ValueCodec
{
    public static function encodeProperty(mixed $value, PropertyMetadata $meta): mixed
    {
        if ($meta->valueKind === 'const_true') {
            if ($value !== true) {
                throw new SchemaException("{$meta->label} must be true.");
            }

            return true;
        }
        if ($value === null) {
            if (! $meta->allowsNullInJson) {
                throw new SchemaException("{$meta->label} cannot be null.");
            }

            return null;
        }
        if ($meta->valueKind !== null) {
            return self::checkValueKind($value, $meta->valueKind, $meta->label);
        }
        if ($meta->mapOf !== null) {
            if (! is_array($value)) {
                throw new SchemaException("Expected array map for {$meta->label}.");
            }

            return self::encodeMap($value, $meta->mapOf->type, $meta->mapOf->list, $meta->label);
        }
        if ($meta->oneOf !== null) {
            return $meta->acceptsArray
                ? self::encodeList($value, $meta->oneOf, $meta->label)
                : self::encodeDescriptor($value, $meta->oneOf, $meta->label);
        }
        if ($meta->listOf !== null) {
            return self::encodeList($value, $meta->listOf, $meta->label);
        }
        if ($meta->namedClass !== null) {
            if (! is_object($value)) {
                throw new SchemaException("Expected object for {$meta->label}.");
            }

            return Json::toJsonValue($value);
        }
        if (is_float($value) && ! is_finite($value)) {
            throw new SchemaException("Non-finite float in {$meta->label}.");
        }

        return $value;
    }

    public static function decodeProperty(mixed $raw, PropertyMetadata $meta): mixed
    {
        if ($meta->valueKind === 'const_true') {
            if ($raw !== true) {
                throw new SchemaException("{$meta->label} must be true when present.");
            }

            return true;
        }
        if ($meta->valueKind !== null) {
            return self::checkValueKind($raw, $meta->valueKind, $meta->label);
        }
        if ($meta->mapOf !== null) {
            if (! ($raw instanceof stdClass)) {
                throw new SchemaException("Expected JSON object for {$meta->label}.");
            }

            return self::decodeMap($raw, $meta->mapOf->type, $meta->mapOf->list, $meta->label);
        }
        if ($meta->oneOf !== null) {
            return $meta->acceptsArray
                ? self::decodeList($raw, $meta->oneOf, $meta->label)
                : Json::fromJsonValue($meta->oneOf, $raw);
        }
        if ($meta->listOf !== null) {
            return self::decodeList($raw, $meta->listOf, $meta->label);
        }
        if ($meta->namedClass !== null) {
            return Json::fromJsonValue($meta->namedClass, $raw);
        }
        if (is_string($raw) && ($meta->acceptsString || $meta->acceptsMixed)) {
            return $raw;
        }
        if (is_int($raw) && ($meta->acceptsInt || $meta->acceptsFloat || $meta->acceptsMixed)) {
            return $raw;
        }
        if (is_float($raw) && ($meta->acceptsFloat || $meta->acceptsMixed) && is_finite($raw)) {
            return $raw;
        }
        if (is_bool($raw) && ($meta->acceptsBool || $meta->acceptsMixed)) {
            return $raw;
        }

        throw new SchemaException("Invalid JSON value for {$meta->label}.");
    }

    public static function encodeDescriptor(mixed $value, string $type, string $path): mixed
    {
        return match ($type) {
            'string' => is_string($value) ? $value : throw new SchemaException("Expected string at {$path}."),
            'int' => is_int($value) ? $value : throw new SchemaException("Expected integer at {$path}."),
            'bool' => is_bool($value) ? $value : throw new SchemaException("Expected boolean at {$path}."),
            'number' => self::checkNumber($value, $path),
            'scalar' => self::checkScalar($value, $path, allowNull: true),
            'condition_value' => self::checkScalar($value, $path, allowNull: false),
            'field_value' => self::normalizeFieldValue($value, $path, fromJson: false),
            'mixed' => self::normalizeArbitraryJson($value, $path),
            'map<string>' => is_array($value)
                ? self::encodeMap($value, 'string', false, $path)
                : throw new SchemaException("Expected string map at {$path}."),
            'map<mixed>' => is_array($value)
                ? self::encodeMap($value, 'mixed', false, $path)
                : throw new SchemaException("Expected map at {$path}."),
            default => is_object($value) && is_a($value, $type)
                ? Json::toJsonValue($value)
                : throw new SchemaException("Expected {$type} at {$path}."),
        };
    }

    public static function decodeDescriptor(mixed $raw, string $type, string $path): mixed
    {
        return match ($type) {
            'string' => is_string($raw) ? $raw : throw new SchemaException("Expected string at {$path}."),
            'int' => is_int($raw) ? $raw : throw new SchemaException("Expected integer at {$path}."),
            'bool' => is_bool($raw) ? $raw : throw new SchemaException("Expected boolean at {$path}."),
            'number' => self::checkNumber($raw, $path),
            'scalar' => self::checkScalar($raw, $path, allowNull: true),
            'condition_value' => self::checkScalar($raw, $path, allowNull: false),
            'field_value' => self::normalizeFieldValue($raw, $path, fromJson: true),
            'mixed' => self::normalizeArbitraryJson($raw, $path),
            'map<string>' => $raw instanceof stdClass
                ? self::decodeMap($raw, 'string', false, $path)
                : throw new SchemaException("Expected JSON object at {$path}."),
            'map<mixed>' => $raw instanceof stdClass
                ? self::decodeMap($raw, 'mixed', false, $path)
                : throw new SchemaException("Expected JSON object at {$path}."),
            default => Json::fromJsonValue($type, $raw),
        };
    }

    /** @return list<mixed> */
    private static function encodeList(mixed $value, string $itemType, string $path): array
    {
        if (! is_array($value) || ($value !== [] && ! array_is_list($value))) {
            throw new SchemaException("Expected list array at {$path}.");
        }
        $out = [];
        foreach ($value as $idx => $item) {
            $out[] = self::encodeDescriptor($item, $itemType, "{$path}[{$idx}]");
        }

        return $out;
    }

    /** @return list<mixed> */
    private static function decodeList(mixed $raw, string $itemType, string $path): array
    {
        if (! is_array($raw)) {
            throw new SchemaException("Expected JSON array at {$path}.");
        }
        $out = [];
        foreach ($raw as $idx => $item) {
            $out[] = self::decodeDescriptor($item, $itemType, "{$path}[{$idx}]");
        }

        return $out;
    }

    /** @param  array<array-key, mixed>  $map */
    private static function encodeMap(array $map, string $valType, bool $isList, string $path): stdClass
    {
        $obj = new stdClass;
        foreach ($map as $k => $v) {
            $key = (string) $k;
            $obj->{$key} = $isList
                ? self::encodeList($v, $valType, "{$path}.{$key}")
                : self::encodeDescriptor($v, $valType, "{$path}.{$key}");
        }

        return $obj;
    }

    /** @return array<string, mixed> */
    private static function decodeMap(stdClass $raw, string $valType, bool $isList, string $path): array
    {
        $out = [];
        foreach (get_object_vars($raw) as $k => $v) {
            $key = (string) $k;
            $out[$key] = $isList
                ? self::decodeList($v, $valType, "{$path}.{$key}")
                : self::decodeDescriptor($v, $valType, "{$path}.{$key}");
        }

        return $out;
    }

    private static function checkNumber(mixed $val, string $path): int|float
    {
        if (is_int($val) || (is_float($val) && is_finite($val))) {
            return $val;
        }
        throw new SchemaException("Expected finite number at {$path}.");
    }

    private static function checkScalar(mixed $val, string $path, bool $allowNull): string|int|float|bool|null
    {
        if (($val === null && $allowNull) || is_string($val) || is_int($val) || is_bool($val) || (is_float($val) && is_finite($val))) {
            return $val;
        }
        throw new SchemaException("Expected JSON scalar at {$path}.");
    }

    private static function checkValueKind(mixed $val, string $kind, string $path): mixed
    {
        return match ($kind) {
            'condition_value' => self::checkScalar($val, $path, allowNull: false),
            'field_span' => ($val === 'full' || (is_int($val) && $val >= 1 && $val <= 4))
                ? $val
                : throw new SchemaException("Invalid FieldSpan at {$path}: expected \"full\" or 1..4."),
            'default_value' => is_array($val)
                ? self::encodeList($val, 'string', $path)
                : self::checkScalar($val, $path, allowNull: false),
            default => throw new SchemaException("Unknown ValueKind {$kind} at {$path}."),
        };
    }

    private static function normalizeFieldValue(mixed $val, string $path, bool $fromJson): mixed
    {
        if ($val === null || is_string($val) || is_int($val) || is_bool($val)) {
            return $val;
        }
        if (is_float($val)) {
            return is_finite($val) ? $val : throw new SchemaException("Non-finite float at {$path}.");
        }
        if (! is_array($val) || ($val !== [] && ! array_is_list($val))) {
            throw new SchemaException("FieldValue at {$path} must be a scalar, string list, or repeater item list.");
        }
        if ($val === []) {
            return [];
        }
        if (is_string($val[0])) {
            return self::encodeList($val, 'string', $path);
        }
        $out = [];
        foreach ($val as $idx => $item) {
            $itemPath = "{$path}[{$idx}]";
            if ($item instanceof RepeaterItem && ! $fromJson) {
                $out[] = Json::toJsonValue($item);
            } elseif ($item instanceof stdClass) {
                $obj = new stdClass;
                foreach (get_object_vars($item) as $k => $v) {
                    $key = (string) $k;
                    $obj->{$key} = self::normalizeFieldValue($v, "{$itemPath}.{$key}", $fromJson);
                }
                $out[] = $obj;
            } elseif (! $fromJson && is_array($item) && ! array_is_list($item)) {
                $obj = new stdClass;
                foreach ($item as $k => $v) {
                    $key = (string) $k;
                    $obj->{$key} = self::normalizeFieldValue($v, "{$itemPath}.{$key}", false);
                }
                $out[] = $obj;
            } else {
                throw new SchemaException("Invalid FieldValue array element at {$itemPath}.");
            }
        }

        return $out;
    }

    private static function normalizeArbitraryJson(mixed $val, string $path): mixed
    {
        if ($val === null || is_string($val) || is_int($val) || is_bool($val)) {
            return $val;
        }
        if (is_float($val)) {
            return is_finite($val) ? $val : throw new SchemaException("Non-finite float at {$path}.");
        }
        if ($val instanceof JsonSerializable) {
            return self::normalizeArbitraryJson($val->jsonSerialize(), $path);
        }
        if ($val instanceof stdClass) {
            $obj = new stdClass;
            foreach (get_object_vars($val) as $k => $v) {
                $key = (string) $k;
                $obj->{$key} = self::normalizeArbitraryJson($v, "{$path}.{$key}");
            }

            return $obj;
        }
        if (is_array($val)) {
            if ($val === [] || array_is_list($val)) {
                $list = [];
                foreach ($val as $idx => $item) {
                    $list[] = self::normalizeArbitraryJson($item, "{$path}[{$idx}]");
                }

                return $list;
            }
            $obj = new stdClass;
            foreach ($val as $k => $v) {
                $key = (string) $k;
                $obj->{$key} = self::normalizeArbitraryJson($v, "{$path}.{$key}");
            }

            return $obj;
        }
        throw new SchemaException("Unsupported JSON value at {$path}.");
    }
}
