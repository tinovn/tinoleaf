<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** Layout and sections of a read-only record view page ($defs/Infolist). */
final readonly class Infolist implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<InfolistSection>  $sections */
    public function __construct(
        #[ListOf(InfolistSection::class)]
        public array $sections,
        public ?int $columns = null,
    ) {}
}
