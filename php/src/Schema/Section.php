<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\OneOf;

/** Groups related form fields or fieldsets, optionally placed in the narrow side column ($defs/Section). */
final readonly class Section implements JsonSerializable
{
    use SerializesToSchemaJson;

    /**
     * @param  list<Field>  $fields
     * @param  list<SectionItem>  $items
     */
    public function __construct(
        #[OneOf(Field::class)]
        public array $fields,
        public ?string $title = null,
        public ?string $description = null,
        public bool $aside = false,
        public ?int $columns = null,
        #[OneOf(SectionItem::class)]
        public array $items = [],
    ) {}
}
