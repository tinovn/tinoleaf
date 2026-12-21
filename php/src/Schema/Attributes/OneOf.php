<?php

declare(strict_types=1);

namespace Tinoleaf\Schema\Attributes;

use Attribute;

/** Declares a tagged union interface (having a TYPES map) for a property or list of union nodes. */
#[Attribute(Attribute::TARGET_PROPERTY | Attribute::TARGET_PARAMETER)]
final readonly class OneOf
{
    /** @param  class-string  $union */
    public function __construct(
        public string $union,
    ) {}
}
