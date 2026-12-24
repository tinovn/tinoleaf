<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** React component of the host application as a section of its own on a view page ($defs/AppSection). */
final readonly class AppSection implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $name,
        public string $title,
        public string $component,
        /** Place, from 0, in the list of `Page::$relations` and `Page::$app_sections` together. */
        public int $position,
        public ?Icon $icon = null,
    ) {}
}
