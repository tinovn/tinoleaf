<?php

declare(strict_types=1);

namespace Tinoleaf\Schema\Internal;

use ReflectionAttribute;
use ReflectionClass;
use ReflectionNamedType;
use ReflectionParameter;
use ReflectionProperty;
use ReflectionType;
use ReflectionUnionType;
use Tinoleaf\Schema\Attributes\ExtraProperties;
use Tinoleaf\Schema\Attributes\ListOf;
use Tinoleaf\Schema\Attributes\MapOf;
use Tinoleaf\Schema\Attributes\OneOf;
use Tinoleaf\Schema\Attributes\ValueKind;
use Tinoleaf\Schema\Omit;

/**
 * Builds and caches Reflection metadata for Tinoleaf schema classes.
 *
 * @internal
 */
final class ClassMetadata
{
    /** @var array<class-string, self> */
    private static array $cache = [];

    /**
     * @param  class-string  $class
     * @param  ReflectionClass<object>  $reflectionClass
     * @param  list<PropertyMetadata>  $properties
     * @param  array<string, PropertyMetadata>  $propertiesByName
     */
    private function __construct(
        public readonly string $class,
        public readonly string $shortName,
        public readonly ReflectionClass $reflectionClass,
        public readonly ?string $tag,
        public readonly array $properties,
        public readonly array $propertiesByName,
        public readonly ?PropertyMetadata $extraProperty,
    ) {}

    /** @param  class-string  $class */
    public static function for(string $class): self
    {
        if (isset(self::$cache[$class])) {
            return self::$cache[$class];
        }

        $refl = new ReflectionClass($class);
        $shortName = $refl->getShortName();
        $tagConst = $refl->hasConstant('TYPE') ? $refl->getConstant('TYPE') : null;
        $tag = is_string($tagConst) ? $tagConst : null;

        $properties = [];
        $byName = [];
        $extraProperty = null;

        $ctor = $refl->getConstructor();
        if ($ctor !== null) {
            foreach ($ctor->getParameters() as $param) {
                $name = $param->getName();
                if (! $refl->hasProperty($name)) {
                    continue;
                }
                $prop = $refl->getProperty($name);
                $meta = self::buildProperty($shortName, $prop, $param);
                if ($meta->extraType !== null) {
                    $extraProperty = $meta;
                } else {
                    $properties[] = $meta;
                    $byName[$name] = $meta;
                }
            }
        }

        return self::$cache[$class] = new self(
            class: $class,
            shortName: $shortName,
            reflectionClass: $refl,
            tag: $tag,
            properties: $properties,
            propertiesByName: $byName,
            extraProperty: $extraProperty,
        );
    }

    private static function buildProperty(string $shortClass, ReflectionProperty $prop, ReflectionParameter $param): PropertyMetadata
    {
        $name = $param->getName();
        $optional = $param->isDefaultValueAvailable();
        $default = $optional ? $param->getDefaultValue() : null;
        $allowsNullInJson = $optional ? ($default === Omit::Value) : $param->allowsNull();

        $acceptsString = false;
        $acceptsInt = false;
        $acceptsFloat = false;
        $acceptsBool = false;
        $acceptsArray = false;
        $acceptsMixed = false;
        $namedClass = null;

        foreach (self::namedTypes($param->getType()) as $namedType) {
            $typeName = $namedType->getName();
            if ($namedType->isBuiltin()) {
                match ($typeName) {
                    'string' => $acceptsString = true,
                    'int' => $acceptsInt = true,
                    'float' => $acceptsFloat = true,
                    'bool' => $acceptsBool = true,
                    'array' => $acceptsArray = true,
                    'mixed' => $acceptsMixed = true,
                    default => null,
                };
            } elseif ($typeName !== Omit::class && (class_exists($typeName) || interface_exists($typeName) || enum_exists($typeName))) {
                /** @var class-string $typeName */
                $namedClass = $typeName;
            }
        }

        $listOf = self::attribute($prop, $param, ListOf::class)?->type;
        $oneOf = self::attribute($prop, $param, OneOf::class)?->union;
        $mapOf = self::attribute($prop, $param, MapOf::class);
        $valueKind = self::attribute($prop, $param, ValueKind::class)?->kind;
        $extraType = self::attribute($prop, $param, ExtraProperties::class)?->type;

        return new PropertyMetadata(
            name: $name,
            label: "{$shortClass}.{$name}",
            reflectionProperty: $prop,
            optional: $optional,
            default: $default,
            allowsNullInJson: $allowsNullInJson,
            acceptsString: $acceptsString,
            acceptsInt: $acceptsInt,
            acceptsFloat: $acceptsFloat,
            acceptsBool: $acceptsBool,
            acceptsArray: $acceptsArray,
            acceptsMixed: $acceptsMixed,
            namedClass: $namedClass,
            listOf: $listOf,
            oneOf: $oneOf,
            mapOf: $mapOf,
            valueKind: $valueKind,
            extraType: $extraType,
        );
    }

    /** @return list<ReflectionNamedType> */
    private static function namedTypes(?ReflectionType $type): array
    {
        if ($type instanceof ReflectionNamedType) {
            return [$type];
        }
        if ($type instanceof ReflectionUnionType) {
            $out = [];
            foreach ($type->getTypes() as $inner) {
                if ($inner instanceof ReflectionNamedType) {
                    $out[] = $inner;
                }
            }

            return $out;
        }

        return [];
    }

    /**
     * @template T of object
     *
     * @param  class-string<T>  $attributeClass
     * @return T|null
     */
    private static function attribute(ReflectionProperty $prop, ReflectionParameter $param, string $attributeClass): ?object
    {
        $attrs = $prop->getAttributes($attributeClass, ReflectionAttribute::IS_INSTANCEOF);
        if ($attrs === []) {
            $attrs = $param->getAttributes($attributeClass, ReflectionAttribute::IS_INSTANCEOF);
        }

        return $attrs === [] ? null : $attrs[0]->newInstance();
    }
}
