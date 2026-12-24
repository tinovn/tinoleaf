<?php

declare(strict_types=1);

namespace Tinoleaf\Tests\Schema;

use BackedEnum;
use JsonSerializable;
use PHPUnit\Framework\TestCase;
use ReflectionAttribute;
use ReflectionClass;
use ReflectionEnum;
use Tinoleaf\Schema\Attributes\ExtraProperties;
use Tinoleaf\Tests\Support\JsonSchema;

final class SchemaDefsTest extends TestCase
{
    private const array PRIMITIVE_VALUE_DEFS = [
        'SchemaVersion',
        'Key',
        'Slug',
        'FieldName',
        'RecordVersion',
        'Currency',
        'Decimals',
        'Scalar',
        'DefaultValue',
        'FieldValue',
        'AppComponentName',
        // An open JSON object: `array<string, mixed>`, without a class of its own.
        'AppProps',
    ];

    public function test_every_json_schema_def_has_matching_php_class_enum_or_interface(): void
    {
        $schemaPath = JsonSchema::schemaDirectory().'/tinoleaf.schema.json';
        /** @var array{'$defs': array<string, array<string, mixed>>} $doc */
        $doc = json_decode((string) file_get_contents($schemaPath), true, 512, JSON_THROW_ON_ERROR);
        $defs = $doc['$defs'];

        $this->assertCount(200, $defs);

        $primitiveSeen = [];

        foreach ($defs as $name => $def) {
            $fqcn = 'Tinoleaf\\Schema\\'.$name;

            if (($def['type'] ?? null) === 'object' && ! in_array($name, self::PRIMITIVE_VALUE_DEFS, true)) {
                $this->assertTrue(class_exists($fqcn), "Missing class {$fqcn} for object \$defs/{$name}");
                $refl = new ReflectionClass($fqcn);
                $this->assertTrue($refl->isFinal(), "{$fqcn} must be final");
                $this->assertTrue($refl->isReadOnly(), "{$fqcn} must be readonly");
                $this->assertTrue($refl->implementsInterface(JsonSerializable::class), "{$fqcn} must implement JsonSerializable");

                if (isset($def['properties']) && is_array($def['properties'])) {
                    $this->assertObjectPropertiesMatchSchema($name, $refl, $def);
                }

                continue;
            }

            if (isset($def['enum']) && is_array($def['enum'])) {
                $this->assertTrue(enum_exists($fqcn), "Missing enum {$fqcn} for \$defs/{$name}");
                $enumRefl = new ReflectionEnum($fqcn);
                $this->assertTrue($enumRefl->isBacked(), "{$fqcn} must be a string-backed enum");
                $this->assertSame('string', $enumRefl->getBackingType()?->getName());
                /** @var class-string<BackedEnum> $fqcn */
                $values = array_map(static fn (BackedEnum $c): int|string => $c->value, $fqcn::cases());
                $this->assertSame($def['enum'], $values, "Enum cases mismatch on {$fqcn}");

                continue;
            }

            if (isset($def['oneOf']) && is_array($def['oneOf']) && $name !== 'DefaultValue') {
                $this->assertTrue(interface_exists($fqcn), "Missing union interface {$fqcn} for \$defs/{$name}");
                $this->assertTrue(defined("{$fqcn}::TYPES"), "{$fqcn} must define TYPES");
                /** @var array<string, class-string> $types */
                $types = constant("{$fqcn}::TYPES");
                $expectedTags = $this->collectUnionTags($def['oneOf'], $defs);
                $this->assertSame($expectedTags, array_keys($types), "TYPES keys mismatch on {$fqcn}");
                foreach ($types as $tag => $variantClass) {
                    $this->assertTrue(class_exists($variantClass), "{$fqcn}::TYPES[{$tag}] class {$variantClass} missing");
                    $vRefl = new ReflectionClass($variantClass);
                    $this->assertTrue($vRefl->isFinal() && $vRefl->isReadOnly(), "{$variantClass} must be final readonly");
                    $this->assertTrue($vRefl->implementsInterface($fqcn), "{$variantClass} must implement {$fqcn}");
                }

                continue;
            }

            $this->assertContains($name, self::PRIMITIVE_VALUE_DEFS, "Unclassified \$defs/{$name}");
            $primitiveSeen[] = $name;
        }

        $this->assertEqualsCanonicalizing(self::PRIMITIVE_VALUE_DEFS, $primitiveSeen);
    }

