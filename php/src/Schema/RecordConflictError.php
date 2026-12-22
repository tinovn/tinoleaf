<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;
use Tinoleaf\Schema\Attributes\MapOf;

/** Body of HTTP 409 Conflict when an optimistic concurrency check fails ($defs/RecordConflictError, schema/v1 1.19). */
final readonly class RecordConflictError implements JsonSerializable
{
    use SerializesToSchemaJson;

    /**
     * @param  array<string, mixed>  $current_data
     * @param  array<string, string>  $current_labels
     * @param  array<string, array<string, string>>  $current_multi_labels
     * @param  list<string>  $changed_fields
     */
    public function __construct(
        public string $message,
        public string $current_version,
        #[MapOf('field_value')]
        public array $current_data = [],
        #[MapOf('string')]
        public array $current_labels = [],
        #[MapOf('map<string>')]
        public array $current_multi_labels = [],
        #[ListOf('string')]
        public array $changed_fields = [],
    ) {}
}
