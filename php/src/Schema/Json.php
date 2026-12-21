<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use BackedEnum;
use JsonException;
use ReflectionEnum;
use stdClass;
use Tinoleaf\Schema\Internal\ClassMetadata;
use Tinoleaf\Schema\Internal\ValueCodec;

/**
 * Shared Reflection JSON encoder and decoder for Tinoleaf schema v1 types.
 *
 * Contract rules (schema/v1/http-contract.md §1):
 * - Optional properties omit their key when equal to their constructor default (null, false, [], Omit::Value).
 * - Required properties always emit their key, including empty arrays [] and explicit nulls where allowed.
 * - Maps encode as JSON objects ({} when empty, never []).
 * - Tagged union interfaces dispatch on the "type" discriminator via <Union>::TYPES.
 */
final class Json
{
    public const int VERSION = 1;

    public static function encode(object $value, int $flags = 0): string
    {
        $normalized = self::toJsonValue($value);

        try {
            return json_encode(
                $normalized,
                JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR | $flags,
            );
        } catch (JsonException $e) {
            throw new SchemaException('Failed to encode schema JSON: '.$e->getMessage(), 0, $e);
        }
    }

    public static function toJsonValue(object $value): mixed
    {
        if ($value instanceof BackedEnum) {
            return $value->value;
        }
        if ($value instanceof stdClass) {
            return $value;
        }

        $meta = ClassMetadata::for($value::class);
        $out = new stdClass;

        if ($meta->tag !== null) {
            $out->type = $meta->tag;
        }

        foreach ($meta->properties as $propMeta) {
            $raw = $propMeta->reflectionProperty->getValue($value);
            if ($propMeta->optional && $raw === $propMeta->default) {
                continue;
            }
            if ($raw instanceof Omit) {
                continue;
            }
            $out->{$propMeta->name} = ValueCodec::encodeProperty($raw, $propMeta);
        }

        if ($meta->extraProperty !== null && $meta->extraProperty->extraType !== null) {
            $extraMap = $meta->extraProperty->reflectionProperty->getValue($value);
            if (! is_array($extraMap)) {
                throw new SchemaException("Expected array for {$meta->extraProperty->label}.");
            }
            foreach ($extraMap as $k => $v) {
                $key = (string) $k;
                if (($key === 'type' && $meta->tag !== null) || isset($meta->propertiesByName[$key])) {
                    throw new SchemaException("Extra property \"{$key}\" collides with reserved key on {$meta->shortName}.");
                }
                $out->{$key} = ValueCodec::encodeDescriptor($v, $meta->extraProperty->extraType, "{$meta->shortName}.{$key}");
            }
        }

        return $out;
    }

    /**
     * @template T of object
     *
     * @param  class-string<T>|string  $def
     * @return ($def is class-string<T> ? T : object)
     */
    public static function decode(string $def, string $json): object
    {
        try {
            $data = json_decode($json, false, 512, JSON_THROW_ON_ERROR);
        } catch (JsonException $e) {
            throw new SchemaException("Invalid JSON for {$def}: ".$e->getMessage(), 0, $e);
        }

        return self::fromJsonValue($def, $data);
    }

    /**
     * @template T of object
     *
     * @param  class-string<T>|string  $def
     * @return ($def is class-string<T> ? T : object)
     */
    public static function fromJsonValue(string $def, mixed $data): object
    {
        $fqcn = str_contains($def, '\\') ? $def : __NAMESPACE__.'\\'.$def;

        if (enum_exists($fqcn)) {
            return self::decodeEnum($fqcn, $data);
        }

        if (interface_exists($fqcn)) {
            return self::decodeUnion($fqcn, $data);
        }

        if (class_exists($fqcn)) {
            if (! ($data instanceof stdClass)) {
                throw new SchemaException("Expected JSON object for {$def}.");
            }

            return self::decodeObject($fqcn, $data);
        }

        throw new SchemaException("Unknown schema definition \"{$def}\".");
    }

