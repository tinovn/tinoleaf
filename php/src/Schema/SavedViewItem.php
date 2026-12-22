<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** One personal or team-shared shortcut returned by /_views/{resource} ($defs/SavedViewItem). */
final readonly class SavedViewItem implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $id,
        public string $name,
        public bool $is_shared,
        public bool $can_manage,
        public SavedViewState $state,
    ) {}
}
