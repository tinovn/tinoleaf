<?php

declare(strict_types=1);

namespace Tinoleaf\Schema\Attributes;

use Attribute;

/** Attaches a schema value constraint ('default_value', 'condition_value', 'field_span', 'const_true'). */
#[Attribute(Attribute::TARGET_PROPERTY | Attribute::TARGET_PARAMETER)]
final readonly class ValueKind
{
    public function __construct(
        public string $kind,
    ) {}
}