    /** @param  class-string  $enumClass */
    private static function decodeEnum(string $enumClass, mixed $data): object
    {
        $refl = new ReflectionEnum($enumClass);
        if (! $refl->isBacked() || ! is_subclass_of($enumClass, BackedEnum::class)) {
            throw new SchemaException("Enum {$enumClass} is not backed.");
        }
        $backing = $refl->getBackingType()->getName();
        if ($backing === 'string' && ! is_string($data)) {
            throw new SchemaException("Expected string for {$refl->getShortName()}.");
        }
        if ($backing === 'int' && ! is_int($data)) {
            throw new SchemaException("Expected integer for {$refl->getShortName()}.");
        }
        /** @var int|string $data */
        $case = $enumClass::tryFrom($data);
        if ($case === null) {
            throw new SchemaException("Invalid {$refl->getShortName()} value \"{$data}\".");
        }

        return $case;
    }

    /** @param  class-string  $unionInterface */
    private static function decodeUnion(string $unionInterface, mixed $data): object
    {
        $short = str_contains($unionInterface, '\\')
            ? substr($unionInterface, strrpos($unionInterface, '\\') + 1)
            : $unionInterface;

        if (! ($data instanceof stdClass)) {
            throw new SchemaException("Expected JSON object for {$short}.");
        }
        if (! property_exists($data, 'type') || ! is_string($data->type) || $data->type === '') {
            throw new SchemaException("{$short} node is missing string \"type\".");
        }
        if (! defined("{$unionInterface}::TYPES")) {
            throw new SchemaException("Union interface {$short} does not define TYPES.");
        }
        /** @var array<string, class-string> $types */
        $types = constant("{$unionInterface}::TYPES");
        $tag = $data->type;
        if (! isset($types[$tag])) {
            throw new SchemaException("Unknown {$short} type \"{$tag}\".");
        }

        return self::decodeObject($types[$tag], $data);
    }

    /**
     * @template T of object
     *
     * @param  class-string<T>  $class
     * @return T
     */
    private static function decodeObject(string $class, stdClass $data): object
    {
        $meta = ClassMetadata::for($class);
        $vars = get_object_vars($data);

        if ($meta->tag !== null) {
            if (! array_key_exists('type', $vars) || ! is_string($vars['type'])) {
                throw new SchemaException("{$meta->shortName} is missing string \"type\".");
            }
            if ($vars['type'] !== $meta->tag) {
                throw new SchemaException("Unexpected type \"{$vars['type']}\" for {$meta->shortName}, expected \"{$meta->tag}\".");
            }
            unset($vars['type']);
        }

        $args = [];
        foreach ($meta->properties as $propMeta) {
            $name = $propMeta->name;
            if (! array_key_exists($name, $vars)) {
                if (! $propMeta->optional) {
                    throw new SchemaException("Missing required property \"{$name}\" on {$meta->shortName}.");
                }
                $args[$name] = $propMeta->default;

                continue;
            }

            $raw = $vars[$name];
            unset($vars[$name]);

            if ($raw === null) {
                if (! $propMeta->allowsNullInJson) {
                    throw new SchemaException("Property \"{$name}\" on {$meta->shortName} cannot be null.");
                }
                $args[$name] = null;

                continue;
            }

            $args[$name] = ValueCodec::decodeProperty($raw, $propMeta);
        }

        if ($meta->extraProperty !== null && $meta->extraProperty->extraType !== null) {
            $extra = [];
            foreach ($vars as $k => $v) {
                $key = (string) $k;
                $extra[$key] = ValueCodec::decodeDescriptor($v, $meta->extraProperty->extraType, "{$meta->shortName}.{$key}");
            }
            $args[$meta->extraProperty->name] = $extra;
        } elseif ($vars !== []) {
            $unknown = implode(', ', array_map(strval(...), array_keys($vars)));
            throw new SchemaException("Unknown property \"{$unknown}\" on {$meta->shortName}.");
        }

        /** @var T */
        return new $class(...$args);
    }
}
