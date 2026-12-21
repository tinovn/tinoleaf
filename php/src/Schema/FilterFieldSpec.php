<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** Field specification offered by Table.advanced_filters ($defs/FilterFieldSpec). */
final readonly class FilterFieldSpec implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<Choice>  $options */
    public function __construct(
        public string $name,
        public string $label,
        public FilterFieldKind $kind,
        public ?string $currency = null,
        #[ListOf(Choice::class)]
        public array $options = [],
    ) {}
}
