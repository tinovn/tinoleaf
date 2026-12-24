<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** What a section of an infolist shows besides its entries ($defs/SectionHead, schema/v1 1.23). */
final readonly class SectionHead implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public ?SectionLead $lead = null,
        /** Address of InfolistSection::$link. */
        public ?string $url = null,
    ) {}
}
