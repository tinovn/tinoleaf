<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** The record a section is about, drawn with its initials ($defs/SectionLead, schema/v1 1.23). */
final readonly class SectionLead implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $name,
        public ?string $sub = null,
    ) {}
}
