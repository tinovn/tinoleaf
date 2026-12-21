<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** Sentence-based advanced filter query sent as ?rules=<JSON> ($defs/FilterQuery). */
final readonly class FilterQuery implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<FilterRule>  $rules */
    public function __construct(
        public string $match,
        #[ListOf(FilterRule::class)]
        public array $rules,
    ) {
        if ($match !== 'all' && $match !== 'any') {
            throw new SchemaException("FilterQuery.match must be \"all\" or \"any\", got \"{$match}\".");
        }
    }
}
