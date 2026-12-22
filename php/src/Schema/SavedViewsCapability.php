<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** Capability flags for user-saved shortcuts on Table.saved_views ($defs/SavedViewsCapability). */
final readonly class SavedViewsCapability implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public bool $can_share,
    ) {}
}
