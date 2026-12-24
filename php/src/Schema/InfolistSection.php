<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\OneOf;

/** Groups related read-only entries on a view page, optionally in the narrow side column ($defs/InfolistSection). */
final readonly class InfolistSection implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<Entry>  $entries */
    public function __construct(
        #[OneOf(Entry::class)]
        public array $entries,
        public ?string $title = null,
        public ?string $description = null,
        public bool $aside = false,
        public ?int $columns = null,
        /** Key of the section in InfolistRecord::$_sections; it is drawn only when the record has that key (schema/v1 1.23). */
        public ?string $name = null,
        /** Text of the link at the end of the title row (schema/v1 1.23). */
        public ?string $link = null,
    ) {}
}