    /**
     * @param  ReflectionClass<object>  $refl
     * @param  array<string, mixed>  $def
     */
    private function assertObjectPropertiesMatchSchema(string $name, ReflectionClass $refl, array $def): void
    {
        /** @var array<string, array<string, mixed>> $schemaProps */
        $schemaProps = $def['properties'];
        /** @var list<string> $requiredList */
        $requiredList = $def['required'] ?? [];
        $required = array_fill_keys($requiredList, true);

        if (isset($schemaProps['type']['const']) && is_string($schemaProps['type']['const'])) {
            $this->assertTrue($refl->hasConstant('TYPE'), "{$refl->getName()} must define const TYPE");
            $this->assertSame($schemaProps['type']['const'], $refl->getConstant('TYPE'));
            $this->assertTrue($refl->hasProperty('type'), "{$refl->getName()} must declare public \$type");
        }

        $ctor = $refl->getConstructor();
        $this->assertNotNull($ctor, "{$refl->getName()} must declare __construct");

        $paramsByName = [];
        foreach ($ctor->getParameters() as $param) {
            $prop = $refl->getProperty($param->getName());
            if ($prop->getAttributes(ExtraProperties::class, ReflectionAttribute::IS_INSTANCEOF) !== []
                || $param->getAttributes(ExtraProperties::class, ReflectionAttribute::IS_INSTANCEOF) !== []) {
                continue;
            }
            $paramsByName[$param->getName()] = $param;
        }

        $expectedNames = array_values(array_filter(
            array_keys($schemaProps),
            static fn (string $k): bool => ! ($k === 'type' && isset($schemaProps['type']['const'])),
        ));
        $actualNames = array_keys($paramsByName);
        $this->assertEqualsCanonicalizing($expectedNames, $actualNames, "Property names mismatch on \$defs/{$name}");

        foreach ($expectedNames as $propName) {
            $param = $paramsByName[$propName];
            $isRequired = isset($required[$propName]);
            $this->assertSame(
                ! $isRequired,
                $param->isDefaultValueAvailable(),
                "\$defs/{$name}.{$propName}: required=".($isRequired ? 'true' : 'false').' must match default availability',
            );
        }
    }

    /**
     * @param  list<array<string, mixed>>  $branches
     * @param  array<string, array<string, mixed>>  $defs
     * @return list<string>
     */
    private function collectUnionTags(array $branches, array $defs): array
    {
        $tags = [];
        foreach ($branches as $branch) {
            if (isset($branch['$ref']) && is_string($branch['$ref'])) {
                $target = substr($branch['$ref'], strlen('#/$defs/'));
                $targetDef = $defs[$target];
                if (isset($targetDef['oneOf']) && is_array($targetDef['oneOf'])) {
                    /** @var list<array<string, mixed>> $nested */
                    $nested = $targetDef['oneOf'];
                    array_push($tags, ...$this->collectUnionTags($nested, $defs));
                } elseif (isset($targetDef['properties']['type']['const']) && is_string($targetDef['properties']['type']['const'])) {
                    $tags[] = $targetDef['properties']['type']['const'];
                }
            } elseif (isset($branch['properties']['type']['enum']) && is_array($branch['properties']['type']['enum'])) {
                /** @var list<string> $enums */
                $enums = $branch['properties']['type']['enum'];
                array_push($tags, ...$enums);
            }
        }

        return $tags;
    }
}
