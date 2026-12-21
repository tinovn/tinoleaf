<?php

declare(strict_types=1);

namespace Tinoleaf\Schema;

use JsonSerializable;

/** One signed-in session of the user; id is a digest, never the raw session id ($defs/SessionItem). */
final readonly class SessionItem implements JsonSerializable
{
    use SerializesToSchemaJson;

    public function __construct(
        public string $id,
        public string $device,
        public string $last_active_at,
        public bool $current,
        public ?string $ip = null,
    ) {}
}
