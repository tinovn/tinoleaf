<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\MapOf;

/** JSON body returned for 422 validation failures ($defs/ValidationError). */
final readonly class ValidationError implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  array<string, list<string>>  $errors */
    public function __construct(
        public string $message,
        #[MapOf('string', list: true)]
        public array $errors,
    ) {}
}
