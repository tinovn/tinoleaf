<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** One panel the current user may switch to in a multi-panel application ($defs/PanelLink). */
final readonly class PanelLink implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $id,
        public string $name,
        public string $path,
        public bool $current = false,
    ) {}
}
