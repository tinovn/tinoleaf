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
    ) {}
}
