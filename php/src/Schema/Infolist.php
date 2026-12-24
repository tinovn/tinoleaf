<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;
use Tinoleaf\Schema\Attributes\OneOf;

/** Layout and sections of a read-only record view page ($defs/Infolist). */
final readonly class Infolist implements JsonSerializable
{
    use SerializesToSchemaJson;

    /**
     * @param  list<InfolistSection>  $sections
     * @param  list<Entry>  $facts
     */
    public function __construct(
        #[ListOf(InfolistSection::class)]
        public array $sections,
        public ?int $columns = null,
        /** Status beside the page title (schema/v1 1.23). */
        public ?BadgeEntry $badge = null,
        /** Three to five values in a strip under the page title (schema/v1 1.23). */
        #[OneOf(Entry::class)]
        public array $facts = [],
        /** Leaves out entries without a value, and sections with nothing left (schema/v1 1.23). */
        public bool $hide_empty = false,
        /** Two or more relations shown as tables become tabs of the view page (schema/v1 1.23). */
        public bool $relation_tabs = false,
    ) {}
}
