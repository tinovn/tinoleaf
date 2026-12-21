<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** Layout and sections (or tabs) of a create or edit page ($defs/Form). */
final readonly class Form implements JsonSerializable
{
    use SerializesToSchemaJson;

    /**
     * @param  list<Section>  $sections
     * @param  list<FormTab>  $tabs
     */
    public function __construct(
        #[ListOf(Section::class)]
        public array $sections,
        public ?int $columns = null,
        #[ListOf(FormTab::class)]
        public array $tabs = [],
    ) {}
}
