<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** One navigation entry inside a sidebar NavGroup or ClusterSection ($defs/NavItem). */
final readonly class NavItem implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $label,
        public string $page,
        public ?Icon $icon = null,
        public ?int $badge = null,
        public ?Color $badge_color = null,
    ) {}
}
