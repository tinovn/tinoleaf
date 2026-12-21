<?php

declare(strict_types=1);

namespace Tinoleaf\Schema\Attributes;

use Attribute;

/** Marks an associative array property that holds dynamic top-level members of the JSON object. */
#[Attribute(Attribute::TARGET_PROPERTY | Attribute::TARGET_PARAMETER)]
final readonly class ExtraProperties
{
    public function __construct(
        public string $type,
    ) {}
}
