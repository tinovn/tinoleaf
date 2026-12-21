<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** Selectable option list response of GET and POST {path}/_options/{resource}/... ($defs/Options). */
final readonly class Options implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<Choice>  $data */
    public function __construct(
        #[ListOf(Choice::class)]
        public array $data,
    ) {}
}
