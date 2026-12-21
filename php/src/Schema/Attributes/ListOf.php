<?php

declare(strict_types=1);

namespace Tinoleaf\Schema\Attributes;

use Attribute;

/** Declares the element type of a JSON array property (class/interface/enum FQCN or scalar descriptor). */
#[Attribute(Attribute::TARGET_PROPERTY | Attribute::TARGET_PARAMETER)]
final readonly class ListOf
{
    public function __construct(
        public string $type,
    ) {}
}
