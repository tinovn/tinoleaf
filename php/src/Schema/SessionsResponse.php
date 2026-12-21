<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;
use Tinoleaf\Schema\Attributes\ListOf;

/** Response of GET {path}/_profile/sessions, most recent first ($defs/SessionsResponse). */
final readonly class SessionsResponse implements JsonSerializable
{
    use SerializesToSchemaJson;

    /** @param  list<SessionItem>  $sessions */
    public function __construct(
        #[ListOf(SessionItem::class)]
        public array $sessions,
    ) {}
}
