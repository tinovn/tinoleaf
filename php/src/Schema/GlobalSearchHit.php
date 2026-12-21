<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** One record hit returned by GET {path}/_search ($defs/GlobalSearchHit). */
final readonly class GlobalSearchHit implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $resource,
        public string $resource_label,
        public string $key,
        public string $title,
        public string $href,
        public ?Icon $icon = null,
        public ?string $subtitle = null,
    ) {}
}
