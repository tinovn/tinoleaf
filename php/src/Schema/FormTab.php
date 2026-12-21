<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** Groups one or more form sections under a named tab ($defs/FormTab). */
final readonly class FormTab implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<Section>  $sections */
    public function __construct(
        public string $id,
        public string $label,
        #[ListOf(Section::class)]
        public array $sections,
        public ?Icon $icon = null,
    ) {}
}
