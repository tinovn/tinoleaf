<?php

declare(strict_types=1);

namespace Tinoleaf\Schema\Attributes;

use Attribute;

/** Declares a string-keyed JSON object map property; empty maps always encode as {} rather than []. */
#[Attribute(Attribute::TARGET_PROPERTY | Attribute::TARGET_PARAMETER)]
final readonly class MapOf
{
    public function __construct(
        public string $type,
        public bool $list = false,
    ) {}
}
