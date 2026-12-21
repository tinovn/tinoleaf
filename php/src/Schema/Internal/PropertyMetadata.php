<?php

declare(strict_types=1);

namespace Tinoleaf\Schema\Internal;

use ReflectionProperty;
use Tinoleaf\Schema\Attributes\MapOf;

/**
 * Cached reflection metadata for a single schema property.
 *
 * @internal
 */
final readonly class PropertyMetadata
{
    /**
     * @param  class-string|null  $namedClass
     * @param  class-string|null  $oneOf
     */
    public function __construct(
        public string $name,
        public string $label,
        public ReflectionProperty $reflectionProperty,
        public bool $optional,
        public mixed $default,
        public bool $allowsNullInJson,
        public bool $acceptsString,
        public bool $acceptsInt,
        public bool $acceptsFloat,
        public bool $acceptsBool,
        public bool $acceptsArray,
        public bool $acceptsMixed,
        public ?string $namedClass,
        public ?string $listOf,
        public ?string $oneOf,
        public ?MapOf $mapOf,
        public ?string $valueKind,
        public ?string $extraType,
    ) {}
}
