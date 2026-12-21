<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Global search bar configuration on a Page ($defs/GlobalSearchConfig). */
final readonly class GlobalSearchConfig implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public ?string $placeholder = null,
    ) {}
}
