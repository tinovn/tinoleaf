<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** JSON request body of POST {path}/_action/{resource}/{action} ($defs/ActionRequest). */
final readonly class ActionRequest implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<string>  $ids */
    public function __construct(
        public ?string $key = null,
        #[ListOf('string')]
        public array $ids = [],
        public ?string $reason = null,
        public ?RecordInput $data = null,
        public ?string $expected_version = null,
    ) {}
}
